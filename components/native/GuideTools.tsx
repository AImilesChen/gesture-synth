'use client';

import { useEffect, useRef, useState } from 'react';
import { chords, InstrumentAudio, keys, practicePhrase } from '../../lib/synth';

export function ChordExplorer() {
  const [key,setKey] = useState(0);
  const [message,setMessage] = useState('');
  const player = useRef<InstrumentAudio | null>(null);
  const request = useRef(0);
  const bank = chords(key);
  useEffect(()=>()=>{ request.current++; player.current?.dispose(); player.current=null; },[]);
  async function hear(i:number) {
    const id = ++request.current;
    const audio = player.current ??= new InstrumentAudio();
    try {
      await audio.unlock();
      if (request.current !== id) return;
      const {label,notes} = bank[i];
      audio.preview({id:label,tone:'soft',durationMs:950,
        events:notes.map(note=>({note,startMs:0,durationMs:950,velocity:80}))},0);
      setMessage('Last played · '+label);
    } catch {
      if (id === request.current) setMessage('Sound unavailable. Check your browser’s audio settings.');
    }
  }
  return <div className="lesson-tool">
    <label>Major key <select value={key} onChange={e=>{
      request.current++; player.current?.pause(); setMessage(''); setKey(Number(e.target.value));
    }}>{keys.map((name,i)=><option value={i} key={name}>{name}</option>)}</select></label>
    <div className="lesson-bank">{bank.map(({label},i)=>
      <button type="button" aria-label={'Hear '+label} key={i} onClick={()=>hear(i)}>
        <span>Key {i+1}</span><strong>{label}</strong>
      </button>)}</div>
    <p aria-live="polite">Practice in {keys[key]} · {practicePhrase.map(i=>bank[i].label).join(' → ')}</p>
    <p role="status">{message || 'Tap a chord to hear it.'}</p>
  </div>;
}

export function FileExample() {
  const [count,setCount] = useState(1);
  return <div className="lesson-tool">
    <label>Selected clips <select value={count} onChange={e=>setCount(Number(e.target.value))}>
      {[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}
    </select></label>
    <p role="status">{count===1?'1 MIDI file (.mid)':count+' MIDI files in one ZIP'} · 1 Pro export</p>
  </div>;
}
