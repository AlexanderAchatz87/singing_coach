import { useEffect, useRef, useState } from 'react';
import { einzelton, mikrofonOeffnen, type Mikrofon } from '../lib/audio';
import { median } from '../lib/auswertung';
import { useDaten } from '../lib/daten';
import { notenName } from '../lib/musik';

const HALTEN = 0.7;

export function Umfang() {
  const { profil, profilAendern } = useDaten();
  const [schritt, setSchritt] = useState<'ruhe' | 'tief' | 'hoch'>('ruhe');
  const [ton, setTon] = useState<number | null>(null);
  const [grenze, setGrenze] = useState<number | null>(null);
  const [tief, setTief] = useState<number | null>(null);
  const [fehler, setFehler] = useState('');
  const mikro = useRef<Mikrofon | null>(null);
  const modus = useRef(schritt);
  modus.current = schritt;
  const puffer = useRef<{ t: number; m: number }[]>([]);
  const best = useRef<number | null>(null);
  const weg = useRef(false);
  useEffect(() => { weg.current = false; return () => { weg.current = true; mikro.current?.stopp(); }; }, []);

  async function starten() {
    setFehler('');
    setGrenze(null);
    best.current = null;
    puffer.current = [];
    try {
      const m = await mikrofonOeffnen((t, midi) => {
        setTon(midi);
        const b = puffer.current;
        if (midi == null) { b.length = 0; return; }
        b.push({ t, m: midi });
        while (b.length && t - b[0].t > HALTEN) b.shift();
        // Nur Töne zählen, die ruhig gehalten werden
        if (b[b.length - 1].t - b[0].t < HALTEN * 0.9) return;
        const mitte = median(b.map((x) => x.m));
        if (b.some((x) => Math.abs(x.m - mitte) > 0.7)) return;
        const r = Math.round(mitte);
        const neu = best.current == null ? r : modus.current === 'tief' ? Math.min(best.current, r) : Math.max(best.current, r);
        if (neu !== best.current) { best.current = neu; setGrenze(neu); }
      });
      if (weg.current) { m.stopp(); return; }
      mikro.current = m;
      setSchritt('tief');
    } catch (e) { setFehler((e as Error).message); }
  }
  const beenden = () => { mikro.current?.stopp(); mikro.current = null; setSchritt('ruhe'); setTon(null); };
  function weiter() {
    if (grenze == null) return;
    if (schritt === 'tief') { setTief(grenze); best.current = null; puffer.current = []; setGrenze(null); setSchritt('hoch'); return; }
    profilAendern({ tief: Math.min(tief!, grenze), hoch: Math.max(tief!, grenze) });
    beenden();
  }
  // Unter einer Quinte ist fast sicher etwas schiefgegangen
  const zuEng = schritt === 'hoch' && tief != null && grenze != null && grenze - tief < 7;
  const zeile = (name: string, k: 'tief' | 'hoch') => {
    const w = profil[k]!;
    const ok = (n: number) => (k === 'tief' ? n < profil.hoch! : n > profil.tief!);
    return (
      <div className="knoepfe"><span className="feld-name">{name}</span>
        <button className="zweit" aria-label={`${name} tiefer`} disabled={!ok(w - 1)} onClick={() => { profilAendern({ [k]: w - 1 }); einzelton(w - 1); }}>−</button>
        <strong className="tonname">{notenName(w)}</strong>
        <button className="zweit" aria-label={`${name} höher`} disabled={!ok(w + 1)} onClick={() => { profilAendern({ [k]: w + 1 }); einzelton(w + 1); }}>+</button>
        <button className="still" onClick={() => einzelton(w)}>Anhören</button>
      </div>
    );
  };

  return (
    <>
      <h1>Stimmumfang</h1>
      {schritt === 'ruhe' ? (
        <>
          <p>Der Test dauert etwa eine Minute. Du singst deinen tiefsten und deinen höchsten Ton, der noch bequem geht. Sing dich vorher ein und drücke nicht: Was wehtut oder kratzt, zählt nicht.</p>
          {profil.tief != null && profil.hoch != null && (
            <section className="felder"><p>Dein Umfang beträgt <strong>{profil.hoch - profil.tief} Halbtöne</strong>.</p>{zeile('Tiefster Ton', 'tief')}{zeile('Höchster Ton', 'hoch')}</section>
          )}
          {fehler && <p className="fehler" role="alert">{fehler}</p>}
          <button className="gross" onClick={starten}>{profil.tief == null ? 'Test starten' : 'Neu messen'}</button>
        </>
      ) : (
        <section className="messung">
          <p>{schritt === 'tief' ? 'Schritt 1 von 2' : 'Schritt 2 von 2'}</p>
          <h2>{schritt === 'tief' ? 'Geh auf „ah“ Ton für Ton nach unten' : 'Geh auf „ah“ Ton für Ton nach oben'}</h2>
          <p>Halte jeden Ton etwa eine Sekunde. {schritt === 'tief' ? 'Wenn es nur noch knarrt, bist du unten angekommen.' : 'Sobald es eng wird, hör auf.'}</p>
          <p className="grosston">{ton == null ? '–' : notenName(ton)}</p>
          <p aria-live="polite">{schritt === 'tief' ? 'Tiefster' : 'Höchster'} gehaltener Ton: <strong>{grenze == null ? 'noch keiner' : notenName(grenze)}</strong>{zuEng && `. Sing noch höher, dein tiefster Ton war ${notenName(tief!)}.`}</p>
          <div className="knoepfe"><button className="gross" disabled={grenze == null || zuEng} onClick={weiter}>{schritt === 'tief' ? 'Weiter zum höchsten Ton' : 'Fertig'}</button><button className="still" onClick={beenden}>Abbrechen</button></div>
        </section>
      )}
    </>
  );
}
