import type { Lied, Note, Takt } from '../types';

const NAMEN: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, h: 11 };

/** Kurzschrift: Ton + Oktave + Dauer in Vierteln, z. B. "g4:2". "r:1" ist eine Pause. */
function lied(id: string, titel: string, urheber: string, tempo: number, vorzeichen: number, schlaege: number, auftakt: number, melodie: string, text: string, sprache: 'de' | 'en', art: Lied['art'] = 'beispiel'): Lied {
  const silben = text.split(/\s+/).filter(Boolean);
  const noten: Note[] = [];
  let pos = 0;
  for (const z of melodie.trim().split(/\s+/)) {
    const m = /^(r|([a-h])(is|es)?(\d))(~)?:([\d.]+)$/.exec(z);
    if (!m) throw new Error(`Unlesbare Note: ${z}`);
    const dur = parseFloat(m[6]);
    if (m[1] !== 'r') {
      const midi = 12 * (Number(m[4]) + 1) + NAMEN[m[2]] + (m[3] === 'is' ? 1 : m[3] === 'es' ? -1 : 0);
      // ~ = weiterer Ton auf derselben Silbe
      noten.push({ id: `${id}-${noten.length}`, midi, start: pos, dur, text: m[5] ? undefined : silben.shift() });
    }
    pos += dur;
  }
  if (silben.length) throw new Error(`${titel}: Silben übrig: ${silben.join(' ')}`);
  const takte: Takt[] = [];
  for (let p = 0; p < pos - 1e-6;) {
    const laenge = p === 0 && auftakt ? auftakt : schlaege;
    takte.push({ nummer: String(takte.length + (auftakt ? 0 : 1)), start: p, laenge, schlaege, schlagLaenge: 1 });
    p += laenge;
  }
  return { id, titel, urheber, tempo, vorzeichen, takte, stimmen: [{ name: 'Gesang', noten }], stimme: 0, transponiert: 0, sprache, angelegt: 0, art };
}

export const BEISPIELE: Lied[] = [
  lied('bsp-entchen', 'Alle meine Entchen', 'Volkslied', 100, 0, 4, 0,
    'c4:1 d4:1 e4:1 f4:1 g4:2 g4:2 a4:1 a4:1 a4:1 a4:1 g4:4 a4:1 a4:1 a4:1 a4:1 g4:4 f4:1 f4:1 f4:1 f4:1 e4:2 e4:2 g4:1 g4:1 g4:1 g4:1 c4:4',
    'Al- le mei- ne Ent- chen schwim- men auf dem See, schwim- men auf dem See, Köpf- chen in das Was- ser, Schwänz- chen in die Höh.', 'de'),
  lied('bsp-freude', 'Freude, schöner Götterfunken', 'Ludwig van Beethoven, Friedrich Schiller', 100, 2, 4, 0,
    `fis4:1 fis4:1 g4:1 a4:1 a4:1 g4:1 fis4:1 e4:1 d4:1 d4:1 e4:1 fis4:1 fis4:1.5 e4:0.5 e4:2
     fis4:1 fis4:1 g4:1 a4:1 a4:1 g4:1 fis4:1 e4:1 d4:1 d4:1 e4:1 fis4:1 e4:1.5 d4:0.5 d4:2`,
    'Freu- de, schö- ner Göt- ter- fun- ken, Toch- ter aus E- ly- si- um, wir be- tre- ten feu- er- trun- ken, Himm- li- sche, dein Hei- lig- tum!', 'de'),
  lied('bsp-grace', 'Amazing Grace', 'Traditional, Text: John Newton', 80, 1, 3, 1,
    `d4:1 g4:2 h4:0.5 g4~:0.5 h4:2 a4:1 g4:2 e4:1 d4:2 d4:1 g4:2 h4:0.5 g4~:0.5 h4:2 a4:1 d5:3 r:2
     h4:1 d5:2 h4:0.5 g4~:0.5 h4:2 a4:1 g4:2 e4:1 d4:2 d4:1 g4:2 h4:0.5 g4~:0.5 h4:2 a4:1 g4:3 r:2`,
    'A- ma- zing grace, how sweet the sound that saved a wretch like me! I once was lost, but now am found, was blind, but now I see.', 'en'),
];

/** Einsingübung als Lied: Muster wird schrittweise nach oben verschoben */
export function uebungsLied(id: string, titel: string, muster: [stufe: number, dauer: number][], silben: string[], grundton: number, schritte: number, tempo: number): Lied {
  const noten: Note[] = [];
  const takte: Takt[] = [];
  const laenge = muster.reduce((s, [, d]) => s + d, 0);
  const takt = Math.ceil((laenge + 1) / 4) * 4;
  for (let k = 0; k < schritte; k++) {
    let pos = k * takt;
    muster.forEach(([st, d], i) => {
      noten.push({ id: `${id}-${k}-${i}`, midi: grundton + k + st, start: pos, dur: d, text: silben[i] });
      pos += d;
    });
    for (let t = 0; t < takt; t += 4) takte.push({ nummer: String(takte.length + 1), start: k * takt + t, laenge: 4, schlaege: 4, schlagLaenge: 1 });
  }
  return { id, titel, tempo, vorzeichen: 0, takte, stimmen: [{ name: 'Übung', noten }], stimme: 0, transponiert: 0, sprache: 'de', angelegt: 0, art: 'uebung' };
}
