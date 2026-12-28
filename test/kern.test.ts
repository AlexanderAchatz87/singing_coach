import { describe, expect, it } from 'vitest';
import { auswerten, sollNoten } from '../src/lib/auswertung';
import { BEISPIELE } from '../src/lib/lieder';
import { ablauf, liedAusMusicXml } from '../src/lib/musicxml';
import { notenName, tonartVorschlag, verschiebungText, vorzeichenNach } from '../src/lib/musik';
import { tippsErstellen, vokalVon } from '../src/lib/tipps';
import { tonhoehe } from '../src/lib/tonhoehe';
import type { Lied, Messpunkt } from '../src/types';

/** Simulierte Stimme: cent(noteIndex, Sekunden in der Note, Dauer) */
function singen(l: Lied, cent: (i: number, t: number, d: number) => number | null, verzug = 0): Messpunkt[] {
  const noten = sollNoten(l, { vonTakt: 0, bisTakt: l.takte.length - 1, tempoFaktor: 1 });
  const ende = noten[noten.length - 1];
  const p: Messpunkt[] = [];
  for (let t = -0.4; t < ende.start + ende.dauer + 0.5; t += 1024 / 48000) {
    const i = noten.findIndex((n) => t - verzug >= n.start && t - verzug < n.start + n.dauer);
    const c = i < 0 ? null : cent(i, t - verzug - noten[i].start, noten[i].dauer);
    p.push({ t, midi: c == null ? null : noten[i].midi + c / 100, pegel: c == null ? 0.001 : 0.05 });
  }
  return p;
}
const ganz = (l: Lied) => sollNoten(l, { vonTakt: 0, bisTakt: l.takte.length - 1, tempoFaktor: 1 });

describe('Tonhöhe', () => {
  for (const rate of [44100, 48000]) for (const hz of [82.4, 146.8, 220, 440, 987.8]) {
    it(`${hz} Hz bei ${rate}`, () => {
      const x = new Float32Array(2048).map((_, i) => 0.05 * [1, 0.7, 0.5, 0.3, 0.2].reduce((s, a, k) => s + a * Math.sin((2 * Math.PI * hz * (k + 1) * i) / rate + k), 0));
      const r = tonhoehe(x, rate);
      expect(Math.abs(r.midi! - (69 + 12 * Math.log2(hz / 440)))).toBeLessThan(0.05);
    });
  }
  it('erkennt Rauschen und Stille nicht als Ton', () => {
    let s = 1;
    const rausch = new Float32Array(2048).map(() => { s = (s * 16807) % 2147483647; return (s / 2147483647 - 0.5) * 0.2; });
    expect(tonhoehe(rausch, 48000).midi).toBeNull();
    expect(tonhoehe(new Float32Array(2048), 48000).midi).toBeNull();
  });
  it('findet den Grundton auch, wenn er schwächer ist als der Oberton', () => {
    const x = new Float32Array(2048).map((_, i) => 0.02 * Math.sin((2 * Math.PI * 130.8 * i) / 48000) + 0.1 * Math.sin((2 * Math.PI * 261.6 * i) / 48000) + 0.05 * Math.sin((2 * Math.PI * 392.4 * i) / 48000));
    expect(tonhoehe(x, 48000).midi!).toBeCloseTo(48, 1);
  });
});

describe('Auswertung', () => {
  const l = BEISPIELE[2];
  it('sauber gesungen, eine Oktave tiefer und mit Verzögerung', () => {
    const a = auswerten(ganz(l), singen(l, () => -1200 + 8, 0.14), 50);
    expect(a.treffer).toBe(1);
    expect(a.oktave).toBe(-1);
    expect(a.halten!).toBeGreaterThan(0.95);
    expect(Math.abs(a.versatz - 0.14)).toBeLessThan(0.03);
    expect(a.einsaetze).toBe(1);
  });
  it('erkennt zu tiefe Töne und Stufen', () => {
    const p = singen(l, () => -42);
    expect(auswerten(ganz(l), p, 50).treffer).toBe(1);
    const streng = auswerten(ganz(l), p, 25);
    expect(streng.treffer).toBe(0);
    expect(streng.noten[0].status).toBe('tief');
  });
  it('unterscheidet Vibrato von Schwankung', () => {
    const v = auswerten(ganz(l), singen(l, (_, t) => 35 * Math.sin(2 * Math.PI * 5.5 * t)), 50).noten.find((n) => n.dauer > 1.4)!;
    expect(v.vibrato).toBe(true);
    expect(v.gehalten!).toBeGreaterThan(0.9);
    const w = auswerten(ganz(l), singen(l, (_, t) => 60 * Math.sin(2 * Math.PI * 1.7 * t)), 50).noten.find((n) => n.dauer > 1.4)!;
    expect(w.vibrato).toBe(false);
    expect(w.schwankung!).toBeGreaterThan(28);
  });
  it('fehlende Stimme', () => {
    const a = auswerten(ganz(l), singen(l, () => null), 50);
    expect(a.treffer).toBe(0);
    expect(a.warnungen.length).toBe(1);
  });
  it('absinkende Phrasenenden führen zum Atemtipp', () => {
    const e = BEISPIELE[0];
    // In "Alle meine Entchen" gibt es keine Pausen, daher Pausen einfügen
    const mitPausen: Lied = { ...e, stimmen: [{ name: 'x', noten: e.stimmen[0].noten.map((n) => (n.dur >= 2 ? { ...n, dur: n.dur - 0.7 } : n)) }] };
    const p = singen(mitPausen, (_, t, d) => (d > 0.7 ? -90 * (t / d) : 0));
    const t = tippsErstellen(auswerten(ganz(mitPausen), p, 50), p, 'de');
    expect(t[0].id).toBe('phrasenende');
    expect(t[0].bereich).toBe('Atmung');
  });
  it('schlechter Vokal führt zum Mundtipp, sauberer Gesang zu keinem', () => {
    const f = BEISPIELE[1];
    const n = ganz(f);
    const p = singen(f, (i) => (vokalVon(n[i].note.text, 'de') === 'e/i' ? 80 : 0));
    expect(tippsErstellen(auswerten(n, p, 50), p, 'de').some((t) => t.id === 'vokal' && t.vermutung)).toBe(true);
    const q = singen(f, () => 5);
    expect(tippsErstellen(auswerten(n, q, 50), q, 'de')).toEqual([]);
  });
});

describe('Musik', () => {
  it('Namen und Tonarten', () => {
    expect(notenName(70, -2)).toBe('B4');
    expect(notenName(71)).toBe('H4');
    expect(vorzeichenNach(-2, 2)).toBe(0);
    expect(vorzeichenNach(0, -1)).toBe(5);
    expect(verschiebungText(-14)).toBe('2 Halbtöne tiefer, 1 Oktave tiefer');
  });
  it('schlägt eine passende Lage vor', () => {
    const v = tonartVorschlag(BEISPIELE[2], { tief: 43, hoch: 62, stufe: 0, melodieLautstaerke: 1, metronom: true })!;
    expect(v.ausserhalb).toBe(0);
    expect(v.halbtoene).toBeLessThan(-6);
  });
});

const note = (s: string, o: number, d: number, extra = '') => `<note><pitch><step>${s}</step><octave>${o}</octave></pitch><duration>${d}</duration><voice>1</voice>${extra}</note>`;
const datei = (takte: string[]) => `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1">${takte.map((t, i) => `<measure number="${i + 1}">${t}</measure>`).join('')}</part></score-partwise>`;

describe('MusicXML', () => {
  const kopf = '<attributes><divisions>1</divisions><key><fifths>-2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes><direction><sound tempo="64"/></direction>';
  it('D.S. al Coda', () => {
    const l = liedAusMusicXml(datei([
      kopf + note('C', 4, 4),
      '<direction><direction-type><segno/></direction-type></direction>' + note('D', 4, 4),
      note('E', 4, 4) + '<direction><direction-type><words>To Coda</words></direction-type></direction>',
      note('F', 4, 4) + '<direction><direction-type><words>D.S. al Coda</words></direction-type></direction>',
      '<direction><direction-type><coda/></direction-type></direction>' + note('G', 4, 4),
    ]), 'x.xml');
    expect(l.takte.map((t) => t.nummer)).toEqual(['1', '2', '3', '4', '2', '3', '5']);
    expect(l.tempo).toBe(64);
  });
  it('Wiederholung mit zwei Klammern', () => {
    const t = (x = {}) => ({ nummer: '', laenge: 4, schlaege: 4, schlagLaenge: 1, ...x });
    expect(ablauf([t(), t({ klammer: [1], wdhEnde: 2 }), t({ klammer: [2] }), t()])).toEqual([0, 1, 0, 2, 3]);
  });
  it('Bindebögen, Silben, Akkorde, mehrere Zeilen', () => {
    const l = liedAusMusicXml(datei([
      kopf + note('C', 5, 2, '<staff>1</staff><lyric><syllabic>begin</syllabic><text>Sor</text></lyric>') + note('D', 5, 2, '<tie type="start"/><staff>1</staff><lyric><syllabic>end</syllabic><text>ry</text></lyric>')
        + '<backup><duration>4</duration></backup>' + note('C', 3, 4, '<staff>2</staff>') + `<note><chord/><pitch><step>E</step><octave>3</octave></pitch><duration>4</duration><voice>1</voice><staff>2</staff></note>`,
      note('D', 5, 4, '<tie type="stop"/><staff>1</staff>'),
    ]), 'x.xml');
    expect(l.stimmen.length).toBe(2);
    expect(l.stimme).toBe(0);
    expect(l.stimmen[0].noten.map((n) => [n.midi, n.dur, n.text])).toEqual([[72, 2, 'Sor-'], [74, 6, 'ry']]);
    expect(l.stimmen[1].noten.map((n) => n.midi)).toEqual([52]);
  });
});
