import type { Clip, NoteEvent, Tone } from './synth';

export const clipLimitMs = 120_000;
export class ClipSession {
  private held?: { notes: number[]; startMs: number };
  private events: NoteEvent[] = [];
  constructor(private started: number, private tone: Tone) {}
  elapsed(now: number) { return Math.min(clipLimitMs, Math.max(0, Math.round(now - this.started))); }
  hold(notes: number[], now: number) {
    this.release(now);
    if (this.events.length + notes.length > 4096) return false;
    this.held = { notes, startMs: this.elapsed(now) };
    return true;
  }
  release(now: number) {
    const held = this.held;
    this.held = undefined;
    if (!held) return;
    const durationMs = this.elapsed(now) - held.startMs;
    if (durationMs > 0) for (const note of held.notes) this.events.push({ note, startMs: held.startMs, durationMs, velocity: 80 });
  }
  finish(now: number, id: string): Clip | null {
    this.release(now);
    return this.events.length ? { id, tone: this.tone, events: this.events, durationMs: this.elapsed(now) } : null;
  }
}

// Tab-scoped storage restores a take after returning from hosted checkout.
const storageKey = 'gesture-synth.clips.v1';
let clips: Clip[] = [];
let didLoad = false;
export function clipsStored() {
  try { return sessionStorage.getItem(storageKey) === JSON.stringify(clips); }
  catch { return false; }
}
export function getClips(): Clip[] {
  if (!didLoad && typeof window !== 'undefined') try {
    didLoad = true;
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? 'null');
    if (Array.isArray(stored)) clips = stored;
  } catch { /* Memory still works if storage is unavailable. */ }
  return clips;
}
export function saveClip(session: ClipSession, now: number) {
  const clip = session.finish(now, crypto.randomUUID());
  if (clip) {
    clips = [...getClips(), clip].slice(-20);
    try { window.sessionStorage.removeItem('gesture-synth.export.v1'); } catch { /* In-memory recording. */ }
    try { window.sessionStorage.setItem(storageKey, JSON.stringify(clips)); } catch { /* Keep the in-memory copy. */ }
  }
  return clip;
}
