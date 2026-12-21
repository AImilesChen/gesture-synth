// Run after a preview or production build. The same tests can check downloaded HTML.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tiers} from '../backend/stripe.mjs';
import {planLimits} from '../backend/export-limits.mjs';

const html=readFileSync('dist/pricing/index.html','utf8');
const body=html.match(/<main\b[^>]*>(.*?)<\/main>/s)[1];
const cards=[...body.matchAll(/<article class="plan-card ([^"]+)">(.*?)<\/article>/gs)];
const clean=s=>s.replace(/<[^>]+>/g,' ').replaceAll('&#x27;',"'").replaceAll('&amp;','&').replace(/\s+/g,' ').trim();

test('pricing matches the catalog and actual account quota, with no downloads promised on Free',()=>{
  assert.equal(cards.length,3);
  const free=clean(cards[0][2]);
  for(const line of ['$0','No account required','No MIDI or ZIP downloads','latest 20 clips','2 minutes']) assert.ok(free.includes(line),line);
  assert.ok(cards[0][2].includes('href="/"'));
  assert.equal(planLimits.free.export_batches_per_month,0);
  for(const [plan,tier] of Object.entries(tiers)){
    const card=cards.find(m=>m[1]==='paid-plan '+plan)[2];
    const text=clean(card);
    const limits=planLimits[plan];
    for(const label of ['$'+tier.amount/100+' / '+tier.interval,limits.export_batches_per_month+' exports per month',
      '2–'+limits.clips_per_batch+' clips',limits.seconds_per_clip/60+' minutes per clip','MIDI file (.mid)','ZIP of MIDI files',
      'One MIDI file or one ZIP uses one export.','Checking availability']) assert.ok(text.includes(label),label);
  }
  assert.ok(clean(cards[2][2]).includes('$'+(tiers['pro-annual'].amount/1200).toFixed(2)+'/month'));
  assert.ok(body.includes('Save $'+(12*tiers.pro.amount-tiers['pro-annual'].amount)/100));
  assert.match(body,/id="monthly"[^>]*checked/);
  assert.match(body,/for="annual"/);
  assert.ok(body.includes('data-shipsite-billing-portal'));
});

test('examples, retention and sample link explain the limits without initiating checkout',()=>{
  const text=clean(body);
  for(const value of ['1 ZIP uses 1 export 19 left','5 MIDI downloads use 5 exports 15 left','00:00 UTC','do not carry over','does not include cloud storage','no audio or camera footage']) assert.ok(text.includes(value),value);
  assert.match(body,/<a [^>]*href="\/samples\/gesture-synth-c-g-am-f.mid"[^>]*download[^>]*data-shipsite-sample="true"/);
  assert.equal((body.match(/<rect /g)||[]).length,12);
  assert.equal((body.match(/<h1\b/g)||[]).length,1);
  assert.ok(html.includes('rel="canonical" href="https://gesturesynthonline.com/pricing/"'));
  assert.match(html,/<title>Gesture Synth Pricing .*MIDI Export<\/title>/);
});

test('pricing FAQ has one structured entry per visible question and answer',()=>{
  const graph=[...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].flatMap(m=>{const s=JSON.parse(m[1]);return s['@graph']||s});
  const faq=graph.filter(e=>e['@type']==='FAQPage');
  assert.equal(faq.length,1);
  const details=[...body.matchAll(/<details\b[^>]*>(.*?)<\/details>/gs)].map(m=>clean(m[1]));
  assert.equal(details.length,8);
  assert.deepEqual(details,faq[0].mainEntity.map(q=>clean(q.name+' '+q.acceptedAnswer.text)));
});
