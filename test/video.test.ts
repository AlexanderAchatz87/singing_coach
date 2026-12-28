import { describe, expect, it } from 'vitest';
import { auswerten, sollNoten } from '../src/lib/auswertung';
import { BEISPIELE } from '../src/lib/lieder';
import { auffaelligeTakte, Videouhr, youtubeId, Zeitkarte } from '../src/lib/youtube';

const lied = BEISPIELE[0];
const spur = (marken: number[], abTakt = 0) => ({ id: 'x', abTakt, marken, halbtoene: 0 });

describe('YouTube', () => {
  it('erkennt die üblichen Links', () => {
    for (const l of ['https://www.youtube.com/watch?v=abcDEF_-123&t=30s', 'youtu.be/abcDEF_-123?si=x', 'https://m.youtube.com/shorts/abcDEF_-123', 'https://music.youtube.com/watch?v=abcDEF_-123', 'https://www.youtube.com/embed/abcDEF_-123', 'abcDEF_-123']) expect(youtubeId(l)).toBe('abcDEF_-123');
    for (const l of ['https://vimeo.com/123', 'https://evil.com/watch?v=abcDEF_-123', 'hallo', 'https://youtube.com/watch?v=kurz']) expect(youtubeId(l)).toBeNull();
  });
  it('glättet ruckweise, verspätete Meldungen', () => {
    const u = new Videouhr();
    let max = 0;
    for (let t = 0; t < 10; t += 0.03) {
      // YouTube aktualisiert nur alle 250 ms, mit 0 bis 60 ms Verspätung
      u.melden(t, Math.max(0.01, Math.floor(t / 0.25) * 0.25 + 5), 1);
      if (t > 3) max = Math.max(max, Math.abs(u.zeit(t) - (t + 5)));
    }
    expect(max).toBeLessThan(0.05);
    expect(u.spruenge).toBe(0);
  });
  it('bleibt bei Pausen stehen und erkennt Sprünge', () => {
    const u = new Videouhr();
    let v = 20;
    let t = 0;
    const lauf = (d: number, laeuft: boolean) => { for (const e = t + d; t < e; t += 0.03) { if (laeuft) v += 0.03; u.melden(t, v, 1); } };
    lauf(3, true);
    lauf(5, false);
    expect(u.laeuft(t)).toBe(false);
    expect(u.zeit(t)).toBeCloseTo(v, 1);
    lauf(2, true);
    expect(Math.abs(u.zeit(t) - v)).toBeLessThan(0.05);
    expect(u.spruenge).toBe(0);
    v += 10; lauf(1, true);
    expect(u.spruenge).toBe(1);
    v -= 15; lauf(1, true);
    expect(u.spruenge).toBe(2);
    expect(Math.abs(u.zeit(t) - v)).toBeLessThan(0.05);
  });
  it('folgt Tempowechseln und gleicht ungenaues Klopfen aus', () => {
    const echt = (b: number) => 12 + b * 0.6 + 0.0008 * b * b; // wird allmählich langsamer
    const zittern = [0.04, -0.03, 0.02, -0.04, 0.03, 0.01, -0.02, 0.04, -0.04, 0.02];
    const k = new Zeitkarte(lied, spur(lied.takte.map((t, i) => echt(t.start) + zittern[i])));
    for (let b = 0; b < 40; b += 1.5) {
      expect(Math.abs(k.video(b) - echt(b))).toBeLessThan(0.06);
      expect(k.viertel(k.video(b))).toBeCloseTo(b, 6);
    }
  });
  it('meldet verklopfte Takte', () => {
    const m = lied.takte.map((_, i) => 5 + i * 2.4);
    expect(auffaelligeTakte(lied, spur(m))).toEqual([]);
    m[4] += 1;
    expect(auffaelligeTakte(lied, spur(m))).toEqual([3, 4]);
  });
  it('bemerkt eine Aufnahme in anderer Tonart', () => {
    const n = sollNoten(lied, { vonTakt: 0, bisTakt: 9, tempoFaktor: 1 });
    const p = [];
    for (let t = 0; t < 25; t += 0.0213) { const x = n.find((q) => t >= q.start && t < q.start + q.dauer); p.push({ t, midi: x ? x.midi - 3 : null, pegel: 0.05 }); }
    expect(auswerten(n, p, 50).warnungen.join()).toMatch(/3 Halbtöne tiefer/);
  });
});
