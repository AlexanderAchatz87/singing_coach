import type { Lied } from '../types';
import { liedBauen, type RohNote, type RohTakt } from './musicxml';
import type { Form, Seite, Text } from './pdfformen';

/**
 * Liest die Gesangszeile aus PDFs, in denen die Noten als Vektorformen gezeichnet sind.
 * Scans, Fotos und PDFs mit eigener Notenschriftart werden erkannt und abgelehnt.
 */

interface Zeile { linien: number[]; oben: number; unten: number; x0: number; x1: number; sp: number }
interface Zeichen { x: number; dauer: number; /** zweite Lesart, falls der Takt sonst nicht aufgeht */ sonst?: number; ganz?: boolean; pos?: number; midi?: number; bogen?: boolean; text?: string; trioleFest?: boolean }

const mitteX = (f: Form) => (f.x0 + f.x1) / 2;
const mitteY = (f: Form) => (f.y0 + f.y1) / 2;

function notenzeilen(formen: Form[]): Zeile[] {
  const l = formen.filter((f) => f.x1 - f.x0 > 100 && f.y1 - f.y0 < 1.2).sort((a, b) => mitteY(b) - mitteY(a));
  const roh: Form[][] = [];
  for (const f of l) {
    const z = roh[roh.length - 1];
    const v = z?.[z.length - 1];
    if (v && Math.abs(mitteY(v) - mitteY(f)) < 0.3) continue; // doppelt gezeichnet
    const abstand = z && z.length > 1 ? mitteY(z[0]) - mitteY(z[1]) : null;
    const d = v ? mitteY(v) - mitteY(f) : 0;
    if (z && z.length < 5 && d < 12 && Math.abs(v.x0 - f.x0) < 3 && (abstand == null || Math.abs(d - abstand) < abstand * 0.2)) z.push(f);
    else roh.push([f]);
  }
  return roh.filter((z) => z.length === 5).map((z) => {
    const linien = z.map(mitteY);
    return { linien, oben: linien[0], unten: linien[4], x0: z[0].x0, x1: z[0].x1, sp: (linien[0] - linien[4]) / 4 };
  });
}

/** Höhe eines (schrägen) Balkens an der Stelle x */
function balkenY(f: Form, x: number): number {
  const links = f.punkte.filter((p) => Math.abs(p[0] - f.x0) < 0.5).map((p) => p[1]);
  const rechts = f.punkte.filter((p) => Math.abs(p[0] - f.x1) < 0.5).map((p) => p[1]);
  const m = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  if (!links.length || !rechts.length) return mitteY(f);
  const t = Math.min(1, Math.max(0, (x - f.x0) / (f.x1 - f.x0)));
  return m(links) + t * (m(rechts) - m(links));
}

function silben(texte: Text[]): { x: number; text: string }[] {
  const aus: { x: number; text: string }[] = [];
  const breite = (c: string) => (/[iljtfI.,'’!]/.test(c) ? 0.3 : c === ' ' ? 0.25 : /[mwMW]/.test(c) ? 0.75 : 0.48);
  for (const t of [...texte].sort((a, b) => a.x - b.x)) {
    const ganz = [...t.str].reduce((s, c) => s + breite(c), 0) || 1;
    let pos = 0;
    let wort = '';
    let ab = 0;
    const fertig = () => {
      if (/^[-–]+$/.test(wort)) { const v = aus[aus.length - 1]; if (v && !v.text.endsWith('-')) v.text += '-'; }
      else if (wort && !/^_+$/.test(wort)) aus.push({ x: t.x + (ab / ganz) * t.breite, text: wort.replace('–', '-') });
      wort = '';
    };
    for (const c of t.str) {
      if (c === ' ') fertig();
      else {
        if (!wort) ab = pos;
        wort += c;
        // „light-ning“ steht im PDF oft ohne Zwischenraum
        if (/[-–]/.test(c) && wort.length > 1) fertig();
      }
      pos += breite(c);
    }
    fertig();
  }
  return aus;
}

/** Ordnet Silben der Reihe nach den Noten zu, mit möglichst kleinem Abstand */
function silbenZuordnen(s: { x: number; text: string }[], n: Zeichen[], sp: number) {
  const INF = 1e9;
  const k = Array.from({ length: s.length + 1 }, () => new Float64Array(n.length + 1).fill(INF));
  for (let j = 0; j <= n.length; j++) k[0][j] = 0;
  const ohne = 8;
  for (let i = 1; i <= s.length; i++) for (let j = 0; j <= n.length; j++) {
    k[i][j] = k[i - 1][j] + ohne;
    if (j) k[i][j] = Math.min(k[i][j], k[i][j - 1], k[i - 1][j - 1] + Math.abs(n[j - 1].x - 0.6 * sp - s[i - 1].x) / sp);
  }
  for (let i = s.length, j = n.length; i > 0;) {
    if (j && k[i][j] === k[i][j - 1]) j--;
    else if (j && k[i][j] === k[i - 1][j - 1] + Math.abs(n[j - 1].x - 0.6 * sp - s[i - 1].x) / sp) { n[j - 1].text = s[i - 1].text; i--; j--; } else i--;
  }
}

const STAMM = [0, 2, 4, 5, 7, 9, 11];
/** Stufe über der untersten Linie → Stammton. Violinschlüssel: unterste Linie = E4, Bassschlüssel: G2 */
function stammton(pos: number, bass: boolean): { stufe: number; midi: number } {
  const d = pos + (bass ? 4 + 7 * 2 : 2 + 7 * 4);
  const stufe = ((d % 7) + 7) % 7;
  return { stufe, midi: 12 * (Math.floor(d / 7) + 1) + STAMM[stufe] };
}
const AKKORD = /^(x|o|\d ?fr|[A-H][b#♭♯]?\s?(maj|min|m|sus|dim|aug|add|\d|[b#♭♯()/+°-]|[A-H])*)(\s+(x|o|\d ?fr))*$/;
const KREUZE = [3, 0, 4, 1, 5, 2, 6];

export function liedAusSeiten(seiten: Seite[], dateiname: string): Lied {
  const rohTakte: RohTakt[] = [];
  const noten: RohNote[][] = [];
  let fifths: number | null = null;
  const unsicher: string[] = [];
  const zeilenJeSeite = seiten.map((s) => notenzeilen(s.formen));
  if (!zeilenJeSeite.some((z) => z.length)) throw new Error('In diesem PDF sind keine lesbaren Notenlinien. Vermutlich ist es ein Scan oder Foto.');

  interface Taktinhalt { zeichen: Zeichen[]; rt: RohTakt; seite: number }
  const inhalte: Taktinhalt[] = [];

  const vorbereitet = seiten.map(({ formen, texte }, sn) => {
    const zeilen = zeilenJeSeite[sn];
    const duenn = formen.filter((f) => f.y1 - f.y0 > 3 && f.x1 - f.x0 < 1.5);
    // Zeilen mit gemeinsamem senkrechten Strich gehören zu einem System
    const systeme: Zeile[][] = [];
    zeilen.forEach((z, i) => {
      const v = zeilen[i - 1];
      if (v && duenn.some((f) => f.y1 >= v.unten - z.sp && f.y0 <= z.oben + z.sp && f.y1 > v.unten + z.sp && f.y0 < z.oben - z.sp)) systeme[systeme.length - 1].push(z);
      else systeme.push([z]);
    });
    const textUnter = (z: Zeile) => {
      const n = zeilen.find((w) => w.oben < z.unten);
      const grenze = n ? Math.max(n.oben + z.sp * 0.5, z.unten - z.sp * 12) : z.unten - z.sp * 9;
      const kandidaten = texte.filter((t) => t.y < z.unten - z.sp && t.y > grenze && t.groesse > z.sp * 1.4 && /[a-zäöüß]/i.test(t.str) && !/copyright|©|rights reserved|limited|\.com|music/i.test(t.str));
      // Einzelne Silben wie „o“ sehen aus wie Akkordzeichen. Sie zählen, wenn sie auf der Höhe von echtem Text stehen.
      const sicher = kandidaten.filter((t) => !AKKORD.test(t.str.trim()));
      return kandidaten.filter((t) => sicher.some((q) => Math.abs(q.y - t.y) < z.sp * 0.4));
    };
    return { formen, texte, zeilen, duenn, systeme, textUnter };
  });

  // Die Gesangszeile hat im ganzen Stück denselben Platz im System: dort, wo der meiste Text steht
  const systemGroesse = Math.max(...vorbereitet.flatMap((v) => v.systeme.map((s) => s.length)));
  const textmenge = new Array<number>(systemGroesse).fill(0);
  for (const v of vorbereitet) for (const s of v.systeme) if (s.length === systemGroesse) s.forEach((z, i) => { textmenge[i] += v.textUnter(z).reduce((x, t) => x + t.str.length, 0); });
  const platz = textmenge.indexOf(Math.max(...textmenge));

  vorbereitet.forEach(({ formen, texte, zeilen, duenn, systeme, textUnter }, sn) => {
    for (const sys of systeme) {
      // Kleinere Systeme enthalten nur die Begleitung
      const stumm = sys.length < systemGroesse;
      const z = sys[stumm ? 0 : platz];
      const { sp } = z;
      const b = (f: Form) => (f.x1 - f.x0) / sp;
      const h = (f: Form) => (f.y1 - f.y0) / sp;
      const pos = (y: number) => ((y - z.unten) / sp) * 2;
      const nah = formen.filter((f) => mitteY(f) < z.oben + 5 * sp && mitteY(f) > z.unten - 5 * sp && f.x0 >= z.x0 - 2 * sp && f.x1 <= z.x1 + 2 * sp);

      const koepfe = nah.filter((f) => f.kurven >= 4 && b(f) > 1.05 && b(f) < 2 && h(f) > 0.8 && h(f) < 1.35 && Math.abs(pos(mitteY(f)) - Math.round(pos(mitteY(f)))) < 0.4);
      const senkrecht = nah.filter((f) => b(f) < 0.45 && h(f) > 1.8);
      const amKopf = (f: Form) => koepfe.some((k) => (Math.abs(mitteX(f) - k.x0) < 0.25 * sp || Math.abs(mitteX(f) - k.x1) < 0.25 * sp) && f.y0 < k.y1 && f.y1 > k.y0);
      const striche = duenn.filter((f) => f.y1 >= z.oben - 0.3 * sp && f.y0 <= z.unten + 0.3 * sp && f.x0 > z.x0 + 3 * sp && f.x1 < z.x1 + sp && !amKopf(f)).map(mitteX).sort((a, c) => a - c);
      const taktstriche: number[] = [];
      for (const x of striche) if (!taktstriche.length || x - taktstriche[taktstriche.length - 1] > 1.5 * sp) taktstriche.push(x); else taktstriche[taktstriche.length - 1] = x;
      if (!taktstriche.length || z.x1 - taktstriche[taktstriche.length - 1] > 4 * sp) taktstriche.push(z.x1);

      const schluessel = nah.filter((f) => h(f) > 2.6 && b(f) > 1.8 && b(f) < 4 && f.x0 < z.x0 + 3 * sp && f.kurven > 5).sort((a, c) => h(c) - h(a))[0];
      const bass = !!schluessel && h(schluessel) < 5;
      const vz = (f: Form): number | null => {
        if (h(f) < 1.9 || h(f) > 3.3 || b(f) < 0.45 || b(f) > 1.25 || mitteY(f) > z.oben + 3 * sp) return null;
        if (f.teile >= 2 && f.kurven >= 2 && h(f) < 2.6 && b(f) > 0.6) return -1;
        if (f.teile >= 2 && f.kurven === 0) return f.punkte.length > 20 ? 1 : 0;
        return null;
      };
      const vorz = nah.flatMap((f) => { const w = vz(f); return w == null ? [] : [{ f, w }]; }).sort((a, c) => a.f.x0 - c.f.x0);
      // Tonartvorzeichen: lückenlose Kette direkt nach dem Schlüssel
      let ende = schluessel ? schluessel.x1 : z.x0 + 3 * sp;
      let anzahl = 0;
      const tonart = new Set<Form>();
      for (const v of vorz) if (v.f.x0 - ende < (tonart.size ? 1.1 : 2.3) * sp && v.w) { anzahl += v.w; ende = v.f.x1; tonart.add(v.f); } else break;
      if (fifths == null) fifths = anzahl;
      const alt = (stufe: number) => (anzahl > 0 ? (KREUZE.slice(0, anzahl).includes(stufe) ? 1 : 0) : KREUZE.slice(7 + anzahl).includes(stufe) && anzahl < 0 ? -1 : 0);

      const quader = nah.filter((f) => f.kurven === 0 && f.teile === 1 && f.punkte.length <= 6 && b(f) > 0.8 && h(f) > 0.3 && b(f) < 40);
      const punkte = nah.filter((f) => b(f) > 0.3 && b(f) < 0.65 && h(f) > 0.3 && h(f) < 0.65 && f.punkte.length > 5 && mitteY(f) < z.oben + 2.5 * sp);
      const boegen = nah.filter((f) => f.teile === 1 && f.kurven >= 1 && f.kurven <= 4 && f.punkte.length <= 7 && b(f) > 1.2 && h(f) < 1.5);
      const punktiert = (x1: number, y: number) => punkte.some((p) => p.x0 - x1 > 0 && p.x0 - x1 < 1.1 * sp && Math.abs(mitteY(p) - y) < 0.75 * sp);

      const zeichen: Zeichen[] = [];
      const jeX: Form[][] = [];
      for (const k of [...koepfe].sort((a, c) => a.x0 - c.x0)) {
        const g = jeX[jeX.length - 1];
        if (g && k.x0 - g[0].x0 < 0.7 * sp) g.push(k); else jeX.push([k]);
      }
      const stiele = senkrecht.filter(amKopf);
      for (const g of jeX) {
        const k = g.reduce((a, c) => (mitteY(c) > mitteY(a) ? c : a));
        const hohl = k.teile > 1;
        const stiel = stiele.find((f) => (Math.abs(mitteX(f) - k.x0) < 0.25 * sp || Math.abs(mitteX(f) - k.x1) < 0.25 * sp) && f.y0 < k.y1 && f.y1 > k.y0);
        let dauer = hohl ? (stiel ? 2 : 4) : 1;
        if (stiel && !hohl) {
          const x = mitteX(stiel);
          const balken = quader.filter((q) => q.x0 < x + 0.3 * sp && q.x1 > x - 0.3 * sp && balkenY(q, x) > stiel.y0 - 0.6 * sp && balkenY(q, x) < stiel.y1 + 0.6 * sp);
          const fahne = nah.find((f) => f !== k && f.kurven >= 2 && f.teile === 1 && h(f) > 1.5 && h(f) < 4 && b(f) > 0.5 && b(f) < 1.6 && Math.abs(f.x0 - x) < 0.35 * sp && f.y0 < stiel.y1 + 0.5 * sp && f.y1 > stiel.y0 - 0.5 * sp);
          const doppelt = fahne && nah.filter((f) => f !== k && f.kurven >= 2 && f.teile === 1 && h(f) > 1 && b(f) > 0.5 && b(f) < 1.6 && Math.abs(f.x0 - x) < 0.35 * sp && Math.min(Math.abs(f.y0 - stiel.y0), Math.abs(f.y1 - stiel.y1)) < 1.5 * sp).length > 1;
          dauer = 2 ** -(balken.length || (fahne ? (doppelt ? 2 : 1) : 0));
        }
        if (punktiert(Math.max(...g.map((q) => q.x1)), mitteY(k))) dauer *= 1.5;
        zeichen.push({ x: k.x0 + 0.6 * sp, dauer, pos: Math.round(pos(mitteY(k))), bogen: boegen.some((q) => Math.abs(q.x0 - mitteX(k)) < 1.4 * sp && Math.abs(mitteY(q) - mitteY(k)) < 3.5 * sp) });
      }
      for (const f of nah) {
        const y = pos(mitteY(f));
        if (f === schluessel || tonart.has(f) || y < 0 || y > 8 || f.x0 < ende - 0.1) continue;
        let dauer = 0;
        let ganz = false;
        let sonst: number | undefined;
        if (f.kurven === 0 && f.teile === 1 && f.punkte.length <= 6 && b(f) > 0.9 && b(f) < 1.7 && h(f) > 0.35 && h(f) < 0.7 && !stiele.some((s) => s.x1 > f.x0 - 0.2 * sp && s.x0 < f.x1 + 0.2 * sp && s.y0 - 0.6 * sp < f.y1 && s.y1 + 0.6 * sp > f.y0)) {
          if (y > 5) { dauer = 4; ganz = true; } else dauer = 2;
        } else if (f.teile === 1 && f.kurven >= 3 && f.punkte.length > 12 && b(f) > 0.7 && b(f) < 1.5 && !stiele.some((s) => Math.abs(f.x0 - mitteX(s)) < 0.35 * sp && f.y0 < s.y1 && f.y1 > s.y0)) {
          if (h(f) > 2.6 && f.punkte.length > 24) [dauer, sonst] = b(f) > 1.1 ? [0.25, 1] : [1, 0.25];
          else if (h(f) > 1.3 && h(f) < 2.1) dauer = 0.5;
          else if (h(f) >= 2.1 && h(f) < 3.2 && Math.abs(y - 3) < 2) dauer = 0.25;
        }
        if (!dauer) continue;
        if (!ganz && punktiert(f.x1, z.unten + 2.5 * sp)) dauer *= 1.5;
        zeichen.push({ x: f.x0, dauer, ganz, sonst });
      }
      zeichen.sort((a, c) => a.x - c.x);

      // Triolen: kleine „3“ über oder unter der Zeile, sie umfasst die drei Zeichen rundherum
      for (const t of texte.filter((q) => q.str.trim() === '3' && q.y < z.oben + 4.5 * sp && q.y > z.unten - 4 * sp && q.x > z.x0 && q.x < z.x1)) {
        const m = t.x + t.breite / 2;
        let best = -1;
        let abst = 2.5 * sp;
        for (let i = 0; i + 2 < zeichen.length; i++) { const d = Math.abs((zeichen[i].x + zeichen[i + 2].x) / 2 - m); if (d < abst) { abst = d; best = i; } }
        if (best >= 0) for (let i = best; i < best + 3; i++) { zeichen[i].dauer *= 2 / 3; zeichen[i].trioleFest = true; }
      }

      // Tonhöhen: Vorzeichen gelten bis zum Taktende
      let von = z.x0;
      const taktAnfang = inhalte.length;
      for (const bis of taktstriche) {
        const drin = zeichen.filter((c) => c.x > von && c.x < bis);
        const gilt = new Map<number, number>();
        for (const c of drin) {
          if (c.pos == null) continue;
          const y = z.unten + (c.pos * sp) / 2;
          const v = vorz.find((q) => !tonart.has(q.f) && c.x - 0.6 * sp - q.f.x1 > -0.2 * sp && c.x - 0.6 * sp - q.f.x1 < 1.2 * sp && Math.abs(q.f.y0 + (q.w === -1 ? 0.55 : h(q.f) / 2) * sp - y) < 0.45 * sp);
          if (v) gilt.set(c.pos, v.w);
          const s = stammton(c.pos, bass);
          c.midi = s.midi + (gilt.get(c.pos) ?? alt(s.stufe));
        }
        inhalte.push({ zeichen: stumm ? [] : drin, seite: sn + 1, rt: { nummer: String(inhalte.length + 1), laenge: 0, schlaege: 4, schlagLaenge: 1 } });
        von = bis;
      }
      if (!stumm) silbenZuordnen(silben(textUnter(z)), zeichen.filter((c) => c.pos != null), sp);

      // Sprungzeichen
      const taktBei = (x: number) => taktAnfang + Math.max(0, taktstriche.findIndex((s) => x < s - 0.5 * sp));
      const ueber = (y: number) => y > z.oben && y < z.oben + 14 * sp && !zeilen.some((w) => w.oben > z.oben && y > w.unten);
      for (const t of texte.filter((q) => ueber(q.y))) {
        const w = t.str.toLowerCase().replace(/\s+/g, ' ').trim();
        const rt = inhalte[taktBei(t.x + t.breite / 2)]?.rt;
        const letzter = inhalte[inhalte.length - 1].rt;
        if (/^d\. ?s\./.test(w)) letzter.dalSegno = true;
        else if (/^d\. ?c\./.test(w)) letzter.daCapo = true;
        else if (/^to coda/.test(w)) letzter.zurCoda = true;
        else if (/^coda$/.test(w)) inhalte[taktAnfang].rt.coda = true;
        else if (/^fine$/.test(w) && rt) rt.fine = true;
      }
      // Segno: großes verschlungenes Zeichen über dem Taktanfang
      const segno = formen.find((f) => f.kurven >= 8 && b(f) > 1.5 && b(f) < 3.6 && h(f) > 2.2 && h(f) < 4.5 && ueber(f.y0) && Math.min(...[z.x0, ...taktstriche].map((x) => Math.abs(mitteX(f) - x))) < 6 * sp && !texte.some((t) => Math.abs(t.y - f.y0) < 2 * sp && /d\. ?s|coda/i.test(t.str)));
      if (segno) inhalte[Math.min(inhalte.length - 1, taktBei(mitteX(segno) + 2 * sp))].rt.segno = true;
    }
  });

  if (!inhalte.some((t) => t.zeichen.some((c) => c.midi != null))) throw new Error('Notenlinien wurden gefunden, aber keine Notenköpfe. Dieses PDF verwendet eine Notenschrift, die die App noch nicht lesen kann.');

  // Taktart aus den häufigsten Taktsummen ableiten
  const summe = (t: Taktinhalt) => t.zeichen.reduce((s, c) => s + c.dauer, 0);
  const zaehl = new Map<number, number>();
  for (const t of inhalte) if (t.zeichen.length && !t.zeichen.some((c) => c.ganz)) { const s = Math.round(summe(t) * 12) / 12; zaehl.set(s, (zaehl.get(s) ?? 0) + 1); }
  const laenge = [...zaehl].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 4;
  const achtel = Math.abs(laenge % 1) > 0.1;

  // Begleittakte am Schluss gehören nicht zum Gesang
  while (inhalte.length && !inhalte[inhalte.length - 1].zeichen.length) inhalte.pop();
  inhalte.forEach((t, i) => {
    const zweifel = t.zeichen.filter((c) => c.sonst != null);
    if (zweifel.length && Math.abs(summe(t) - laenge) > 0.02) {
      const c = zweifel.find((q) => Math.abs(summe(t) - q.dauer + q.sonst! - laenge) < 0.02);
      if (c) c.dauer = c.sonst!;
    }
    const s = summe(t);
    const nurPause = t.zeichen.every((c) => c.ganz) || !t.zeichen.length;
    t.rt.schlaege = achtel ? Math.round(laenge * 2) : Math.round(laenge);
    t.rt.schlagLaenge = achtel ? 0.5 : 1;
    t.rt.laenge = nurPause ? laenge : s;
    if (!nurPause && Math.abs(s - laenge) > 0.02) {
      const auftakt = i === 0 && s < laenge;
      if (!auftakt) { unsicher.push(t.rt.nummer); t.rt.laenge = Math.max(s, laenge); }
    }
    rohTakte.push(t.rt);
    let p = 0;
    const n: RohNote[] = [];
    for (const c of t.zeichen) { if (c.midi != null) n.push({ midi: c.midi, start: p, dur: c.dauer, text: c.text, bindetAn: false, bindetWeiter: !!c.bogen }); if (!c.ganz) p += c.dauer; }
    noten.push(n);
  });
  // Haltebogen: gleiche Höhe direkt danach, ohne neue Silbe
  const alle = noten.flat();
  alle.forEach((n, i) => { const f = alle[i + 1]; if (n.bindetWeiter && f && f.midi === n.midi && !f.text) f.bindetAn = true; else n.bindetWeiter = false; });

  const erste = seiten[0].texte;
  const titel = [...erste].sort((a, b) => b.groesse - a.groesse)[0]?.str.trim() || dateiname.replace(/\.[^.]+$/, '');
  const wm = erste.findIndex((t) => /(words|music|lyrics|text|musik).*(by|von|:)/i.test(t.str));
  const tempoText = seiten.flatMap((s) => s.texte).map((t) => /=\s*(?:ca\.?\s*)?(\d{2,3})\b/.exec(t.str)?.[1]).find(Boolean);

  return liedBauen({
    takte: rohTakte, linien: [{ name: 'Gesang', takte: noten }], titel, urheber: wm >= 0 ? erste[wm + 1]?.str.trim() : undefined, tempo: Number(tempoText) || 0, vorzeichen: fifths ?? 0,
    hinweise: [
      'Aus dem PDF gelesen. Vergleiche die Noten kurz mit deinem Blatt, bevor du singst.',
      ...(unsicher.length ? [`In diesen Takten geht die Taktlänge nicht auf, hier bitte genau hinsehen: ${unsicher.join(', ')}.`] : []),
    ],
  });
}

export async function liedAusPdf(daten: Uint8Array, dateiname: string): Promise<Lied> {
  // Erst bei Bedarf laden, die Bibliothek ist groß
  const [pdfjs, { seiteLesen }] = await Promise.all([import('pdfjs-dist'), import('./pdfformen')]);
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  let pdf;
  try { pdf = await pdfjs.getDocument({ data: daten }).promise; } catch { throw new Error('Das PDF lässt sich nicht öffnen. Ist es beschädigt oder mit einem Passwort geschützt?'); }
  if (pdf.numPages > 30) throw new Error('Das PDF hat mehr als 30 Seiten. Bitte nur die Seiten des Liedes speichern und hochladen.');
  const seiten: Seite[] = [];
  for (let i = 1; i <= pdf.numPages; i++) seiten.push(await seiteLesen(await pdf.getPage(i), pdfjs.OPS));
  return liedAusSeiten(seiten, dateiname);
}
