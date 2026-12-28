import type { Auswertung, Lied, Messpunkt, Note, NotenErgebnis } from '../types';
import { gesungeneNoten, taktIndex } from './musik';

/** Toleranzstufen in Cent: beginnt großzügig, wird strenger */
export const STUFEN = [50, 40, 30, 25];
export const STUFEN_NAMEN = ['Einstieg', 'Sicher', 'Genau', 'Streng'];

export interface SollNote { note: Note; midi: number; start: number; dauer: number; takt: number }

export interface Abschnitt { vonTakt: number; bisTakt: number; tempoFaktor: number }

export const sekProViertel = (lied: Lied, tempoFaktor: number) => 60 / (lied.tempo * tempoFaktor);

/** Noten eines Abschnitts mit Zeiten in Sekunden ab Abschnittsbeginn */
export function sollNoten(lied: Lied, a: Abschnitt): SollNote[] {
  const v = lied.takte[a.vonTakt];
  const b = lied.takte[a.bisTakt];
  const ende = b.start + b.laenge;
  const s = sekProViertel(lied, a.tempoFaktor);
  return gesungeneNoten(lied)
    .filter((n) => n.start >= v.start - 1e-6 && n.start < ende - 1e-6)
    .map((n) => ({
      note: n, midi: n.midi + lied.transponiert, start: (n.start - v.start) * s,
      dauer: (Math.min(n.start + n.dur, ende) - n.start) * s, takt: taktIndex(lied.takte, n.start),
    }));
}

export const median = (x: number[]) => {
  if (!x.length) return 0;
  const s = [...x].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mittel = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0);

/** Abweichung in Cent, auf die nächstgelegene Oktave bezogen (-600..600) */
export function centGefaltet(ist: number, soll: number): number {
  const d = ist - soll;
  return (d - 12 * Math.round(d / 12)) * 100;
}

function glaetten(x: number[], halb: number): number[] {
  return x.map((_, i) => mittel(x.slice(Math.max(0, i - halb), i + halb + 1)));
}

function gerade(t: number[], y: number[]): { steigung: number; rest: number[] } {
  const mt = mittel(t);
  const my = mittel(y);
  let a = 0;
  let b = 0;
  t.forEach((v, i) => { a += (v - mt) * (y[i] - my); b += (v - mt) ** 2; });
  const steigung = b > 0 ? a / b : 0;
  return { steigung, rest: y.map((v, i) => v - my - steigung * (t[i] - mt)) };
}

function versatzSchaetzen(noten: SollNote[], p: Messpunkt[]): number {
  const stimmhaft = p.filter((x) => x.midi != null);
  let best = 0;
  let bestWert = -Infinity;
  for (let k = -5; k <= 20; k++) {
    const v = k * 0.02;
    let wert = -Math.abs(v) * 2;
    let j = 0;
    for (const x of stimmhaft) {
      const t = x.t - v;
      while (j < noten.length && noten[j].start + noten[j].dauer <= t) j++;
      const n = noten[j];
      if (!n || t < n.start) wert -= 0.5;
      else if (Math.abs(centGefaltet(x.midi!, n.midi)) <= 80) wert += 1;
    }
    if (wert > bestWert) { bestWert = wert; best = v; }
  }
  return best;
}

/** Gleichbleibende Verschiebung in Halbtönen, falls die Melodie stimmt, aber in anderer Tonart */
function tonartVersatz(noten: SollNote[], punkte: Messpunkt[]): number {
  let best = 0;
  let bestAnteil = 0.6;
  for (let k = -6; k <= 5; k++) {
    if (!k) continue;
    const n = noten.map((x) => ({ ...x, midi: x.midi + k }));
    const v = versatzSchaetzen(n, punkte);
    const gut = n.filter((x) => {
      const c = punkte.filter((p) => p.midi != null && p.t - v >= x.start + x.dauer * 0.2 && p.t - v < x.start + x.dauer * 0.9).map((p) => centGefaltet(p.midi!, x.midi));
      return c.length > 1 && Math.abs(median(c)) <= 50;
    }).length / n.length;
    if (gut > bestAnteil) { bestAnteil = gut; best = k; }
  }
  return best;
}

export function auswerten(noten: SollNote[], punkte: Messpunkt[], toleranz: number): Auswertung {
  const versatz = versatzSchaetzen(noten, punkte);
  const erg: NotenErgebnis[] = [];
  const oktaven: number[] = [];
  const streuung: number[] = [];
  let phrase = 0;

  noten.forEach((s, i) => {
    const vor = noten[i - 1];
    const nach = noten[i + 1];
    const phrasenStart = !vor || s.start - (vor.start + vor.dauer) > 0.3;
    if (phrasenStart && vor) phrase++;
    const phrasenEnde = !nach || nach.start - (s.start + s.dauer) > 0.3;
    const a = s.start + versatz;
    const e = a + s.dauer;
    const alle = punkte.filter((p) => p.t >= a && p.t < e);
    const kernAb = a + Math.min(0.1, s.dauer * 0.25);
    const kernBis = e - Math.min(0.06, s.dauer * 0.1);
    const kern = alle.filter((p) => p.t >= kernAb && p.t <= kernBis && p.midi != null);
    const cent = kern.map((p) => centGefaltet(p.midi!, s.midi));

    const r: NotenErgebnis = {
      id: s.note.id, text: s.note.text, midi: s.midi, start: s.start, dauer: s.dauer, takt: s.takt, status: 'fehlt',
      abweichung: null, gehalten: null, drift: null, schwankung: null, vibrato: false, angeschliffen: false, einsatz: null,
      phrase, phrasenEnde, sprung: phrasenStart ? null : s.midi - vor.midi,
    };
    erg.push(r);

    if (phrasenStart) {
      const von = a - 0.35;
      const bis = a + Math.min(0.8, s.dauer);
      const f = punkte.filter((p) => p.t >= von && p.t < bis);
      // Einsatz = erster Ton, der mindestens drei Messpunkte lang klingt
      const k = f.findIndex((p, j) => p.midi != null && f[j + 1]?.midi != null && f[j + 2]?.midi != null);
      if (k > 0) r.einsatz = f[k].t - a;
    }
    if (s.dauer < 0.12) { r.status = 'zukurz'; return; }
    if (alle.filter((p) => p.midi != null).length < alle.length * 0.35 || cent.length < 2) return;

    const abw = median(cent);
    r.abweichung = abw;
    r.status = Math.abs(abw) <= toleranz ? 'getroffen' : abw > 0 ? 'hoch' : 'tief';
    oktaven.push(Math.round((median(kern.map((p) => p.midi!)) - s.midi) / 12));
    if (r.status === 'getroffen') streuung.push(...cent.map((c) => Math.abs(c)));

    const anfang = alle.filter((p) => p.t < a + 0.12 && p.midi != null).map((p) => centGefaltet(p.midi!, s.midi));
    // Nur nach Pausen sicher erkennbar, sonst ist es der normale Übergang vom vorigen Ton
    r.angeschliffen = phrasenStart && s.dauer >= 0.25 && anfang.length >= 2 && median(anfang) - abw < -70;

    if (s.dauer >= 0.5 && cent.length >= 8) {
      const t = kern.map((p) => p.t);
      const { steigung, rest } = gerade(t, cent);
      const dauer = t[t.length - 1] - t[0];
      r.drift = steigung * dauer;
      const g = glaetten(rest, 1);
      let wechsel = 0;
      for (let j = 1; j < g.length; j++) if (g[j] * g[j - 1] < 0) wechsel++;
      const std = Math.sqrt(mittel(rest.map((x) => x * x)));
      const hz = wechsel / 2 / dauer;
      r.vibrato = std >= 12 && std <= 90 && hz >= 4 && hz <= 8;
      r.schwankung = r.vibrato ? 0 : std;
      const ruhig = glaetten(cent, r.vibrato ? 5 : 1);
      const imKern = alle.filter((p) => p.t >= kernAb && p.t <= kernBis).length;
      r.gehalten = Math.min(1, ruhig.filter((c) => Math.abs(c) <= toleranz * 1.3).length / Math.max(1, imKern));
    }
  });

  const gewertet = erg.filter((r) => r.status !== 'zukurz');
  const treffer = gewertet.length ? gewertet.filter((r) => r.status === 'getroffen').length / gewertet.length : 0;
  const lang = erg.filter((r) => r.dauer >= 0.5);
  const halten = lang.length ? mittel(lang.map((r) => r.gehalten ?? 0)) : null;
  const ein = erg.filter((r) => r.einsatz != null);
  const einsaetze = ein.length ? ein.filter((r) => Math.abs(r.einsatz!) <= 0.12).length / ein.length : null;
  const teile: [number, number][] = [[treffer, 0.6]];
  if (halten != null) teile.push([halten, 0.25]);
  if (einsaetze != null) teile.push([einsaetze, 0.15]);
  const gesamt = teile.reduce((x, [v, g]) => x + v * g, 0) / teile.reduce((x, [, g]) => x + g, 0);

  const warnungen: string[] = [];
  const laut = punkte.filter((p) => p.midi != null).map((p) => p.pegel);
  if (!laut.length) warnungen.push('Es wurde keine Stimme erkannt. Prüfe, ob das richtige Mikrofon ausgewählt und freigegeben ist.');
  else if (median(laut) < 0.006) warnungen.push('Die Aufnahme ist sehr leise. Geh näher ans Mikrofon oder erhöhe den Eingangspegel in den Mac-Systemeinstellungen.');
  const versetzt = noten.length >= 8 && treffer < 0.3 ? tonartVersatz(noten, punkte) : 0;
  if (versetzt) warnungen.push(`Du hast fast durchgehend ${Math.abs(versetzt)} ${Math.abs(versetzt) === 1 ? 'Halbton' : 'Halbtöne'} ${versetzt > 0 ? 'höher' : 'tiefer'} gesungen als die Noten. Hast du zu einem Original gesungen, steht es vermutlich in einer anderen Tonart. Das lässt sich bei der Videoeinrichtung einstellen.`);
  if (treffer > 0.95 && streuung.length > 50 && median(streuung) < 4) warnungen.push('Die Töne sind verdächtig exakt. Vermutlich hat das Mikrofon die Melodie aus dem Lautsprecher aufgenommen. Bitte Kopfhörer verwenden.');

  return { toleranz, noten: erg, treffer, halten, einsaetze, gesamt, versatz, oktave: Math.round(median(oktaven)), warnungen };
}
