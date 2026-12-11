'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { InstrumentAudio, type Clip } from '../../lib/synth';
import { formatMessage, type UiStrings } from '../../lib/ui-strings';

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function ClipPlayer({t, clips, stop, release}: {
  t: UiStrings; clips: Clip[]; stop: RefObject<(() => void) | null>; release: () => void;
}) {
  const [selection, setSelection] = useState('');
  const clip = clips.find(item => item.id === selection) ?? clips.at(-1)!;
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const audio = useRef<InstrumentAudio | null>(null);
  const frame = useRef(0);
  const generation = useRef(0);
  const cursor = useRef(0);
  const active = useRef(false);

  const pause = useCallback(() => {
    generation.current++;
    active.current = false;
    cancelAnimationFrame(frame.current);
    audio.current?.pause();
    setPlaying(false);
  }, []);

  useEffect(() => {
    stop.current = pause;
    return () => {
      stop.current = null;
      generation.current++;
      cancelAnimationFrame(frame.current);
      audio.current?.dispose();
      audio.current = null;
    };
  }, [stop, pause]);

  function move(ms: number) {
    cursor.current = ms;
    setPosition(ms);
  }

  async function playFrom(ms: number) {
    pause();
    release();
    const ticket = generation.current;
    active.current = true;
    setPlaying(true);
    setFailed(false);
    move(ms);
    try {
      const player = audio.current ??= new InstrumentAudio();
      await player.unlock();
      if (ticket !== generation.current) return;
      player.preview(clip, ms);
      const started = performance.now();
      function update(now: number) {
        move(Math.min(clip.durationMs, ms + now - started));
        if (cursor.current >= clip.durationMs) pause();
        else frame.current = requestAnimationFrame(update);
      }
      frame.current = requestAnimationFrame(update);
    } catch {
      if (ticket !== generation.current) return;
      pause();
      setFailed(true);
    }
  }

  return <div className="clip-player">
    <label>{t.clipChoice} <select value={clip.id} onChange={e => { pause(); move(0); setSelection(e.target.value); }}>
      {clips.map((item, index) => <option key={item.id} value={item.id}>{formatMessage(t.clipName, {number: String(index + 1)})}</option>)}
    </select></label>
    <button type="button" onClick={() => active.current ? pause() : void playFrom(cursor.current >= clip.durationMs ? 0 : cursor.current)}>{playing ? t.pauseTake : t.listenTake}</button>
    <label className="clip-seek">{t.clipPosition}<input type="range" min={0} max={clip.durationMs} step={1} value={Math.round(position)} onChange={e => {
      const ms = Number(e.target.value);
      if (active.current && ms < clip.durationMs) void playFrom(ms);
      else { pause(); move(ms); }
    }}/><output>{clock(position)} / {clock(clip.durationMs)}</output></label>
    {failed && <p role="status">{t.replayUnavailable}</p>}
  </div>;
}
