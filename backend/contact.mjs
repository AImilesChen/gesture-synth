const MAX_BODY = 24 * 1024;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u;
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

async function readBody(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) return null;
  if (!request.body) throw new Error('missing_body');
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_BODY);
  let length = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    if (length + value.length > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, length);
    length += value.length;
  }
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes.subarray(0,length)));
}

export async function storeContact(request, env, url) {
  const reply = (body, status = 200) => Response.json(body, {status, headers:{'Cache-Control':'no-store'}});
  const fail = (error, status) => reply({error}, status);
  if (request.headers.get('Origin') !== url.origin) return fail('origin_not_allowed', 403);
  const key = request.headers.get('Idempotency-Key')?.toLowerCase();
  if (!key || !UUID.test(key)) return fail('invalid_message_or_key', 400);
  let body;
  try { body = await readBody(request); }
  catch { return fail('invalid_message_or_key', 400); }
  if (body === null) return fail('payload_too_large', 413);
  if (!body || typeof body.email !== 'string' || typeof body.message !== 'string' || (body.name !== undefined && typeof body.name !== 'string')) return fail('invalid_message_or_key', 400);
  const name = body.name?.trim() ?? '';
  const email = body.email.trim();
  const message = body.message.trim();
  if (name.length > 100 || email.length > 254 || !EMAIL.test(email) || !message || message.length > 4000) return fail('invalid_message_or_key', 400);
  const payload = JSON.stringify({name,email,message});
  const now = new Date();
  const day = now.toISOString().slice(0,10);
  const tenMinutesAgo = new Date(now.getTime() - 600_000).toISOString();
  try {
    const source = request.headers.get('CF-Connecting-IP') || 'unknown';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${day}:${source}`));
    const bucket = hex(new Uint8Array(digest));
    const id = `msg_${hex(crypto.getRandomValues(new Uint8Array(8)))}`;
    // Do the rate check and insert in one statement so concurrent submissions cannot overrun the cap.
    const [, existing] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO shipsite_contact_messages(id,path,payload,created_at,submission_key,source_bucket)
        SELECT ?, '/contact/', ?, ?, ?, ?
        WHERE (SELECT count(*) FROM shipsite_contact_messages WHERE source_bucket = ? AND created_at > ?) < 3
          AND (SELECT count(*) FROM shipsite_contact_messages WHERE source_bucket = ?) < 10
        ON CONFLICT(submission_key) DO NOTHING`).bind(id,payload,now.toISOString(),key,bucket,bucket,tenMinutesAgo,bucket),
      env.DB.prepare('SELECT id,created_at,payload FROM shipsite_contact_messages WHERE submission_key = ?').bind(key),
    ]);
    if (!existing.results[0]) return fail('rate_limited', 429);
    if (existing.results[0].payload !== payload) return fail('idempotency_conflict', 409);
    return reply({accepted:true, reference:existing.results[0].id, receivedAt:existing.results[0].created_at});
  } catch (error) {
    console.error('contact_storage_failed', error instanceof Error ? error.name : 'unknown');
    return fail('contact_unavailable', 503);
  }
}
