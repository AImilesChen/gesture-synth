import { getSession } from './auth.mjs';
import { recordCheckout } from './funnel.mjs';
import { fail, json, redirect, sameOrigin, wantsPage } from './http.mjs';
import { catalog, fulfillmentReady, hostedUrl, stripe, stripeKey, stripeMode, StripeError, tiers } from './stripe.mjs';
import { salesError } from './billing-readiness.mjs';

export async function paymentStatus(env) {
  const key = stripeKey(env);
  return json({ keysBound: Boolean(key), fulfillmentReady: fulfillmentReady(env), checkoutAvailable: !(await salesError(env)), mode: stripeMode(env), project: env.SHIPSITE_PROJECT_ID,
    products: Object.fromEntries(Object.entries(catalog(env)).filter(([, item]) => item.product).map(([tier, item]) => [tier, item.product])) });
}

function billingPage(message, status = 200) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Gesture Synth billing</title><main><h1>Gesture Synth billing</h1><p>${message}</p><p><a href="/pricing/">Back to pricing</a> · <a href="/contact/">Contact us</a></p></main></html>`, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function checkoutUnavailable(url) {
  return billingPage(url.searchParams.get('status') === 'coming-soon'
    ? 'Pro checkout is not open yet. You can still play and record for free.'
    : 'We couldn’t open checkout. Return to pricing to try again, or contact us for help.');
}

export async function openBilling(request, env, url, ctx) {
  const page = wantsPage(request) || request.headers.get('Sec-Fetch-Mode') === 'navigate';
  const checkout = url.pathname.endsWith('/checkout');
  const error = (status, reason, upstreamStatus) => {
    if (!page || status === 400) return json({ error: reason, ...(upstreamStatus && { upstream_status: upstreamStatus }) }, status);
    if (checkout) {
      const notOpen = reason === 'sales_not_open' || reason === 'payments_not_connected';
      return redirect(`/api/pay/checkout-unavailable${notOpen ? '?status=coming-soon' : ''}`, 303);
    }
    return billingPage(reason === 'no_billing_account'
      ? 'No purchases are linked to this account. Sign in with the account you used to subscribe, or contact us for help.'
      : 'Billing is temporarily unavailable. Please try again later.', status);
  };
  if (request.method === 'POST' && !sameOrigin(request, url)) return fail(403, 'origin_required');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site' && !page) return fail(403, 'origin_required');
  const plan = url.searchParams.get('plan');
  const item = Object.hasOwn(tiers, plan) ? catalog(env)[plan] : null;
  if (checkout && (!item || url.searchParams.getAll('plan').length !== 1)) return error(400, 'invalid_plan');
  const signIn = () => {
    const target = checkout ? `/api/pay/checkout?plan=${plan}` : '/api/pay/portal';
    return page ? redirect(`/api/auth/google/start?${new URLSearchParams({ returnTo: target })}`, 302) : fail(401, 'sign_in_required');
  };
  const key = stripeKey(env);
  const project = env.SHIPSITE_PROJECT_ID;
  try {
    const session = await getSession(request, env);
    if (!checkout && !session) return signIn();
    if (checkout) {
      const unavailable = await salesError(env);
      if (unavailable) return error(503, unavailable);
    }
    if (!key || !env.DB || !project) return error(503, 'payments_not_connected');
    if (!session) return signIn();
    let customer = (await env.DB.prepare('SELECT customer_id FROM payment_customers WHERE account_id = ?').bind(session.id).first())?.customer_id;
    if (!customer && checkout) {
      const created = await stripe(key, 'customers', { email: session.email, 'metadata[shipsite_project_id]': project,
        'metadata[account_id]': session.id }, `${project}:customer:${session.id}`);
      await env.DB.prepare('INSERT INTO payment_customers (account_id, customer_id) VALUES (?, ?) ON CONFLICT(account_id) DO NOTHING').bind(session.id, created.id).run();
      customer = (await env.DB.prepare('SELECT customer_id FROM payment_customers WHERE account_id = ?').bind(session.id).first())?.customer_id;
    }
    if (!customer) return error(404, 'no_billing_account');
    if (checkout) {
      const subscriptions = await stripe(key, 'subscriptions?' + new URLSearchParams({ customer, status: 'all', limit: '100' }));
      const open = subscriptions.has_more || subscriptions.data.some(({ status }) => !['canceled', 'incomplete_expired'].includes(status));
      if (open) return page ? redirect('/api/pay/portal', 303) : fail(409, 'manage_existing_subscription');
      const opened = await stripe(key, 'checkout/sessions', {
        mode: 'subscription', customer, 'line_items[0][price]': item.price, 'line_items[0][quantity]': '1',
        client_reference_id: session.id, 'metadata[shipsite_project_id]': project, 'metadata[shipsite_tier_id]': plan,
        'subscription_data[metadata][shipsite_project_id]': project, 'subscription_data[metadata][shipsite_tier_id]': plan,
        success_url: `${url.origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${url.origin}/pricing/`,
      }, `${project}:checkout:${session.id}:${plan}:${Math.floor(Date.now() / 60000)}`);
      const href = hostedUrl(opened.url, 'checkout.stripe.com');
      await recordCheckout(ctx, env.DB, plan, opened.id, null, opened.created);
      return page ? redirect(href, 303) : json({ url: href });
    }
    const portal = await stripe(key, 'billing_portal/sessions', { customer, return_url: `${url.origin}/pricing/` });
    const href = hostedUrl(portal.url, 'billing.stripe.com');
    return page ? redirect(href, 303) : json({ url: href });
  } catch (cause) {
    if (cause instanceof StripeError) return error(502, 'stripe_request_failed', cause.status);
    return error(502, 'billing_unavailable');
  }
}
