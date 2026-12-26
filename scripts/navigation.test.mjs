import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import parser from 'next/dist/compiled/node-html-parser/index.js';
const { parse } = parser;

const page = route => parse(readFileSync('dist'+route+'index.html','utf8'));
const home=page('/');
const paths=['/','/pricing/','/how-to-play/','/recording/','/chords/','/contact/','/refunds/','/refund/','/privacy/','/terms/','/cookies/'];
const labels=['Play','How to Play','Chords','Recording & MIDI','Pricing'];
const destinations=['/#instrument','/how-to-play/','/chords/','/recording/','/pricing/'];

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

test('header and footer share five destinations with one current page in the primary navigation',()=>{
  for(const section of ['#instrument','#gestures','#midi','#record-control']) assert.equal(home.querySelectorAll(section).length,1);
  for(const path of paths){
    const doc=page(path);
    const header=doc.querySelector('.site-header');
    const links=header.querySelectorAll('nav a:not(.nav-upgrade)');
    const footer=doc.querySelectorAll('.site-footer nav[aria-label="Instrument"] a');
    for(const group of [links,footer]){
      assert.deepEqual(group.map(a=>a.text.trim()),labels,path);
      assert.deepEqual(group.map(a=>{
        const url=new URL(a.getAttribute('href'),'https://gesturesynthonline.com'+path);
        return url.pathname+url.hash;
      }),destinations,path);
    }
    assert.ok(links[0].querySelector('svg[aria-hidden=true]'));
    assert.deepEqual(header.querySelectorAll('[aria-current="page"]').map(a=>a.text.trim()),
      labels.filter((_,i)=>destinations[i].split('#')[0]===path),path);
    const toggle=header.querySelector('.nav-toggle');
    assert.equal(toggle.getAttribute('aria-expanded'),'false');
    assert.equal(toggle.getAttribute('aria-controls'),header.querySelector('nav').id);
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
