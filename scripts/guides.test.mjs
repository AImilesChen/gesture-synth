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
        assert.ok(doc.querySelectorAll('main a').some(a=>{
          const dest=new URL(a.getAttribute('href'),origin+path);
          return dest.origin===origin && dest.pathname===target;
        }),path+' to '+target);
    }
    if(!guides.includes(path))continue;
    assert.ok(doc.querySelector('main a[href^="/#"]'));
    for(const a of doc.querySelectorAll('main a')){
      const url=new URL(a.getAttribute('href'),origin+path);
      assert.equal(url.origin,origin);
      if(url.hash)assert.equal(page(url.pathname).querySelectorAll(url.hash).length,1,url.href);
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
test('guide topics, answers and metadata are present in the static HTML',()=>{
  for(const path of guides){
    const doc=page(path);
    const content=JSON.parse(readFileSync('content'+path.slice(0,-1)+'.json','utf8'));
    assert.equal(doc.querySelector('title').text,content.title);
    assert.equal(doc.querySelector('meta[name=description]').getAttribute('content'),content.description);
    assert.equal(doc.querySelector('main h1').text,content.h1);
    assert.deepEqual(doc.querySelectorAll('.lesson-topics a').map(a=>a.getAttribute('href')),
      content.sections.map(s=>'#'+s.id));
    const answers=doc.querySelectorAll('main details');
    assert.ok(answers.length>=4);
    for(const answer of answers){
      assert.ok(answer.querySelector('summary').text.trim());
      assert.ok(answer.querySelector('p').text.trim());
    }
    assert.ok(!doc.querySelector('main').text.includes(']('));
    assert.ok(doc.querySelector('main > a[href="/#instrument"]'));
    assert.ok(doc.querySelector('main #help'));
    assert.equal(doc.querySelectorAll('main section h2').length,content.sections.length);
    for(const section of content.sections){
      assert.equal(doc.querySelectorAll('#'+section.id+' > p').length,section.body?section.body.split('\n\n').length:0);
    }
  }
});

test('C major reference chart matches all seven audition pads and practice stays in sync',()=>{
  const doc=page('/chords/');
  const rows=doc.querySelectorAll('.lesson-chart tbody tr');
  assert.equal(rows.length,7);
  const names=doc.querySelectorAll('.lesson-bank strong').map(el=>el.text);
  const notes=['C','D','E','F','G','A','B'];
  for(const [i,row] of rows.entries()){
    assert.equal(row.querySelector('th[scope=row]').text,String(i+1));
    const cells=row.querySelectorAll('td');
    assert.equal(cells[0].text,names[i]);
    assert.equal(cells[2].text,[0,2,4].map(n=>notes[(i+n)%7]).join(' · '));
  }
  for(const path of ['/chords/','/how-to-play/']){
    assert.deepEqual(page(path).querySelectorAll('.lesson-strip li').map(el=>el.text.trim()),
      ['C Key 1','G Key 5','Am Key 6','F Key 4']);
  }
});
