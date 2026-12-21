import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {gzipSync} from 'node:zlib';
import {cacheControlFor} from '../worker.mjs';
import {handAssets, openHandInput} from '../lib/hand-input.ts';

const {parse} = createRequire(import.meta.url)('next/dist/compiled/node-html-parser');
const read = path => readFileSync('dist'+path);
const home = parse(read('/index.html').toString());
const fonts = home.querySelectorAll('link[as=font]').map(link=>link.getAttribute('href'));
const styles = home.querySelectorAll('link[rel=stylesheet]').map(link=>link.getAttribute('href'));
const css = styles.map(path=>read(path).toString()).join('\n');

test('pages have only local CSS and one preload per Latin face',()=>{
  assert.equal(fonts.length,2);
  assert.equal(new Set(fonts).size,2);
  assert.equal(styles.length,2);
  assert.doesNotMatch(css,/fonts\.(googleapis|gstatic)\.com/);
  for(const route of ['/','/pricing/','/contact/','/refunds/','/refund/','/privacy/','/terms/','/cookies/']){
    const html=read(route+'index.html').toString();
    const page=parse(html);
    assert.deepEqual(page.querySelectorAll('link[as=font]').map(el=>el.getAttribute('href')),fonts);
    assert.deepEqual(page.querySelectorAll('link[rel=stylesheet]').map(el=>el.getAttribute('href')),styles);
    assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com|hand_landmarker\.task|vision_wasm/);
    if(route==='/' || route==='/pricing/') assert.ok(gzipSync(html).length<16000,route+' HTML budget');
  }
});

test('all font subsets are immutable WOFF2 assets with matching filenames',()=>{
  const paths=[...css.matchAll(/(\/__shipsite\/static\/fonts\/[\w.-]+\.woff2)/g)].map(m=>m[1]);
  assert.equal(new Set(paths).size,6);
  for(const path of paths){
    const file=read(path);
    assert.equal(file.subarray(0,4).toString(),'wOF2');
    assert.ok(path.includes(createHash('sha256').update(file).digest('hex').slice(0,16)));
    assert.match(cacheControlFor(path,200),/immutable/);
    assert.equal(fonts.includes(path),path.includes('-latin.'));
  }
  assert.match(css,/font-display:swap/);
});

test('versioned hand assets match the legacy files, with no new cache rules on private data',()=>{
  const names=readdirSync('dist'+handAssets);
  assert.equal(names.length,5);
  for(const name of names){
    const path=handAssets+'/'+name;
    assert.ok(read(path).equals(read('/runtime/hands/'+name)));
    for(const status of [200,304]) assert.match(cacheControlFor(path,status),/immutable/);
    assert.equal(cacheControlFor(path,404),null);
  }
  for(const api of ['/api/auth/me','/api/pay/entitlement','/api/export','/api/export/receipt']){
    assert.equal(cacheControlFor(api,200),null);
  }
});

test('cancelled permission prompt never starts downloads and releases the camera',async t=>{
  const media=Object.getOwnPropertyDescriptor(navigator,'mediaDevices');
  const cancel=globalThis.cancelAnimationFrame;
  t.after(()=>{
    if(media) Object.defineProperty(navigator,'mediaDevices',media);
    else delete navigator.mediaDevices;
    if(cancel) globalThis.cancelAnimationFrame=cancel;
    else delete globalThis.cancelAnimationFrame;
  });
  let resolve, released=false;
  const permission=new Promise(done=>{resolve=done});
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>permission}});
  globalThis.cancelAnimationFrame=()=>{};
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected download')});
  const states=[];
  const stop=openHandInput({},()=>{},s=>states.push(s),()=>{});
  stop();
  resolve({getTracks:()=>[{stop(){released=true}}]});
  await permission;
  assert.ok(released);
  assert.deepEqual(states,['requesting']);
  assert.equal(network.mock.callCount(),0);
});
