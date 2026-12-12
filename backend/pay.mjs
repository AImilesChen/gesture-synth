import { activePro, monthlyUsage, nextReset, planLimits } from './export-limits.mjs';
import { getSession } from './auth.mjs';
import { fail, json, redirect } from './http.mjs';
import { openBilling, paymentStatus } from './stripe-checkout.mjs';
import { stripeEvent } from './stripe.mjs';
import { syncStripeEvent } from './stripe-entitlements.mjs';

const methods = new Map([
  ['/api/pay/checkout', ['GET', 'POST']], ['/api/pay/portal', ['GET', 'POST']],
  ['/api/pay/return', ['GET']], ['/api/pay/entitlement', ['GET']],
  ['/api/pay/plan', ['GET']], ['/api/pay/status', ['GET']], ['/api/pay/webhook', ['POST']],
]);

export async function paymentRoute(request, env, url) {
  const allowed = methods.get(url.pathname);
  if (!allowed) return null;
  if (!allowed.includes(request.method)) {
    return new Response(null, {status: 405, headers: {Allow: allowed.join(', '), 'Cache-Control': 'no-store'}});
  }
  if (url.pathname === '/api/pay/return') return redirect('/#instrument', 302);
  if (url.pathname === '/api/pay/plan' && url.searchParams.has('session_id')) {
    const session = await getSession(request, env);
    const checkoutId = url.searchParams.get('session_id');
    const paid = session && await env.DB.prepare(`SELECT plan FROM payment_entitlements
      WHERE account_id = ? AND ${activePro} AND subscription_id =
        (SELECT subscription_id FROM payment_checkouts WHERE session_id = ? AND account_id = ?)` )
      .bind(session.id, checkoutId, session.id).first();
    return json({status: paid ? 'paid' : 'pending', plan: paid?.plan ?? null, paid: Boolean(paid)});
  }
  if (url.pathname === '/api/pay/plan' || url.pathname === '/api/pay/entitlement') {
    const session = await getSession(request, env);
    if (!session && url.pathname === '/api/pay/entitlement') return fail(401, 'sign_in_required');
    const entitlement = session && await env.DB.prepare(`SELECT plan, paid_through, cancel_at_period_end,
      ${monthlyUsage} AS used, ${nextReset} AS resets_at
      FROM payment_entitlements WHERE account_id = ? AND ${activePro}`)
      .bind(session.id, session.id).first();
    const plan = entitlement?.plan ?? 'free';
    const limits = planLimits[plan];
    const used = entitlement?.used ?? 0;
    const allowance = {limits, used: {usage_per_month: used, export_batches_per_month: used}};
    if (url.pathname === '/api/pay/plan') {
      const plans = Object.fromEntries(Object.entries(planLimits).map(([id, limits]) => [id, {limits}]));
      return json({paid: Boolean(entitlement), plan, ...allowance, plans});
    }
    return json({plan, ...allowance,
      paid_through: entitlement ? new Date(entitlement.paid_through * 1000).toISOString() : null,
      cancel_at_period_end: Boolean(entitlement?.cancel_at_period_end),
      remaining_batches: Math.max(0, limits.export_batches_per_month - used),
      resets_at: entitlement?.resets_at ?? null,
    });
  }
  if (url.pathname === '/api/pay/status') return paymentStatus(env);
  if (url.pathname === '/api/pay/webhook') {
    const event = await stripeEvent(request, env);
    if (event instanceof Response) return event;
    return syncStripeEvent(event, env);
  }
  return openBilling(request, env, url);
}
