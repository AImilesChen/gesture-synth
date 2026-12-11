export const nowSeconds = () => Math.floor(Date.now() / 1000);
export const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export const fail = (status, error) => json({ error }, status);
export const sameOrigin = (request, url) => request.headers.get('Origin') === url.origin;
export const wantsPage = request => /\btext\/html\b/i.test(request.headers.get('Accept') || '');
export function redirect(location, status, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status, headers });
}
export function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
export const sha = async value => base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
export async function allowed(db, scope, subject, seconds, cap) {
  const now = nowSeconds();
  const start = now - now % seconds;
  const result = await db.prepare(`INSERT INTO site_rate_limits(scope,subject,window_start,hits,expires_at) VALUES(?,?,?,1,?)
    ON CONFLICT(scope,subject,window_start) DO UPDATE SET hits = hits + 1 WHERE hits < ?`)
    .bind(scope, subject, start, start + seconds, cap).run();
  await db.prepare('DELETE FROM site_rate_limits WHERE rowid IN (SELECT rowid FROM site_rate_limits WHERE expires_at <= ? LIMIT 30)').bind(now).run();
  return result.meta.changes === 1;
}
export const networkSubject = (request, seconds) => sha(`${Math.floor(nowSeconds() / seconds)}:${request.headers.get('CF-Connecting-IP') || 'local'}`);
