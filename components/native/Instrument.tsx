'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { chords, keys, practicePhrase as phrase, InstrumentAudio, type Clip, type Tone } from '../../lib/synth';
import { openHandInput, type HandState } from '../../lib/hand-input';
import { drawHand } from '../../lib/hand-overlay';
import GestureGuide from './GestureGuide';
import { formatMessage, uiStringsFor } from '../../lib/ui-strings';

import { ClipSession, clipLimitMs, getClips, saveClip } from '../../lib/clip-session';
import { track } from '../../lib/shipsite-events';
import ChordPreview from './ChordPreview';
import { useAccount } from '../AccountArea';
import ClipPlayer from './ClipPlayer';
import ClipExport from './ClipExport';

type Voice = { owner: string; label: string; lane: number };
type Camera = HandState | 'off';
export default function Instrument({ language, exportPage = false, exportEnabled = false }: {language: string; exportPage?: boolean; exportEnabled?: boolean}) {
  const t = useMemo(() => uiStringsFor(language), [language]);
  const account = useAccount();
  const paid = account.status === 'signed-in' && account.subscription;
  const [key,setKey] = useState(0), [tone,setTone] = useState<Tone>('soft');
  const [step,setStep] = useState<number|null>(null);
  const [voice,setVoice] = useState<Voice|null>(null), [released,setReleased] = useState('');
  const [audioError,setAudioError] = useState(false);
  const [camera,setCamera] = useState<Camera>('off'), [hand,setHand] = useState<number|null>(null), [pinch,setPinch] = useState(false);
  const [cameraRelease,setCameraRelease] = useState('');
  const ctx = useRef<InstrumentAudio|null>(null), current = useRef<Voice|null>(null);
  const attempt = useRef(0), cameraStop = useRef<(() => void)|null>(null), video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const skeleton = useRef<HTMLInputElement>(null);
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
    if (clip) track('clip_recorded', { mode: cameraStop.current ? 'camera' : 'manual' });
  }
  function toggleTake() {
    if (take.current) { stopTake(); return; }
    if (state.current.step === phrase.length) practice(0);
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
        const nextStep = step + 1;
        practiceLatch.current = owner === 'camera';
        state.current.step = nextStep; setStep(nextStep);
        if (nextStep === phrase.length) track('practice_complete', { mode });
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
    },(points,closed) => {
      if (overlay.current && video.current) drawHand(overlay.current,video.current,points,closed,skeleton.current?.checked);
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
  const bank = chords(key);
  const settingUp = camera === 'initializing' || camera === 'starting';
  const showVideo = settingUp || camera === 'ready';
  const running = showVideo || camera === 'requesting';
  const playingHand = voice?.owner === 'camera';
  const output = (label: string, held: boolean) => formatMessage(held ? t.sounding : t.released,{chord:label});
  const cameraStatus = camera === 'off' ? t.cameraOff : camera === 'ready' ? hand === null ? t.noHand : pinch ? playingHand ? t.pinched : t.pinchAgain : t.openHand : t[camera];
  const pads = <div className="pads" role="group" aria-label={t.pads}>{bank.map(({label},lane) => <button type="button" className="pad" key={lane} data-pad={lane+1} aria-pressed={voice?.lane === lane} data-target={step !== null && phrase[step] === lane}
        onPointerDown={e => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); play(lane,`pointer-${e.pointerId}`); } }}
        onPointerUp={e => release(`pointer-${e.pointerId}`)} onPointerCancel={e => release(`pointer-${e.pointerId}`)} onLostPointerCapture={e => release(`pointer-${e.pointerId}`)}
        onKeyDown={e => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); play(lane,`pad-${lane}`); } }}
        onKeyUp={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(`pad-${lane}`); } }}
        onBlur={() => release(`pad-${lane}`)} onClick={e => { if (!e.detail) { play(lane,`click-${lane}`); window.setTimeout(() => release(`click-${lane}`),160); } }}>
        {label}<span>{formatMessage(t.padKey,{key:lane+1})}</span></button>)}</div>;
  const done = step === phrase.length;
  const lastLane = bank.findIndex(chord => chord.label === released);
  function practice(next: number | null) {
    practiceLatch.current = false;
    state.current.step = next;
    setStep(next);
    if (next === 0) track('practice_start', {mode:running ? 'camera' : 'manual'});
  }
  const cameraHead = <div className="camera-box" data-tool-id="camera-play" data-capability="camera-play" data-operation="camera-play">
    <button type="button" className="camera" data-tool-primary onClick={toggleCamera}>{running ? t.stopCamera : t.startCamera}</button>
    <span>{t.localVideo}</span>
  </div>;
  const activeStep = step !== null && !done;
  const target = activeStep ? bank[phrase[step]].label : '';
  return <>
  <section data-clarity-mask="true" id="instrument" className="stage" aria-label={t.instrument} data-tool-id="manual-play" data-capability="manual-play" data-operation="manual-play">
    <div className="performance" data-camera-ready={showVideo} data-tracking={running} data-hand-playing={playingHand}>
      <div className="play-console">
        <div className="performance-controls">
          <h2>{done ? t.phraseComplete : activeStep ? formatMessage(t.practiceTarget,{chord:target,number:phrase[step]+1}) : running ? t.gesture : <>
            <span className="key-instruction">{formatMessage(t.hintKey,{chord:bank[0].label})}</span>
            <span className="touch-instruction">{t.hintTouch}</span>
          </>}</h2>
          {!running && <p>{t.hintBody}</p>}
          {cameraHead}
          <div className="feedback">
            <p role="status" className={running && !voice ? 'sr-only' : undefined} data-tool-output data-state={voice ? 'sounding' : released ? 'released' : 'ready'}>{voice ? output(voice.label,true) : released ? output(released,false) : running ? '' : t.ready}</p>
            <p role="status" data-camera-status>{cameraStatus}</p>
            {camera === 'ready' && <label className="skeleton-option">
              <input type="checkbox" ref={skeleton} role="switch" />{t.showSkeleton}
            </label>}
            <p data-camera-output className="sr-only" data-state={voice?.owner === 'camera' ? 'sounding' : cameraRelease ? 'released' : camera} data-chord={voice?.owner === 'camera' ? voice.label : cameraRelease} hidden={!running || (!cameraRelease && voice?.owner !== 'camera')}>{voice?.owner === 'camera' ? output(voice.label,true) : cameraRelease ? output(cameraRelease,false) : cameraStatus}</p>
            {settingUp && <div><progress aria-label={t.progress}/><p>{t.cameraLoadingHint}</p></div>}
            {audioError && <p role="status">{t.audioError}</p>}
          </div>
          {running && <GestureGuide t={t} active={camera !== 'ready' ? -1 : hand === null ? 0 : playingHand ? 2 : 1}/>}
        </div>
        <div className="camera-area" hidden={!showVideo}>
          <div className="camera-preview">
            <video ref={video} muted playsInline aria-label={t.cameraPreview}/>
            <canvas ref={overlay} className="hand-overlay" aria-hidden="true"/>
          </div>
          <div className="camera-chords" aria-hidden="true">{bank.map(({label},lane) =>
            <span key={lane} data-current={hand === lane}>{label}</span>)}</div>
        </div>
        {!showVideo && <ChordPreview root={key} lane={voice?.lane ?? Math.max(0,lastLane)} tone={tone} held={!!voice} played={lastLane>=0} t={t}/>}
      </div>
      {pads}
      <div className="stage-actions">
        <div className="practice-controls">
          <button type="button" id="guided-practice" className="coach" onClick={() => practice(activeStep ? null : 0)}>
            {done ? t.practiceAgain : activeStep ? t.practiceOff : t.practiceOn}
          </button>
          <ol className="phrase-strip" aria-label={t.practiceLabel}>
            {phrase.map((lane,i) => <li key={lane} data-past={step!==null && step>i} aria-current={i===step?'step':undefined}>
              <span>{bank[lane].label}</span><kbd>{lane+1}</kbd>
            </li>)}
          </ol>
        </div>
        <button id="record-control" type="button" className="take-control" aria-pressed={recording} onClick={toggleTake}>
          {recording ? t.stopTake : done ? t.practiceRecord : t.recordTake}
        </button>
        <details className="tone-settings"><summary>{t.soundSettings}</summary><div className="instrument-options">
          <label>{t.key}<select value={key} onChange={e => { release(); setReleased(''); setCameraRelease(''); state.current.key = Number(e.target.value); setKey(state.current.key); if(step!==null) practice(null); }}>{keys.map((k,i) => <option key={k} value={i}>{k}</option>)}</select></label>
          <label>{t.tone}<select disabled={recording} value={tone} onChange={e => { release(); state.current.tone = e.target.value as Tone; setTone(state.current.tone); }}>{(['soft','reed','bright'] as const).map(s => <option key={s} value={s}>{t[s]}</option>)}</select></label>
        </div></details>
      </div>
      <div className="stage-hints">
        <p role="status">{done ? t.practiceDone : activeStep ? <>
          {formatMessage(t.practiceStep,{step:step+1})} · {step+1 === phrase.length ? formatMessage(t.practiceLast,{chord:target}) : formatMessage(t.goal,{current:target,next:bank[phrase[step+1]].label})}
        </> : t.practiceExample}</p>
        {recording ? <span data-recording>{formatMessage(t.recordingTime,{time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`})}</span> : <p>{t.recordTip}</p>}
      </div>
    </div>
    {recording && <p>{t.clipLimit}</p>}
    {empty && <p role="status">{t.noNotes}</p>}
    {clips.length > 0 && !recording && <ClipPlayer key={clips.at(-1)?.id} t={t} clips={clips} stop={haltPreview} release={release} />}
    {!recording && (exportPage || clips.length > 0) && <ClipExport t={t} clips={clips} alwaysOpen={exportPage} enabled={exportEnabled}/> }
  </section>
  {!exportPage && exportEnabled && !recording && <div className="midi-bridge">
    {account.status === 'loading' ? <span>{t.clipCheck}</span> : paid ? <><strong>{t.activePro}</strong>{clips.length ? <button type="button" onClick={()=>{
      const target=document.getElementById('clip-export');
      if(target instanceof HTMLDetailsElement){target.open=true;target.querySelector('summary')?.focus();target.scrollIntoView({block:'nearest'});}
    }}>{t.midiExport}</button> : <span>{t.activeHint}</span>}</> : <>
      <span><strong>{t.midiPrompt}</strong> {t.midiBenefit}</span>
      <a key={clips.length?'result':'page'} href="/pricing/" data-shipsite-paywall="true" data-shipsite-offer="pro"
        data-shipsite-cta="true" data-shipsite-moment={clips.length?'result':'page'} data-shipsite-variant={clips.length?'after_clip':'instrument'}>{t.planPrice}</a>
    </>}
  </div>}
  </>;
}
