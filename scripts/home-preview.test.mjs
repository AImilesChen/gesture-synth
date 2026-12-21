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
  const faqs=graph.filter(e=>e['@type']==='FAQPage');
  assert.equal(faqs.length,1);
  const [faq]=faqs;
  assert.deepEqual(faq.mainEntity.map(e=>[e.name,e.acceptedAnswer.text]),content.faq.map(e=>[e.question,e.answer]));
  for(const {question,answer} of content.faq)assert.ok(html.includes(question)&&html.includes(answer));
});
test('home guide follows the instrument and teaches the actual pad sequence in C and G',()=>{
  const main=html.match(/<main\b[^>]*>(.*?)<\/main>/s)[1];
  const guide=main.slice(main.indexOf('id="manual-guide"'));
  assert.ok(main.indexOf('id="instrument"') < main.indexOf('id="manual-guide"'));
  assert.equal(guide.includes('data-pad='),false);
  for(const section of content.sections){
    assert.ok(guide.includes('id="'+section.id+'"'),section.id);
    assert.ok(guide.includes('<h2>'+section.title+'</h2>'),section.title);
  }
  const table=guide.match(/<table class="key-example">(.*?)<\/table>/s)[1];
  const rows=[...table.matchAll(/<tr>(.*?)<\/tr>/gs)].map(row=>
    [...row[1].matchAll(/<t[hd]\b[^>]*>([^<]+)<\/t[hd]>/g)].map(cell=>cell[1]));
  assert.deepEqual(rows,[['Key','1','5','6','4'],['C','C','G','Am','F'],['G','G','D','Em','C']]);
  for(const sound of ['Soft','Reed','Bright'])assert.ok(guide.includes('<dt>'+sound+'</dt>'));
});
test('MIDI guide preserves the public sample, Pro terms and tagged pricing link',()=>{
  const midi=html.match(/<section[^>]*id="midi"[^>]*>(.*?)<\/section>/s)[1];
  assert.match(midi,/href="\/samples\/gesture-synth-c-g-am-f.mid"[^>]+data-shipsite-sample="true"/);
  assert.ok(midi.includes('$9 monthly or $90 yearly') && midi.includes('20 batches per month'));
  const link=midi.match(/<a\b[^>]*href="\/pricing\/"[^>]*>/)[0];
  for(const tag of ['paywall="true"','offer="pro"','cta="true"','variant="midi_guide"','moment="page"'])
    assert.ok(link.includes('data-shipsite-'+tag),tag);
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
