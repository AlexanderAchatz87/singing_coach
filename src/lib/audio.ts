import type { Lied, Messpunkt } from '../types';
import { sekProViertel, sollNoten, type Abschnitt } from './auswertung';
import { midiZuHz } from './musik';
import { FENSTER, tonhoehe } from './tonhoehe';

let kontext: AudioContext | null = null;
let modul: Promise<void> | null = null;

export async function audio(): Promise<AudioContext> {
  kontext ??= new AudioContext({ latencyHint: 'interactive' });
  if (kontext.state !== 'running') await kontext.resume();
  return kontext;
}

export function tonSpielen(ctx: AudioContext, ziel: AudioNode, midi: number, ab: number, dauer: number) {
  const huelle = ctx.createGain();
  const ende = ab + Math.max(0.06, dauer);
  huelle.gain.setValueAtTime(0, ab);
  huelle.gain.linearRampToValueAtTime(0.5, ab + 0.015);
  huelle.gain.exponentialRampToValueAtTime(0.28, ab + Math.min(0.25, dauer * 0.6) + 0.02);
  huelle.gain.setTargetAtTime(0, ende - 0.03, 0.02);
  huelle.connect(ziel);
  const hz = midiZuHz(midi);
  ([['triangle', 1, 1], ['sine', 2, 0.25], ['sine', 3, 0.08]] as const).forEach(([typ, mal, g]) => {
    const o = ctx.createOscillator();
    const v = ctx.createGain();
    o.type = typ;
    o.frequency.value = hz * mal;
    v.gain.value = g;
    o.connect(v).connect(huelle);
    o.start(ab);
    o.stop(ende + 0.15);
  });
}

function klick(ctx: AudioContext, ziel: AudioNode, ab: number, betont: boolean) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = betont ? 1600 : 1100;
  g.gain.setValueAtTime(0.35, ab);
  g.gain.exponentialRampToValueAtTime(0.001, ab + 0.05);
  o.connect(g).connect(ziel);
  o.start(ab);
  o.stop(ab + 0.06);
}

export async function einzelton(midi: number, dauer = 0.6) {
  const ctx = await audio();
  const g = ctx.createGain();
  g.gain.value = 0.5;
  g.connect(ctx.destination);
  tonSpielen(ctx, g, midi, ctx.currentTime + 0.02, dauer);
}

export interface Mikrofon { stopp(): void; stream: MediaStream }

/** Öffnet das Mikrofon ohne Klangveränderungen durch den Browser und meldet laufend die Tonhöhe. */
export async function mikrofonOeffnen(melde: (zeit: number, midi: number | null, pegel: number) => void): Promise<Mikrofon> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Dieser Browser gibt keinen Zugriff auf das Mikrofon. Bitte die Seite über https öffnen.');
  const ctx = await audio();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    const name = (e as DOMException).name;
    if (name === 'NotAllowedError') throw new Error('Das Mikrofon ist nicht freigegeben. Erlaube den Zugriff über das Symbol in der Adressleiste. Falls das nicht hilft: Mac-Systemeinstellungen, Datenschutz & Sicherheit, Mikrofon.');
    if (name === 'NotFoundError') throw new Error('Es wurde kein Mikrofon gefunden.');
    throw new Error('Das Mikrofon konnte nicht geöffnet werden. Vielleicht verwendet es gerade ein anderes Programm.');
  }
  try {
    modul ??= ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}mikrofon-worklet.js`);
    await modul;
  } catch (e) {
    modul = null;
    stream.getTracks().forEach((t) => t.stop());
    throw e;
  }
  const quelle = ctx.createMediaStreamSource(stream);
  const knoten = new AudioWorkletNode(ctx, 'mikrofon', { numberOfOutputs: 1 });
  const stumm = ctx.createGain();
  stumm.gain.value = 0;
  quelle.connect(knoten).connect(stumm).connect(ctx.destination);
  const fenster = new Float32Array(FENSTER);
  knoten.port.onmessage = (e: MessageEvent<{ ende: number; rate: number; daten: Float32Array }>) => {
    const { ende, rate, daten } = e.data;
    fenster.copyWithin(0, daten.length);
    fenster.set(daten, FENSTER - daten.length);
    const r = tonhoehe(fenster, rate);
    melde(ende - FENSTER / 2 / rate, r.midi, r.pegel);
  };
  return {
    stream,
    stopp() {
      knoten.port.onmessage = null;
      quelle.disconnect();
      knoten.disconnect();
      stumm.disconnect();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

/** Nimmt den Mikrofonstrom auf. ab = Zeitpunkt des Aufnahmebeginns auf der Uhr des Audiokontexts */
export function rekorderStarten(ctx: AudioContext, stream: MediaStream): { ab(): number; stopp(): Promise<{ audio?: Blob; ab: number }> } | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const typ = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const r = new MediaRecorder(stream, typ ? { mimeType: typ, audioBitsPerSecond: 128000 } : undefined);
  const stuecke: Blob[] = [];
  let ab = ctx.currentTime;
  r.ondataavailable = (e) => { if (e.data.size) stuecke.push(e.data); };
  r.onstart = () => { ab = ctx.currentTime; };
  r.start();
  return {
    ab: () => ab,
    stopp: () => new Promise((ok) => {
      const ende = () => ok({ audio: stuecke.length ? new Blob(stuecke, { type: r.mimeType }) : undefined, ab });
      if (r.state === 'inactive') { ende(); return; }
      r.onstop = ende;
      r.stop();
    }),
  };
}

export interface SitzungOptionen {
  abschnitt: Abschnitt;
  /** true: Abschnitt endlos wiederholen (Üben), false: ein Durchgang mit Aufnahme */
  schleife: boolean;
  melodie: number;
  metronom: boolean;
  onPunkt(p: Messpunkt, durchgang: number): void;
  onDurchgang(nr: number, punkte: Messpunkt[]): void;
  onFertig(ergebnis: { punkte: Messpunkt[]; audio?: Blob; audioVorlauf: number; zeitkarte?: [number, number][] }): void;
}

export interface Sitzung {
  /** Sekunden im Abschnitt; negativ während des Einzählens */
  position(): number;
  stopp(): void;
  melodieLautstaerke(v: number): void;
}

const NACHLAUF = 0.6;

export async function sitzungStarten(lied: Lied, o: SitzungOptionen): Promise<Sitzung> {
  const ctx = await audio();
  const noten = sollNoten(lied, o.abschnitt);
  const s = sekProViertel(lied, o.abschnitt.tempoFaktor);
  const von = lied.takte[o.abschnitt.vonTakt];
  const bis = lied.takte[o.abschnitt.bisTakt];
  const laenge = (bis.start + bis.laenge - von.start) * s;
  const einzaehlen = von.schlaege * von.schlagLaenge * s;
  const periode = laenge + einzaehlen;
  // Was jetzt eingeplant wird, hörst du erst etwas später. So viel später kommt auch deine Stimme.
  const verzug = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);

  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  const mel = ctx.createGain();
  mel.gain.value = o.melodie;
  mel.connect(bus);

  let punkte: Messpunkt[] = [];
  let durchgang = 0;
  let beginn = Infinity;
  let zu = false;

  const mikro = await mikrofonOeffnen((zeit, midi, pegel) => {
    if (zu) return;
    const roh = zeit - verzug - beginn;
    if (o.schleife && roh > durchgang * periode + laenge + Math.min(NACHLAUF, einzaehlen / 2)) {
      o.onDurchgang(durchgang, punkte);
      punkte = [];
      durchgang++;
    }
    const t = roh - durchgang * periode;
    if (t < -0.5) return;
    const p = { t, midi, pegel };
    punkte.push(p);
    o.onPunkt(p, durchgang);
  });

  const rekorder = o.schleife ? undefined : rekorderStarten(ctx, mikro.stream);

  const start = ctx.currentTime + 0.25;
  beginn = start + einzaehlen;
  let geplant = 0;
  const planen = (nr: number) => {
    const null_ = beginn + nr * periode;
    for (let i = 0; i < von.schlaege; i++) klick(ctx, bus, null_ - einzaehlen + i * von.schlagLaenge * s, i === 0);
    if (o.metronom) {
      for (let k = o.abschnitt.vonTakt; k <= o.abschnitt.bisTakt; k++) {
        const t = lied.takte[k];
        for (let b = 0; b * t.schlagLaenge < t.laenge - 1e-6; b++) klick(ctx, bus, null_ + (t.start - von.start + b * t.schlagLaenge) * s, b === 0 && t.laenge >= t.schlaege * t.schlagLaenge - 1e-6);
      }
    }
    noten.forEach((n) => tonSpielen(ctx, mel, n.midi, null_ + n.start, n.dauer * 0.97));
    geplant = nr + 1;
  };
  planen(0);

  const aufraeumen = () => {
    zu = true;
    clearInterval(takt);
    bus.disconnect();
    mikro.stopp();
  };
  const beenden = () => {
    if (zu) return;
    const ergebnis = punkte;
    const fertig = rekorder?.stopp();
    aufraeumen();
    Promise.resolve(fertig).then((r) => o.onFertig({ punkte: ergebnis, audio: r?.audio, audioVorlauf: r ? beginn + verzug - r.ab : 0 }));
  };
  const takt = setInterval(() => {
    const jetzt = ctx.currentTime - beginn;
    if (o.schleife) { if (jetzt > geplant * periode - einzaehlen - 1.5) planen(geplant); }
    else if (jetzt > laenge + NACHLAUF) beenden();
  }, 100);

  return {
    position() {
      const t = ctx.currentTime - verzug - beginn;
      if (!o.schleife) return t;
      const nr = Math.max(0, Math.floor((t + einzaehlen) / periode));
      return t - nr * periode;
    },
    stopp: () => { if (!zu) { rekorder?.stopp(); aufraeumen(); } },
    melodieLautstaerke: (v) => mel.gain.setTargetAtTime(v, ctx.currentTime, 0.02),
  };
}
