import { allowed, networkSubject } from './http.mjs';

const authoritative = new Set(['purchase', 'refund', 'checkout_started', 'checkout_completed',
  'funnel_login', 'first_paid_use', 'export_delivered']);
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');
const response = (error, status, headers = {}) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export async function storeEvent(request, env, url) {
  if (request.method !== 'POST') return response('method_not_allowed', 405, { Allow: 'POST' });
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return response('invalid_origin', 403);
  if (!env.DB) return response('storage_unavailable', 503);
  let event;
  try {
    const reader = request.body?.getReader();
    if (!reader) return response('invalid_event', 400);
    const decoder = new TextDecoder();
    let text = '', bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return response('event_too_large', 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    event = JSON.parse(text + decoder.decode());
  } catch {
    return response('invalid_event', 400);
  }
  const { name, path, props = {} } = event ?? {};
  if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{1,39}$/.test(name) || authoritative.has(name) ||
      typeof path !== 'string' || !/^\/(?!\/)[a-zA-Z0-9_./%-]{0,240}$/.test(path) ||
      !props || typeof props !== 'object' || Array.isArray(props) || Object.keys(props).length > 16 ||
      Object.entries(props).some(([key, value]) => !/^[a-zA-Z][\w-]{0,39}$/.test(key) ||
        !(typeof value === 'boolean' || Number.isFinite(value) || (typeof value === 'string' && /^[\w./:-]{0,120}$/.test(value))))) {
    return response('invalid_event', 400);
  }
  const visit = request.headers.get('x-shipsite-qa-visit');
  const subject = visit && /^[a-zA-Z0-9_.-]{1,100}$/.test(visit) ? `qa:${visit}` : await networkSubject(request, 60);
  if (!await allowed(env.DB, 'site_events', subject, 60, 120)) return response('rate_limited', 429);
  const sid = typeof event.sid === 'string' && /^[0-9a-f]{16}$/.test(event.sid) ? event.sid : null;
  const now = new Date();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO shipsite_events(id,name,path,props,occurred_at,sid) VALUES(?,?,?,?,?,?)')
      .bind(`evt_${id()}`, name, path, JSON.stringify(props), now.toISOString(), sid),
    env.DB.prepare('DELETE FROM shipsite_events WHERE occurred_at < ?').bind(new Date(now.getTime() - 90 * 86400000).toISOString()),
  ]);
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
