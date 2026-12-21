import { checkoutReturnPath } from './checkout-return.mjs';
import { activePro } from './export-limits.mjs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { allowed, fail, json, networkSubject, nowSeconds, randomToken, redirect, sameOrigin, sha, wantsPage } from './http.mjs';

const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const SESSION = '__Host-gesture_session';
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const ready = env => Boolean(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const cookie = (name, value, lifetime) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${lifetime}`;
function readToken(request, name) {
  const parts = (request.headers.get('Cookie') || '').split(';').map(part => part.trim()).filter(part => part.startsWith(`${name}=`));
  const token = parts.length === 1 ? parts[0].slice(name.length + 1) : '';
  return TOKEN.test(token) ? token : null;
}
export async function getSession(request, env) {
  const token = readToken(request, SESSION);
  if (!token || !env.DB) return null;
  return env.DB.prepare(`SELECT s.id AS sessionId, a.id AS id, a.email FROM auth_sessions s
    JOIN auth_accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ?`)
    .bind(await sha(token), nowSeconds()).first();
}
const billingReturn = value => ['/', '/pricing/', '/terms/', '/#clip-export', '/api/pay/portal', '/api/pay/checkout?plan=pro', '/api/pay/checkout?plan=pro-annual'].includes(value) ? value
  : typeof value === 'string' && value === checkoutReturnPath(value.slice('/api/pay/return?session_id='.length)) ? value : null;
const callbackUrl = url => new URL('/api/auth/google/callback', url.origin).href;
const throttle = async (request, env, scope, cap) => allowed(env.DB, scope, await networkSubject(request, 600), 600, cap);
const notConnected = request => wantsPage(request) ? redirect('/?sign_in=google_auth_not_configured', 302) : fail(409, 'google_auth_not_configured');

async function start(request, env, url) {
  if (!ready(env)) return notConnected(request);
  if (!await throttle(request, env, 'google-start', 20)) return fail(429, 'rate_limited');
  const state = randomToken(), binder = randomToken(), nonce = randomToken(), verifier = randomToken();
  const now = nowSeconds();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_google_states WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO auth_google_states (state_hash, browser_hash, pkce_verifier, nonce, expires_at, return_to) VALUES(?,?,?,?,?,?)').bind(await sha(state), await sha(binder), verifier, nonce, now + 600, billingReturn(url.searchParams.get('returnTo'))),
  ]);
  const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  google.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: callbackUrl(url), response_type: 'code', scope: 'openid email profile', state, nonce, code_challenge: await sha(verifier), code_challenge_method: 'S256' }).toString();
  return redirect(google.href, 302, [cookie(`__Host-gesture_oauth_${state}`, binder, 600)]);
}

async function callback(request, env, url) {
  if (!ready(env)) return wantsPage(request) ? notConnected(request) : fail(503, 'google_not_connected');
  if (!await throttle(request, env, 'google-callback', 30)) return fail(429, 'rate_limited');
  const q = url.searchParams;
  const state = q.get('state') || '';
  const code = q.get('code');
  const error = q.get('error');
  const reject = (status = 400, reason = 'invalid_oauth_response', cookies = []) => wantsPage(request)
    ? redirect(`/?sign_in=${reason}`, 303, cookies) : fail(status, reason);
  if (new Set(q.keys()).size !== [...q.keys()].length || !TOKEN.test(state) || Boolean(code) === Boolean(error) || (code?.length ?? 0) > 4096) return reject();
  const name = `__Host-gesture_oauth_${state}`;
  const binder = readToken(request, name);
  if (!binder) return reject();
  const clear = cookie(name, '', 0);
  const tx = await env.DB.prepare(`DELETE FROM auth_google_states WHERE state_hash = ? AND browser_hash = ? AND expires_at > ?
    RETURNING pkce_verifier, nonce, return_to`).bind(await sha(state), await sha(binder), nowSeconds()).first();
  if (!tx || error) return reject(400, 'invalid_oauth_response', [clear]);
  let claims;
  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callbackUrl(url), code_verifier: tx.pkce_verifier, grant_type: 'authorization_code' }),
    });
    if (response.status === 400) return reject(400, 'invalid_oauth_response', [clear]);
    if (!response.ok) return reject(502, 'google_unavailable', [clear]);
    const { id_token: token } = await response.json();
    if (typeof token !== 'string') return reject(400, 'invalid_oauth_response', [clear]);
    try {
      ({ payload: claims } = await jwtVerify(token, keys, { algorithms: ['RS256'], issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: env.GOOGLE_CLIENT_ID, requiredClaims: ['exp', 'iat', 'sub', 'nonce'], maxTokenAge: '10 minutes' }));
    } catch (err) {
      if (err instanceof TypeError || err?.code === 'ERR_JWKS_TIMEOUT') return reject(502, 'google_unavailable', [clear]);
      return reject(400, 'invalid_oauth_response', [clear]);
    }
    if (claims.nonce !== tx.nonce || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255 ||
        ((Array.isArray(claims.aud) || claims.azp !== undefined) && claims.azp !== env.GOOGLE_CLIENT_ID)) return reject(400, 'invalid_oauth_response', [clear]);
  } catch {
    return reject(502, 'google_unavailable', [clear]);
  }
  const now = nowSeconds();
  const email = claims.email_verified === true && typeof claims.email === 'string' ? claims.email : null;
  const token = randomToken();
  const old = readToken(request, SESSION);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO auth_accounts VALUES(?,?,?,?) ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email')
      .bind(crypto.randomUUID(), claims.sub, email, now),
    env.DB.prepare('DELETE FROM auth_sessions WHERE expires_at <= ? OR token_hash = ?').bind(now, old ? await sha(old) : ''),
    env.DB.prepare('INSERT INTO auth_sessions SELECT ?,?,id,? FROM auth_accounts WHERE google_sub = ?')
      .bind(crypto.randomUUID(), await sha(token), now + SESSION_SECONDS, claims.sub),
  ]);
  return redirect(billingReturn(tx.return_to) ?? '/', 303, [clear, cookie(SESSION, token, SESSION_SECONDS)]);
}

export async function auth(request, env, url) {
  if (!url.pathname.startsWith('/api/auth/')) return null;
  const path = url.pathname.slice('/api/auth/'.length);
  const method = path === 'logout' ? 'POST' : 'GET';
  if (!['config', 'google/start', 'google/callback', 'me', 'logout'].includes(path)) return fail(404, 'not_found');
  if (request.method !== method) return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers: { Allow: method, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  try {
    switch (path) {
      case 'config': return json({ sign_in_ready: ready(env) });
      case 'google/start': return await start(request, env, url);
      case 'google/callback': return await callback(request, env, url);
      case 'me': {
        const session = await getSession(request, env);
        if (!session) return json({authenticated: false, account: null});
        const entitlement = await env.DB.prepare(`SELECT plan FROM payment_entitlements WHERE account_id = ? AND ${activePro}`).bind(session.id).first();
        return json({ authenticated: true, account: { id: session.id, email: session.email },
          plan: entitlement?.plan ?? 'free', subscription: Boolean(entitlement) });
      }
      case 'logout': {
        if (!sameOrigin(request, url)) return fail(403, 'origin_not_allowed');
        if (env.DB && !await throttle(request, env, 'google-logout', 30)) return fail(429, 'rate_limited');
        const token = readToken(request, SESSION);
        if (env.DB && token) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(await sha(token)).run();
        const response = json({ signed_out: true });
        response.headers.append('Set-Cookie', cookie(SESSION, '', 0));
        return response;
      }
    }
  } catch {
    return wantsPage(request) && path.startsWith('google/') ? redirect('/?sign_in=google_unavailable', 303) : fail(503, 'auth_unavailable');
  }
}
