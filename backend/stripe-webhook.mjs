import { fail, json } from './http.mjs';
import { invoiceTags, recordCheckout } from './funnel.mjs';
import { catalog, fulfillmentReady, stripe, stripeEvent, stripeKey, stripeMode } from './stripe.mjs';

const reference = value => typeof value === 'string' ? value : value?.id;
const matches = (value, prefix) => typeof value === 'string' && value.startsWith(prefix) && /^[a-zA-Z0-9_]+$/.test(value);
const acknowledged = () => json({ received: true });

export async function handleStripeWebhook(request, env, ctx) {
  const event = await stripeEvent(request, env);
  if (event instanceof Response) return event;
  if (event?.livemode !== (stripeMode(env) === 'live') || !Number.isSafeInteger(event.created)) return fail(400, 'invalid_event');
  const object = event.data?.object;
  if (!object || typeof event.type !== 'string') return fail(400, 'invalid_event');
  if (!fulfillmentReady(env)) return fail(503, 'payments_not_connected');
  const key = stripeKey(env);
  try {
    return await processEvent(event, object, key, env, ctx);
  } catch {
    return fail(503, 'payment_processing_unavailable');
  }
}

async function processEvent(event, object, key, env, ctx) {
  const fetchStripe = (resource, id) => stripe(key, `${resource}/${encodeURIComponent(id)}`);
  let invoice;
  let charge;
  let subscriptionId;
  switch (event.type) {
    case 'checkout.session.completed':
      if (object.metadata?.shipsite_project_id !== env.SHIPSITE_PROJECT_ID) return acknowledged();
      subscriptionId = reference(object.subscription);
      break;
    case 'invoice.paid':
      if (!matches(object.id, 'in_')) return fail(400, 'invalid_event');
      invoice = await fetchStripe('invoices', object.id);
      subscriptionId = reference(invoice.subscription);
      break;
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      if (object.metadata?.shipsite_project_id !== env.SHIPSITE_PROJECT_ID) return acknowledged();
      subscriptionId = object.id;
      break;
    case 'charge.refunded':
      if (!matches(object.id, 'ch_')) return fail(400, 'invalid_event');
      charge = await fetchStripe('charges', object.id);
      if (!matches(reference(charge.invoice), 'in_')) return acknowledged();
      invoice = await fetchStripe('invoices', reference(charge.invoice));
      subscriptionId = reference(invoice.subscription);
      break;
    default:
      return acknowledged();
  }
  if (!matches(subscriptionId, 'sub_')) return acknowledged();
  const sub = await fetchStripe('subscriptions', subscriptionId);
  const plan = sub.metadata?.shipsite_tier_id;
  const item = Object.hasOwn(catalog(env), plan) && catalog(env)[plan];
  const price = sub.items?.data?.[0]?.price;
  if (sub.metadata?.shipsite_project_id !== env.SHIPSITE_PROJECT_ID || !item?.price || !item.product ||
      sub.items?.data?.length !== 1 || sub.items.has_more || price?.id !== item.price || reference(price.product) !== item.product) return acknowledged();
  const customer = reference(sub.customer);
  const account = await env.DB.prepare('SELECT account_id FROM payment_customers WHERE customer_id = ?').bind(customer).first();
  if (!account) return acknowledged();
  const id = account.account_id;
  const cancel = sub.cancel_at_period_end || sub.cancel_at ? 1 : 0;
  if (event.type === 'checkout.session.completed') {
    if (object.mode === 'subscription' && object.client_reference_id === id && reference(object.customer) === customer && matches(object.id, `cs_${stripeMode(env)}_`)) {
      await env.DB.prepare('INSERT OR IGNORE INTO payment_checkouts (session_id, account_id, subscription_id) VALUES (?, ?, ?)').bind(object.id, id, subscriptionId).run();
      await recordCheckout(ctx, env.DB, plan, object.id, subscriptionId, event.created);
    }
    return acknowledged();
  }
  if (!invoice) {
    await env.DB.prepare('UPDATE payment_entitlements SET cancel_at_period_end = ? WHERE account_id = ? AND plan = ? AND (subscription_id = ? OR (subscription_id IS NULL AND provider_version >= ?))')
      .bind(cancel || Number(sub.status === 'canceled'), id, plan, subscriptionId, sub.created).run();
    return acknowledged();
  }
  if (reference(invoice.customer) !== customer || invoice.status !== 'paid' || invoice.currency !== 'usd') return acknowledged();
  const line = invoice.lines?.data?.find(line => line.type === 'subscription' && !line.proration && line.price?.id === item.price);
  const paidThrough = line?.period?.end;
  const paidAt = invoice.status_transitions?.paid_at;
  if (!Number.isSafeInteger(paidThrough) || !Number.isSafeInteger(paidAt) || paidThrough <= paidAt) return acknowledged();
  if (!charge && matches(reference(invoice.charge), 'ch_')) charge = await fetchStripe('charges', reference(invoice.charge));
  if (!charge || reference(charge.customer) !== customer || reference(charge.invoice) !== invoice.id || !charge.paid || charge.currency !== 'usd') return acknowledged();
  if (!matches(event.id, 'evt_') || !matches(invoice.id, 'in_')) return fail(400, 'invalid_event');
  const statements = [];
  if (charge.refunded) {
    // Revoke only the refunded billing period, never a newer paid period.
    statements.push(env.DB.prepare(`UPDATE payment_entitlements SET paid_through = 0
      WHERE account_id = ? AND plan = ? AND paid_through = ? AND provider_version = ? AND (subscription_id = ? OR subscription_id IS NULL)`).bind(id, plan, paidThrough, paidAt, subscriptionId));
  } else if (event.type === 'invoice.paid' && ['active', 'past_due', 'canceled'].includes(sub.status)) {
    statements.push(env.DB.prepare(`INSERT INTO payment_entitlements (account_id, plan, paid_through, cancel_at_period_end, provider_version, subscription_id)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET plan = excluded.plan, paid_through = excluded.paid_through,
      cancel_at_period_end = excluded.cancel_at_period_end, provider_version = excluded.provider_version, subscription_id = excluded.subscription_id
      WHERE excluded.provider_version > payment_entitlements.provider_version
         OR (excluded.provider_version = payment_entitlements.provider_version AND payment_entitlements.paid_through > 0 AND (excluded.paid_through > payment_entitlements.paid_through
           OR (excluded.paid_through = payment_entitlements.paid_through AND payment_entitlements.subscription_id IS NULL)))`)
      .bind(id, plan, paidThrough, cancel || Number(sub.status === 'canceled'), paidAt, subscriptionId));
  }
  const purchase = event.type === 'invoice.paid';
  const amount = purchase ? invoice.amount_paid : object.amount_refunded;
  if (Number.isSafeInteger(amount) && amount > 0) {
    const eventId = purchase ? `stripe:purchase:${invoice.id}` : `stripe:refund:${charge.id}`;
    statements.push(env.DB.prepare(`INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, '/api/pay/webhook', ?, ?)
      ON CONFLICT(id) DO ${purchase ? 'NOTHING' : 'UPDATE SET props = excluded.props, occurred_at = excluded.occurred_at WHERE excluded.occurred_at >= shipsite_events.occurred_at'}`)
      .bind(eventId, purchase ? 'purchase' : 'refund', JSON.stringify({ tier: plan, amount_usd: amount / 100,
        ...await invoiceTags(plan, subscriptionId, invoice.billing_reason) }), new Date(event.created * 1000).toISOString()));
  }
  if (statements.length) await env.DB.batch(statements);
  return acknowledged();
}
