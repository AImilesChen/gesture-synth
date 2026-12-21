// Run against the generated static files after npm run build.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {encodeMidi} from '../backend/midi.mjs';

const html = readFileSync('dist/index.html','utf8');
const content = JSON.parse(readFileSync('content/home.json','utf8'));
test('home has one search title, H1, robots policy, canonical and matching FAQ',()=>{
  assert.equal(html.match(/<h1\b/g)?.length,1);
  assert.ok(html.includes('<h1>Gesture Synth Online</h1>'));
  assert.equal(html.match(/<title>/g)?.length,1);
  assert.ok(html.includes('<title>'+content.title+'</title>'));
  assert.ok(html.includes('name="description" content="'+content.description+'"'));
  assert.equal(html.match(/name="robots"/g)?.length,1);
  assert.ok(html.includes('name="robots" content="'+(process.env.NEXT_PUBLIC_BUILD_ENV==='production'?'index, follow':'noindex, nofollow')+'"'));
  assert.ok(html.includes('rel="canonical" href="https://gesturesynthonline.com/"'));
  const scripts=[...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map(m=>JSON.parse(m[1]));
  const graph=scripts.flatMap(s=>s['@graph']||s);
  assert.ok(graph.some(e=>e['@type']==='SoftwareApplication'));
  const faq=graph.find(e=>e['@type']==='FAQPage');
  assert.deepEqual(faq.mainEntity.map(e=>[e.name,e.acceptedAnswer.text]),content.faq.map(e=>[e.question,e.answer]));
  for(const {question,answer} of content.faq)assert.ok(html.includes(question)&&html.includes(answer));
});
test('all local jump targets exist, seven pads, camera alternative, pricing access',()=>{
  for(const [,id] of html.matchAll(/href="\/?#([^"]+)"/g))assert.ok(html.includes('id="'+id+'"'),id);
  assert.equal(html.match(/data-pad="/g)?.length,7);
  for(const label of ['Start camera','Record clip','Start practice','Hold 1 to play C','href="/pricing/"','data-shipsite-variant="midi_guide"'])assert.ok(html.includes(label),label);
});
test('public sample is an independent four-chord MIDI with one second per chord',()=>{
  const notes=[[48,52,55],[55,59,62],[57,60,64],[53,57,60]].flatMap((chord,i)=>chord.map(pitch=>({pitch,start_ms:i*1000,end_ms:i*1000+920,velocity:80})));
  const file='/samples/gesture-synth-c-g-am-f.mid';
  assert.ok(html.includes('href="'+file+'"'));
  assert.deepEqual(readFileSync('dist'+file),Buffer.from(encodeMidi({duration_ms:4000,notes})));
});
