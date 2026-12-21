import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import worker from '../worker.mjs';
import {recordLogin, recordExport} from '../backend/funnel.mjs';
import {installShipsiteFunnel} from '../lib/shipsite-funnel.js';

const site = 'https://gesturesynthonline.com';
const www = 'https://www.gesturesynthonline.com';
const prod = {SHIPSITE_ENVIRONMENT:'production', ASSETS:{fetch:()=>new Response('asset')}};
test('public www redirects preserve path, query and method without redirecting callbacks or preview',async()=>{
  for (const [path, dest] of [['/','/'],['/pricing','/pricing/'],['/pricing/?utm_source=test&x=a%26b','/pricing/?utm_source=test&x=a%26b'],['//external.test/path','//external.test/path']]) {
    for (const method of ['HEAD','GET','POST']) {
      const response = await worker.fetch(new Request(www+path,{method}),prod);
      assert.equal(response.status,method==='POST'?308:301);
      assert.equal(response.headers.get('location'),site+dest);
    }
  }
  for (const [url,env] of [[site+'/',prod],[www+'/',{...prod,SHIPSITE_ENVIRONMENT:'preview'}],['https://www.other.example/',prod]]) {
    assert.equal(await (await worker.fetch(new Request(url),env)).text(),'asset');
  }
  for (const path of ['/api/pay/webhook','/api/auth/google/callback','/api/export']) {
    const res=await worker.fetch(new Request(www+path),prod);
    assert.equal(res.headers.has('location'),false);
  }
});
test('browser cannot report server-confirmed outcomes',async()=>{
  for(const name of ['checkout_started','checkout_completed','purchase','refund','first_paid_use','export_delivered','funnel_login']){
    const req=new Request(site+'/api/_site/events',{method:'POST',body:JSON.stringify({name,path:'/'})});
    const res=await worker.fetch(req,{DB:{}});
    assert.equal(res.status,400);
    assert.equal((await res.json()).error,'invalid_event');
  }
});
test('funnel work runs in waitUntil, successful login destinations only, export logging can fail',async()=>{
  const pending=[], saved=[];
  const ctx={waitUntil:p=>pending.push(p)};
  const db={prepare:()=>({bind:(...values)=>({run:async()=>saved.push(values),first:async()=>{throw Error('offline')}})})};
  for(const target of ['/','/?sign_in=failed','/#clip-export','/api/pay/checkout?plan=pro-annual']) recordLogin(ctx,db,target);
  assert.equal(recordExport(ctx,db,'user','batch','zip'),undefined);
  assert.equal(pending.length,3);
  await Promise.all(pending);
  assert.deepEqual(saved.map(v=>JSON.parse(v[3]).moment),['export','checkout']);
});
test('pricing page mounts the event kit in its own body, separate from the not-found fallback',()=>{
  const page=readFileSync('dist/pricing/index.html','utf8').replaceAll('\\\"','"');
  const token=page.match(/([0-9a-f]+):I\[\d+,\[[^\]]*\],"SiteEvents"\]/)?.[1];
  assert.ok(token);
  const body=page.slice(page.lastIndexOf('native-authored'));
  assert.equal(body.split('"$L'+token+'"').length,2);
});
test('visible price, tagged Get Pro click and checkout navigation work without a visitor id',t=>{
  const loc=new URL(site+'/pricing/'), events=[], listeners={}, attrs=new Map(Object.entries({
    href:'/api/pay/checkout?plan=pro-annual','data-shipsite-checkout':'true','data-product':'pro-annual',
    'data-shipsite-variant':'pricing_guest','data-shipsite-offer':'pro-annual','data-shipsite-moment':'page'
  }));
  const link={getAttribute:k=>attrs.get(k), setAttribute:(k,v)=>attrs.set(k,v),
    closest:s=>s==='a[href]'||s.startsWith('[data-shipsite-cta]')?link:null,
    getBoundingClientRect:()=>({top:10,left:10,right:130,bottom:60,width:120,height:50})};
  const testWindow={innerHeight:600,innerWidth:800,addEventListener(){},__shipsiteMeasurementAllowed:()=>true,
    __shipsiteFunnelLinkAllowed:()=>false,__shipsitePricingVisible:()=>{events.push(['price_view']);delete testWindow.__shipsitePricingVisible}};
  const globals={window:testWindow,location:loc,document:{visibilityState:'visible',documentElement:{},
    querySelectorAll:s=>s==='[data-shipsite-paywall]'?[]:[link],addEventListener:(k,f)=>{listeners[k]=f}},
    MutationObserver:class{observe(){}},getComputedStyle:()=>({display:'block'})};
  for(const [k,v] of Object.entries(globals)){const old=globalThis[k];globalThis[k]=v;t.after(()=>{if(old===undefined)delete globalThis[k];else globalThis[k]=old})}
  const funnel=installShipsiteFunnel((...args)=>events.push(args),()=>true);
  funnel.refresh();
  listeners.click({target:link,detail:0});
  assert.deepEqual(events,[['price_view'],['cta_click',{moment:'page',offer_id:'pro-annual',variant:'pricing_guest',plan_id:'pro-annual'}]]);
  const checkout=new URL(attrs.get('href'),site);
  assert.equal(checkout.pathname,'/api/pay/checkout');
  assert.deepEqual(checkout.searchParams.getAll('plan'),['pro-annual']);
  assert.equal(checkout.searchParams.has('sfr'),false);
});
