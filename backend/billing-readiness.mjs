import { checkoutReady, stripeMode } from './stripe.mjs';

// Use the same configured Stripe catalog as Checkout. The Worker doesn't use
// the old generic payment provider. A receipt never replaces a live D1 grant.
export function exportConfigurationError(env) {
  if (!checkoutReady(env)) return 'payments_not_connected';
  const secret = env.EXPORT_RECEIPT_SIGNING_KEY;
  if (typeof secret !== 'string' || new TextEncoder().encode(secret).length < 32) return 'export_not_connected';
  return null;
}

// Compile the required queries without reading customer records or changing D1.
// Older/incomplete schemas must not admit new purchases.
export async function salesError(env) {
  if (stripeMode(env) === 'live' && env.STRIPE_LIVE_CHECKOUT !== 'enabled') return 'sales_not_open';
  const error = exportConfigurationError(env);
  if (error) return error;
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return 'google_not_connected';
  try {
    await env.DB.prepare(`SELECT
      (SELECT token_hash FROM auth_sessions WHERE 0),
      (SELECT return_to FROM auth_google_states WHERE 0),
      (SELECT hits FROM site_rate_limits WHERE 0),
      (SELECT customer_id FROM payment_customers WHERE 0),
      (SELECT subscription_id FROM payment_checkouts WHERE 0),
      (SELECT subscription_id FROM payment_entitlements WHERE 0),
      (SELECT payload_hash FROM export_batches WHERE 0),
      (SELECT props FROM shipsite_events WHERE 0)`).first();
    return null;
  } catch { return 'delivery_unavailable'; }
}
