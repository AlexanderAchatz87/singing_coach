import { describe, expect, it } from 'vitest';
import { abgleichen, brauchbar, Klangbild } from '../src/lib/abgleich';
import { BEISPIELE } from '../src/lib/lieder';
import { spurAusAbgleich } from '../src/lib/tabton';
import type { Lied } from '../src/types';

const RATE = 44100;
/** Lied als Klang: obertonreiche Melodie, Bass und Schläge, Tempo wird langsamer */
function klang(lied: Lied, dreh: number, vorspiel: number, bisSekunde = Infinity) {
  const s = (60 / lied.tempo) * 1.1;
  const zeit = (b: number) => vorspiel + b * s + 0.0015 * b * b;
  const letzter = lied.takte[lied.takte.length - 1];
  const n = Math.floor(Math.min(bisSekunde, zeit(letzter.start + letzter.laenge) + 1) * RATE);
  const x = new Float32Array(n);
  const ton = (midi: number, a: number, e: number, laut: number) => {
    const f = 440 * 2 ** ((midi - 69) / 12);
    for (let i = Math.floor(a * RATE); i < Math.min(n, e * RATE); i++) {
      const t = i / RATE - a;
      const h = Math.min(1, t / 0.02, (e - i / RATE) / 0.02) * laut;
      for (let o = 1; o <= 4; o++) x[i] += (h / o) * Math.sin(2 * Math.PI * f * o * t);
    }
  };
  for (const q of lied.stimmen[lied.stimme].noten) ton(q.midi + dreh - 12, zeit(q.start), zeit(q.start + q.dur) - 0.04, 0.2);
  for (let b = 0; b < letzter.start + letzter.laenge; b++) {
    ton(36 + dreh, zeit(b), zeit(b) + 0.15, 0.2);
    for (let i = 0; i < 900; i++) { const p = Math.floor(zeit(b) * RATE) + i; if (p < n) x[p] += Math.sin(i * i * 12.9898) * 0.3 * (1 - i / 900); }
  }
  const k = new Klangbild(RATE);
  for (let i = 0; i + 1024 <= n; i += 1024) k.block(x.slice(i, i + 1024), x.slice(i, i + 1024), (i + 1024) / RATE);
  return { klang: k.fertig(), zeit };
}

describe('Automatischer Abgleich', () => {
  const lied = BEISPIELE[2];
  it('findet Takte und Tonart trotz Vorspiel und Tempowechsel', () => {
    const { klang: k, zeit } = klang(lied, 3, 6);
    const a = abgleichen(lied, k);
    expect(a.halbtoene).toBe(3);
    lied.takte.forEach((t, i) => expect(Math.abs(a.marken[i] - zeit(t.start))).toBeLessThan(0.12));
    expect(brauchbar(lied, a)).toBe(true);
  }, 30000);
  it('übernimmt nur, was das Video enthält', () => {
    const { klang: k, zeit } = klang(lied, 0, 2, 30);
    const a = abgleichen(lied, k);
    // Endet das Video vor dem Lied, darf nichts abstürzen und nichts dahinter liegen
    const s = spurAusAbgleich(lied, 'x', a, 30);
    if (s) { expect(s.marken[s.marken.length - 1]).toBeLessThan(30); expect(Math.abs(s.marken[2] - zeit(lied.takte[s.abTakt + 2].start))).toBeLessThan(0.15); }
    expect(a.marken).toHaveLength(lied.takte.length + 1);
  }, 30000);
  it('lehnt ein falsches Lied ab', () => {
    const { klang: k } = klang(BEISPIELE[1], 0, 3);
    expect(spurAusAbgleich(lied, 'x', abgleichen(lied, k), 60)).toBeNull();
    expect(spurAusAbgleich(BEISPIELE[0], 'x', abgleichen(BEISPIELE[0], k), 60)).toBeNull();
  }, 30000);
  it('kommt mit Stille zurecht', () => {
    const k = new Klangbild(RATE);
    for (let i = 0; i < 900; i++) k.block(new Float32Array(1024), new Float32Array(1024), (i * 1024) / RATE);
    expect(k.stumm).toBe(true);
    expect(spurAusAbgleich(lied, 'x', abgleichen(lied, k.fertig()), 20)).toBeNull();
  }, 30000);
});
