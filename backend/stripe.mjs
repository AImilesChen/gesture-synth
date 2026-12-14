import { fail, nowSeconds } from './http.mjs';

export const tiers = Object.freeze({ pro: { amount: 900, interval: 'month' }, 'pro-annual': { amount: 9000, interval: 'year' } });
export const stripeMode = env => env.SHIPSITE_ENVIRONMENT === 'preview' ? 'test' : 'live';
export function stripeKey(env) {
  const mode = stripeMode(env);
  const key = mode === 'test' ? env.PAYMENT_TEST_SECRET_KEY : env.PAYMENT_SECRET_KEY;
  return typeof key === 'string' && new RegExp(`^(sk|rk)_${mode}_`).test(key) ? key : null;
}
// Each Worker gets only its own endpoint secret under this binding name.
export const stripeSigningSecret = env => typeof env.STRIPE_WEBHOOK_SECRET === 'string' && env.STRIPE_WEBHOOK_SECRET.startsWith('whsec_') ? env.STRIPE_WEBHOOK_SECRET : null;
const billingConfigured = env => Boolean(stripeKey(env) && env.DB && env.SHIPSITE_PROJECT_ID &&
  Object.values(catalog(env)).every(({ price, product }) => price?.startsWith('price_') && product?.startsWith('prod_')));
export const fulfillmentReady = env => billingConfigured(env) && Boolean(stripeSigningSecret(env));
// Preview opens Stripe test sessions without a public webhook. That never enables fulfillment.
export const checkoutReady = env => stripeMode(env) === 'test' ? billingConfigured(env) : fulfillmentReady(env);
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
  const parts = (request.headers.get('Stripe-Signature') || '').split(',').map(part => part.trim());
  const timestamps = parts.filter(part => part.startsWith('t='));
  const timestamp = timestamps[0]?.slice(2);
  const candidates = parts.filter(part => part.startsWith('v1=')).map(part => part.slice(3));
  const secret = stripeSigningSecret(env);
  if (!secret || timestamps.length !== 1 || !/^\d+$/.test(timestamp) || !Number.isSafeInteger(Number(timestamp)) ||
      Math.abs(nowSeconds() - Number(timestamp)) > 300 || !candidates.length ||
      candidates.some(signature => !/^[a-f0-9]{64}$/.test(signature))) return fail(400, 'invalid_signature');
  let raw;
  try { raw = new Uint8Array(await request.arrayBuffer()); } catch { return fail(400, 'invalid_signature'); }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const prefix = encoder.encode(`${timestamp}.`);
  const message = new Uint8Array(prefix.length + raw.length);
  message.set(prefix);
  message.set(raw, prefix.length);
  for (const signature of candidates) {
    if (!await crypto.subtle.verify('HMAC', key, Uint8Array.from(signature.match(/../g), hex => parseInt(hex, 16)), message)) continue;
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { return fail(400, 'invalid_event'); }
  }
  return fail(400, 'invalid_signature');
}
