import type { Lied } from '../types';

/*
 * Findet selbst heraus, wann in einer Aufnahme welcher Takt beginnt.
 * 1. Klangbild: Welche der 12 Tonklassen klingen wann, und wann setzen Töne ein?
 * 2. Vergleich mit den Noten: der Verlauf, der über das ganze Lied am besten passt, bei möglichst ruhigem Tempo.
 */

/** Zeitraster in Sekunden */
export const RASTER = 0.04;
const FENSTER = 8192;
const KURZ = 2048;
const SCHRITT = 1024;
/** Tonbereich, in dem die Melodie gesucht wird */
const TIEF = 50;
const HOCH = 84;

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (-2 * Math.PI) / len;
    const h = len >> 1;
    const c = new Float32Array(h);
    const s = new Float32Array(h);
    for (let k = 0; k < h; k++) { c[k] = Math.cos(w * k); s[k] = Math.sin(w * k); }
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < h; k++) {
        const a = i + k;
        const b = a + h;
        const xr = re[b] * c[k] - im[b] * s[k];
        const xi = re[b] * s[k] + im[b] * c[k];
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}
const hann = (n: number) => Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/** Nimmt Stereoton blockweise entgegen und legt das Klangbild nach Videozeit ab */
export class Klangbild {
  /** je Rasterpunkt 12 Tonklassen */
  private ton: (Float32Array | undefined)[] = [];
  private einsatz: number[] = [];
  private l = new Float32Array(FENSTER);
  private r = new Float32Array(FENSTER);
  private hl = hann(FENSTER);
  private hk = hann(KURZ);
  private alt = new Float32Array(KURZ / 2);
  private nr = 0;
  private gefuellt = 0;
  private pegel = 0;
  constructor(private rate: number) {}

  /** Block mit genau 1024 Werten je Kanal. ende = Videozeit am Blockende, null = Video steht (Werbung, Laden) */
  block(l: Float32Array, r: Float32Array, ende: number | null) {
    if (ende == null) { this.gefuellt = 0; return; }
    this.l.copyWithin(0, SCHRITT); this.l.set(l, FENSTER - SCHRITT);
    this.r.copyWithin(0, SCHRITT); this.r.set(r, FENSTER - SCHRITT);
    this.gefuellt++;
    for (let i = 0; i < SCHRITT; i += 8) this.pegel = Math.max(this.pegel, Math.abs(l[i]));
    if (this.gefuellt >= 3) this.einsaetze(ende - KURZ / 2 / this.rate);
    if (this.gefuellt >= FENSTER / SCHRITT && this.nr++ % 2 === 0) this.toene(ende - FENSTER / 2 / this.rate);
  }
  private einsaetze(t: number) {
    const re = new Float32Array(KURZ);
    const im = new Float32Array(KURZ);
    for (let i = 0; i < KURZ; i++) re[i] = (this.l[FENSTER - KURZ + i] + this.r[FENSTER - KURZ + i]) * this.hk[i];
    fft(re, im);
    let plus = 0;
    for (let k = 2; k < KURZ / 2; k++) {
      const m = Math.log1p(20 * Math.hypot(re[k], im[k]));
      plus += Math.max(0, m - this.alt[k]);
      this.alt[k] = m;
    }
    const i = Math.round(t / RASTER);
    if (i >= 0 && this.gefuellt > 3) this.einsatz[i] = Math.max(this.einsatz[i] ?? 0, plus);
  }
  private toene(t: number) {
    const i = Math.round(t / RASTER);
    if (i < 0) return;
    const re = new Float32Array(FENSTER);
    const im = new Float32Array(FENSTER);
    for (let k = 0; k < FENSTER; k++) { re[k] = this.l[k] * this.hl[k]; im[k] = this.r[k] * this.hl[k]; }
    fft(re, im);
    const hz = this.rate / FENSTER;
    const n = Math.min(FENSTER / 2 - 2, Math.ceil(4500 / hz));
    const sp = new Float32Array(n + 2);
    for (let k = 1; k <= n; k++) {
      // Beide Kanäle stecken in einer Transformation. Gesang liegt meist in der Mitte, Seitliches zählt weniger.
      const a = re[k], b = im[k], c = re[FENSTER - k], d = im[FENSTER - k];
      const lr = (a + c) / 2, li = (b - d) / 2, rr = (b + d) / 2, ri = (c - a) / 2;
      const e = lr * lr + li * li + rr * rr + ri * ri;
      const mitte = e > 0 ? Math.max(0, (2 * (lr * rr + li * ri)) / e) : 0;
      sp[k] = Math.sqrt(Math.sqrt(e) * mitte ** 2);
    }
    // Nur was aus der Umgebung herausragt, ist ein Ton
    const spitze = new Float32Array(n + 2);
    const b = Math.max(4, Math.round(60 / hz));
    let summe = 0;
    for (let k = 1; k <= Math.min(n, b); k++) summe += sp[k];
    for (let k = 1; k <= n; k++) {
      if (k + b <= n) summe += sp[k + b];
      if (k - b - 1 >= 1) summe -= sp[k - b - 1];
      spitze[k] = Math.max(0, sp[k] - summe / (2 * b + 1));
    }
    const v = new Float32Array(12);
    for (let m = TIEF; m <= HOCH; m++) {
      let s = 0;
      for (let h = 1; h <= 5; h++) {
        const f = 440 * 2 ** ((m - 69) / 12) * h;
        const von = Math.max(1, Math.round((f * 0.98) / hz));
        const bis = Math.min(n, Math.round((f * 1.02) / hz));
        let max = 0;
        for (let k = von; k <= bis; k++) max = Math.max(max, spitze[k]);
        s += max * 0.75 ** (h - 1);
      }
      v[m % 12] = Math.max(v[m % 12], s);
    }
    const mittel = v.reduce((x, y) => x + y, 0) / 12;
    const streu = Math.sqrt(v.reduce((x, y) => x + (y - mittel) ** 2, 0) / 12);
    if (streu < 1e-3) { this.ton[i] = new Float32Array(12); return; }
    this.ton[i] = v.map((x) => Math.max(-1, Math.min(2.5, (x - mittel) / streu)));
  }
  /** Sekunden des Videos, die schon gehört wurden */
  get gehoert() { return this.ton.reduce((s) => s + 1, 0) * 2 * (SCHRITT / this.rate); }
  get stumm() { return this.pegel < 0.002; }

  fertig(): Klang {
    const n = Math.max(this.ton.length, this.einsatz.length);
    const ton = new Float32Array(n * 12);
    let letzter: Float32Array | undefined;
    let her = 99;
    for (let i = 0; i < n; i++) {
      if (this.ton[i]) { letzter = this.ton[i]; her = 0; } else her++;
      // Die Töne kommen seltener als das Raster, kleine Lücken füllen
      if (letzter && her < 4) ton.set(letzter, i * 12);
    }
    // Einsätze gegen die Umgebung stellen, damit laute und leise Stellen gleich zählen
    const einsatz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, q = 0, z = 0;
      for (let k = Math.max(0, i - 40); k < Math.min(n, i + 41); k++) { const e = this.einsatz[k] ?? 0; s += e; q += e * e; z++; }
      const st = Math.sqrt(Math.max(1e-9, q / z - (s / z) ** 2));
      einsatz[i] = Math.max(-1, Math.min(3, ((this.einsatz[i] ?? 0) - s / z) / st));
    }
    return { n, ton, einsatz };
  }
}
export interface Klang { n: number; ton: Float32Array; einsatz: Float32Array }

/** Tempo je Takt gegenüber den Noten: 0,6- bis 1,65-fach in kleinen Schritten */
const STUFEN = Array.from({ length: 42 }, (_, k) => 0.6 * 1.025 ** k);
/** Abtastpunkte je Viertel */
const FEIN = 4;

interface Muster { pc: Int8Array[]; schlag: Uint8Array[]; dauer: number[] }

function muster(lied: Lied): Muster {
  const noten = [...lied.stimmen[lied.stimme].noten].sort((a, b) => a.start - b.start);
  const pc: Int8Array[] = [];
  const schlag: Uint8Array[] = [];
  for (const t of lied.takte) {
    const n = Math.max(1, Math.round(t.laenge * FEIN));
    const p = new Int8Array(n).fill(-1);
    const s = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const b = t.start + ((i + 0.5) / n) * t.laenge;
      const x = noten.find((q) => b >= q.start && b < q.start + q.dur);
      if (x) p[i] = x.midi % 12;
      const inTakt = (i / n) * t.laenge;
      if (Math.abs(inTakt / t.schlagLaenge - Math.round(inTakt / t.schlagLaenge)) < 0.01) s[i] = 1;
    }
    pc.push(p);
    schlag.push(s);
  }
  return { pc, schlag, dauer: lied.takte.map((t) => (t.laenge * 60) / lied.tempo) };
}

/** Bester Verlauf. sprung = grober Zeitschritt in Rasterpunkten */
function verlauf(m: Muster, k: Klang, dreh: number, sprung: number, einsatzGewicht: number, stufen: number[]) {
  const T = Math.ceil(k.n / sprung) + 1;
  const vor = Math.ceil(8 / RASTER / sprung); // Der erste Takt darf bis 8 s vor dem Video liegen
  // Hinter dem Video bleibt Platz, falls es vor dem Lied endet
  const G = T + vor + Math.ceil((m.dauer.reduce((a, b) => a + b, 0) * 1.1) / RASTER / sprung);
  const K = stufen.length;
  const M = m.pc.length;
  const schritt = Math.log(stufen[1] / stufen[0]);
  let alt = new Float32Array(G * K);
  const zeiger: Int8Array[] = [];
  const dt = stufen.map((s) => m.dauer.map((d) => (d * s) / RASTER / sprung));
  const reich = Math.max(1, Math.round(0.1 / schritt));
  const strafe = Array.from({ length: 2 * reich + 1 }, (_, i) => 60 * ((i - reich) * schritt) ** 2 + 0.6 * Math.abs((i - reich) * schritt));
  for (let i = 0; i < M; i++) {
    const neu = new Float32Array(G * K).fill(-1e9);
    const zg = new Int8Array(G * K);
    const pc = m.pc[i];
    const sl = m.schlag[i];
    const n = pc.length;
    for (let q = 0; q < K; q++) {
      const lang = dt[q][i];
      const weite = Math.round(lang);
      const orte = Array.from(pc, (p, j) => [p < 0 ? -1 : (p + dreh + 24) % 12, ((j + 0.5) / n) * lang * sprung, sl[j] ? (j / n) * lang * sprung : -1]);
      const daneben = -0.2 * pc.filter((p) => p >= 0).length;
      for (let t = 0; t < G; t++) {
        // bester Vorgänger mit ähnlichem Tempo
        let best = -1e9;
        let bz = 0;
        if (i === 0) best = 0;
        else for (let r = -reich; r <= reich; r++) {
          const q2 = q + r;
          if (q2 < 0 || q2 >= K) continue;
          const w = alt[t * K + q2] - strafe[r + reich];
          if (w > best) { best = w; bz = r; }
        }
        const ziel = t + weite;
        if (best < -1e8 || ziel >= G) continue;
        let s = 0;
        const t0 = (t - vor) * sprung;
        if (t0 >= k.n) s = daneben;
        else for (const [p, o, e] of orte) {
          const x = Math.round(t0 + o);
          if (p >= 0) s += x >= 0 && x < k.n ? k.ton[x * 12 + p] : -0.2;
          if (e >= 0 && einsatzGewicht) { const y = Math.round(t0 + e); if (y >= 0 && y < k.n) s += einsatzGewicht * k.einsatz[y]; }
        }
        const w = best + s / FEIN;
        const z = ziel * K + q;
        if (w > neu[z]) { neu[z] = w; zg[z] = bz; }
      }
    }
    zeiger.push(zg);
    alt = neu;
  }
  let ende = 0;
  for (let z = 1; z < alt.length; z++) if (alt[z] > alt[ende]) ende = z;
  const wert = alt[ende];
  const marken = new Array<number>(M + 1);
  let t = Math.floor(ende / K);
  let q = ende % K;
  marken[M] = (t - vor) * sprung * RASTER;
  for (let i = M - 1; i >= 0; i--) {
    const r = zeiger[i][t * K + q];
    t -= Math.round(dt[q][i]);
    marken[i] = (t - vor) * sprung * RASTER;
    q += r;
  }
  return { wert, marken };
}

/** Wie gut ein Takt zwischen zwei Zeitpunkten zum Klang passt */
function passung(m: Muster, k: Klang, dreh: number, i: number, a: number, b: number, einsatzGewicht: number): number {
  const pc = m.pc[i];
  const n = pc.length;
  const lang = (b - a) / RASTER;
  const t0 = a / RASTER;
  const lies = (feld: Float32Array, x: number, p: number, br: number) => {
    const u = Math.floor(x);
    if (u < 0 || u + 1 >= k.n) return -0.2;
    return feld[u * br + p] * (u + 1 - x) + feld[(u + 1) * br + p] * (x - u);
  };
  let s = 0;
  for (let j = 0; j < n; j++) {
    if (pc[j] >= 0) for (const o of [0.25, 0.75]) s += 0.5 * lies(k.ton, t0 + ((j + o) / n) * lang, (pc[j] + dreh + 24) % 12, 12);
    if (m.schlag[i][j]) s += einsatzGewicht * lies(k.einsatz, t0 + (j / n) * lang, 0, 1);
  }
  return s / FEIN;
}

export interface Abgleich {
  /** Beginn jedes Takts in Sekunden, dazu das Ende des letzten */
  marken: number[];
  halbtoene: number;
  /** 0 = nicht besser als Zufall, 1 und mehr = klar erkannt */
  sicherheit: number;
  /** Mittlere Übereinstimmung der Melodie mit dem Klang, Zufall liegt um 0,5 */
  guete: number;
  /** Takte mit Melodie, die nicht zum Klang passen */
  unsicher: number[];
}

export function abgleichen(lied: Lied, k: Klang): Abgleich {
  const m = muster(lied);
  const grob = STUFEN.filter((_, i) => i % 2 === 0);
  // Tonart: alle zwölf Lagen grob probieren. Bei Gleichstand gewinnt die notierte.
  let dreh = 0;
  let best = -Infinity;
  for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, -6]) {
    const w = verlauf(m, k, d, 5, 0, grob).wert;
    if (w > best * 1.02 || best === -Infinity) { best = w; dreh = d; }
  }
  // Zum Vergleich: Wie gut passt dieselbe Melodie rückwärts? Das ist der Zufallswert.
  const falsch: Muster = { ...m, pc: m.pc.map((p) => Int8Array.from(p).reverse()).reverse(), schlag: [...m.schlag].reverse(), dauer: [...m.dauer].reverse() };
  let zufall = 0;
  for (const d of [0, 3, -3, 5, -5]) zufall = Math.max(zufall, verlauf(falsch, k, d, 5, 0, grob).wert);

  const gewicht = 0.5;
  let marken = verlauf(m, k, dreh, 2, gewicht, STUFEN).marken;
  // Feinschliff: jede Marke um wenige Hundertstel rücken, bis Töne und Einsätze sitzen
  const spiel = [-0.16, -0.12, -0.08, -0.05, -0.03, -0.01, 0.01, 0.03, 0.05, 0.08, 0.12, 0.16];
  for (let runde = 0; runde < 2; runde++) {
    const M = m.pc.length;
    let w = spiel.map(() => 0);
    const weg: number[][] = [];
    for (let i = 0; i < M; i++) {
      const soll = m.dauer[i];
      const vorher = i ? (marken[i] - marken[i - 1]) / m.dauer[i - 1] : null;
      const z: number[] = [];
      w = spiel.map((b) => {
        let max = -Infinity;
        spiel.forEach((a, x) => {
          const d = (marken[i + 1] + b - marken[i] - a) / soll;
          const v = w[x] + passung(m, k, dreh, i, marken[i] + a, marken[i + 1] + b, gewicht) - (vorher ? 60 * Math.log(d / vorher) ** 2 : 0);
          if (v > max) { max = v; z[spiel.indexOf(b)] = x; }
        });
        return max;
      });
      weg.push(z);
    }
    let x = w.indexOf(Math.max(...w));
    const neu = [...marken];
    for (let i = M; i >= 0; i--) { neu[i] = marken[i] + spiel[x]; if (i) x = weg[i - 1][x]; }
    marken = neu;
  }
  let summe = 0;
  let zahl = 0;
  const unsicher: number[] = [];
  m.pc.forEach((p, i) => {
    const viele = p.filter((x) => x >= 0).length;
    if (!viele) return;
    const w = passung(m, k, dreh, i, marken[i], marken[i + 1], 0) * FEIN;
    summe += w;
    zahl += viele;
    if (viele >= FEIN && w / viele < 0.25) unsicher.push(i);
  });
  return { marken, halbtoene: dreh, sicherheit: zufall > 0 ? best / zufall - 1 : 0, guete: zahl ? summe / zahl : 0, unsicher };
}

/** Trennt erkannte Lieder von zufälligen Treffern. Kurze Lieder passen leichter zufällig, deshalb gilt für sie mehr. */
export function brauchbar(lied: Lied, a: Abgleich): boolean {
  const noten = lied.stimmen[lied.stimme].noten;
  const n = lied.takte.filter((t) => noten.some((x) => x.start < t.start + t.laenge - 1e-6 && x.start + x.dur > t.start + 1e-6)).length;
  return n > 0 && a.sicherheit >= 0.4 && a.guete >= 0.9 + Math.max(0, 20 - n) * 0.04 && a.unsicher.length <= n / 3;
}
