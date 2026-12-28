import { describe, expect, it } from 'vitest';
import type { Form, Seite, Text } from '../src/lib/pdfformen';
import { liedAusSeiten } from '../src/lib/pdfnoten';

// Künstliche Notenzeile, Linienabstand 4, unterste Linie bei y = 100
const SP = 4;
const rechteck = (x0: number, y0: number, x1: number, y1: number): Form => ({ x0, y0, x1, y1, teile: 1, kurven: 0, punkte: [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]] });
const form = (x0: number, y0: number, b: number, h: number, teile: number, kurven: number, n: number): Form => ({ x0, y0, x1: x0 + b * SP, y1: y0 + h * SP, teile, kurven, punkte: Array.from({ length: n }, () => [x0, y0]) });
const linien = () => [0, 1, 2, 3, 4].map((i) => rechteck(50, 99.8 + i * SP, 450, 100.2 + i * SP));
const kopf = (x: number, pos: number, hohl = false) => form(x, 100 + (pos * SP) / 2 - SP / 2, 1.3, 1, hohl ? 2 : 1, 6, 11);
const hals = (x: number, pos: number) => rechteck(x + 1.3 * SP - 0.2, 100 + (pos * SP) / 2, x + 1.3 * SP + 0.2, 100 + (pos * SP) / 2 + 3.5 * SP);
const strich = (x: number) => rechteck(x, 100, x + 0.4, 116);
const t = (str: string, x: number, y = 85): Text => ({ str, x, y, breite: str.length * 4, groesse: 9 });

function seite(): Seite {
  return {
    formen: [
      ...linien(), form(53, 92, 2.6, 7.2, 4, 40, 79), // Violinschlüssel
      form(66, 106, 0.9, 2.4, 2, 5, 18), // ein b: F-Dur
      kopf(90, 1), hals(90, 1), kopf(120, 4), hals(120, 4), kopf(150, 2, true), hals(150, 2), strich(190), // F4 B4 G4(Halbe)
      kopf(200, 0), hals(200, 0), kopf(220, 0), hals(220, 0), rechteck(205, 113, 225.4, 115), // zwei Achtel mit Balken
      form(238, 104, 0.6, 2.6, 2, 0, 14), kopf(243, 4), hals(243, 4), kopf(280, 4, true), hals(280, 4), strich(330), // Auflösungszeichen gilt im ganzen Takt
      kopf(350, 1, true), strich(449),
    ],
    texte: [t('Testlied', 200, 200), t('Ein klei', 88), t('- nes', 135), t('Lied', 198), t('q = 72', 60, 150)].map((x, i) => (i === 0 ? { ...x, groesse: 20 } : x)),
  };
}

describe('PDF mit Vektornoten', () => {
  it('liest Tonhöhen, Dauern, Tonart, Text und Tempo', () => {
    const l = liedAusSeiten([seite()], 'x.pdf');
    expect(l.titel).toBe('Testlied');
    expect(l.tempo).toBe(72);
    expect(l.vorzeichen).toBe(-1);
    expect(l.takte.length).toBe(3);
    expect(l.stimmen[0].noten.map((n) => [n.midi, n.start, n.dur])).toEqual([[65, 0, 1], [70, 1, 1], [67, 2, 2], [64, 4, 0.5], [64, 4.5, 0.5], [71, 5, 1], [71, 6, 2], [65, 8, 4]]);
    expect(l.stimmen[0].noten.map((n) => n.text).filter(Boolean)).toEqual(['Ein', 'klei-', 'nes', 'Lied']);
  });
  it('lehnt Scans und fremde Notenschriften verständlich ab', () => {
    expect(() => liedAusSeiten([{ formen: [], texte: [] }], 'x.pdf')).toThrow(/Scan/);
    expect(() => liedAusSeiten([{ formen: linien(), texte: [] }], 'x.pdf')).toThrow(/Notenschrift/);
  });
});
