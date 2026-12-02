import { getSession } from './auth.mjs';
import { allowed, base64url, fail, json, nowSeconds, randomToken, sameOrigin, sha } from './http.mjs';
import { encodeClips, normalizeClips } from './midi.mjs';

const utf8 = new TextEncoder();
const keyPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const b64 = /^[A-Za-z0-9_-]+$/;
const maxBytes = 2 * 1024 * 1024;
const retention = 90 * 86400;
const quota = 20;
const currentMonth = "strftime('%Y-%m', 'now')";
const remaining = `(SELECT COUNT(*) FROM export_batches WHERE account_id = ? AND quota_month = ${currentMonth})`;
const active = `EXISTS (SELECT 1 FROM auth_sessions WHERE id = ? AND account_id = ? AND expires_at > unixepoch())`;
const paid = `EXISTS (SELECT 1 FROM payment_entitlements WHERE account_id = ? AND plan IN ('pro', 'pro-annual') AND paid_through > unixepoch())`;
const decode = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const claims = r => utf8.encode(JSON.stringify([r.v, r.sub, r.sid, r.iat, r.exp, r.nonce]));
const signingKey = value => crypto.subtle.importKey('raw', utf8.encode(value), {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify']);

export function paymentsConnected(env) {
  return Boolean(env.DB && env.PAYMENT_PROVIDER && env.PAYMENTS_CONNECTED === 'true');
}

async function snapshot(db, session, id = '') {
  return db.prepare(`SELECT ${active} AS active, ${paid} AS paid,
    ${remaining} AS used, strftime('%Y-%m-01T00:00:00Z','now','start of month','+1 month') AS resets,
    (SELECT payload_hash FROM export_batches WHERE account_id = ? AND idempotency_key = ? AND created_at > unixepoch() - ?) AS previous`)
    .bind(session.sessionId, session.id, session.id, session.id, session.id, id, retention).first();
}

async function validReceipt(value, session, secret) {
  try {
    if (!value || value.length > 2048 || !b64.test(value)) return false;
    const r = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(decode(value)));
    const now = nowSeconds();
    if (!r || Object.keys(r).length !== 7 || r.v !== 1 || r.sub !== session.id || r.sid !== session.sessionId ||
        !Number.isSafeInteger(r.iat) || r.iat > now || r.exp !== r.iat + 300 || r.exp <= now ||
        typeof r.nonce !== 'string' || r.nonce.length !== 43 || !b64.test(r.nonce) ||
        typeof r.sig !== 'string' || r.sig.length !== 43 || !b64.test(r.sig)) return false;
    return await crypto.subtle.verify('HMAC', await signingKey(secret), decode(r.sig), claims(r));
  } catch { return false; }
}

async function readClips(request) {
  if (!/^application\/json\s*(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) return fail(415,'unsupported_media_type');
  if (Number(request.headers.get('Content-Length')) > maxBytes) return fail(413,'payload_too_large');
  if (!request.body) return fail(400,'invalid_clips');
  const reader = request.body.getReader(), decoder = new TextDecoder('utf-8', {fatal:true});
  let text = '', bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) { await reader.cancel().catch(() => {}); return fail(413,'payload_too_large'); }
      text += decoder.decode(chunk.value, {stream:true});
    }
    return normalizeClips(JSON.parse(text + decoder.decode())) ?? fail(400,'invalid_clips');
  } catch { await reader.cancel().catch(() => {}); return fail(400,'invalid_clips'); }
  finally { reader.releaseLock(); }
}

export async function exportRoute(request, env, url) {
  if (!['/api/export','/api/export/receipt'].includes(url.pathname)) return null;
  if (request.method !== 'POST') return new Response(null,{status:405,headers:{Allow:'POST','Cache-Control':'no-store'}});
  // Credential-less contract samples omit Origin. A configured endpoint never accepts such a request.
  const origin = request.headers.get('Origin');
  if (origin !== null && !sameOrigin(request,url)) return fail(403,'origin_not_allowed');
  const secret = env.EXPORT_RECEIPT_SIGNING_KEY;
  if (typeof secret !== 'string' || utf8.encode(secret).length < 32) return fail(503,'export_not_connected');
  if (!paymentsConnected(env)) return fail(503,'payments_not_connected');
  if (!sameOrigin(request,url)) return fail(403,'origin_not_allowed');
  const receipt = url.pathname.endsWith('/receipt');
  try {
    const session = await getSession(request, env);
    if (!session) return fail(401,'sign_in_required');
    if (receipt) {
      if (!await allowed(env.DB, 'export-receipt', session.id, 60, 15)) return fail(429,'rate_limited');
      const state = await snapshot(env.DB, session);
      if (!state.active) return fail(401,'sign_in_required');
      if (!state.paid) return fail(402,'pro_required');
      const r = {v:1, sub:session.id, sid:session.sessionId, iat:nowSeconds(), exp:0, nonce:randomToken()};
      r.exp = r.iat + 300;
      const sig = base64url(new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(secret), claims(r))));
      return json({receipt:{...r,sig},expires_at:new Date(r.exp * 1000).toISOString()});
    }
    const id = request.headers.get('Idempotency-Key')?.toLowerCase() ?? '';
    if (!keyPattern.test(id)) return fail(400,'invalid_key');
    if (!await allowed(env.DB, 'export-delivery', session.id, 60, 10)) return fail(429,'rate_limited');
    if (!await validReceipt(request.headers.get('X-Export-Receipt'),session,secret)) return fail(403,'invalid_receipt');
    const before = await snapshot(env.DB, session, id);
    if (!before.active) return fail(401,'sign_in_required');
    if (!before.paid) return fail(402,'pro_required');
    const clips = await readClips(request);
    if (clips instanceof Response) return clips;
    const digest = await sha(JSON.stringify(clips));
    if (before.previous && before.previous !== digest) return fail(409,'idempotency_conflict');
    if (!before.previous && before.used >= quota) return fail(429,'monthly_quota_exhausted');
    let bytes;
    try { bytes = encodeClips(clips); } catch { return fail(500,'encoding_failed'); }

    const db = env.DB;
    // Cleanup does not change this month's quota. A bounded delete also keeps older keys from accumulating.
    await db.prepare(`DELETE FROM export_batches WHERE rowid IN (SELECT rowid FROM export_batches WHERE created_at <= unixepoch() - ? LIMIT 30) OR (account_id = ? AND idempotency_key = ? AND created_at <= unixepoch() - ?)`)
      .bind(retention, session.id, id, retention).run();
    const inserted = await db.prepare(`INSERT INTO export_batches (account_id,idempotency_key,payload_hash,quota_month,created_at)
      SELECT ?,?,?,${currentMonth},unixepoch() WHERE ${active} AND ${paid} AND ${remaining} < ?
      ON CONFLICT(account_id,idempotency_key) DO NOTHING RETURNING
      (SELECT COUNT(*) FROM export_batches WHERE account_id = ? AND quota_month = ${currentMonth}) AS used,
      strftime('%Y-%m-01T00:00:00Z','now','start of month','+1 month') AS resets`)
      .bind(session.id,id,digest,session.sessionId,session.id,session.id,session.id,quota,session.id).first();
    const current = inserted ?? await snapshot(db, session, id);
    if (!inserted) {
      if (!current.active) return fail(401,'sign_in_required');
      if (!current.paid) return fail(402,'pro_required');
      if (current.previous && current.previous !== digest) return fail(409,'idempotency_conflict');
      if (!current.previous) return current.used >= quota ? fail(429,'monthly_quota_exhausted') : fail(503,'delivery_unavailable');
    }
    const zip = clips.length > 1;
    return new Response(bytes,{headers:{'Content-Type':zip ? 'application/zip':'audio/midi',
      'Content-Disposition':`attachment; filename="gesture-synth.${zip ? 'zip':'mid'}"`, 'Cache-Control':'no-store',
      'X-Remaining-Batches':String(Math.max(0,quota-current.used)), 'X-Resets-At':current.resets}});
  } catch { return fail(503,'delivery_unavailable'); }
}
