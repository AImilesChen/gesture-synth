import { activePro, monthlyUsage, nextReset, planLimits } from './export-limits.mjs';
import { getSession } from './auth.mjs';
import { checkoutReturnPath } from './checkout-return.mjs';
import { stripeMode } from './stripe.mjs';
import { fail, json, redirect, wantsPage } from './http.mjs';
import { checkoutUnavailable, openBilling, paymentStatus } from './stripe-checkout.mjs';
import { handleStripeWebhook } from './stripe-webhook.mjs';

const methods = new Map([
  ['/api/pay/checkout', ['GET', 'POST']], ['/api/pay/portal', ['GET', 'POST']],
  ['/api/pay/return', ['GET']], ['/api/pay/entitlement', ['GET']],
  ['/api/pay/checkout-unavailable', ['GET']],
  ['/api/pay/plan', ['GET']], ['/api/pay/status', ['GET']], ['/api/pay/webhook', ['POST']],
]);

export async function paymentRoute(request, env, url, ctx) {
  const allowed = methods.get(url.pathname);
  if (!allowed) return null;
  if (!allowed.includes(request.method)) {
    return new Response(null, {status: 405, headers: {Allow: allowed.join(', '), 'Cache-Control': 'no-store'}});
  }
  if (url.pathname === '/api/pay/checkout-unavailable') return checkoutUnavailable(url);
  const returning = url.pathname === '/api/pay/return';
  if (returning || (url.pathname === '/api/pay/plan' && url.searchParams.has('session_id'))) {
    const id = url.searchParams.get('session_id');
    const target = checkoutReturnPath(id);
    const page = returning && wantsPage(request);
    if (!target || !id.startsWith(`cs_${stripeMode(env)}_`) || url.searchParams.getAll('session_id').length !== 1) return fail(400, 'invalid_session_id');
    const session = await getSession(request, env);
    if (!session) return page ? redirect(`/api/auth/google/start?${new URLSearchParams({ returnTo: target })}`, 302) : fail(401, 'sign_in_required');
    const entitlement = await env.DB.prepare(`SELECT e.plan FROM payment_checkouts c
      JOIN payment_entitlements e ON e.account_id = c.account_id AND e.subscription_id = c.subscription_id
      WHERE c.session_id = ? AND c.account_id = ? AND ${activePro}`).bind(id, session.id).first();
    const plan = entitlement?.plan ?? null;
    if (!page) return json({status: plan ? 'paid' : 'pending', plan, paid: Boolean(plan), ...(plan && {limits: planLimits[plan]})});
    const message = plan ? 'Your paid plan is active. Return to your recordings in this tab to download MIDI.' : 'We’re waiting for Stripe to confirm your payment. Check again in a moment. You don’t need to pay twice.';
    return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Gesture Synth checkout</title><main><h1>${plan ? 'Payment confirmed' : 'Payment confirmation pending'}</h1><p>${message}</p><p>${plan ? '<a href="/#clip-export">Return to recordings</a> · <a href="/api/pay/portal">Manage or cancel subscription</a>' : `<a href="${target}">Check payment status</a>`} · <a href="/#instrument">Back to the instrument</a></p></main></html>`, {
      headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'},
    });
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
  if (url.pathname === '/api/pay/webhook') return handleStripeWebhook(request, env, ctx);
  return openBilling(request, env, url, ctx);
}
