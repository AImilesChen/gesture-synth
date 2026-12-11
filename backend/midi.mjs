import { zipSync } from 'fflate';
import { planLimits } from './export-limits.mjs';

const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const integer = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

export function normalizeClips(body) {
  if (!exact(body, ['clips']) || !Array.isArray(body.clips) || body.clips.length < 1 || body.clips.length > planLimits.pro.clips_per_batch) return null;
  const clips = [];
  for (const clip of body.clips) {
    if (!exact(clip, ['duration_ms', 'notes']) || !integer(clip.duration_ms, 1, planLimits.pro.seconds_per_clip * 1000) ||
        !Array.isArray(clip.notes) || clip.notes.length < 1 || clip.notes.length > 4096) return null;
    const notes = [];
    for (const note of clip.notes) {
      if (!exact(note, ['start_ms', 'end_ms', 'pitch', 'velocity']) ||
          !integer(note.start_ms, 0, clip.duration_ms - 1) || !integer(note.end_ms, note.start_ms + 1, clip.duration_ms) ||
          !integer(note.pitch, 0, 127) || !integer(note.velocity, 1, 127)) return null;
      notes.push({start_ms: note.start_ms, end_ms: note.end_ms, pitch: note.pitch, velocity: note.velocity});
    }
    notes.sort((a, b) => a.pitch - b.pitch || a.start_ms - b.start_ms);
    const merged = [];
    for (const note of notes) {
      const last = merged.at(-1);
      if (last?.pitch === note.pitch && last.end_ms > note.start_ms) last.end_ms = Math.max(last.end_ms, note.end_ms);
      else merged.push(note);
    }
    clips.push({duration_ms: clip.duration_ms, notes: merged});
  }
  return clips;
}

function delta(n) {
  const bytes = [n & 127];
  for (n >>>= 7; n > 0; n >>>= 7) bytes.push((n & 127) | 128);
  return bytes.reverse();
}

export function encodeMidi(clip) {
  const events = [];
  for (const note of clip.notes) {
    events.push([note.start_ms, 0x90, note.pitch, note.velocity], [note.end_ms, 0x80, note.pitch, 0]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  // Format 0, 500 ticks/quarter and 500,000 µs/quarter: one tick per millisecond.
  const track = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20];
  let time = 0;
  for (const [at, command, pitch, velocity] of events) {
    track.push(...delta(at - time), command, pitch, velocity);
    time = at;
  }
  track.push(...delta(clip.duration_ms - time), 0xff, 0x2f, 0);
  const out = new Uint8Array(22 + track.length);
  out.set([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 1, 244, 77, 84, 114, 107]);
  new DataView(out.buffer).setUint32(18, track.length);
  out.set(track, 22);
  return out;
}

export function encodeClips(clips) {
  if (clips.length === 1) return encodeMidi(clips[0]);
  return zipSync(Object.fromEntries(clips.map((clip, i) => [`clip-${String(i + 1).padStart(2, '0')}.mid`, encodeMidi(clip)])), {mtime: new Date('2000-01-01T00:00:00Z')});
}
