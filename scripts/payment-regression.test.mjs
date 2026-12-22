import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { unzipSync } from 'fflate';
import worker from '../worker.mjs';
import { sha } from '../backend/http.mjs';
import { planLimits } from '../backend/export-limits.mjs';

const origin = 'https://gesture.example';
const secret = 'whsec_synthetic_fixture';
const prices = {STRIPE_PRO_PRICE_ID: 'price_fixture', STRIPE_PRO_PRODUCT_ID: 'prod_fixture', STRIPE_ANNUAL_PRICE_ID: 'price_fixture_year', STRIPE_ANNUAL_PRODUCT_ID: 'prod_fixture'};
const env = {SHIPSITE_ENVIRONMENT: 'preview', STRIPE_WEBHOOK_SECRET: secret, PAYMENT_TEST_SECRET_KEY: 'sk_test_fixture', SHIPSITE_PROJECT_ID: 'fixture', EXPORT_RECEIPT_SIGNING_KEY: 'synthetic-only-export-fixture-key-0001', ...prices};
const sessionId = 'cs_test_fixture';
const returnPath = `/api/pay/return?session_id=${sessionId}`;
const account = 'account-a';
const meta = {shipsite_project_id: 'fixture', shipsite_tier_id: 'pro'};
const now = () => Math.floor(Date.now() / 1000);
const event = (type, object, livemode = false) => `  ${JSON.stringify({id: 'evt_fixture', type, livemode, created: now(), data: {object}})}\n`;
const sign = (body, time = now()) => `t=${time},v1=${createHmac('sha256', secret).update(`${time}.`).update(body).digest('hex')}`;
const send = (bindings, path, init) => worker.fetch(new Request(origin + path, init), bindings);
const webhook = (bindings, body, sig) => send(bindings, '/api/pay/webhook', {method: 'POST', body, headers: sig == null ? {} : {'Stripe-Signature': sig}});

test('unverifiable webhooks are rejected by the Worker without touching billing', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected provider request'));
  const body = event('checkout.session.completed', {metadata: meta, subscription: 'sub_fixture'});
  const full = {...env, get DB() { assert.fail('Unexpected DB access'); }, get PAYMENT_TEST_SECRET_KEY() { assert.fail('Unexpected API key access'); }};
  for (const bindings of [full, {SHIPSITE_ENVIRONMENT: 'preview', STRIPE_WEBHOOK_SECRET: secret}, {SHIPSITE_ENVIRONMENT: 'preview'}, {...env, STRIPE_WEBHOOK_SECRET: undefined, get DB() { assert.fail('Unexpected DB access'); }}]) {
    for (const sig of [undefined, 't=not-a-time,v1=xyz', `t=${now()},v1=xyz`, sign(body, now() - 301), sign(body, now() + 301), sign(body.trim()), `${sign(body)},t=${now()}`]) {
      const response = await webhook(bindings, body, sig);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {error: 'invalid_signature'});
    }
  }
  assert.equal((await webhook({SHIPSITE_ENVIRONMENT: 'preview'}, body, sign(body))).status, 400);
  assert.equal((await webhook({SHIPSITE_ENVIRONMENT: 'preview', STRIPE_WEBHOOK_SECRET: secret}, body, sign(body))).status, 503);
  const live = event('checkout.session.completed', {}, true);
  assert.equal((await webhook(full, live, sign(live))).status, 400);
  assert.equal((await webhook(full, 'not-json', sign('not-json'))).status, 400);
});

function d1(db) {
  return {
    prepare(sql) {
      return {first: async () => db.prepare(sql).get(), bind(...params) {
        return {first: async () => db.prepare(sql).get(...params), run: async () => ({meta: db.prepare(sql).run(...params)})};
      }};
    },
    async batch(statements) {
      db.exec('BEGIN');
      try { for (const statement of statements) await statement.run(); db.exec('COMMIT'); }
      catch (err) { db.exec('ROLLBACK'); throw err; }
    },
  };
}

for (const planName of ['pro', 'pro-annual']) test(planName + ': checkout → invoice → MIDI/ZIP → renewal cancellation → refund', async t => {
  const meta = {shipsite_project_id:'fixture',shipsite_tier_id:planName};
  const priceId = planName === 'pro' ? prices.STRIPE_PRO_PRICE_ID : prices.STRIPE_ANNUAL_PRICE_ID;
  const amount = planName === 'pro' ? 900 : 9000;
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  const DB = d1(db);
  const events = name => db.prepare('SELECT props FROM shipsite_events WHERE name=?').all(name).map(row => JSON.parse(row.props));
  const bindings = {...env, DB, GOOGLE_CLIENT_ID: 'fixture', GOOGLE_CLIENT_SECRET: 'fixture'};
  const cookie = {};
  for (const [id, char] of [[account, 'a'], ['account-b', 'b']]) {
    const token = char.repeat(43);
    db.prepare('INSERT INTO auth_accounts VALUES (?, ?, ?, ?)').run(id, id, `${char}@example.test`, now());
    db.prepare('INSERT INTO auth_sessions VALUES (?, ?, ?, ?)').run(id, await sha(token), id, now() + 60);
    cookie[id] = `__Host-gesture_session=${token}`;
  }
  db.prepare('INSERT INTO payment_customers VALUES (?, ?)').run(account, 'cus_fixture');
  const page = (path, id = account, vars = bindings) => send(vars, path, {headers: {Accept: 'text/html', ...(id && {Cookie: cookie[id]})}});
  const api = (path, id = account) => send(bindings, path, {headers: {Cookie: cookie[id]}});
  const lookup = `/api/pay/plan?session_id=${sessionId}`;
  const paidAt = now();
  const periodEnd = paidAt + 86400;
  let upstreamFailure = false, refunded = false, cancel = false;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    calls++;
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.stripe.com');
    assert.equal(init.headers.Authorization, 'Bearer sk_test_fixture');
    switch (url.pathname) {
      case '/v1/subscriptions':
        assert.equal(url.searchParams.get('customer'), 'cus_fixture');
        return Response.json({data: [], has_more: false});
      case '/v1/checkout/sessions':
        assert.equal(init.body.get('success_url'), `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`);
        assert.equal(init.body.get('client_reference_id'), account);
        assert.equal(init.body.get('line_items[0][price]'), priceId);
        return Response.json({id: sessionId, created: now(), url: 'https://checkout.stripe.com/c/pay/cs_test_fixture'});
      case '/v1/billing_portal/sessions':
        assert.equal(init.body.get('customer'), 'cus_fixture');
        return Response.json({url: 'https://billing.stripe.com/p/session/fixture'});
      case '/v1/subscriptions/sub_fixture':
        return upstreamFailure ? new Response(null, {status: 503}) : Response.json({metadata: meta, customer: 'cus_fixture', status: 'active', cancel_at_period_end: cancel, created: paidAt - 10, items: {data: [{price: {id: priceId, product: prices.STRIPE_PRO_PRODUCT_ID}}]}});
      case '/v1/invoices/in_fixture':
        return Response.json({id: 'in_fixture', subscription: 'sub_fixture', customer: 'cus_fixture', status: 'paid', currency: 'usd', amount_paid: amount, charge: 'ch_fixture', status_transitions: {paid_at: paidAt}, lines: {data: [{type: 'subscription', price: {id: priceId}, period: {end: periodEnd}}]}});
      case '/v1/charges/ch_fixture':
        return Response.json({id: 'ch_fixture', customer: 'cus_fixture', invoice: 'in_fixture', paid: true, refunded, currency: 'usd'});
      default:
        assert.fail(`Unexpected Stripe operation: ${url.pathname}`);
    }
  });
  const checkout = '/api/pay/checkout?plan=' + planName;
  for (const unavailable of [{...bindings, SHIPSITE_ENVIRONMENT: 'production', STRIPE_LIVE_CHECKOUT: 'enabled', PAYMENT_SECRET_KEY: 'sk_live_fixture', STRIPE_WEBHOOK_SECRET: undefined}, {...bindings, PAYMENT_TEST_SECRET_KEY: 'sk_live_fixture'}, {...bindings, STRIPE_PRO_PRICE_ID: undefined}]) {
    for (const plan of ['pro', 'pro-annual']) {
      const path = `/api/pay/checkout?plan=${plan}`;
      const navigation = await page(path, account, unavailable);
      assert.equal(navigation.status, 303);
      const location = navigation.headers.get('Location');
      assert.equal(location, '/api/pay/checkout-unavailable?status=coming-soon');
      const fallback = await page(location, account, unavailable);
      assert.equal(fallback.status, 200);
      assert.match(fallback.headers.get('Content-Type'), /^text\/html/);
      const html = await fallback.text();
      assert.match(html, /Pro checkout is not open yet/);
      assert.match(html, /href="\/pricing\/"/);
      const apiError = await send(unavailable, path, {headers: {Accept: 'application/json', Cookie: cookie[account]}});
      assert.equal(apiError.status, 503);
      assert.deepEqual(await apiError.json(), {error: 'payments_not_connected'});
    }
  }
  assert.equal(calls, 0);
  const preview = {...bindings, STRIPE_WEBHOOK_SECRET: undefined};
  const status = await (await send(preview, '/api/pay/status')).json();
  assert.equal(status.fulfillmentReady, false);
  assert.equal((await page(checkout, null, preview)).status, 302);
  assert.equal(events('checkout_started').length, 0);
  const partial = {...DB,prepare(sql) {
    if (sql.startsWith('INSERT OR IGNORE INTO shipsite_events')) throw Error('analytics unavailable');
    return DB.prepare(sql);
  }};
  assert.equal((await page(checkout, account, {...preview,DB:partial})).status, 303);
  assert.equal(events('checkout_started').length, 0);
  const stripe = await page(checkout, account, preview);
  assert.equal(stripe.status, 303);
  assert.equal(new URL(stripe.headers.get('Location')).host, 'checkout.stripe.com');
  assert.equal((await page(checkout, account, preview)).status, 303);
  assert.equal(events('checkout_started').length, 1);
  assert.equal(events('checkout_started')[0].plan_id, planName);
  const signIn = await page(returnPath, null);
  assert.equal(signIn.status, 302);
  const start = new URL(signIn.headers.get('Location'), origin);
  assert.equal(start.searchParams.get('returnTo'), returnPath);
  assert.equal((await page(start.pathname + start.search, null)).status, 302);
  assert.equal(db.prepare('SELECT return_to FROM auth_google_states').get().return_to, returnPath);
  assert.equal((await send(bindings, lookup)).status, 401);
  const pending = {status: 'pending', plan: null, paid: false};
  assert.deepEqual(await (await api(lookup)).json(), pending);
  const complete = event('checkout.session.completed', {id: sessionId, mode: 'subscription', client_reference_id: account, customer: 'cus_fixture', subscription: 'sub_fixture', metadata: meta});
  upstreamFailure = true;
  assert.equal((await webhook(bindings, complete, sign(complete))).status, 503);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM payment_checkouts').get().n, 0);
  assert.equal(events('checkout_completed').length, 0);
  upstreamFailure = false;
  assert.equal((await webhook(bindings, complete, sign(complete))).status, 200);
  assert.equal((await webhook(bindings, complete, sign(complete))).status, 200);
  assert.equal(events('checkout_completed').length, 1);
  assert.ok(events('checkout_started')[0].order_id);
  assert.equal(events('checkout_started')[0].order_id,events('checkout_completed')[0].order_id);
  assert.equal(events('purchase').length,0);
  assert.deepEqual(await (await api(lookup)).json(), pending);
  const paid = event('invoice.paid', {id: 'in_fixture'});
  for (let i = 0; i < 2; i++) assert.equal((await webhook(bindings, paid, sign(paid))).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM shipsite_events WHERE name = 'purchase'").get().n, 1);
  assert.ok(events('purchase')[0].subscription_key);
  assert.equal(events('purchase')[0].subscription_key,events('checkout_completed')[0].subscription_key);
  assert.equal(events('purchase')[0].amount_usd,amount/100);
  assert.deepEqual(await (await api(lookup)).json(), {status: 'paid', plan: planName, paid: true, limits: planLimits[planName]});
  assert.deepEqual(await (await api(lookup, 'account-b')).json(), pending);
  assert.deepEqual(await (await api('/api/pay/plan?session_id=cs_test_unknown', 'account-b')).json(), pending);
  assert.match(await (await page(returnPath)).text(), /Payment confirmed/);
  assert.match(await (await page(returnPath, 'account-b')).text(), /Payment confirmation pending/);
  const plan = await (await api('/api/pay/plan')).json();
  assert.deepEqual(plan.plans, Object.fromEntries(Object.entries(planLimits).map(([id, limits]) => [id, {limits}])));
  const entitlement = await (await api('/api/pay/entitlement')).json();
  assert.equal(entitlement.plan, planName);
  assert.deepEqual(entitlement.limits, planLimits.pro);
  assert.equal(entitlement.remaining_batches, planLimits.pro.export_batches_per_month);
  assert.equal((await (await api('/api/auth/me')).json()).plan, planName);
  assert.equal((await (await api('/api/auth/me', 'account-b')).json()).plan, 'free');
  const live = {...bindings, SHIPSITE_ENVIRONMENT:'production', PAYMENT_SECRET_KEY:'sk_live_fixture', STRIPE_LIVE_CHECKOUT:'enabled'};
  const statusOf = async env => (await send(env, '/api/pay/status')).json();
  assert.equal((await statusOf(live)).checkoutAvailable, true);
  for (const bad of [{EXPORT_RECEIPT_SIGNING_KEY:undefined},{GOOGLE_CLIENT_ID:undefined},{STRIPE_WEBHOOK_SECRET:undefined},{STRIPE_LIVE_CHECKOUT:undefined}]) {
    assert.equal((await statusOf({...live,...bad})).checkoutAvailable, false);
    assert.equal((await page(checkout, null, {...live,...bad})).status, 303);
  }
  const receipt = async (id, vars=bindings) => send(vars, '/api/export/receipt', {
    method:'POST', headers:{Origin:origin,...(id && {Cookie:cookie[id]})}, body:'{}',
  });
  assert.equal((await receipt(null,live)).status,401);
  assert.equal((await receipt('account-b')).status,402);
  const signed = await (await receipt(account)).json();
  assert.ok(signed.receipt.sig);
  const encoded = Buffer.from(JSON.stringify(signed.receipt)).toString('base64url');
  const clip = {duration_ms:120000, notes:[{pitch:60,velocity:80,start_ms:0,end_ms:500}]};
  const exportWith = (clips, key=crypto.randomUUID(), token=encoded, owner=account) => send(bindings,'/api/export',{
    method:'POST', headers:{Origin:origin,Cookie:cookie[owner],'Content-Type':'application/json',
      'Idempotency-Key':key,'X-Export-Receipt':token}, body:JSON.stringify({clips}),
  });
  const delivery = crypto.randomUUID();
  assert.equal((await exportWith([clip],delivery,encoded,'account-b')).status,403);
  assert.equal((await exportWith([clip],delivery,'invalid')).status,403);
  assert.equal((await exportWith([{...clip,duration_ms:120001}])).status,400);
  assert.equal((await exportWith(Array(6).fill(clip))).status,400);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM export_batches').get().n,0);
  assert.equal(events('first_paid_use').length,0);
  const checkMidi = data => {
    const bytes = Buffer.from(data);
    assert.equal(bytes.toString('ascii',0,4),'MThd');
    assert.equal(bytes.readUInt16BE(12),500);
    assert.equal(bytes.toString('ascii',14,18),'MTrk');
    assert.equal(bytes.readUInt32BE(18),bytes.length-22);
    assert.deepEqual([...bytes.subarray(29,38)], [0,144,60,80,131,116,128,60,0]);
    assert.deepEqual([...bytes.subarray(-3)],[255,47,0]);
  };
  for (const res of await Promise.all([exportWith([clip],delivery),exportWith([clip],delivery)])) {
    assert.equal(res.status,200);
    assert.equal(res.headers.get('X-Remaining-Batches'),'49');
    assert.equal(res.headers.get('Content-Type'),'audio/midi');
    checkMidi(await res.arrayBuffer());
  }
  assert.equal((await exportWith([clip,clip],delivery)).status,409);
  const batch = await exportWith(Array(5).fill(clip));
  assert.equal(batch.headers.get('X-Remaining-Batches'),'48');
  assert.equal(batch.headers.get('Content-Type'),'application/zip');
  const files = unzipSync(new Uint8Array(await batch.arrayBuffer()));
  assert.equal(Object.keys(files).length,5);
  Object.values(files).forEach(checkMidi);
  assert.equal(events('first_paid_use').length,1);
  assert.equal(events('first_paid_use')[0].subscription_key,events('purchase')[0].subscription_key);
  assert.deepEqual(events('export_delivered').map(x=>x.format).sort(),['midi','zip']);
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT props FROM shipsite_events').all()), /cs_test_fixture|sub_fixture|account-a|cus_fixture|example.test/);
  assert.equal((await (await api('/api/pay/entitlement')).json()).remaining_batches,48);
  const priorExport = db.prepare("INSERT INTO export_batches VALUES(?,?,?,strftime('%Y-%m','now'),unixepoch())");
  for (let n = 0; n < 47; n++) priorExport.run(account, crypto.randomUUID(), 'fixture');
  assert.equal((await (await api('/api/pay/entitlement')).json()).remaining_batches,1);
  const lastExport = await exportWith([clip]);
  assert.equal(lastExport.status,200);
  assert.equal(lastExport.headers.get('X-Remaining-Batches'),'0');
  assert.equal((await (await exportWith([clip])).json()).error,'monthly_quota_exhausted');
  assert.equal((await exportWith([clip],delivery)).status,200);
  // Simulate the next month and expire the short request window in the test database.
  db.exec("UPDATE export_batches SET quota_month='2000-01'");
  db.prepare("DELETE FROM site_rate_limits WHERE scope='export-delivery' AND subject=?").run(account);
  assert.equal((await (await api('/api/pay/entitlement')).json()).remaining_batches,50);
  cancel = true;
  const updated = event('customer.subscription.updated',{id:'sub_fixture',metadata:meta});
  assert.equal((await webhook(bindings,updated,sign(updated))).status,200);
  assert.equal((await (await api('/api/pay/entitlement')).json()).cancel_at_period_end,true);
  assert.equal((await receipt(account)).status,200);
  refunded = true;
  const refund = event('charge.refunded',{id:'ch_fixture',amount_refunded:amount});
  assert.equal((await webhook(bindings,refund,sign(refund))).status,200);
  assert.equal((await receipt(account)).status,402);
  assert.equal((await exportWith([clip])).status,402);
  assert.equal((await webhook(bindings,paid,sign(paid))).status,200);
  assert.equal((await (await api('/api/pay/plan')).json()).plan,'free');
  db.exec('DROP TABLE export_batches');
  assert.equal((await statusOf(live)).checkoutAvailable,false);
  assert.equal((await page('/api/auth/google/start?returnTo=%2F%23clip-export',null)).status,302);
  assert.ok(db.prepare("SELECT 1 FROM auth_google_states WHERE return_to='/#clip-export'").get());
  const portal = await page('/api/pay/portal', account, {...bindings, STRIPE_WEBHOOK_SECRET: undefined});
  assert.equal(portal.status, 303);
  assert.equal(new URL(portal.headers.get('Location')).host, 'billing.stripe.com');
  assert.equal((await page('/api/pay/portal', 'account-b')).status, 404);
});
