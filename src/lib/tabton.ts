import type { Lied, Videospur } from '../types';
import { audio } from './audio';
import { brauchbar, Klangbild, type Abgleich } from './abgleich';
import { jetzt, Videouhr, type Spieler } from './youtube';

/** Den Ton eines Tabs dürfen nur Chrome und verwandte Browser am Computer weitergeben */
export const tabtonMoeglich = () => 'chrome' in window && !!navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad/i.test(navigator.userAgent);

export interface Lauscher {
  /** Sekunden, die schon gehört wurden */
  gehoert(): number;
  stumm(): boolean;
  fertig(lied: Lied): Promise<Abgleich>;
  stopp(): void;
}

/** Muss direkt aus einem Klick heraus aufgerufen werden, sonst fragt der Browser nicht nach */
export async function lauschen(spieler: Spieler, beendet: () => void): Promise<Lauscher> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1 },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude',
    } as DisplayMediaStreamOptions);
  } catch (e) {
    if ((e as Error).name === 'NotAllowedError') throw new Error('Ohne deine Erlaubnis kann die App das Video nicht mithören. Starte noch einmal und klicke im Fenster auf „Zulassen“, oder klopfe selbst mit.');
    throw e;
  }
  const spuren = stream.getAudioTracks();
  if (!spuren.length) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('Der Tab wurde ohne Ton freigegeben. Starte noch einmal und lass im Fenster den Schalter für den Tab-Ton eingeschaltet.');
  }
  const ctx = await audio();
  await ctx.audioWorklet.addModule(new URL('tabton-worklet.js', document.baseURI).href);
  const uhr = new Videouhr();
  const takt = setInterval(() => uhr.melden(jetzt(), ctx.currentTime, 1), 25);
  const bild = new Klangbild(ctx.sampleRate);
  const quelle = ctx.createMediaStreamSource(new MediaStream(spuren));
  const knoten = new AudioWorkletNode(ctx, 'tabton', { channelCount: 2, channelCountMode: 'explicit' });
  // Der Knoten läuft nur, wenn er angeschlossen ist. Hörbar darf er nicht sein, sonst nimmt er sich selbst auf.
  const stumm = new GainNode(ctx, { gain: 0 });
  quelle.connect(knoten).connect(stumm).connect(ctx.destination);
  knoten.port.onmessage = (e: MessageEvent<{ l: Float32Array; r: Float32Array; ende: number }>) => {
    const t = jetzt();
    bild.block(e.data.l, e.data.r, spieler.laeuft() && uhr.laeuft(t) ? spieler.zeit(t - (uhr.zeit(t) - e.data.ende)) : null);
  };
  let zu = false;
  const stopp = () => {
    if (zu) return;
    zu = true;
    clearInterval(takt);
    knoten.port.onmessage = null;
    quelle.disconnect();
    knoten.disconnect();
    stumm.disconnect();
    stream.getTracks().forEach((t) => t.stop());
  };
  // „Freigabe beenden“ in der Browserleiste
  spuren[0].onended = () => { if (!zu) { stopp(); beendet(); } };
  return {
    gehoert: () => bild.gehoert,
    stumm: () => bild.stumm,
    stopp,
    fertig: (lied) => {
      stopp();
      return new Promise((ok, nein) => {
        const w = new Worker(new URL('./abgleicharbeiter.ts', import.meta.url), { type: 'module' });
        w.onmessage = (e: MessageEvent<Abgleich>) => { w.terminate(); ok(e.data); };
        w.onerror = () => { w.terminate(); nein(new Error('Beim Angleichen ist ein Fehler aufgetreten. Versuche es noch einmal oder klopfe selbst mit.')); };
        w.postMessage({ lied, klang: bild.fertig() });
      });
    },
  };
}

/** Übernimmt nur, was wirklich im gehörten Teil des Videos liegt. null = Lied nicht erkannt */
export function spurAusAbgleich(lied: Lied, id: string, a: Abgleich, bis: number): Videospur | null {
  if (!brauchbar(lied, a)) return null;
  const abTakt = a.marken.findIndex((m) => m >= 0);
  const marken = a.marken.slice(abTakt, lied.takte.length).filter((m) => m < bis - 0.5);
  if (abTakt < 0 || marken.length < 2) return null;
  return { id, abTakt, marken: marken.map((m) => +m.toFixed(3)), halbtoene: a.halbtoene, unsicher: a.unsicher.filter((i) => i >= abTakt && i < abTakt + marken.length) };
}
