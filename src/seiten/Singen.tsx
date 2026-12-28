import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sitzungStarten, type Sitzung, type SitzungOptionen } from '../lib/audio';
import { auswerten, sekProViertel, sollNoten, STUFEN, STUFEN_NAMEN } from '../lib/auswertung';
import { gehe, useDaten } from '../lib/daten';
import { gesungeneNoten, neueId, taktIndex, tonartVorschlag, vorzeichenNach } from '../lib/musik';
import { videoSitzungStarten, videoTempo } from '../lib/videositzung';
import type { Spieler, Zustand } from '../lib/youtube';
import { LiveAnzeige } from '../teile/LiveAnzeige';
import { Tonart } from '../teile/Tonart';
import { VideoFenster } from '../teile/VideoFenster';
import type { Lied, Messpunkt } from '../types';

const VIDEO_TEMPO = [0.5, 0.75, 1];

export function Singen({ lied: basis, takte }: { lied: Lied; takte?: string }) {
  const { profil, profilAendern, liedSichern, aufnahmeSichern } = useDaten();
  const eingerichtet = !!basis.video && basis.video.marken.length >= 2;
  const video = eingerichtet && basis.zumVideo ? basis.video! : null;
  // Zum Original gilt dessen Tonart, nur die Oktave richtet sich nach der Stimme
  const vorschlag = useMemo(() => (video ? tonartVorschlag(basis, profil, video.halbtoene) : null), [basis, video, profil]);
  const lied = useMemo(() => (video ? { ...basis, transponiert: vorschlag?.halbtoene ?? video.halbtoene } : basis), [basis, video, vorschlag]);
  const [spieler, setSpieler] = useState<Spieler | null>(null);
  const [zustand, setZustand] = useState<Zustand>('bereit');
  const vorgabe = useMemo(() => {
    const m = /^(\d+)-(\d+)$/.exec(takte ?? '');
    const max = lied.takte.length - 1;
    if (m) return { von: Math.min(max, +m[1]), bis: Math.min(max, Math.max(+m[1], +m[2])) };
    // Vorspiel überspringen: bei dem Takt beginnen, in dem der Gesang einsetzt
    const n = gesungeneNoten(lied);
    return n.length ? { von: taktIndex(lied.takte, n[0].start), bis: taktIndex(lied.takte, n[n.length - 1].start + n[n.length - 1].dur - 1e-3) } : { von: 0, bis: max };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [vonWahl, setVon] = useState(vorgabe.von);
  const [bisWahl, setBis] = useState(vorgabe.bis);
  // Zum Video lassen sich nur die geklopften Takte singen
  const erster = video ? video.abTakt : 0;
  const letzterTakt = video ? Math.min(lied.takte.length, video.abTakt + video.marken.length) - 1 : lied.takte.length - 1;
  const von = Math.min(letzterTakt, Math.max(erster, vonWahl));
  const bis = Math.min(letzterTakt, Math.max(von, bisWahl));
  const [tempoWahl, setTempo] = useState(takte ? 0.7 : 1);
  const rate = VIDEO_TEMPO.reduce((a, b) => (Math.abs(b - tempoWahl) < Math.abs(a - tempoWahl) ? b : a));
  const tempo = useMemo(() => (video ? videoTempo(lied, von, bis, rate) : tempoWahl), [video, lied, von, bis, rate, tempoWahl]);
  const [modus, setModus] = useState<'ruhe' | 'start' | 'ueben' | 'aufnahme'>('ruhe');
  const [fehler, setFehler] = useState('');
  const [runden, setRunden] = useState<number[]>([]);
  const [zuLeise, setZuLeise] = useState(false);
  const sitzung = useRef<Sitzung | null>(null);
  const punkte = useRef<Messpunkt[]>([]);
  const versatz = useRef(0);
  const weg = useRef(false);

  const abschnitt = useMemo(() => ({ vonTakt: von, bisTakt: bis, tempoFaktor: tempo }), [von, bis, tempo]);
  const noten = useMemo(() => sollNoten(lied, abschnitt), [lied, abschnitt]);
  const s = sekProViertel(lied, tempo);
  const taktZeiten = useMemo(() => lied.takte.slice(von, bis + 1).map((t) => ({ t: (t.start - lied.takte[von].start) * s, nummer: t.nummer })), [lied, von, bis, s]);
  const letzter = lied.takte[bis];
  const laenge = (letzter.start + letzter.laenge - lied.takte[von].start) * s;
  const toleranz = STUFEN[profil.stufe];
  const laeuft = modus !== 'ruhe';

  const stopp = useCallback(() => { sitzung.current?.stopp(); sitzung.current = null; setModus('ruhe'); }, []);
  useEffect(() => { weg.current = false; return () => { weg.current = true; sitzung.current?.stopp(); }; }, []);

  async function starten(ueben: boolean) {
    setFehler('');
    setRunden([]);
    setZuLeise(false);
    setModus('start');
    punkte.current = [];
    versatz.current = 0;
    let runde = 0;
    try {
      const wahl: SitzungOptionen = {
        abschnitt, schleife: ueben, melodie: profil.melodieLautstaerke, metronom: profil.metronom,
        onPunkt(p, d) {
          if (d !== runde) { runde = d; punkte.current = []; }
          punkte.current.push(p);
          if (punkte.current.length === 300) setZuLeise(punkte.current.every((x) => x.pegel < 0.004));
        },
        onDurchgang(_, p) {
          const a = auswerten(noten, p, toleranz);
          versatz.current = a.versatz;
          setRunden((r) => [...r, a.treffer]);
        },
        async onFertig({ punkte: p, audio, audioVorlauf, zeitkarte }) {
          sitzung.current = null;
          if (weg.current) return;
          const id = neueId();
          const rund = p.map((x) => ({ t: +x.t.toFixed(3), midi: x.midi == null ? null : +x.midi.toFixed(3), pegel: +x.pegel.toFixed(4) }));
          try {
            await aufnahmeSichern({
              id, liedId: lied.id, lied: { ...lied, stimmen: [lied.stimmen[lied.stimme]], stimme: 0 }, titel: lied.titel, datum: Date.now(), tempoFaktor: tempo, transponiert: lied.transponiert, vonTakt: von, bisTakt: bis,
              stufe: profil.stufe, punkte: rund, auswertung: auswerten(noten, rund, toleranz), sprache: lied.sprache, audio, audioVorlauf, zeitkarte,
            });
            gehe(`auswertung/${id}`);
          } catch {
            setModus('ruhe');
            setFehler('Die Aufnahme konnte nicht gespeichert werden. Vermutlich ist der Browserspeicher voll. Lösche alte Aufnahmen unter „Fortschritt“.');
          }
        },
      };
      const neu = video
        ? await videoSitzungStarten(lied, spieler!, rate, { ...wahl, onAbbruch(grund) { sitzung.current = null; setModus('ruhe'); setFehler(grund); } })
        : await sitzungStarten(lied, wahl);
      if (weg.current) { neu.stopp(); return; }
      sitzung.current = neu;
      setModus(ueben ? 'ueben' : 'aufnahme');
    } catch (e) {
      setModus('ruhe');
      setFehler((e as Error).message);
    }
  }

  const taktWahl = (wert: number, setzen: (n: number) => void, min: number) => (
    <select value={wert} disabled={laeuft} onChange={(e) => setzen(Number(e.target.value))}>
      {lied.takte.map((t, i) => i >= min && i <= letzterTakt && <option key={i} value={i}>{t.nummer}{lied.takte.findIndex((x) => x.nummer === t.nummer) < i ? ' (Wiederholung)' : ''}</option>)}
    </select>
  );

  return (
    <>
      {lied.art !== 'uebung' && <p className="zurueck"><a href="#lieder">← Lieder</a></p>}
      <h1>{lied.titel}</h1>
      <LiveAnzeige noten={noten} taktZeiten={taktZeiten} schlag={lied.takte[von].schlagLaenge * s} laenge={laenge} vorzeichen={vorzeichenNach(lied.vorzeichen, lied.transponiert)}
        toleranz={toleranz} sitzung={sitzung} punkte={punkte} versatz={versatz} />
      {fehler && <p className="fehler" role="alert">{fehler}</p>}
      {zuLeise && laeuft && <p className="hinweis">Das Mikrofon hört fast nichts. Prüfe den Eingangspegel in den Mac-Systemeinstellungen unter Ton.</p>}
      {laeuft && video && zustand !== 'spielt' && modus !== 'start' && <p className="hinweis">Die Noten warten auf das Video. Startet es nicht von selbst, klicke im Video auf Wiedergabe. Werbung kannst du abwarten oder überspringen.</p>}
      <div className="steuerung">
        {laeuft ? <button className="gross" disabled={modus === 'start'} onClick={stopp}>{modus === 'aufnahme' ? 'Abbrechen' : modus === 'start' ? 'Mikrofon startet …' : 'Üben beenden'}</button> : (
          <>
            <button className="gross" disabled={!noten.length || (!!video && !spieler)} onClick={() => starten(false)}>● Aufnehmen und auswerten</button>
            <button className="gross zweit" disabled={!noten.length || (!!video && !spieler)} onClick={() => starten(true)}>↻ In Schleife üben</button>
          </>
        )}
        <span className="leise">{modus === 'aufnahme' ? 'Aufnahme läuft und stoppt am Ende von selbst.' : modus === 'ueben' ? 'Wird nicht gespeichert.' : 'Bitte mit Kopfhörern singen, am besten mit Kabel. Sonst nimmt das Mikrofon die Musik mit auf.'}</span>
      </div>
      {runden.length > 0 && <p aria-live="polite">Getroffen je Durchgang: {runden.slice(-8).map((r) => `${Math.round(r * 100)} %`).join(' → ')}</p>}
      {lied.art !== 'uebung' && (
        <section className="begleitung">
          {video && <VideoFenster id={video.id} bereit={setSpieler} zustand={setZustand} />}
          <div>
            {eingerichtet ? (
              <fieldset disabled={laeuft}><legend>Singen zu</legend>
                <label><input type="radio" name="begleitung" checked={!video} onChange={() => liedSichern({ ...basis, zumVideo: false })} /> Melodie, Tonart frei wählbar</label>
                <label><input type="radio" name="begleitung" checked={!!video} onChange={() => liedSichern({ ...basis, zumVideo: true })} /> Original von YouTube, Tonart der Aufnahme</label>
              </fieldset>
            ) : <a href={`#video/${basis.id}`}>{basis.video ? 'Original von YouTube fertig einrichten' : 'Original von YouTube mitlaufen lassen'}</a>}
            {vorschlag && vorschlag.ausserhalb > 0 && <p className="hinweis">Im Original liegen {vorschlag.ausserhalb} von {gesungeneNoten(basis).length} Tönen außerhalb deines Umfangs. Wird es anstrengend, sing lieber zur Melodie in deiner Tonart.</p>}
            {video && <div className="knoepfe"><span className="feld-name">Noten und Video verschieben</span>
              <button className="zweit" disabled={laeuft} onClick={() => liedSichern({ ...basis, video: { ...video, marken: video.marken.map((m) => m - 0.05) } })}>Noten früher</button>
              <button className="zweit" disabled={laeuft} onClick={() => liedSichern({ ...basis, video: { ...video, marken: video.marken.map((m) => m + 0.05) } })}>Noten später</button>
              <a href={`#video/${basis.id}`}>Einrichtung ändern</a></div>}
          </div>
        </section>
      )}
      <section className="felder">
        <div className="feld"><span className="feld-name">Takte</span><div className="knoepfe">{taktWahl(von, (n) => { setVon(n); if (n > bis) setBis(n); }, erster)} bis {taktWahl(bis, setBis, von)}
          {(von !== erster || bis !== letzterTakt) && <button className="still" disabled={laeuft} onClick={() => { setVon(erster); setBis(letzterTakt); }}>{video ? 'Alle verbundenen Takte' : 'Ganzes Lied'}</button>}</div></div>
        {video ? <label className="feld"><span className="feld-name">Tempo</span><select value={rate} disabled={laeuft} onChange={(e) => setTempo(Number(e.target.value))}>{VIDEO_TEMPO.map((r) => <option key={r} value={r}>{r * 100} %{r === 1 ? ' (Original)' : ''}</option>)}</select></label>
          : <label className="feld"><span className="feld-name">Tempo: {Math.round(tempo * 100)} %</span><input type="range" min={0.5} max={1.1} step={0.05} value={tempo} disabled={laeuft} onChange={(e) => setTempo(Number(e.target.value))} /></label>}
        <label className="feld"><span className="feld-name">{video ? 'Video' : 'Melodie'} im Kopfhörer: {Math.round(profil.melodieLautstaerke * 100)} %</span><input type="range" min={0} max={1} step={0.05} value={profil.melodieLautstaerke} onChange={(e) => { const v = Number(e.target.value); profilAendern({ melodieLautstaerke: v }); sitzung.current?.melodieLautstaerke(v); }} /></label>
        <label className="feld"><span className="feld-name">Bewertung</span><select value={profil.stufe} disabled={laeuft} onChange={(e) => profilAendern({ stufe: Number(e.target.value) })}>{STUFEN.map((c, i) => <option key={c} value={i}>{STUFEN_NAMEN[i]}: ±{c} Cent</option>)}</select></label>
        {!video && <label className="haken"><input type="checkbox" checked={profil.metronom} disabled={laeuft} onChange={(e) => profilAendern({ metronom: e.target.checked })} /> Metronom</label>}
        {!video && lied.art !== 'uebung' && <Tonart lied={lied} gesperrt={laeuft} aendern={(t) => liedSichern({ ...lied, transponiert: t })} />}
      </section>
    </>
  );
}
