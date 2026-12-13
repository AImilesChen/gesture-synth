'use client';
import { useEffect, useRef, useState } from 'react';
import { chords, keys, practicePhrase as phrase, InstrumentAudio, type Clip, type Tone } from '../../lib/synth';
import { openHandInput, type HandState } from '../../lib/hand-input';
import { formatMessage, type UiStrings } from '../../lib/ui-strings';

import { ClipSession, clipLimitMs, getClips, saveClip } from '../../lib/clip-session';
import { track } from '../../lib/shipsite-events';
import ClipPlayer from './ClipPlayer';
import ClipExport from './ClipExport';

type Voice = { owner: string; label: string; lane: number };
type Camera = HandState | 'off';
export default function Instrument({ t, exportPage = false, exportEnabled = false }: {t: UiStrings; exportPage?: boolean; exportEnabled?: boolean}) {
  const [key,setKey] = useState(0), [tone,setTone] = useState<Tone>('soft');
  const [step,setStep] = useState<number|null>(null);
  const [voice,setVoice] = useState<Voice|null>(null), [released,setReleased] = useState('');
  const [audioError,setAudioError] = useState(false);
  const [camera,setCamera] = useState<Camera>('off'), [hand,setHand] = useState<number|null>(null), [pinch,setPinch] = useState(false);
  const [cameraRelease,setCameraRelease] = useState('');
  const ctx = useRef<InstrumentAudio|null>(null), current = useRef<Voice|null>(null);
  const attempt = useRef(0), cameraStop = useRef<(() => void)|null>(null), video = useRef<HTMLVideoElement>(null);
  const state = useRef({key,tone,step});
  const handLane = useRef<number|null>(null), handPinch = useRef(false), practiceLatch = useRef(false);
  const run = useRef<{ mode: 'camera' | 'manual'; at: number; lane: number | null; changes: number } | null>(null);
  const cameraFirst = useRef(false);
  const device = () => window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop';
  function start(mode: 'camera' | 'manual') {
    run.current = { mode, at: performance.now(), lane: null, changes: 0 };
    track('task_start', { mode, device: device() });
  }
  function checkRelease(reason: string) {
    window.setTimeout(() => track('release_check', { reason, sounding: current.current !== null }), 500);
  }
  const take = useRef<ClipSession|null>(null);
  const haltPreview = useRef<(() => void)|null>(null);
  const [recording,setRecording] = useState(false), [seconds,setSeconds] = useState(0);
  const [clips,setClips] = useState<Clip[]>([]), [empty,setEmpty] = useState(false);
  useEffect(() => setClips(getClips()), []);
  function stopTake() {
    if (!take.current) return;
    const clip = saveClip(take.current,performance.now());
    take.current = null;
    setRecording(false); setEmpty(!clip); setClips(getClips());
  }
  function toggleTake() {
    if (take.current) { stopTake(); return; }
    haltPreview.current?.(); release();
    take.current = new ClipSession(performance.now(),state.current.tone);
    setSeconds(0); setEmpty(false); setRecording(true);
  }
  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      const ms = take.current?.elapsed(performance.now()) ?? 0;
      setSeconds(Math.floor(ms / 1000));
      if (ms >= clipLimitMs) stopTake();
    },100);
    return () => window.clearInterval(id);
  },[recording]);
  function release(owner?: string, switching = false) {
    const previous = current.current;
    if (owner && previous?.owner !== owner) return;
    attempt.current++;
    ctx.current?.release();
    if (!previous) return;
    take.current?.release(performance.now());
    current.current = null;
    setVoice(null); setReleased(previous.label);
    if (previous.owner === 'camera') setCameraRelease(previous.label);
    const played = run.current;
    if (!switching && played && played.mode === (previous.owner === 'camera' ? 'camera' : 'manual') && played.changes >= 2) {
      run.current = null;
      const elapsed = performance.now() - played.at;
      track('task_complete', { mode: played.mode, duration: elapsed < 10000 ? 'under_10s' : elapsed < 30000 ? '10_to_29s' : '30s_plus' });
    }
  }
  function play(lane: number, owner: string) {
    if (current.current?.owner === owner && current.current.lane === lane) return;
    release(undefined, true);
    haltPreview.current?.();
    const mode = owner === 'camera' ? 'camera' : 'manual';
    if (run.current?.mode !== mode) start(mode);
    const token = ++attempt.current;
    const { key,tone,step } = state.current;
    const {label,notes} = chords(key)[lane];
    try {
      const audio = ctx.current ??= new InstrumentAudio();
      void audio.unlock().catch(() => { if (attempt.current === token) { release(); setAudioError(true); } });
      audio.hold(notes,tone);
      if (take.current && !take.current.hold(notes,performance.now())) stopTake();
      const next = {owner,label,lane};
      current.current = next; setVoice(next); setAudioError(false);
      const played = run.current;
      if (played) {
        if (played.lane !== null && played.lane !== lane) played.changes++;
        played.lane = lane;
      }
      if (owner === 'camera') {
        setCameraRelease('');
        if (!cameraFirst.current) {
          cameraFirst.current = true;
          track('camera_outcome', { stage: 'first_note', reason: 'success', device: device() });
        }
      }
      if (step !== null && phrase[step] === lane && (!practiceLatch.current || owner !== 'camera')) {
        const nextStep = (step+1)%phrase.length;
        practiceLatch.current = owner === 'camera';
        state.current.step = nextStep; setStep(nextStep);
        if (nextStep === 0) track('practice_complete', { mode });
      }
    } catch { release(); setAudioError(true); }
  }
  function stopCamera() {
    cameraStop.current?.(); cameraStop.current = null;
    release('camera'); setCamera('off'); setHand(null); setPinch(false); setCameraRelease('');
    handLane.current = null; handPinch.current = false; practiceLatch.current = false;
  }
  function toggleCamera() {
    if (cameraStop.current) { stopCamera(); return; }
    try { const audio = ctx.current ??= new InstrumentAudio(); void audio.unlock().catch(() => setAudioError(true)); } catch { setAudioError(true); }
    setCameraRelease('');
    if (!video.current) return;
    cameraFirst.current = false;
    start('camera');
    cameraStop.current = openHandInput(video.current,(lane,closed) => {
      if (lane !== handLane.current || !closed) practiceLatch.current = false;
      if (lane === null && handLane.current !== null) checkRelease('hand_lost');
      handLane.current = lane; handPinch.current = closed;
      setHand(lane); setPinch(closed);
      if (lane !== null && closed) play(lane,'camera');
      else release('camera');
    },next => {
      setCamera(next);
      if (next === 'ready' || next === 'denied' || next === 'unavailable') {
        track('camera_outcome', { stage: 'startup', reason: next, device: device() });
      }
      if (next === 'denied' || next === 'unavailable' || next === 'lost') {
        cameraStop.current = null; release('camera'); setHand(null); setPinch(false);
        handLane.current = null; handPinch.current = false;
      }
    });
  }
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (!/^[1-7]$/.test(e.key) || e.repeat || e.ctrlKey || e.altKey || e.metaKey || (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input, textarea, select')))) return;
      e.preventDefault(); play(Number(e.key)-1,`key-${e.key}`);
    }
    function up(e: KeyboardEvent) { release(`key-${e.key}`); }
    function blur() { release(); haltPreview.current?.(); checkRelease('focus_lost'); }
    function visibility(e: Event) { if (e.type === 'pagehide' || document.hidden) { blur(); stopTake(); stopCamera(); } }
    window.addEventListener('keydown',down); window.addEventListener('keyup',up);
    window.addEventListener('blur',blur); window.addEventListener('pagehide',visibility);
    document.addEventListener('visibilitychange',visibility);
    return () => {
      window.removeEventListener('keydown',down); window.removeEventListener('keyup',up);
      window.removeEventListener('blur',blur); window.removeEventListener('pagehide',visibility);
      document.removeEventListener('visibilitychange',visibility);
      cameraStop.current?.(); cameraStop.current = null;
      ctx.current?.dispose(); ctx.current = null;
    };
    // These handlers read the current instrument settings from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  const bank = chords(key), running = ['requesting','initializing','ready'].includes(camera);
  const output = (label: string, held: boolean) => formatMessage(held ? t.sounding : t.released,{chord:label});
  const cameraStatus = camera === 'off' ? t.cameraOff : camera === 'ready' ? hand === null ? t.noHand : pinch ? t.pinched : t.openHand : t[camera];
  const pads = <div className="pads" role="group" aria-label={t.pads}>{bank.map(({label},lane) => <button type="button" className="pad" key={lane} data-pad={lane+1} aria-pressed={voice?.lane === lane} data-target={step !== null && phrase[step] === lane}
        onPointerDown={e => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); play(lane,`pointer-${e.pointerId}`); } }}
        onPointerUp={e => release(`pointer-${e.pointerId}`)} onPointerCancel={e => release(`pointer-${e.pointerId}`)} onLostPointerCapture={e => release(`pointer-${e.pointerId}`)}
        onKeyDown={e => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); play(lane,`pad-${lane}`); } }}
        onKeyUp={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(`pad-${lane}`); } }}
        onBlur={() => release(`pad-${lane}`)} onClick={e => { if (!e.detail) { play(lane,`click-${lane}`); window.setTimeout(() => release(`click-${lane}`),160); } }}>
        {label}<span>{formatMessage(t.padKey,{key:lane+1})}</span></button>)}</div>;
  const cameraHead = <div className={exportPage ? "head" : "ss-stack"} data-tool-id="camera-play" data-capability="camera-play" data-operation="camera-play">
      <div><h2>{!exportPage || running ? t.gesture : t.manual}</h2><p>{!exportPage || running ? t.gestureHint : t.manualHint}</p></div>
      <button type="button" className="camera" data-tool-primary onClick={toggleCamera}>{running ? t.stopCamera : t.startCamera}</button>
    </div>;
  return <section id="instrument" className="stage" aria-label={t.instrument} data-tool-id="manual-play" data-capability="manual-play" data-operation="manual-play">
    {exportPage && cameraHead}
    <div className="ss-stack performance" data-camera-ready={camera === 'ready'}>
      {exportPage && pads}
      <div className="ss-body" data-aside={!exportPage || camera === 'ready' ? true : undefined}>
        <div className="camera-area" hidden={exportPage && camera !== 'ready'}>
          <div className="camera-preview" data-idle={!exportPage && camera !== 'ready'}>
            {!exportPage && camera !== 'ready' && <svg viewBox="0 0 720 390" aria-hidden="true" className="scope">
              {Array.from({length:121},(_,i) => {
                const amplitude = 2 + 94 * Math.exp(-(((i-60)/30)**2)) * Math.abs(Math.cos(i*0.21)*0.7+Math.cos(i*0.42)*0.3);
                return <path key={i} d={`M${i*6} ${195-amplitude}v${2*amplitude}`} stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>;
              })}
            </svg>}
            <video ref={video} muted playsInline aria-label={t.cameraPreview}/>
            <div className="camera-lanes" aria-hidden="true">{bank.map(({label},lane) => <span key={label} data-current={hand === lane}>{label}</span>)}</div>
          </div>
        </div>
        <div className="performance-controls">
          {!exportPage && cameraHead}
          <div className="feedback">
            <p role="status" data-tool-output data-state={voice ? 'sounding' : released ? 'released' : 'ready'}>{voice ? output(voice.label,true) : released ? output(released,false) : t.ready}</p>
            <p role="status" data-camera-status>{cameraStatus}</p>
            <p data-camera-output data-state={voice?.owner === 'camera' ? 'sounding' : cameraRelease ? 'released' : camera} data-chord={voice?.owner === 'camera' ? voice.label : cameraRelease} hidden={!running || (!cameraRelease && voice?.owner !== 'camera')}>{voice?.owner === 'camera' ? output(voice.label,true) : cameraRelease ? output(cameraRelease,false) : cameraStatus}</p>
            {camera === 'initializing' && <div><progress aria-label={t.progress}/><p>{t.cameraLoadingHint}</p></div>}
            {audioError && <p role="status">{t.audioError}</p>}
            {step !== null && <p role="status">{formatMessage(t.goal,{current:bank[phrase[step]].label,next:bank[phrase[(step+1)%phrase.length]].label})}</p>}
          </div>
          <div className="stage-actions">
            <button type="button" className="quiet" onClick={toggleTake}>{recording ? t.stopTake : t.recordTake}</button>
            {recording && <span data-recording>{formatMessage(t.recordingTime,{time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`})}</span>}
            <button type="button" className="quiet" onClick={() => { const next = step === null ? 0 : null; practiceLatch.current = false; state.current.step = next; setStep(next); if (next !== null) track('practice_start', { mode: running ? 'camera' : 'manual' }); }}>{step === null ? t.practiceOn : t.practiceOff}</button>
            <details><summary>{t.options}</summary><div className="instrument-options">
              <label>{t.key}<select value={key} onChange={e => { release(); state.current.key = Number(e.target.value); setKey(state.current.key); }}>{keys.map((k,i) => <option key={k} value={i}>{k}</option>)}</select></label>
              <label>{t.tone}<select disabled={recording} value={tone} onChange={e => { release(); state.current.tone = e.target.value as Tone; setTone(state.current.tone); }}>{(['soft','reed','bright'] as const).map(s => <option key={s} value={s}>{t[s]}</option>)}</select></label>
            </div></details>
          </div>
        </div>
      </div>
    {!exportPage && pads}
    </div>
    {empty && <p role="status">{t.noNotes}</p>}
    {clips.length > 0 && !recording && <ClipPlayer key={clips.at(-1)?.id} t={t} clips={clips} stop={haltPreview} release={release} />}
    {!recording && (exportPage || clips.length > 0) && <ClipExport t={t} clips={clips} alwaysOpen={exportPage} enabled={exportEnabled}/> }
  </section>;
}
