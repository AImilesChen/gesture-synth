export const preferenceKey = 'gesture.analytics.v1';
export const lifetime = 180 * 86400000;
export type Preference = 'allow' | 'reject';

export function preference(now = Date.now()): Preference | null {
  try {
    const entry = JSON.parse(localStorage.getItem(preferenceKey) || 'null');
    if (entry && (entry.choice === 'allow' || entry.choice === 'reject') &&
        Number.isFinite(entry.until) && entry.until > now && entry.until <= now + lifetime) return entry.choice;
    localStorage.removeItem(preferenceKey);
  } catch { /* No storage means no consent. */ }
  return null;
}

export function remember(choice: Preference): boolean {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({choice, until: Date.now() + lifetime}));
    return preference() === choice;
  } catch { return false; }
}

export function measurePage(path: string) {
  return path === '/' || /^\/(?:pricing|how-to-play|recording|chords)\/?$/.test(path);
}
