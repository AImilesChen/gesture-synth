import { fail, json, nowSeconds } from './http.mjs';
import { catalog, stripe, stripeKey, stripeMode } from './stripe.mjs';

const subscriptionId = value => typeof value === 'string' && /^sub_[a-zA-Z0-9]+$/.test(value);
const checkoutId = value => typeof value === 'string' && /^cs_(?:test|live)_[a-zA-Z0-9]+$/.test(value);
const ref = value => typeof value === 'string' ? value : value?.id;
const timestamp = value => Number.isSafeInteger(value) && value > 0;

export async function applyStripeEvent(event, env) {
  const key = stripeKey(env);
  if (!key || !env.DB || !env.SHIPSITE_PROJECT_ID) return fail(503, 'payments_not_connected');
  if (event?.livemode !== (stripeMode(env) === 'live') || !timestamp(event.created)) return fail(400, 'invalid_event');
  const object = event.data?.object;
  if (!object) return fail(400, 'invalid_event');
  let subscription;
  let session;
  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        if (object.mode !== 'subscription' || object.metadata?.shipsite_project_id !== env.SHIPSITE_PROJECT_ID) break;
        if (object.payment_status !== 'paid' || !checkoutId(object.id)) break;
        subscription = ref(object.subscription);
        session = object;
        break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        if (object.metadata?.shipsite_project_id === env.SHIPSITE_PROJECT_ID) subscription = object.id;
        break;
      case 'invoice.paid':
      case 'invoice.payment_succeeded':
      case 'invoice.payment_failed':
        subscription = ref(object.subscription || object.parent?.subscription_details?.subscription);
        break;
      case 'charge.refunded':
      case 'refund.created':
      case 'refund.updated': {
        const customer = event.type === 'charge.refunded' ? ref(object.customer) : null;
        if (customer && !await env.DB.prepare('SELECT 1 FROM payment_customers WHERE customer_id = ?').bind(customer).first()) break;
        const chargeId = ref(object.charge);
        const charge = event.type === 'charge.refunded' ? object : /^ch_[a-zA-Z0-9]+$/.test(chargeId || '') ? await stripe(key, `charges/${chargeId}`) : null;
        const invoiceId = ref(charge?.invoice);
        if (!/^in_[a-zA-Z0-9]+$/.test(invoiceId || '')) break;
        const invoice = await stripe(key, `invoices/${invoiceId}`);
        subscription = ref(invoice.subscription);
        break;
      }
    }
    if (!subscriptionId(subscription)) return json({ received: true });

    // Read Stripe's current state, not an old event snapshot: deliveries can be retried or arrive out of order.
    const state = await stripe(key, `subscriptions/${subscription}?expand[]=latest_invoice.charge`);
    const plan = state.metadata?.shipsite_tier_id;
    const plans = catalog(env);
    if (state.metadata?.shipsite_project_id !== env.SHIPSITE_PROJECT_ID || !Object.hasOwn(plans, plan)) return json({ received: true });
    const customer = ref(state.customer);
    const account = customer && await env.DB.prepare('SELECT account_id FROM payment_customers WHERE customer_id = ?').bind(customer).first();
    if (!account || (session && (session.client_reference_id !== account.account_id || ref(session.customer) !== customer || session.metadata.shipsite_tier_id !== plan))) return json({ received: true });
    const item = state.items?.data?.[0];
    const offer = plans[plan];
    if (!offer.price || !offer.product || state.items?.data?.length !== 1 || item.quantity !== 1 || ref(item.price) !== offer.price || ref(item.price?.product) !== offer.product) return json({ received: true });

    const current = state.latest_invoice;
    let paidThrough = 0;
    if (['active', 'past_due', 'canceled'].includes(state.status) && current?.charge?.refunded !== true) {
      let paidInvoice = current;
      if (current?.status !== 'paid' && state.status !== 'canceled') {
        // A failed renewal must not extend access beyond the last paid invoice.
        const invoices = await stripe(key, `invoices?${new URLSearchParams({ subscription, status: 'paid', limit: '1', 'expand[]': 'data.charge' })}`);
        paidInvoice = invoices.data?.[0];
      }
      if (paidInvoice?.status === 'paid' && paidInvoice.charge?.refunded !== true) {
        // Invoice-level period_end describes the invoice, not the purchased service period.
        const lineEnd = paidInvoice.lines?.data?.find(line => !line.proration && ref(line.price) === offer.price)?.period?.end;
        if (timestamp(lineEnd)) paidThrough = lineEnd;
      }
      if (state.ended_at && paidThrough) paidThrough = Math.min(paidThrough, state.ended_at);
    }
    const version = event.created;
    const pending = env.DB.prepare(`INSERT INTO payment_entitlements (account_id, plan, paid_through, cancel_at_period_end, provider_version)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET plan=excluded.plan, paid_through=excluded.paid_through,
      cancel_at_period_end=excluded.cancel_at_period_end, provider_version=excluded.provider_version
      WHERE excluded.provider_version >= payment_entitlements.provider_version`)
      .bind(account.account_id, paidThrough > nowSeconds() ? plan : 'free', paidThrough, state.cancel_at_period_end || state.cancel_at ? 1 : 0, version);
    const statements = [pending];
    if (session) statements.push(env.DB.prepare('INSERT INTO payment_checkouts (session_id, account_id, subscription_id) VALUES (?, ?, ?) ON CONFLICT(session_id) DO NOTHING').bind(session.id, account.account_id, subscription));
    await env.DB.batch(statements);
    return json({ received: true });
  } catch {
    return fail(503, 'stripe_sync_failed');
  }
}

export async function checkoutResult(env, account, id) {
  if (!checkoutId(id)) return fail(400, 'invalid_checkout');
  const receipt = await env.DB.prepare('SELECT 1 FROM payment_checkouts WHERE session_id = ? AND account_id = ?').bind(id, account.id).first();
  if (!receipt) return json({ status: 'pending', plan: null, paid: false });
  const entitlement = await env.DB.prepare("SELECT plan FROM payment_entitlements WHERE account_id = ? AND plan IN ('pro', 'pro-annual') AND paid_through > ?").bind(account.id, nowSeconds()).first();
  return json({ status: 'complete', plan: entitlement?.plan ?? null, paid: Boolean(entitlement) });
}
