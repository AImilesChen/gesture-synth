import { getSession } from './auth.mjs';
import { fail, json, redirect, sameOrigin, wantsPage } from './http.mjs';
import { catalog, hostedUrl, stripe, stripeKey, stripeMode, tiers } from './stripe.mjs';

export function paymentStatus(env) {
  const key = stripeKey(env);
  return json({ keysBound: Boolean(key), mode: stripeMode(env), project: env.SHIPSITE_PROJECT_ID,
    products: Object.fromEntries(Object.entries(catalog(env)).filter(([, item]) => item.product).map(([tier, item]) => [tier, item.product])) });
}

export async function openBilling(request, env, url) {
  const page = wantsPage(request);
  const checkout = url.pathname.endsWith('/checkout');
  const error = (status, reason) => page ? redirect(`/pricing/?billing=${reason}`, 303) : fail(status, reason);
  if (request.method === 'POST' && !sameOrigin(request, url)) return fail(403, 'origin_required');
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return error(403, 'origin_required');
  const key = stripeKey(env);
  if (!key || !env.DB || !env.SHIPSITE_PROJECT_ID) return error(503, 'payments_not_connected');
  if (checkout && stripeMode(env) === 'live' && env.STRIPE_LIVE_CHECKOUT !== 'enabled') return error(503, 'sales_not_open');
  const session = await getSession(request, env);
  if (!session) return page ? redirect('/api/auth/google/start?returnTo=%2Fpricing%2F', 303) : fail(401, 'sign_in_required');
  const plan = url.searchParams.get('plan');
  const item = Object.hasOwn(tiers, plan) ? catalog(env)[plan] : null;
  if (checkout && !item) return error(400, 'invalid_plan');
  if (checkout && (!item.price || !item.product)) return error(503, 'payments_not_connected');
  const project = env.SHIPSITE_PROJECT_ID;
  try {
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
      return page ? redirect(href, 303) : json({ url: href });
    }
    const portal = await stripe(key, 'billing_portal/sessions', { customer, return_url: `${url.origin}/pricing/` });
    const href = hostedUrl(portal.url, 'billing.stripe.com');
    return page ? redirect(href, 303) : json({ url: href });
  } catch {
    return error(502, 'billing_unavailable');
  }
}
