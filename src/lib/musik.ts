import type { Lied, Note, Profil, Sprache, Takt } from '../types';

/** Notennamen im Quintenzirkel, beginnend bei Ges (6 b) */
const QUINTENZIRKEL = ['Ges', 'Des', 'As', 'Es', 'B', 'F', 'C', 'G', 'D', 'A', 'E', 'H', 'Fis', 'Cis', 'Gis', 'Dis', 'Ais', 'Eis', 'His'];

/** Deutscher Notenname mit Oktave, z. B. Es4 (mittleres C = C4) */
export function notenName(midi: number, vorzeichen = 0): string {
  const m = Math.round(midi);
  // Schreibweise wählen, die der Tonart am nächsten liegt: in g-Moll Fis statt Ges, aber B statt Ais
  const unten = Math.max(-6, Math.min(-1, vorzeichen - 3));
  let q = (((m * 7) % 12) + 12) % 12;
  if (q - 12 >= unten) q -= 12;
  return QUINTENZIRKEL[q + 6] + (Math.floor(m / 12) - 1);
}

/** Vorzeichen der Tonart nach einer Verschiebung um Halbtöne */
export function vorzeichenNach(vorzeichen: number, halbtoene: number): number {
  const v = (((vorzeichen + halbtoene * 7) % 12) + 12) % 12;
  return v > 6 ? v - 12 : v;
}

export const midiZuHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
export const hzZuMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);
export const neueId = () => crypto.randomUUID();

export function taktIndex(takte: Takt[], beat: number): number {
  let i = takte.findIndex((t) => beat < t.start + t.laenge - 1e-6);
  if (i < 0) i = takte.length - 1;
  return i;
}

/** Noten, die tatsächlich gesungen werden (ohne als Pause markierte Takte) */
export function gesungeneNoten(lied: Lied): Note[] {
  return (lied.stimmen[lied.stimme]?.noten ?? []).filter((n) => !lied.takte[taktIndex(lied.takte, n.start)]?.pause);
}

export function umfangVon(noten: Note[]): { tief: number; hoch: number } | null {
  if (!noten.length) return null;
  const m = noten.map((n) => n.midi);
  return { tief: Math.min(...m), hoch: Math.max(...m) };
}

/**
 * Sucht die Verschiebung, bei der das Lied am besten in den Stimmumfang passt.
 * nurTonart legt die Tonart fest, dann wird nur die Oktave gesucht.
 * An beiden Rändern bleibt etwas Reserve. Oktaven zählen nicht als Tonartwechsel.
 */
export function tonartVorschlag(lied: Lied, profil: Profil, nurTonart?: number): { halbtoene: number; ausserhalb: number } | null {
  if (profil.tief == null || profil.hoch == null) return null;
  const noten = gesungeneNoten(lied);
  if (!noten.length) return null;
  const spanne = profil.hoch - profil.tief;
  const unten = profil.tief + Math.min(2, spanne * 0.1);
  const oben = profil.hoch - Math.min(3, spanne * 0.15);
  let best = { halbtoene: 0, ausserhalb: Infinity, kosten: Infinity };
  for (let o = -3; o <= 3; o++) {
    for (let s = nurTonart ?? -6; s <= (nurTonart ?? 5); s++) {
      const t = o * 12 + s;
      let ausserhalb = 0;
      let kosten = Math.abs(s) * 0.05 + Math.abs(o) * 0.001;
      for (const n of noten) {
        const m = n.midi + t;
        if (m < profil.tief || m > profil.hoch) ausserhalb++;
        kosten += (Math.max(0, unten - m) + Math.max(0, m - oben)) * Math.max(0.25, n.dur);
      }
      if (kosten < best.kosten) best = { halbtoene: t, ausserhalb, kosten };
    }
  }
  return { halbtoene: best.halbtoene, ausserhalb: best.ausserhalb };
}

/** Beschreibt eine Verschiebung getrennt nach Oktave und Tonart */
export function verschiebungText(t: number): string {
  if (t === 0) return 'Originallage';
  let o = Math.round(t / 12);
  let s = t - o * 12;
  if (s === 6 ) { o += 1; s = -6; }
  const teile: string[] = [];
  if (s) teile.push(`${Math.abs(s)} ${Math.abs(s) === 1 ? 'Halbton' : 'Halbtöne'} ${s > 0 ? 'höher' : 'tiefer'}`);
  if (o) teile.push(`${Math.abs(o)} ${Math.abs(o) === 1 ? 'Oktave' : 'Oktaven'} ${o > 0 ? 'höher' : 'tiefer'}`);
  return teile.join(', ');
}

const EN = new Set('the you and i my me to is it of what do love that was be have your when with for all how sweet'.split(' '));
const DE = new Set('der die das und ich du ist nicht ein eine mein dein wir es mit zu den auf wie im von sich so'.split(' '));

export function spracheRaten(noten: Note[]): Sprache {
  let en = 0;
  let de = 0;
  for (const n of noten) {
    const w = (n.text ?? '').toLowerCase().replace(/[^a-zäöüß]/g, '');
    if (EN.has(w)) en++;
    if (DE.has(w)) de++;
    if (/[äöüß]/.test(w)) de += 2;
  }
  return en > de ? 'en' : 'de';
}
