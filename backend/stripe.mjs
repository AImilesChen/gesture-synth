import { fail, nowSeconds } from './http.mjs';

export const tiers = Object.freeze({ pro: { amount: 900, interval: 'month' }, 'pro-annual': { amount: 9000, interval: 'year' } });
export const stripeMode = env => env.SHIPSITE_ENVIRONMENT === 'preview' ? 'test' : 'live';
export function stripeKey(env) {
  const mode = stripeMode(env);
  const key = mode === 'test' ? env.PAYMENT_TEST_SECRET_KEY : env.PAYMENT_SECRET_KEY;
  return typeof key === 'string' && new RegExp(`^(sk|rk)_${mode}_`).test(key) ? key : null;
}
export class StripeError extends Error {
  constructor(status) {
    super('Stripe request failed');
    this.status = status;
  }
}
export async function stripe(key, path, form, idempotency) {
  const headers = { Authorization: `Bearer ${key}`, 'Stripe-Version': '2024-06-20' };
  if (idempotency) headers['Idempotency-Key'] = idempotency;
  const response = await fetch(`https://api.stripe.com/v1/${path}`, { headers,
    ...(form && { method: 'POST', body: new URLSearchParams(form) }), signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new StripeError(response.status);
  return response.json();
}
export function catalog(env) {
  return {
    pro: { price: env.STRIPE_PRO_PRICE_ID, product: env.STRIPE_PRO_PRODUCT_ID },
    'pro-annual': { price: env.STRIPE_ANNUAL_PRICE_ID, product: env.STRIPE_ANNUAL_PRODUCT_ID },
  };
}
export function hostedUrl(value, host) {
  const parsed = new URL(value);
  if (parsed.origin !== `https://${host}` || parsed.username || parsed.password) throw new Error('Unexpected provider URL');
  return parsed.href;
}
export async function stripeEvent(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return fail(503, 'webhook_not_configured');
  const parts = (request.headers.get('Stripe-Signature') || '').split(',').map(part => part.trim());
  const timestamp = parts.find(part => /^t=\d+$/.test(part))?.slice(2);
  const candidates = parts.filter(part => /^v1=[a-f0-9]{64}$/.test(part)).map(part => part.slice(3));
  if (!timestamp || !candidates.length || Math.abs(nowSeconds() - Number(timestamp)) > 300) return fail(400, 'invalid_signature');
  const raw = await request.text();
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.STRIPE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const message = encoder.encode(`${timestamp}.${raw}`);
  for (const signature of candidates) {
    if (!await crypto.subtle.verify('HMAC', key, Uint8Array.from(signature.match(/../g), hex => parseInt(hex, 16)), message)) continue;
    try { return JSON.parse(raw); } catch { return fail(400, 'invalid_event'); }
  }
  return fail(400, 'invalid_signature');
}
