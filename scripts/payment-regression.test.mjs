import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker.mjs';
import { sha } from '../backend/http.mjs';
import { planLimits } from '../backend/export-limits.mjs';

const origin = 'https://gesture.example';
const secret = 'whsec_synthetic_fixture';
const prices = {STRIPE_PRO_PRICE_ID: 'price_fixture', STRIPE_PRO_PRODUCT_ID: 'prod_fixture', STRIPE_ANNUAL_PRICE_ID: 'price_fixture_year', STRIPE_ANNUAL_PRODUCT_ID: 'prod_fixture'};
const env = {SHIPSITE_ENVIRONMENT: 'preview', STRIPE_WEBHOOK_SECRET: secret, PAYMENT_TEST_SECRET_KEY: 'sk_test_fixture', SHIPSITE_PROJECT_ID: 'fixture', ...prices};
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
      return {bind(...params) {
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

test('checkout, verified fulfillment, return, quotas and portal use the same account', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  const DB = d1(db);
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
  let upstreamFailure = false;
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
        assert.equal(init.body.get('line_items[0][price]'), prices.STRIPE_PRO_PRICE_ID);
        return Response.json({url: 'https://checkout.stripe.com/c/pay/cs_test_fixture'});
      case '/v1/billing_portal/sessions':
        assert.equal(init.body.get('customer'), 'cus_fixture');
        return Response.json({url: 'https://billing.stripe.com/p/session/fixture'});
      case '/v1/subscriptions/sub_fixture':
        return upstreamFailure ? new Response(null, {status: 503}) : Response.json({metadata: meta, customer: 'cus_fixture', status: 'active', created: paidAt - 10, items: {data: [{price: {id: prices.STRIPE_PRO_PRICE_ID, product: prices.STRIPE_PRO_PRODUCT_ID}}]}});
      case '/v1/invoices/in_fixture':
        return Response.json({id: 'in_fixture', subscription: 'sub_fixture', customer: 'cus_fixture', status: 'paid', currency: 'usd', amount_paid: 900, charge: 'ch_fixture', status_transitions: {paid_at: paidAt}, lines: {data: [{type: 'subscription', price: {id: prices.STRIPE_PRO_PRICE_ID}, period: {end: periodEnd}}]}});
      case '/v1/charges/ch_fixture':
        return Response.json({id: 'ch_fixture', customer: 'cus_fixture', invoice: 'in_fixture', paid: true, currency: 'usd'});
      default:
        assert.fail(`Unexpected Stripe operation: ${url.pathname}`);
    }
  });
  const checkout = '/api/pay/checkout?plan=pro';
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
  const stripe = await page(checkout, account, preview);
  assert.equal(stripe.status, 303);
  assert.equal(new URL(stripe.headers.get('Location')).host, 'checkout.stripe.com');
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
  upstreamFailure = false;
  assert.equal((await webhook(bindings, complete, sign(complete))).status, 200);
  assert.deepEqual(await (await api(lookup)).json(), pending);
  const paid = event('invoice.paid', {id: 'in_fixture'});
  for (let i = 0; i < 2; i++) assert.equal((await webhook(bindings, paid, sign(paid))).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM shipsite_events WHERE name = 'purchase'").get().n, 1);
  assert.deepEqual(await (await api(lookup)).json(), {status: 'paid', plan: 'pro', paid: true, limits: planLimits.pro});
  assert.deepEqual(await (await api(lookup, 'account-b')).json(), pending);
  assert.deepEqual(await (await api('/api/pay/plan?session_id=cs_test_unknown', 'account-b')).json(), pending);
  assert.match(await (await page(returnPath)).text(), /Payment confirmed/);
  assert.match(await (await page(returnPath, 'account-b')).text(), /Payment confirmation pending/);
  const plan = await (await api('/api/pay/plan')).json();
  assert.deepEqual(plan.plans, Object.fromEntries(Object.entries(planLimits).map(([id, limits]) => [id, {limits}])));
  const entitlement = await (await api('/api/pay/entitlement')).json();
  assert.equal(entitlement.plan, 'pro');
  assert.deepEqual(entitlement.limits, planLimits.pro);
  assert.equal(entitlement.remaining_batches, planLimits.pro.export_batches_per_month);
  const portal = await page('/api/pay/portal', account, {...bindings, STRIPE_WEBHOOK_SECRET: undefined});
  assert.equal(portal.status, 303);
  assert.equal(new URL(portal.headers.get('Location')).host, 'billing.stripe.com');
  assert.equal((await page('/api/pay/portal', 'account-b')).status, 404);
});
