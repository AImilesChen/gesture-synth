export const practicePhrase = [0, 4, 5, 3] as const;
export const keys = ['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const scale = [0,2,4,5,7,9,11];
const names = [
  ['C','D','E','F','G','A','B'], ['D♭','E♭','F','G♭','A♭','B♭','C'], ['D','E','F♯','G','A','B','C♯'],
  ['E♭','F','G','A♭','B♭','C','D'], ['E','F♯','G♯','A','B','C♯','D♯'], ['F','G','A','B♭','C','D','E'],
  ['F♯','G♯','A♯','B','C♯','D♯','E♯'], ['G','A','B','C','D','E','F♯'], ['A♭','B♭','C','D♭','E♭','F','G'],
  ['A','B','C♯','D','E','F♯','G♯'], ['B♭','C','D','E♭','F','G','A'], ['B','C♯','D♯','E','F♯','G♯','A♯'],
];
export function chords(key: number) {
  return scale.map((_, i) => ({
    label: names[key][i] + ['', 'm', 'm', '', '', 'm', 'dim'][i],
    notes: [i,i+2,i+4].map(j => 48 + key + scale[j%7] + 12 * Math.floor(j/7)),
  }));
}
export type Tone = 'soft' | 'reed' | 'bright';
export type NoteEvent = { note: number; startMs: number; durationMs: number; velocity: number };
export type Clip = { id: string; durationMs: number; events: NoteEvent[]; tone: Tone };
const profiles = {
  soft: { wave: 'sine', attack: .024, cutoff: 2200, gain: .10 },
  reed: { wave: 'triangle', attack: .035, cutoff: 1600, gain: .075 },
  bright: { wave: 'sawtooth', attack: .012, cutoff: 2300, gain: .038 },
} as const;
export class InstrumentAudio {
  private context?: AudioContext;
  private stopChord?: () => void;
  private cancelPreview?: () => void;
  unlock() {
    this.context ??= new AudioContext();
    return this.context.resume();
  }
  private voice(note: number, tone: Tone, start: number, velocity = 80) {
    const ctx = this.context!;
    const profile = profiles[tone];
    const osc = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    osc.type = profile.wave;
    osc.frequency.value = 440 * 2 ** ((note-69)/12);
    filter.frequency.value = profile.cutoff;
    filter.Q.value = .15;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(profile.gain * velocity/80, start + profile.attack);
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.onended = () => { osc.disconnect(); filter.disconnect(); gain.disconnect(); };
    osc.start(start);
    return (at: number) => {
      gain.gain.cancelAndHoldAtTime(at);
      gain.gain.setTargetAtTime(0, at, .014);
      osc.stop(at + .075);
    };
  }
  hold(notes: number[], tone: Tone) {
    this.release();
    const ctx = this.context!;
    const voices = notes.map(n => this.voice(n,tone,ctx.currentTime));
    this.stopChord = () => voices.forEach(stop => stop(ctx.currentTime));
  }
  release() { this.stopChord?.(); this.stopChord = undefined; }
  preview(clip: Clip, offsetMs: number) {
    this.pause();
    const ctx = this.context!;
    const now = ctx.currentTime;
    const voices = clip.events.filter(e => e.startMs + e.durationMs > offsetMs).map(e => {
      const start = now + Math.max(0,e.startMs - offsetMs)/1000;
      const end = now + (e.startMs + e.durationMs - offsetMs)/1000;
      const stop = this.voice(e.note,clip.tone,start,e.velocity);
      stop(end);
      return {stop,end};
    });
    this.cancelPreview = () => voices.forEach(({stop,end}) => { if (end > ctx.currentTime) stop(ctx.currentTime); });
  }
  pause() { this.cancelPreview?.(); this.cancelPreview = undefined; }
  dispose() { this.release(); this.pause(); void this.context?.close(); this.context = undefined; }
}
