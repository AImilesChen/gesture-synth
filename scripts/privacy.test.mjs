import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {preference, remember, lifetime, preferenceKey, measurePage} from '../lib/analytics-preference.ts';
import worker from '../worker.mjs';

const require = createRequire(import.meta.url);
const { parse } = require('next/dist/compiled/node-html-parser');
const site = 'https://gesturesynthonline.com';
const page = path => parse(readFileSync('dist'+path+'index.html','utf8'));

test('legal content, contact, canonical paths and privacy settings',()=>{
  for (const {path} of require('../lib/site-config.json').routes) {
    const doc=page(path);
    assert.equal(new URL(doc.querySelector('link[rel=canonical]').getAttribute('href')).pathname, path === '/refund/' ? '/refunds/' : path);
    assert.equal(doc.querySelectorAll('footer .cookie-settings').length,1);
    assert.doesNotMatch(doc.querySelector('main').text,/upload control|no non-essential|unofficial reference/i);
  }
  assert.equal(page('/terms/').querySelectorAll('#instrument,video,#clip-export,a[href="#instrument"]').length,0);
  assert.ok(page('/privacy/').querySelector('a[href="mailto:hello@gesturesynthonline.com"]'));
  assert.ok(page('/refunds/').querySelector('a[href="/contact/#withdraw"]'));
  assert.ok(page('/contact/').querySelector('#withdraw'));
  assert.ok(page('/contact/').querySelector('main a[href="mailto:hello@gesturesynthonline.com"]'));
  assert.ok(page('/contact/').querySelector('#withdraw form'));
  assert.equal(page('/contact/').querySelectorAll('main form').length,1);
  assert.ok(page('/refunds/').querySelector('#request a[href="mailto:hello@gesturesynthonline.com"]'));
  assert.ok(page('/contact/').querySelector('form[method="post"][data-clarity-mask]'));
  assert.equal(page('/refunds/').querySelectorAll('.refund-request').length,0);
  assert.ok(page('/cookies/').querySelector('main .cookie-settings'));
});

test('old refund URL has one permanent destination, retaining query and preview origin',async()=>{
  for(const [origin,env,target] of [['https://www.gesturesynthonline.com','production',site],[site,'production',site],['https://preview.example','preview','https://preview.example']]){
    for(const path of ['/refund','/refund/']){
      const response=await worker.fetch(new Request(origin+path+'?a=1'),{SHIPSITE_ENVIRONMENT:env});
      assert.equal(response.status,301);
      assert.equal(response.headers.get('location'),target+'/refunds/?a=1');
    }
  }
});

test('preferences expire, malformed and unavailable storage fail closed', t=>{
  const values = new Map();
  const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{if(prior) Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage});
  const store = {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  Object.defineProperty(globalThis,'localStorage',{value:store,configurable:true});
  assert.equal(preference(),null);
  assert.equal(remember('allow'),true);
  assert.equal(preference(),'allow');
  assert.equal(preference(Date.now()+lifetime+1),null);
  assert.equal(remember('reject'),true);
  assert.equal(preference(),'reject');
  values.set(preferenceKey,'{');
  assert.equal(preference(),null);
  store.setItem=()=>{throw new Error('disabled')};
  assert.equal(remember('allow'),false);
  for(const path of ['/privacy/','/cookies/','/contact/','/terms/','/refunds/'])assert.equal(measurePage(path),false);
  for(const path of ['/','/pricing/','/how-to-play/','/recording/','/chords/'])assert.ok(measurePage(path));
});

test('aggregate analytics starts once on consent and does not queue pre-consent actions or send after withdrawal',()=>{
  const ts=require('typescript');
  const source=readFileSync('lib/shipsite-events.ts','utf8');
  const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const jobs=[],beacons=[],w={navigator:{sendBeacon:p=>{beacons.push(p);return true}},location:new URL(site+'/pricing/'),addEventListener(){},setTimeout:fn=>jobs.push(fn)};
  const api={};
  new Function('exports','require','window',js)(api,k=>k.endsWith('measure-mode')?'aggregate':{eventAliases:{}},w);
  api.pageView();api.track('task_start');api.trackSeen('export');
  assert.deepEqual([jobs.length,beacons.length],[0,0]);
  api.allowMeasurement(true);api.allowMeasurement(true);
  jobs.splice(0).forEach(fn=>fn());
  assert.equal(beacons.length,1);
  assert.equal(w.__shipsiteFunnelLinkAllowed(),false);
  api.track('cta_click');
  assert.equal(beacons.length,2);
  api.trackSeen('export');
  api.allowMeasurement(false);
  jobs.splice(0).forEach(fn=>fn());
  api.track('task_complete');
  assert.equal(beacons.length,2);
  w.navigator.globalPrivacyControl=true;
  api.allowMeasurement(true);
  assert.equal(api.mayReport(),false);
  w.navigator.globalPrivacyControl=false;w.navigator.doNotTrack='1';
  assert.equal(api.mayReport(),false);
});

test('contact confirmation is stable on retries, private and subject to existing limits',async()=>{
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('migrations/0001_contact.sql','utf8'));
  const DB={prepare(sql){return{bind(...args){return ()=>({results:db.prepare(sql).all(...args)})}}},batch:async ss=>ss.map(s=>s())};
  const key=crypto.randomUUID();
  const send=(id=key,message='Example',email='qa@example.invalid')=>worker.fetch(new Request(site+'/api/_site/contact',{method:'POST',headers:{Origin:site,'Idempotency-Key':id,'Content-Type':'application/json'},body:JSON.stringify({email,message})}),{DB,SHIPSITE_ENVIRONMENT:'preview'});
  assert.equal((await send(key,'','bad')).status,400);
  const response=await send();
  assert.equal(response.headers.get('cache-control'),'no-store');
  const first=await response.json();
  assert.ok(first.accepted && first.reference.startsWith('msg_') && Date.parse(first.receivedAt));
  assert.deepEqual(await (await send()).json(),first);
  assert.equal((await send(key,'changed')).status,409);
  assert.equal((await send(crypto.randomUUID())).status,200);
  assert.equal((await send(crypto.randomUUID())).status,200);
  assert.equal((await send(crypto.randomUUID())).status,429);
  assert.equal(db.prepare('SELECT count(*) n FROM shipsite_contact_messages').get().n,3);
  db.close();
});

test('production provider loader is idempotent, guarded and withdraws without touching auth cookies',()=>{
  const ts=require('typescript');
  const source=readFileSync('components/OwnerAnalytics.tsx','utf8')+'\nexport {startProviders,stopProviders};';
  const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText;
  const urls=[],deletions=[],w={};
  let consent=false, reloads=0;
  const location={hostname:'gesturesynthonline.com',pathname:'/',reload:()=>reloads++};
  const doc={head:{appendChild:s=>urls.push(new URL(s.src).hostname)},createElement:()=>({setAttribute(){}}),
    get cookie(){return '_ga=demo; _clck=x; __Host-gesture_session=test'},set cookie(v){deletions.push(v)}};
  const api={};
  const load=k=>k.endsWith('site-config.json')?require('../lib/site-config.json'):
      k.endsWith('shipsite-events')?{mayReport:()=>consent}:k.endsWith('analytics-preference')?{measurePage}:{};
  new Function('exports','require','window','document','location','process',js)(api,load,w,doc,location,{env:{NEXT_PUBLIC_BUILD_ENV:'production'}});
  api.startProviders();
  assert.equal(urls.length,0);
  consent=true;
  location.pathname='/contact/';
  api.startProviders();
  assert.equal(urls.length,0);
  location.pathname='/pricing/';
  api.startProviders();api.startProviders();
  assert.deepEqual(urls,['www.googletagmanager.com','www.clarity.ms','static.cloudflareinsights.com','plausible.shipsolo.io']);
  assert.equal(w.dataLayer[0][2].ad_storage,'denied');
  assert.equal(w.dataLayer[2][2].send_page_view,false);
  consent=false;api.stopProviders();
  assert.equal(reloads,1);
  assert.ok(deletions.length && deletions.every(c=>!c.includes('gesture_session')));
  assert.equal(w.dataLayer.at(-1)[2].analytics_storage,'denied');
  assert.equal(w.clarity.q.at(-1)[1].analytics_Storage,'denied');
});
