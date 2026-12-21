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

function drawing() {
  const arcs = [], lines = [], clears = [];
  const noop = ()=>{};
  const ctx = { beginPath:noop,moveTo:noop,lineTo:(...l)=>lines.push(l),save:noop,restore:noop,stroke:noop,fill:noop,
    arc:(x,y,r)=>arcs.push([x,y,r]),clearRect:(...r)=>clears.push(r) };
  const canvas = {width:300,height:150,getContext:()=>ctx};
  const video = {videoWidth:1280,videoHeight:720};
  return {arcs,lines,clears,canvas,video};
}

test('default overlay mirrors only two fingertips and clears when tracking stops',()=>{
  const {arcs,lines,clears,canvas,video} = drawing();
  drawHand(canvas,video,hand(.25,.5),false);
  assert.deepEqual(arcs,[[240,270,10],[120,270,10]]);
  assert.equal(lines.length,0);
  drawHand(canvas,video,null,false);
  assert.deepEqual(clears.at(-1),[0,0,960,540]);
});

test('pinch marker stays compact at the midpoint even with separated estimates',()=>{
  const {arcs,lines,canvas,video} = drawing();
  drawHand(canvas,video,hand(.25,.5),true);
  drawHand(canvas,video,hand(.25,0),true);
  assert.deepEqual(arcs,[[180,270,19],[180,270,6],[240,270,19],[240,270,6]]);
  assert.equal(lines.length,0);
});

test('optional skeleton shows every joint and can be hidden on the next frame',()=>{
  const {arcs,lines,canvas,video} = drawing();
  drawHand(canvas,video,hand(.25,.5),false,true);
  assert.equal(lines.length,21);
  assert.equal(arcs.length,21);
  arcs.length=0; lines.length=0;
  drawHand(canvas,video,hand(.25,.5),false,false);
  assert.equal(lines.length,0);
  assert.equal(arcs.length,2);
});
