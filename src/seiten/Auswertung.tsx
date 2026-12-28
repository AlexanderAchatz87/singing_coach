import { useEffect, useMemo, useRef, useState } from 'react';
import { sekProViertel, STUFEN, STUFEN_NAMEN } from '../lib/auswertung';
import { gehe, useDaten } from '../lib/daten';
import { notenName, vorzeichenNach } from '../lib/musik';
import { lob, tippsErstellen } from '../lib/tipps';
import { Rolle } from '../teile/Rolle';
import { TippKarte } from '../teile/Tipps';
import type { Aufnahme, NotenErgebnis } from '../types';

const p = (x: number | null) => (x == null ? '–' : `${Math.round(x * 100)} %`);
/** Rechnet zwischen Notenzeit und Audiozeit um. Zum Original gesungen, schwankt das Verhältnis mit dem Tempo. */
function umrechnen(a: Aufnahme, t: number, zuAudio: boolean): number {
  const k = a.zeitkarte;
  if (!k) return zuAudio ? t + a.audioVorlauf : t - a.audioVorlauf;
  const [x, y] = zuAudio ? [0, 1] : [1, 0];
  let i = 1;
  while (i < k.length - 1 && t > k[i][x]) i++;
  return k[i - 1][y] + ((t - k[i - 1][x]) * (k[i][y] - k[i - 1][y])) / (k[i][x] - k[i - 1][x]);
}
const cent = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x))} Cent`;

function beschreibung(r: NotenErgebnis): string {
  if (r.status === 'zukurz') return 'Zu kurz für eine Bewertung.';
  if (r.status === 'fehlt') return 'Hier wurde kein klarer Ton erkannt.';
  const t = [r.status === 'getroffen' ? 'Getroffen' : r.status === 'hoch' ? 'Zu hoch' : 'Zu tief', cent(r.abweichung!)];
  if (r.gehalten != null) t.push(`${p(r.gehalten)} der Dauer im Zielbereich`);
  if (r.drift != null && Math.abs(r.drift) > 25) t.push(r.drift < 0 ? `sinkt um ${Math.round(-r.drift)} Cent ab` : `steigt um ${Math.round(r.drift)} Cent an`);
  if (r.vibrato) t.push('mit Vibrato');
  else if ((r.schwankung ?? 0) > 28) t.push('schwankt');
  if (r.angeschliffen) t.push('von unten angeschliffen');
  if (r.einsatz != null && Math.abs(r.einsatz) > 0.12) t.push(`Einsatz ${Math.abs(r.einsatz).toLocaleString('de', { maximumFractionDigits: 2 })} s zu ${r.einsatz > 0 ? 'spät' : 'früh'}`);
  return `${t.join(', ')}.`;
}

export function Auswertung({ aufnahme: a }: { aufnahme: Aufnahme }) {
  const { lieder, aufnahmen, profil, profilAendern } = useDaten();
  const erg = a.auswertung;
  const [wahl, setWahl] = useState<string>();
  const [zeit, setZeit] = useState<number>();
  const [alle, setAlle] = useState(false);
  const ton = useRef<HTMLAudioElement>(null);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!a.audio) return;
    const u = URL.createObjectURL(a.audio);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [a.audio]);

  // Zum Weiterüben zählt das aktuelle Lied, für die Anzeige der Stand bei der Aufnahme
  const original = lieder.find((l) => l.id === a.liedId);
  const lied = a.lied;
  const karte = useMemo(() => new Map(erg.noten.map((n) => [n.id, n])), [erg]);
  const tipps = useMemo(() => tippsErstellen(erg, a.punkte, a.sprache), [erg, a]);
  const gut = lob(erg);
  const taktName = (i: number) => lied.takte[i].nummer;
  const ueben = original && ((v: number, b: number) => gehe(`singen/${original.id}/${v}-${b}`));
  const s = sekProViertel(lied, a.tempoFaktor);
  const start = lied.takte[a.vonTakt].start;

  useEffect(() => {
    let lauf = 0;
    const f = () => { const t = ton.current; if (t && !t.paused) setZeit(umrechnen(a, t.currentTime, false)); lauf = requestAnimationFrame(f); };
    lauf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(lauf);
  }, [a]);

  const anhoeren = (n: NotenErgebnis) => { const t = ton.current; if (t) { t.currentTime = Math.max(0, umrechnen(a, n.start + erg.versatz, true) - 0.3); t.play(); } };
  const note = wahl ? karte.get(wahl) : undefined;

  // Stufe wächst mit: drei gute Aufnahmen hintereinander auf der aktuellen Stufe
  const letzte = aufnahmen.filter((x) => x.stufe === profil.stufe && x.auswertung.noten.length >= 8).slice(0, 3);
  const aufstieg = letzte[0]?.id === a.id && letzte.length === 3 && letzte.every((x) => x.auswertung.treffer >= 0.8) && profil.stufe < STUFEN.length - 1;

  return (
    <>
      {lied.art !== 'uebung' && <p className="zurueck"><a href="#lieder">← Lieder</a></p>}
      <h1>{a.titel}</h1>
      <p className="leise">{new Date(a.datum).toLocaleString('de', { dateStyle: 'long', timeStyle: 'short' })}, {a.zeitkarte ? `zum Original gesungen (${Math.round(a.tempoFaktor * 100)} % des Notentempos)` : `Tempo ${Math.round(a.tempoFaktor * 100)} %`}, Bewertung „{STUFEN_NAMEN[a.stufe]}“ (±{erg.toleranz} Cent)</p>
      {erg.warnungen.map((w) => <p key={w} className="fehler">{w}</p>)}
      <dl className="werte">
        <div className="haupt"><dt>Töne getroffen</dt><dd>{p(erg.treffer)}</dd></div>
        <div><dt>Lange Töne gehalten</dt><dd>{p(erg.halten)}</dd></div>
        <div><dt>Einsätze pünktlich</dt><dd>{p(erg.einsaetze)}</dd></div>
      </dl>
      {gut && <p className="lob"><strong>Das lief gut:</strong> {gut}</p>}
      {aufstieg && <p className="hinweis">Drei Aufnahmen hintereinander mit mindestens 80 %. Zeit für die Stufe „{STUFEN_NAMEN[profil.stufe + 1]}“ (±{STUFEN[profil.stufe + 1]} Cent)? <button className="zweit" onClick={() => profilAendern({ stufe: profil.stufe + 1 })}>Stufe erhöhen</button></p>}
      <div className="knoepfe">
        {lied.art === 'uebung' && <a className="knopf" href="#einsingen">Zurück zum Einsingen</a>}
        {original && <a className="knopf" href={`#singen/${original.id}/${a.vonTakt}-${a.bisTakt}`}>Noch einmal singen</a>}
        {url && <audio ref={ton} src={url} controls aria-label="Deine Aufnahme" />}
      </div>

      <h2>Woran du arbeiten kannst</h2>
      {tipps.length === 0 && <p>{erg.noten.filter((n) => n.abweichung != null).length < 4 ? 'Für Tipps wurden zu wenige Töne erkannt. Nimm einen längeren Abschnitt auf.' : 'Kein Fehler tritt gehäuft auf. Versuche es mit vollem Tempo, leiserer Melodie oder einer strengeren Bewertung.'}</p>}
      <div className="tipps">{(alle ? tipps : tipps.slice(0, 2)).map((t) => <TippKarte key={t.id} tipp={t} taktName={taktName} ueben={ueben} />)}</div>
      {tipps.length > 2 && !alle && <button className="still" onClick={() => setAlle(true)}>{tipps.length - 2 === 1 ? 'Einen weiteren Tipp' : `${tipps.length - 2} weitere Tipps`} zeigen</button>}
      {tipps.length > 0 && <p className="leise">Die Tipps folgen festen Regeln und ersetzen keinen Unterricht. Wenn Singen wehtut oder du länger heiser bist, mach Pause und lass es ärztlich abklären.</p>}

      <h2>Ton für Ton</h2>
          <p className="legende"><span className="k getroffen" />getroffen <span className="k hoch" />▲ zu hoch <span className="k tief" />▼ zu tief <span className="k fehlt" />nicht erkannt <span className="k linie" />deine Stimme</p>
          <div className="werkzeug" aria-live="polite">{note
            ? <><strong>{notenName(note.midi, vorzeichenNach(lied.vorzeichen, a.transponiert))}{note.text ? ` „${note.text}“` : ''}</strong><span>{beschreibung(note)}</span>{url && <button className="zweit" onClick={() => anhoeren(note)}>Anhören</button>}</>
            : <span>Klick auf einen Ton zeigt die Einzelheiten.</span>}</div>
          <Rolle lied={lied} von={a.vonTakt} bis={a.bisTakt} ergebnis={karte} spur={{ punkte: a.punkte, versatz: erg.versatz, tempoFaktor: a.tempoFaktor }} gewaehlt={wahl} onNote={(n) => setWahl(n.id)}
            zeiger={zeit == null ? undefined : start + (zeit - erg.versatz) / s} />
      <p className="leise">{erg.oktave !== 0 && `Du hast ${Math.abs(erg.oktave)} ${Math.abs(erg.oktave) === 1 ? 'Oktave' : 'Oktaven'} ${erg.oktave < 0 ? 'tiefer' : 'höher'} gesungen, das zählt nicht als Fehler. `}
        {Math.abs(erg.versatz) >= 0.02 && `Eine gleichbleibende Verschiebung von ${Math.round(erg.versatz * 1000)} ms wurde herausgerechnet. Sie entsteht meist durch Kopfhörer und Mikrofon. Singst du durchgehend etwas zu spät, fällt das deshalb nicht auf.`}</p>
    </>
  );
}
