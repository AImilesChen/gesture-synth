import { sha } from './http.mjs';
import { activePro } from './export-limits.mjs';

// Never gate checkout, fulfillment or download on optional analytics.
function background(ctx, job) {
  const task = Promise.resolve().then(job).catch(() => console.warn('funnel_write_unavailable'));
  if (!ctx?.waitUntil) return task;
  try { ctx.waitUntil(task); } catch { return task; }
}

const tag = (scope, value) => sha(`gesture-synth:${scope}:${value}`);
const offer = plan => ({provider:'stripe', plan_id:plan, offer_id:plan});
const write = (db, name, key, path, props, time = new Date().toISOString()) =>
  db.prepare('INSERT OR IGNORE INTO shipsite_events (id,name,path,props,occurred_at) VALUES (?,?,?,?,?)')
    .bind(`funnel:${name}:${key}`, name, path, JSON.stringify(props), time).run();

export function recordCheckout(ctx, db, plan, session, subscription, created) {
  return background(ctx, async () => {
    if (!session) return;
    const order_id = await tag('checkout', session);
    const props = {...offer(plan), order_id};
    if (subscription) props.subscription_key = await tag('subscription', subscription);
    await write(db, subscription ? 'checkout_completed' : 'checkout_started', order_id,
      subscription ? '/api/pay/webhook' : '/api/pay/checkout', props,
      Number.isSafeInteger(created) ? new Date(created * 1000).toISOString() : undefined);
  });
}

export async function invoiceTags(plan, subscription, reason) {
  const props = offer(plan);
  if (reason === 'subscription_create' || reason === 'subscription_cycle') props.billing_reason = reason;
  try { props.subscription_key = await tag('subscription', subscription); } catch { /* optional */ }
  return props;
}

export function recordExport(ctx, db, account, batch, format) {
  return background(ctx, async () => {
    const sub = await db.prepare(`SELECT plan, subscription_id FROM payment_entitlements WHERE account_id=? AND ${activePro}`)
      .bind(account).first();
    if (!sub) return;
    const key = sub.subscription_id ? await tag('subscription', sub.subscription_id) : await tag('legacy', account);
    const props = {...offer(sub.plan), format, subscription_key:key};
    // Unique within the existing event retention window, even for concurrent deliveries.
    await write(db, 'first_paid_use', key, '/api/export', props);
    await write(db, 'export_delivered', await tag('batch', key + ':' + batch), '/api/export', props);
  });
}

export function recordLogin(ctx, db, target) {
  const plan = target === '/api/pay/checkout?plan=pro' ? 'pro'
    : target === '/api/pay/checkout?plan=pro-annual' ? 'pro-annual' : null;
  if (!plan && target !== '/#clip-export') return;
  return background(ctx, () => write(db, 'funnel_login', crypto.randomUUID(), '/api/auth/google/callback',
    plan ? {...offer(plan), moment:'checkout'} : {moment:'export'}));
}
