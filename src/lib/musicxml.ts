import { strFromU8, unzipSync } from 'fflate';
import type { Lied, Note, Stimme, Takt } from '../types';
import { neueId, spracheRaten } from './musik';

export interface RohNote { midi: number; start: number; dur: number; text?: string; bindetAn: boolean; bindetWeiter: boolean }
export interface RohTakt {
  nummer: string;
  laenge: number;
  schlaege: number;
  schlagLaenge: number;
  wdhAnfang?: boolean;
  wdhEnde?: number;
  klammer?: number[];
  segno?: boolean;
  coda?: boolean;
  zurCoda?: boolean;
  fine?: boolean;
  dalSegno?: boolean;
  daCapo?: boolean;
}

const STUFEN: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const zahl = (el: Element | null | undefined, sel: string, ersatz = 0) => {
  const t = el?.querySelector(sel)?.textContent;
  const n = t == null ? NaN : parseFloat(t);
  return Number.isFinite(n) ? n : ersatz;
};
const kinder = (el: Element, name: string) => Array.from(el.children).filter((k) => k.tagName === name);

/** Packt .mxl aus; unkomprimiertes MusicXML wird nur dekodiert. */
export function xmlAusDatei(daten: Uint8Array): string {
  if (daten[0] === 0x50 && daten[1] === 0x4b) {
    const zip = unzipSync(daten);
    let pfad: string | undefined;
    const container = zip['META-INF/container.xml'];
    if (container) pfad = /full-path="([^"]+)"/.exec(strFromU8(container))?.[1];
    if (!pfad || !zip[pfad]) pfad = Object.keys(zip).find((p) => !p.startsWith('META-INF') && /\.(musicxml|xml)$/i.test(p));
    if (!pfad) throw new Error('In der .mxl-Datei wurden keine Noten gefunden.');
    return text(zip[pfad]);
  }
  return text(daten);
}

function text(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  return new TextDecoder('utf-8').decode(b);
}

/** Reihenfolge der Takte mit Wiederholungen, Klammern, D.C., D.S., Coda und Fine */
export function ablauf(takte: RohTakt[]): number[] {
  const folge: number[] = [];
  let i = 0;
  let wdhStart = 0;
  let durchgang = 1;
  let gesprungen = false;
  while (i < takte.length && folge.length < 5000) {
    const t = takte[i];
    if (t.wdhAnfang && wdhStart !== i) { wdhStart = i; durchgang = 1; }
    if (t.klammer) {
      // Nach D.S./D.C. wird nur noch die letzte Klammer gespielt
      const spielt = gesprungen ? !t.wdhEnde : t.klammer.includes(durchgang);
      if (!spielt) { i++; continue; }
    }
    folge.push(i);
    if (gesprungen && t.fine) break;
    if (gesprungen && t.zurCoda) {
      const c = takte.findIndex((x, k) => k > i && x.coda);
      if (c > 0) { i = c; continue; }
    }
    if (t.wdhEnde && !gesprungen) {
      if (durchgang < t.wdhEnde) { durchgang++; i = wdhStart; continue; }
      wdhStart = i + 1;
      durchgang = 1;
    }
    if (!gesprungen && (t.dalSegno || t.daCapo)) {
      gesprungen = true;
      const s = t.dalSegno ? takte.findIndex((x) => x.segno) : 0;
      if (s >= 0) { i = s; continue; }
    }
    i++;
  }
  return folge;
}

export function liedAusMusicXml(xml: string, dateiname: string): Lied {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Die Datei ist kein gültiges MusicXML.');
  const wurzel = doc.documentElement;
  if (wurzel.tagName === 'score-timewise') throw new Error('Diese MusicXML-Variante („timewise“) wird nicht unterstützt. Bitte in MuseScore öffnen und neu exportieren.');
  if (wurzel.tagName !== 'score-partwise') throw new Error('Die Datei enthält keine MusicXML-Noten.');

  const partNamen = new Map<string, string>();
  doc.querySelectorAll('part-list > score-part').forEach((p) => partNamen.set(p.getAttribute('id') ?? '', p.querySelector('part-name')?.textContent?.trim() ?? ''));

  const rohTakte: RohTakt[] = [];
  const linien: { name: string; takte: RohNote[][] }[] = [];
  let tempo = 0;
  let vorzeichen: number | null = null;

  kinder(wurzel, 'part').forEach((part, partNr) => {
    const partName = partNamen.get(part.getAttribute('id') ?? '') || `Stimme ${partNr + 1}`;
    const proLinie = new Map<string, RohNote[][]>();
    let divisions = 1;
    let schlaege = 4;
    let schlagTyp = 4;
    let transp = 0;
    let klammerOffen: number[] | undefined;

    kinder(part, 'measure').forEach((m, mi) => {
      const rt: RohTakt = rohTakte[mi] ?? { nummer: m.getAttribute('number') ?? String(mi + 1), laenge: 0, schlaege, schlagLaenge: 4 / schlagTyp };
      rohTakte[mi] = rt;
      let pos = 0;
      let max = 0;
      let letzterStart = 0;
      let klammerEnde = false;

      for (const el of Array.from(m.children)) {
        switch (el.tagName) {
          case 'attributes': {
            divisions = zahl(el, 'divisions', divisions) || 1;
            if (el.querySelector('time > beats')) {
              schlaege = (el.querySelector('time > beats')!.textContent ?? '4').split('+').reduce((a, b) => a + (parseInt(b) || 0), 0) || 4;
              schlagTyp = zahl(el, 'time > beat-type', 4) || 4;
            }
            if (vorzeichen == null && el.querySelector('key > fifths')) vorzeichen = zahl(el, 'key > fifths');
            const tr = el.querySelector('transpose');
            if (tr) transp = zahl(tr, 'chromatic') + 12 * zahl(tr, 'octave-change');
            rt.schlaege = schlaege;
            rt.schlagLaenge = 4 / schlagTyp;
            break;
          }
          case 'backup': pos -= zahl(el, 'duration') / divisions; break;
          case 'forward': pos += zahl(el, 'duration') / divisions; max = Math.max(max, pos); break;
          case 'direction':
          case 'sound': {
            const s = el.tagName === 'sound' ? el : el.querySelector('sound');
            const w = Array.from(el.querySelectorAll('words')).map((x) => x.textContent ?? '').join(' ').toLowerCase().replace(/\s+/g, ' ');
            if (!tempo) {
              const pm = zahl(el, 'metronome > per-minute');
              const einheit: Record<string, number> = { half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };
              const basis = einheit[el.querySelector('metronome > beat-unit')?.textContent ?? 'quarter'] ?? 1;
              const punkt = el.querySelector('metronome > beat-unit-dot') ? 1.5 : 1;
              tempo = parseFloat(s?.getAttribute('tempo') ?? '') || pm * basis * punkt || 0;
            }
            const zurCoda = s?.hasAttribute('tocoda') || /to coda/.test(w);
            if (s?.hasAttribute('dalsegno') || /d\. ?s\.|dal segno/.test(w)) rt.dalSegno = true;
            else if (s?.hasAttribute('dacapo') || /d\. ?c\.|da capo/.test(w)) rt.daCapo = true;
            else {
              if (zurCoda) rt.zurCoda = true;
              else if (s?.hasAttribute('coda') || el.querySelector('direction-type > coda') || /^coda$/.test(w.trim())) rt.coda = true;
              if (s?.hasAttribute('segno') || el.querySelector('direction-type > segno')) rt.segno = true;
              if (s?.hasAttribute('fine') || /^fine$/.test(w.trim())) rt.fine = true;
            }
            break;
          }
          case 'barline': {
            const w = el.querySelector('repeat');
            if (w?.getAttribute('direction') === 'forward') rt.wdhAnfang = true;
            if (w?.getAttribute('direction') === 'backward') rt.wdhEnde = parseInt(w.getAttribute('times') ?? '') || 2;
            if (kinder(el, 'segno').length) rt.segno = true;
            if (kinder(el, 'coda').length) rt.coda = true;
            const e = el.querySelector('ending');
            if (e?.getAttribute('type') === 'start') klammerOffen = (e.getAttribute('number') ?? '1').split(/[ ,]+/).map(Number).filter(Boolean);
            else if (e) klammerEnde = true;
            break;
          }
          case 'note': {
            if (el.querySelector('grace') || el.querySelector('cue')) break;
            const dauer = zahl(el, 'duration') / divisions;
            const akkord = !!el.querySelector('chord');
            const start = akkord ? letzterStart : pos;
            if (!akkord) { letzterStart = pos; pos += dauer; max = Math.max(max, pos); }
            const p = el.querySelector('pitch');
            if (!p) break;
            const midi = 12 * (zahl(p, 'octave') + 1) + STUFEN[p.querySelector('step')?.textContent ?? 'C'] + zahl(p, 'alter') + transp;
            const schluessel = `${zahl(el, 'staff', 1)}|${el.querySelector('voice')?.textContent ?? '1'}`;
            if (!proLinie.has(schluessel)) proLinie.set(schluessel, []);
            const linie = proLinie.get(schluessel)!;
            const noten = (linie[mi] ??= []);
            const ly = el.querySelector('lyric');
            let silbe = ly ? Array.from(ly.querySelectorAll('text')).map((x) => x.textContent ?? '').join(' ').trim() : '';
            const syl = ly?.querySelector('syllabic')?.textContent;
            if (silbe && (syl === 'begin' || syl === 'middle')) silbe += '-';
            const bind = Array.from(el.children).filter((k) => k.tagName === 'tie').map((k) => k.getAttribute('type'));
            const neu: RohNote = { midi, start, dur: dauer, text: silbe || undefined, bindetAn: bind.includes('stop'), bindetWeiter: bind.includes('start') };
            const gleich = noten.find((n) => Math.abs(n.start - start) < 1e-6);
            if (gleich) {
              // Mehrklang: Oberstimme behalten, Text nicht verlieren
              if (midi > gleich.midi) Object.assign(gleich, neu, { text: neu.text ?? gleich.text });
            } else noten.push(neu);
            break;
          }
        }
      }
      if (klammerOffen) rt.klammer = klammerOffen;
      if (klammerEnde) klammerOffen = undefined;
      rt.laenge = Math.max(rt.laenge, max);
    });
    const mehrere = proLinie.size > 1;
    const zeilen = new Set([...proLinie.keys()].map((k) => k.split('|')[0]));
    for (const [k, takte] of [...proLinie].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))) {
      const [zeile, stimme] = k.split('|');
      const zusatz = mehrere ? ` (${zeilen.size > 1 ? `Zeile ${zeile}, ` : ''}Stimme ${stimme})` : '';
      linien.push({ name: partName + zusatz, takte });
    }
  });

  const titel = doc.querySelector('work > work-title')?.textContent?.trim() || doc.querySelector('movement-title')?.textContent?.trim()
    || dateiname.replace(/\.[^.]+$/, '');
  return liedBauen({ takte: rohTakte, linien, titel, urheber: doc.querySelector('identification > creator')?.textContent?.trim() || undefined, tempo, vorzeichen: vorzeichen ?? 0, hinweise: [] });
}

export interface RohLied { takte: RohTakt[]; linien: { name: string; takte: RohNote[][] }[]; titel: string; urheber?: string; tempo: number; vorzeichen: number; hinweise: string[] }

/** Schreibt Wiederholungen und Sprünge aus, verbindet Bindebögen und wählt die Gesangsstimme */
export function liedBauen({ takte: rohTakte, linien, titel, urheber, tempo, vorzeichen, hinweise }: RohLied): Lied {
  for (const t of rohTakte) if (!t.laenge) t.laenge = t.schlaege * t.schlagLaenge;

  const folge = ablauf(rohTakte);
  let pos = 0;
  const takte: Takt[] = folge.map((i) => {
    const r = rohTakte[i];
    const t: Takt = { nummer: r.nummer, start: pos, laenge: r.laenge, schlaege: r.schlaege, schlagLaenge: r.schlagLaenge };
    pos += r.laenge;
    return t;
  });

  const stimmen: Stimme[] = linien.map((l) => {
    const roh: RohNote[] = [];
    folge.forEach((i, k) => (l.takte[i] ?? []).slice().sort((a, b) => a.start - b.start).forEach((n) => roh.push({ ...n, start: n.start + takte[k].start })));
    return { name: l.name, noten: verbinden(roh) };
  }).filter((s) => s.noten.length);
  if (!stimmen.length) throw new Error('In der Datei wurden keine Noten gefunden.');

  // Die Gesangszeile ist fast immer die mit dem Text
  const texte = stimmen.map((s) => s.noten.filter((n) => n.text).length);
  const stimme = Math.max(0, texte.indexOf(Math.max(...texte)));

  // Längere Stellen ohne Text sind meist Zwischenspiele
  if (texte[stimme] >= 10) {
    const stumm = takte.map((t) => { const n = stimmen[stimme].noten.filter((x) => x.start >= t.start - 1e-6 && x.start < t.start + t.laenge - 1e-6); return n.length > 0 && !n.some((x) => x.text); });
    let gefunden = false;
    for (let i = 0; i < takte.length;) {
      let e = i;
      while (stumm[e]) e++;
      if (e - i >= 2) { for (let k = i; k < e; k++) takte[k].pause = true; gefunden = true; }
      i = e + 1;
    }
    if (gefunden) hinweise.push('Takte mit Noten, aber ohne Text wurden als Zwischenspiel markiert („nicht singen“). Ein Klick auf den Takt ändert das.');
  }

  if (folge.length !== rohTakte.length || folge.some((v, i) => v !== i)) hinweise.push('Wiederholungen und Sprünge wurden ausgeschrieben, einzelne Takte kommen deshalb mehrfach vor.');
  if (rohTakte.some((t) => t.dalSegno) && !rohTakte.some((t) => t.segno)) hinweise.push('Im Blatt steht „D.S.“, aber das Segno-Zeichen wurde nicht gefunden. Der Rücksprung fehlt deshalb.');
  if (!tempo) hinweise.push('Es wurde keine Tempoangabe gefunden, angenommen sind 90 Viertel pro Minute.');

  return {
    id: neueId(), titel, urheber, tempo: Math.round(tempo) || 90, vorzeichen, takte, stimmen, stimme,
    transponiert: 0, sprache: spracheRaten(stimmen[stimme].noten), angelegt: Date.now(), art: 'eigen', hinweise,
  };
}

/** Fasst gebundene Noten gleicher Höhe zusammen und kürzt Überlappungen */
function verbinden(roh: RohNote[]): Note[] {
  const aus: (Note & { weiter: boolean })[] = [];
  for (const n of roh) {
    if (n.dur <= 0) continue;
    const v = aus[aus.length - 1];
    if (v && v.weiter && n.bindetAn && v.midi === n.midi && Math.abs(v.start + v.dur - n.start) < 1e-3) {
      v.dur += n.dur;
      v.weiter = n.bindetWeiter;
      continue;
    }
    if (v && v.start + v.dur > n.start) v.dur = n.start - v.start;
    aus.push({ id: neueId(), midi: n.midi, start: n.start, dur: n.dur, text: n.text, weiter: n.bindetWeiter });
  }
  return aus.filter((n) => n.dur > 1e-3).map(({ weiter: _, ...n }) => n);
}
