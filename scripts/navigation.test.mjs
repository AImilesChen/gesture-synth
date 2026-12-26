import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import parser from 'next/dist/compiled/node-html-parser/index.js';
const { parse } = parser;

const page = route => parse(readFileSync('dist'+route+'index.html','utf8'));
const home=page('/');
const paths=['/','/pricing/','/how-to-play/','/recording/','/chords/','/contact/','/refunds/','/refund/','/privacy/','/terms/','/cookies/'];
const sections=['#instrument','#gestures','#midi'];

test('pricing ends with FAQ and every footer links to a single refund policy',()=>{
  const pricing=page('/pricing/');
  assert.ok(pricing.querySelector('main > #faq:last-child'));
  assert.equal(pricing.querySelectorAll('#faq .ss-faq ~ *').length,0);
  assert.ok(pricing.querySelector('.renewals a[href="/refunds/"]'));
  assert.ok(home.querySelector('#faq'));
  for(const path of paths){
    const footer=page(path).querySelector('.site-footer');
    assert.equal(footer.querySelectorAll('a[href="/refund/"]').length,0);
    for(const href of ['/refunds/','/terms/','/contact/','/#faq']){
      assert.equal(footer.querySelectorAll(`a[href="${href}"]`).length,1,path+' '+href);
    }
  }
});

test('primary links reach the instrument and guides from all pages',()=>{
  for(const section of sections) assert.equal(home.querySelectorAll(section).length,1);
  for(const path of paths){
    const header=page(path).querySelector('.site-header');
    const links=header.querySelectorAll('nav a:not(.nav-upgrade)');
    assert.deepEqual(links.map(a=>a.text.trim()),['Play','How to Play','MIDI Export','Pricing']);
    assert.deepEqual(links.map(a=>a.getAttribute('href')),[...sections.map(id=>id==='#gestures'?'/how-to-play/':path==='/'?id:'/'+id),'/pricing/']);
    const toggle=header.querySelector('.nav-toggle');
    assert.equal(toggle.getAttribute('aria-expanded'),'false');
    assert.equal(toggle.getAttribute('aria-controls'),header.querySelector('nav').id);
    assert.equal(header.querySelectorAll('[aria-current]').length,['/','/pricing/','/how-to-play/'].includes(path)?1:0);
  }
});

test('upgrade leads to pricing without a direct purchase or duplicate pricing exposure',()=>{
  const header=home.querySelector('.site-header');
  assert.equal(header.querySelectorAll('.nav-upgrade').length,2);
  for(const cta of header.querySelectorAll('.nav-upgrade')){
    assert.equal(cta.getAttribute('href'),'/pricing/');
    assert.equal(cta.getAttribute('data-shipsite-variant'),'header_upgrade');
    assert.equal(cta.getAttribute('data-shipsite-cta'),'true');
  }
  assert.equal(header.querySelectorAll('[data-shipsite-checkout]').length,0);
  const pricing=page('/pricing/').querySelector('.site-header');
  assert.equal(pricing.querySelectorAll('[data-shipsite-cta],[data-shipsite-paywall],.nav-upgrade').length,0);
  assert.equal(pricing.querySelector('[aria-current]').getAttribute('href'),'/pricing/');
});
