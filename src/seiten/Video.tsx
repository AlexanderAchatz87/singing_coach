import { useCallback, useEffect, useRef, useState } from 'react';
import { gehe, useDaten } from '../lib/daten';
import { gesungeneNoten, taktIndex } from '../lib/musik';
import { auffaelligeTakte, youtubeId, type Spieler, type Zustand } from '../lib/youtube';
import { lauschen, spurAusAbgleich, tabtonMoeglich, type Lauscher } from '../lib/tabton';
import { Mitlauf } from '../teile/Mitlauf';
import { VideoFenster } from '../teile/VideoFenster';
import type { Lied, Videospur } from '../types';

export function Video({ lied }: { lied: Lied }) {
  const { liedSichern } = useDaten();
  const spur = lied.video;
  const [eingabe, setEingabe] = useState('');
  const [fehler, setFehler] = useState('');
  const [spieler, setSpieler] = useState<Spieler | null>(null);
  const [zustand, setZustand] = useState<Zustand>('bereit');
  const [klopft, setKlopft] = useState(false);
  const [marken, setMarken] = useState<number[]>([]);
  const [abTakt, setAbTakt] = useState(spur?.abTakt ?? 0);
  const [auto, setAuto] = useState<'aus' | 'fragt' | 'hoert' | 'rechnet'>('aus');
  const [gehoert, setGehoert] = useState(0);
  const lauscher = useRef<Lauscher | null>(null);
  const moeglich = tabtonMoeglich();
  useEffect(() => () => lauscher.current?.stopp(), []);

  async function angleichen() {
    setFehler('');
    setAuto('fragt');
    try {
      lauscher.current = await lauschen(spieler!, () => { lauscher.current = null; spieler?.pausieren(); setAuto('aus'); setFehler('Die Freigabe wurde beendet, bevor das Lied fertig war. Starte bitte noch einmal.'); });
      setGehoert(0);
      setAuto('hoert');
      spieler!.lautstaerke(1);
      spieler!.spielenAb(0);
    } catch (e) { setFehler((e as Error).message); setAuto('aus'); }
  }
  const auswerten = useCallback(async () => {
    const l = lauscher.current;
    if (!l || !spieler) return;
    lauscher.current = null;
    const bis = spieler.zeit();
    spieler.pausieren();
    if (l.stumm()) { l.stopp(); setAuto('aus'); setFehler('Vom Video war kein Ton zu hören. Prüfe, ob es im Player stummgeschaltet ist, und gib beim Start diesen Tab frei.'); return; }
    setAuto('rechnet');
    try {
      const neu = spurAusAbgleich(lied, spur!.id, await l.fertig(lied), bis);
      if (neu) { setAbTakt(neu.abTakt); liedSichern({ ...lied, video: neu, zumVideo: true }); }
      else setFehler('Ich konnte deine Noten in diesem Video nicht sicher wiederfinden und habe nichts geändert. Vermutlich weicht die Fassung stark ab, oder die Gesangsmelodie ist kaum zu hören. Versuche ein anderes Video oder klopfe selbst mit.');
    } catch (e) { setFehler((e as Error).message); }
    setAuto('aus');
  }, [spieler, lied, spur, liedSichern]);
  useEffect(() => {
    if (auto !== 'hoert') return;
    const t = setInterval(() => setGehoert(lauscher.current?.gehoert() ?? 0), 500);
    return () => clearInterval(t);
  }, [auto]);
  useEffect(() => { if (auto === 'hoert' && zustand === 'ende') void auswerten(); }, [auto, zustand, auswerten]);
  const frei = lied.takte.length - abTakt;
  const naechster = abTakt + marken.length;

  const setzen = (v: Videospur | undefined) => liedSichern({ ...lied, video: v, zumVideo: v && v.marken.length >= 2 ? lied.zumVideo : false });
  function laden() {
    const id = youtubeId(eingabe);
    if (!id) { setFehler('Das ist kein Link zu einem YouTube-Video. Öffne das Video auf YouTube und kopiere die Adresse aus der Adresszeile.'); return; }
    setFehler('');
    setEingabe('');
    setSpieler(null);
    setzen({ id, abTakt: 0, marken: [], halbtoene: 0 });
  }
  const klopfen = useCallback(() => {
    if (!spieler?.laeuft()) return;
    const t = spieler.zeit();
    // Doppelte Anschläge ignorieren
    setMarken((m) => (m.length >= frei || (m.length && t - m[m.length - 1] < 0.35) ? m : [...m, t]));
  }, [spieler, frei]);
  useEffect(() => {
    if (!klopft) return;
    const f = (e: KeyboardEvent) => { if (e.code !== 'Space') return; e.preventDefault(); if (!e.repeat) klopfen(); };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [klopft, klopfen]);

  const beginnen = () => { setFehler(''); setMarken([]); setKlopft(true); (document.activeElement as HTMLElement | null)?.blur(); spieler?.spielenAb(0); };
  const zurueck = () => {
    const rest = marken.slice(0, -2);
    setMarken(rest);
    spieler?.spielenAb((rest[rest.length - 1] ?? (marken[0] ?? 0)) - (rest.length ? 0 : 5) + 0.4);
  };
  const fertig = () => {
    spieler?.pausieren();
    setKlopft(false);
    liedSichern({ ...lied, video: { ...spur!, abTakt, marken: marken.map((x) => +x.toFixed(3)) }, zumVideo: true });
  };
  const textVon = (i: number) => {
    const t = lied.takte[i];
    return t ? gesungeneNoten(lied).filter((n) => n.text && taktIndex(lied.takte, n.start) === i).map((n) => n.text!).join(' ').replace(/- /g, '') : '';
  };
  const eingerichtet = !!spur && spur.marken.length >= 2;
  const auffaellig = eingerichtet ? auffaelligeTakte(lied, spur) : [];

  return (
    <>
      <p className="zurueck"><a href={`#singen/${lied.id}`}>← {lied.titel}</a></p>
      <h1>Original von YouTube</h1>
      {!spur && (
        <>
          <p>Das Video läuft beim Singen mit, und die Noten folgen der Aufnahme. Nimm am besten ein Video, das genauso abläuft wie dein Notenblatt.</p>
          <form className="link-zeile" onSubmit={(e) => { e.preventDefault(); laden(); }}>
            <label className="feld"><span className="feld-name">Link zum Video</span><input type="text" value={eingabe} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => setEingabe(e.target.value)} /></label>
            <button disabled={!eingabe.trim()}>Video laden</button>
          </form>
          {fehler && <p className="fehler" role="alert">{fehler}</p>}
          <p className="leise">Sobald das Video geladen wird, erfährt Google deine IP-Adresse und welches Video du abspielst. Deine Stimme und deine Ergebnisse werden nicht übertragen.</p>
        </>
      )}
      {spur && (
        <div className="video-seite">
          <VideoFenster id={spur.id} bereit={setSpieler} zustand={setZustand} />
          <section>
            {fehler && <p className="fehler" role="alert">{fehler}</p>}
            {auto !== 'aus' ? (
              <>
                <h2>{auto === 'rechnet' ? 'Noten werden angeglichen …' : auto === 'fragt' ? 'Tab-Ton freigeben' : 'Die App hört zu'}</h2>
                {auto === 'fragt' && <p>Dein Browser fragt, ob die App diesen Tab sehen darf. Lass den Tab-Ton eingeschaltet und klicke auf „Zulassen“.</p>}
                {auto === 'rechnet' && <p>Das dauert einige Sekunden.</p>}
                {auto === 'hoert' && (
                  <>
                    <p>Lass das Lied einmal durchlaufen und spring nicht im Video. Du kannst dabei schon zuhören oder etwas anderes tun.</p>
                    <p>Gehört: <strong>{Math.floor(gehoert / 60)}:{String(Math.floor(gehoert % 60)).padStart(2, '0')}</strong></p>
                    {zustand !== 'spielt' && <p className="hinweis">Das Video läuft gerade nicht. Startet es nicht von selbst, klicke im Video auf Wiedergabe.</p>}
                    <div className="knoepfe"><button disabled={gehoert < 15} onClick={() => void auswerten()}>Lied ist zu Ende</button>
                      <button className="still" onClick={() => { lauscher.current?.stopp(); lauscher.current = null; spieler?.pausieren(); setAuto('aus'); }}>Abbrechen</button></div>
                  </>
                )}
              </>
            ) : klopft ? (
              <>
                <h2>Klopfe auf jede Eins</h2>
                <p aria-live="off">{naechster < lied.takte.length ? <>Als Nächstes: <strong className="takt-gross">Takt {lied.takte[naechster].nummer}</strong><br />{textVon(naechster) || <span className="leise">ohne Gesang</span>}</> : <strong>Alle Takte sind geklopft.</strong>}</p>
                {zustand !== 'spielt' && <p className="hinweis">Das Video läuft gerade nicht. Startet es nicht von selbst, klicke im Video auf Wiedergabe.</p>}
                <button className="klopf" disabled={naechster >= lied.takte.length} onPointerDown={(e) => { e.preventDefault(); klopfen(); }}>Eins!<small>Leertaste oder hier drücken</small></button>
                <div className="knoepfe"><button disabled={marken.length < 2} onClick={fertig}>Fertig ({marken.length} von {frei} Takten)</button><button className="zweit" disabled={!marken.length} onClick={zurueck}>Zwei Takte zurück</button><button className="still" onClick={() => { setKlopft(false); spieler?.pausieren(); }}>Abbrechen</button></div>
              </>
            ) : (
              <>
                {eingerichtet ? (
                  <><h2>Eingerichtet</h2><p>Takt {lied.takte[spur.abTakt].nummer} bis {lied.takte[spur.abTakt + spur.marken.length - 1].nummer} sind mit dem Video verbunden.</p>
                    {spur.halbtoene !== 0 && <p>Die Aufnahme liegt {Math.abs(spur.halbtoene)} {Math.abs(spur.halbtoene) === 1 ? 'Halbton' : 'Halbtöne'} {spur.halbtoene > 0 ? 'höher' : 'tiefer'} als deine Noten.</p>}
                    {!!spur.unsicher?.length && <p className="hinweis">Hier passte die Melodie nicht zum Video: {spur.unsicher.length === 1 ? 'Takt' : 'Takte'} {spur.unsicher.slice(0, 8).map((i) => lied.takte[i].nummer).join(', ')}{spur.unsicher.length > 8 ? ' und weitere' : ''}. Prüfe diese Stellen. Bei vielen Takten am Stück läuft das Lied im Video vermutlich anders ab als im Notenblatt.</p>}
                    {spieler && <Mitlauf lied={lied} spieler={spieler} />}
                    <div className="knoepfe"><button className="zweit" onClick={() => setzen({ ...spur, marken: spur.marken.map((m) => m - 0.05) })}>Noten früher</button><button className="zweit" onClick={() => setzen({ ...spur, marken: spur.marken.map((m) => m + 0.05) })}>Noten später</button></div>
                    {auffaellig.length > 0 && <p className="hinweis">Ungewöhnlich lang oder kurz: {auffaellig.length === 1 ? 'Takt' : 'Takte'} {auffaellig.slice(0, 6).map((i) => lied.takte[i].nummer).join(', ')}. Hör dort genauer hin.</p>}
                    <p><button onClick={() => { liedSichern({ ...lied, zumVideo: true }); gehe(`singen/${lied.id}`); }}>Zum Original singen</button></p></>
                ) : (
                  <><h2>Noten und Video verbinden</h2>
                    {moeglich ? <p>Die App hört sich das Video einmal an und findet Takte und Tonart selbst. Dafür fragt dein Browser, ob sie diesen Tab sehen und hören darf. Der Ton wird nur auf deinem Computer ausgewertet und nicht gespeichert.</p>
                      : <p>Automatisch klappt das nur in Chrome am Computer. In diesem Browser klopfst du einmal mit.</p>}
                    <details open={!moeglich}><summary>So klopfst du selbst mit</summary>
                    <ol><li>Starte und hör auf den Takt. Ein Vorspiel, das nicht in den Noten steht, lässt du einfach vorbeilaufen.</li><li>Drücke die Leertaste auf den ersten Schlag jedes Takts, also immer auf die Eins ({lied.takte[0].schlaege} Schläge pro Takt). Beginne mit dem Takt, der unten eingestellt ist.</li><li>Du kannst jederzeit aufhören. Zum Original singst du dann nur die geklopften Takte.</li></ol></details></>
                )}
                <div className="felder">
                  <label className="feld"><span className="feld-name">Erster Takt beim Klopfen</span><select value={abTakt} onChange={(e) => setAbTakt(Number(e.target.value))}>{lied.takte.slice(0, -1).map((t, i) => <option key={i} value={i}>{t.nummer}{textVon(i) ? `: ${textVon(i).slice(0, 28)}` : ''}</option>)}</select></label>
                  <label className="feld"><span className="feld-name">Tonart der Aufnahme</span><select value={spur.halbtoene} onChange={(e) => setzen({ ...spur, halbtoene: Number(e.target.value) })}>{[5, 4, 3, 2, 1, 0, -1, -2, -3, -4, -5, -6].map((h) => <option key={h} value={h}>{h === 0 ? 'wie in den Noten' : `${Math.abs(h)} ${Math.abs(h) === 1 ? 'Halbton' : 'Halbtöne'} ${h > 0 ? 'höher' : 'tiefer'}`}</option>)}</select></label>
                </div>
                <div className="knoepfe">{moeglich && <button className={eingerichtet ? 'zweit' : ''} disabled={!spieler} onClick={() => void angleichen()}>{!spieler ? 'Video lädt …' : eingerichtet ? 'Neu angleichen' : 'Automatisch angleichen'}</button>}
                  <button className={eingerichtet || moeglich ? 'zweit' : ''} disabled={!spieler} onClick={beginnen}>{!spieler && !moeglich ? 'Video lädt …' : 'Selbst klopfen'}</button>
                  <button className="still" onClick={() => { if (!eingerichtet || confirm('Video und Verbindung zu den Noten entfernen?')) setzen(undefined); }}>Anderes Video</button></div>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
