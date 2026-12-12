import { fail, json } from './http.mjs';
import { catalog, stripe, stripeKey, stripeMode } from './stripe.mjs';

const id = value => typeof value === 'string' ? value : value?.id;
const subscriptionEvents = new Set(['customer.subscription.updated', 'customer.subscription.deleted']);
const invoiceEvents = new Set(['invoice.paid', 'invoice.payment_failed']);
export const webhookEvents = ['checkout.session.completed', 'checkout.session.expired', ...subscriptionEvents, ...invoiceEvents, 'charge.refunded'];

export async function syncStripeEvent(event, env) {
  if (!event || !/^evt_[\w]+$/.test(event.id ?? '') || !Number.isSafeInteger(event.created) || event.livemode !== (stripeMode(env) === 'live')) return fail(400, 'invalid_event');
  if (!webhookEvents.includes(event.type)) return json({ received: true });
  const key = stripeKey(env), db = env.DB;
  if (!key || !db || !env.SHIPSITE_PROJECT_ID) return fail(503, 'payments_not_connected');
  try {
    if (await db.prepare('SELECT id FROM stripe_events WHERE id = ?').bind(event.id).first()) return json({ received: true });
    const object = event.data?.object;
    if (!object) return fail(400, 'invalid_event');
    const account = await db.prepare('SELECT account_id FROM payment_customers WHERE customer_id = ?').bind(id(object.customer) ?? '').first();
    if (!account) return json({ received: true });

    const refund = event.type === 'charge.refunded';
    const checkout = event.type === 'checkout.session.completed';
    const expired = event.type === 'checkout.session.expired';
    const refundInvoice = refund && id(object.invoice);
    const invoice = refundInvoice ? await stripe(key, `invoices/${encodeURIComponent(refundInvoice)}`) : null;
    const subId = subscriptionEvents.has(event.type) ? object.id : id((refund ? invoice : object)?.subscription);
    // Non-subscription charges on the shared Stripe account are not ours.
    if (!subId && !expired) {
      if (refund) console.warn('Stripe refund could not be matched to a subscription for a site customer');
      return json({ received: true });
    }
    const sub = subId ? await stripe(key, `subscriptions/${encodeURIComponent(subId)}?expand[]=latest_invoice`) : null;
    const project = env.SHIPSITE_PROJECT_ID;
    if ((sub && (id(sub.customer) !== id(object.customer) || sub.metadata?.shipsite_project_id !== project)) ||
        ((checkout || expired) && (object.metadata?.shipsite_project_id !== project || object.client_reference_id !== account.account_id))) return json({ received: true });
    const [line] = sub?.items?.data ?? [];
    const plan = Object.entries(catalog(env)).find(([, item]) => item.price && item.price === id(line?.price) && item.product === id(line?.price?.product))?.[0];
    const latest = sub?.latest_invoice;
    const paid = plan && ['active', 'past_due', 'canceled'].includes(sub.status) && latest?.status === 'paid';
    const period = latest?.lines?.data?.find(row => !row.proration && id(row.price) === id(line?.price))?.period?.end;
    const end = paid && Number.isSafeInteger(period) ? Math.min(period, sub.current_period_end ?? period) : 0;
    const statements = [];
    if (refundInvoice) statements.push(db.prepare('INSERT OR IGNORE INTO stripe_refunded_invoices (id) VALUES (?)').bind(refundInvoice));
    if (checkout) statements.push(db.prepare('INSERT OR IGNORE INTO payment_checkouts (session_id, account_id, subscription_id) VALUES (?, ?, ?)').bind(object.id, account.account_id, subId));
    if (sub && plan) {
      // Delayed events for a previous subscription must not undo a replacement.
      // Keep the last paid period if a renewal is pending/failed; never extend it until paid.
      const preserve = !paid && ['active', 'past_due'].includes(sub.status);
      statements.push(db.prepare(`INSERT INTO payment_entitlements (account_id, plan, paid_through, cancel_at_period_end, provider_version, subscription_id)
        VALUES (?, ?, CASE WHEN EXISTS (SELECT 1 FROM stripe_refunded_invoices WHERE id = ?) THEN 0 ELSE ? END, ?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET plan = excluded.plan,
        paid_through = CASE WHEN ? AND payment_entitlements.subscription_id = excluded.subscription_id AND NOT EXISTS (SELECT 1 FROM stripe_refunded_invoices WHERE id = ?) THEN payment_entitlements.paid_through ELSE excluded.paid_through END,
        cancel_at_period_end = excluded.cancel_at_period_end, provider_version = excluded.provider_version, subscription_id = excluded.subscription_id
        WHERE (payment_entitlements.subscription_id = excluded.subscription_id AND
          (excluded.provider_version >= payment_entitlements.provider_version OR EXISTS (SELECT 1 FROM stripe_refunded_invoices WHERE id = ?)))
          OR (excluded.paid_through > unixepoch() AND excluded.provider_version >= payment_entitlements.provider_version)`).bind(
        account.account_id, plan, id(latest) ?? '', end, Number(Boolean(sub.cancel_at_period_end || sub.status === 'canceled')), event.created, subId, Number(preserve), id(latest) ?? '', id(latest) ?? ''));
    }
    const revenue = event.type === 'invoice.paid' ? 'purchase' : refund ? 'refund' : null;
    const tier = refund ? Object.entries(catalog(env)).find(([, item]) => invoice?.lines?.data?.some(row => id(row.price) === item.price))?.[0] : plan;
    const amount = refund ? object.amount_refunded : object.amount_paid;
    const name = revenue ?? (checkout ? 'checkout_completed' : expired ? 'checkout_expired' : null);
    const eventPlan = revenue ? tier : object.metadata?.shipsite_tier_id;
    if (name && Object.hasOwn(catalog(env), eventPlan) && (!revenue || (Number.isSafeInteger(amount) && object.currency === 'usd'))) {
      const props = {plan: eventPlan, ...(revenue && {amount_usd: amount / 100})};
      statements.push(db.prepare('INSERT OR IGNORE INTO shipsite_events (id,name,path,props,occurred_at,sid) VALUES (?,?,?,?,?,NULL)')
        .bind(event.id, name, '/pricing/', JSON.stringify(props), new Date(event.created * 1000).toISOString()));
    }
    statements.push(db.prepare('INSERT OR IGNORE INTO stripe_events (id) VALUES (?)').bind(event.id));
    await db.batch(statements);
    return json({ received: true });
  } catch {
    return fail(503, 'payment_sync_unavailable');
  }
}
