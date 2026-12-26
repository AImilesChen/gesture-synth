import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import parser from 'next/dist/compiled/node-html-parser/index.js';

const origin='https://gesturesynthonline.com';
const guides=['/how-to-play/','/recording/','/chords/'];
const paths=['/','/pricing/',...guides];
const page=path=>parser.parse(readFileSync('dist'+path+'index.html','utf8'));

test('sitemap and robots expose exactly the five canonical public pages',()=>{
  const urls=[...readFileSync('dist/sitemap.xml','utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
  assert.deepEqual(urls.sort(),paths.map(p=>origin+p).sort());
  if(process.env.NEXT_PUBLIC_BUILD_ENV==='production'){
    assert.ok(readFileSync('dist/robots.txt','utf8').includes('Sitemap: '+origin+'/sitemap.xml'));
  }
  const titles=new Set(),descriptions=new Set();
  for(const path of paths){
    const doc=page(path);
    assert.equal(doc.querySelectorAll('h1').length,1);
    assert.equal(doc.querySelectorAll('link[rel=canonical]').length,1);
    assert.equal(doc.querySelector('link[rel=canonical]').getAttribute('href'),origin+path);
    titles.add(doc.querySelector('title').text);
    descriptions.add(doc.querySelector('meta[name=description]').getAttribute('content'));
    if(guides.includes(path)){
      const graph=doc.querySelectorAll('script[type="application/ld+json"]').flatMap(s=>JSON.parse(s.text)['@graph'] || JSON.parse(s.text));
      assert.ok(graph.some(s=>s['@type']==='BreadcrumbList'),path);
    }
  }
  assert.equal(titles.size,5);
  assert.equal(descriptions.size,5);
});

test('guide content crosslinks and every guide jump target resolves',()=>{
  for(const path of paths){
    const doc=page(path);
    for(const target of guides){
      assert.ok(doc.querySelector('footer a[href="'+target+'"]'),path+' footer '+target);
      if(path!==target && (path!=='/pricing/' || target==='/recording/'))
        assert.ok(doc.querySelector('main a[href="'+target+'"]'),path+' to '+target);
    }
    if(!guides.includes(path))continue;
    assert.ok(doc.querySelector('main a[href^="/#"]'));
    for(const a of doc.querySelectorAll('main a')){
      const url=new URL(a.getAttribute('href'),origin+path);
      if(url.hash)assert.ok(page(url.pathname).querySelector(url.hash),url.href);
      else if(!paths.includes(url.pathname))assert.ok(readFileSync('dist'+url.pathname).length);
    }
  }
});

test('guide demos are distinct from paid exports and checkout',()=>{
  assert.equal(page('/how-to-play/').querySelectorAll('.lesson-steps svg').length,3);
  const chords=page('/chords/');
  assert.equal(chords.querySelectorAll('main option').length,12);
  assert.deepEqual(chords.querySelectorAll('.lesson-bank button strong').map(el=>el.text),['C','Dm','Em','F','G','Am','Bdim']);
  const recording=page('/recording/');
  assert.equal(recording.querySelectorAll('main option').length,5);
  assert.ok(recording.querySelector('main a[download][data-shipsite-sample]'));
  assert.ok(recording.querySelector('main').text.includes('50 exports per calendar month'));
  for(const path of guides)assert.equal(page(path).querySelectorAll('main [data-shipsite-export],main [data-shipsite-checkout]').length,0);
});
