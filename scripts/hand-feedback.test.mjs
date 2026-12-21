import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandTracker } from '../lib/hand-input.ts';
import { drawHand } from '../lib/hand-overlay.ts';

function hand(x, gap) {
  const points = Array.from({length:21},()=>({x:1-x,y:.5,z:0}));
  points[0].y = .75;
  points[8].x += gap * .25;
  return points;
}

test('moving within one chord redraws the skeleton without retriggering notes',()=>{
  const sound = [], frames = [];
  const send = createHandTracker((...args)=>sound.push(args),(...args)=>frames.push(args));
  send(hand(.50,.7));
  send(hand(.51,.33));
  send(hand(.51,.28));
  send(hand(.52,.42));
  send(hand(.55,.37)); // Inside the hysteresis margin.
  send(hand(.57,.37));
  send(hand(.57,.48));
  assert.deepEqual(sound,[[3,false],[3,true],[4,true],[4,false]]);
  assert.deepEqual(frames.map(f=>f[1]),[false,false,true,true,true,true,false]);
});

test('losing a pinched hand clears the overlay, releases once and resets the pinch threshold',()=>{
  const sound = [], frames = [];
  const send = createHandTracker((...args)=>sound.push(args),(...args)=>frames.push(args));
  send(hand(.01,.1));
  send();
  send();
  assert.deepEqual(frames.at(-1),[null,false]);
  send(hand(.99,.39));
  assert.deepEqual(sound,[[0,true],[null,false],[6,false]]);
});

test('video landmarks mirror once and pinch rings replace the dotted guide',()=>{
  const arcs = [], dashes = [], clears = [];
  const noop = ()=>{};
  const ctx = { beginPath:noop,moveTo:noop,lineTo:noop,save:noop,restore:noop,stroke:noop,fill:noop,
    setLineDash:d=>dashes.push(d),arc:(...a)=>arcs.push(a),clearRect:(...r)=>clears.push(r) };
  const canvas = {width:300,height:150,getContext:()=>ctx};
  const video = {videoWidth:1280,videoHeight:720};
  drawHand(canvas,video,hand(.25,.7),false);
  assert.deepEqual(arcs[0].slice(0,2),[240,405]);
  assert.equal(arcs.length,23);
  assert.deepEqual(dashes,[[6,12],[]]);
  arcs.length=0;
  drawHand(canvas,video,hand(.25,0),true);
  assert.equal(arcs.length,23);
  assert.deepEqual(arcs[0].slice(0,2),[240,270]);
  assert.equal(dashes.length,2);
  drawHand(canvas,video,null,false);
  assert.deepEqual(clears.at(-1),[0,0,960,540]);
});
