import { hzZuMidi } from './musik';

const MIN_HZ = 62;
const MAX_HZ = 1300;
export const FENSTER = 2048;

/** Unterhalb dieses Pegels gilt der Eingang als still */
export const STILLE = 0.002;

/** Grundtonerkennung nach dem YIN-Verfahren für einen Block von FENSTER Abtastwerten. */
export function tonhoehe(x: Float32Array, rate: number): { midi: number | null; pegel: number } {
  let e = 0;
  for (let i = 0; i < x.length; i++) e += x[i] * x[i];
  const pegel = Math.sqrt(e / x.length);
  if (pegel < STILLE) return { midi: null, pegel };

  const maxLag = Math.min(Math.floor(rate / MIN_HZ), x.length >> 1);
  const minLag = Math.max(2, Math.floor(rate / MAX_HZ));
  const w = x.length - maxLag;
  const d = new Float32Array(maxLag + 1);
  d[0] = 1;
  let summe = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i < w; i++) {
      const u = x[i] - x[i + lag];
      s += u * u;
    }
    summe += s;
    d[lag] = summe > 0 ? (s * lag) / summe : 1;
  }
  let lag = -1;
  for (let i = minLag; i < maxLag; i++) {
    if (d[i] < 0.15) {
      while (i + 1 < maxLag && d[i + 1] < d[i]) i++;
      lag = i;
      break;
    }
  }
  if (lag < 0) {
    let best = 0.3; // hauchige Töne: schwächere Periodizität noch zulassen
    for (let i = minLag; i < maxLag; i++) if (d[i] < best) { best = d[i]; lag = i; }
    if (lag < 0) return { midi: null, pegel };
  }
  const a = d[lag - 1];
  const b = d[lag];
  const c = d[lag + 1];
  const n = a + c - 2 * b;
  const fein = lag + (n > 0 ? (a - c) / (2 * n) : 0);
  return { midi: hzZuMidi(rate / fein), pegel };
}
