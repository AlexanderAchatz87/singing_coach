import type { Lied, Messpunkt } from '../types';
import { audio, mikrofonOeffnen, rekorderStarten, type Sitzung, type SitzungOptionen } from './audio';
import { sekProViertel } from './auswertung';
import { jetzt, Videouhr, Zeitkarte, type Spieler } from './youtube';

/** Tempofaktor, bei dem die starre Notenzeit im Mittel so lang ist wie die Aufnahme */
export function videoTempo(lied: Lied, von: number, bis: number, rate: number): number {
  const k = new Zeitkarte(lied, lied.video!);
  const a = lied.takte[von].start;
  const e = lied.takte[bis].start + lied.takte[bis].laenge;
  return (60 * (e - a)) / ((k.video(e) - k.video(a)) * lied.tempo) * rate;
}

const NACHLAUF = 0.6;

/** Wie sitzungStarten, aber die Zeit gibt das Video vor. Beim Klopfen und Singen gilt dieselbe Uhr, Verzögerungen heben sich dadurch auf. */
export async function videoSitzungStarten(lied: Lied, spieler: Spieler, rate: number, o: Pick<SitzungOptionen, 'abschnitt' | 'schleife' | 'melodie' | 'onPunkt' | 'onDurchgang' | 'onFertig'> & { onAbbruch(grund: string): void }): Promise<Sitzung> {
  const karte = new Zeitkarte(lied, lied.video!);
  const s = sekProViertel(lied, o.abschnitt.tempoFaktor);
  const von = lied.takte[o.abschnitt.vonTakt];
  const bis = lied.takte[o.abschnitt.bisTakt];
  const laenge = (bis.start + bis.laenge - von.start) * s;
  const anfang = karte.video(von.start);
  const einstieg = Math.max(0, anfang - Math.max(3 * rate, karte.video(von.start + von.laenge) - anfang));
  const ctx = await audio();
  const ctxUhr = new Videouhr();

  let punkte: Messpunkt[] = [];
  let zeitkarte: [number, number][] = [];
  let durchgang = 0;
  let zu = false;
  /** Erst messen, wenn das Video wirklich an der gewünschten Stelle läuft */
  let bereit = false;
  let spruenge = 0;
  const position = (t = jetzt()) => (karte.viertel(spieler.zeit(t)) - von.start) * s;

  const mikro = await mikrofonOeffnen((zeit, midi, pegel) => {
    if (zu || !bereit || !spieler.laeuft()) return;
    // Zeit des Mikrofons auf die Uhr des Videos umrechnen
    const t = position(jetzt() - (ctxUhr.zeit(jetzt()) - zeit));
    if (t < -0.5 || t > laenge + NACHLAUF) return;
    const p = { t, midi, pegel };
    punkte.push(p);
    if (rekorder && punkte.length % 20 === 1) zeitkarte.push([+t.toFixed(3), +(zeit - rekorder.ab()).toFixed(3)]);
    o.onPunkt(p, durchgang);
  });
  const rekorder = o.schleife ? undefined : rekorderStarten(ctx, mikro.stream);

  const abspielen = () => { bereit = false; spieler.spielenAb(einstieg, rate); };
  const aufraeumen = () => { zu = true; clearInterval(takt); mikro.stopp(); spieler.pausieren(); };
  const beenden = () => {
    if (zu) return;
    const fertig = rekorder?.stopp();
    aufraeumen();
    Promise.resolve(fertig).then((r) => o.onFertig({ punkte, audio: r?.audio, audioVorlauf: zeitkarte.length ? zeitkarte[0][1] - zeitkarte[0][0] : 0, zeitkarte: zeitkarte.length > 1 ? zeitkarte : undefined }));
  };
  const takt = setInterval(() => {
    if (zu) return;
    ctxUhr.melden(jetzt(), ctx.currentTime, 1);
    if (!bereit) {
      if (spieler.laeuft() && Math.abs(spieler.zeit() - einstieg) < 1.5) { bereit = true; spruenge = spieler.uhr.spruenge; }
      return;
    }
    if (spieler.uhr.spruenge !== spruenge) {
      rekorder?.stopp();
      aufraeumen();
      o.onAbbruch('Im Video wurde gesprungen, deshalb passt die Aufnahme nicht mehr zu den Noten. Starte bitte neu.');
      return;
    }
    if (position() > laenge + NACHLAUF || spieler.zustand === 'ende') {
      if (!o.schleife) { beenden(); return; }
      o.onDurchgang(durchgang, punkte);
      punkte = [];
      zeitkarte = [];
      durchgang++;
      abspielen();
    }
  }, 25);
  spieler.lautstaerke(o.melodie);
  abspielen();

  return {
    position: () => (bereit ? position() : (karte.viertel(einstieg) - von.start) * s),
    stopp: () => { if (!zu) { rekorder?.stopp(); aufraeumen(); } },
    melodieLautstaerke: (v) => spieler.lautstaerke(v),
  };
}
