import { useEffect, useState } from 'react';
import { einzelton } from '../lib/audio';
import { gehe, useDaten } from '../lib/daten';
import { neueId, notenName, spracheRaten, taktIndex, vorzeichenNach } from '../lib/musik';
import { Rolle } from '../teile/Rolle';
import { Tonart } from '../teile/Tonart';
import type { Lied, Note, Sprache } from '../types';

const DAUERN: [number, string][] = [[0.25, 'Sechzehntel'], [1 / 3, 'Achteltriole'], [0.5, 'Achtel'], [0.75, 'punktierte Achtel'], [1, 'Viertel'], [1.5, 'punktierte Viertel'], [2, 'Halbe'], [3, 'punktierte Halbe'], [4, 'Ganze']];

export function Pruefen({ lied }: { lied: Lied }) {
  const { liedSichern } = useDaten();
  const [wahl, setWahl] = useState<string>();
  const [verlauf, setVerlauf] = useState<Lied[]>([]);
  const noten = lied.stimmen[lied.stimme].noten;
  const note = noten.find((n) => n.id === wahl);
  const vz = vorzeichenNach(lied.vorzeichen, lied.transponiert);

  const setzen = (neu: Lied) => { setVerlauf((v) => [...v.slice(-49), lied]); liedSichern(neu); };
  const notenSetzen = (n: Note[]) => setzen({ ...lied, stimmen: lied.stimmen.map((s, i) => (i === lied.stimme ? { ...s, noten: n } : s)) });
  const aendern = (teil: Partial<Note>) => {
    if (!note) return;
    if (teil.midi != null) einzelton(teil.midi + lied.transponiert, 0.4);
    notenSetzen(noten.map((n) => (n.id === note.id ? { ...n, ...teil } : n)));
  };
  // Eine Note endet spätestens dort, wo die nächste beginnt
  const maxDauer = (n: Note) => (noten.find((x) => x.start > n.start + 1e-6)?.start ?? Infinity) - n.start;
  const einfuegen = () => {
    if (!note) return;
    const frei = maxDauer(note) - note.dur;
    const halb = note.dur / 2;
    const neu: Note = frei > 0.2
      ? { id: neueId(), midi: note.midi, start: note.start + note.dur, dur: Math.min(frei, note.dur) }
      : { id: neueId(), midi: note.midi, start: note.start + halb, dur: halb };
    notenSetzen([...noten.map((n) => (n.id === note.id && frei <= 0.2 ? { ...n, dur: halb } : n)), neu].sort((a, b) => a.start - b.start));
    setWahl(neu.id);
  };
  const loeschen = () => { if (note) { notenSetzen(noten.filter((n) => n.id !== note.id)); setWahl(undefined); } };
  const zurueck = () => { const v = verlauf[verlauf.length - 1]; if (v) { setVerlauf(verlauf.slice(0, -1)); liedSichern(v); } };

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!note || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (e.key === 'ArrowUp') aendern({ midi: note.midi + 1 });
      else if (e.key === 'ArrowDown') aendern({ midi: note.midi - 1 });
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const n = noten[noten.indexOf(note) + (e.key === 'ArrowRight' ? 1 : -1)];
        if (n) setWahl(n.id);
      } else if (e.key === 'Backspace' || e.key === 'Delete') loeschen();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  });

  return (
    <>
      <p className="zurueck"><a href="#lieder">← Lieder</a></p>
      <h1>{lied.titel}</h1>
      <p className="leise">Vergleiche die Töne mit deinem Notenblatt. Die Namen sind deutsch: H ist der Ton unter C, B liegt einen Halbton unter H. C4 ist das mittlere C.</p>
      {lied.hinweise?.map((h) => <p key={h} className="hinweis">{h}</p>)}
      <section className="felder">
        <label className="feld"><span className="feld-name">Titel</span><input key={lied.titel} defaultValue={lied.titel} onBlur={(e) => e.target.value.trim() && e.target.value !== lied.titel && setzen({ ...lied, titel: e.target.value.trim() })} /></label>
        {lied.stimmen.length > 1 && (
          <label className="feld"><span className="feld-name">Gesangsstimme</span>
            <select value={lied.stimme} onChange={(e) => { const i = Number(e.target.value); setWahl(undefined); setzen({ ...lied, stimme: i, sprache: spracheRaten(lied.stimmen[i].noten) }); }}>
              {lied.stimmen.map((s, i) => <option key={i} value={i}>{s.name}: {s.noten.length} Töne{s.noten.some((n) => n.text) ? ', mit Text' : ''}</option>)}
            </select></label>
        )}
        <label className="feld"><span className="feld-name">Tempo (Viertel pro Minute)</span><input key={lied.tempo} type="number" min={30} max={240} defaultValue={lied.tempo} onBlur={(e) => { const t = Math.min(240, Math.max(30, Number(e.target.value) || lied.tempo)); if (t !== lied.tempo) setzen({ ...lied, tempo: t }); }} /></label>
        <label className="feld"><span className="feld-name">Sprache des Textes</span>
          <select value={lied.sprache} onChange={(e) => setzen({ ...lied, sprache: e.target.value as Sprache })}><option value="de">Deutsch</option><option value="en">Englisch</option></select></label>
        <Tonart lied={lied} aendern={(t) => setzen({ ...lied, transponiert: t })} />
      </section>

      <div className="werkzeug">
        {note ? (
          <>
            <strong>{notenName(note.midi + lied.transponiert, vz)}</strong>
            <button className="zweit" onClick={() => aendern({ midi: note.midi + 1 })}>▲ höher</button>
            <button className="zweit" onClick={() => aendern({ midi: note.midi - 1 })}>▼ tiefer</button>
            <label>Dauer <select value={DAUERN.find(([d]) => Math.abs(d - note.dur) < 0.01)?.[0] ?? 'x'} onChange={(e) => aendern({ dur: Math.min(Number(e.target.value), maxDauer(note)) })}>
              {!DAUERN.some(([d]) => Math.abs(d - note.dur) < 0.01) && <option value="x" disabled>{note.dur.toLocaleString('de', { maximumFractionDigits: 2 })} Viertel</option>}
              {DAUERN.map(([d, n]) => <option key={n} value={d} disabled={d > maxDauer(note) + 1e-6}>{n}</option>)}</select></label>
            <label>Silbe <input key={note.id} size={8} defaultValue={note.text ?? ''} onBlur={(e) => e.target.value !== (note.text ?? '') && aendern({ text: e.target.value.trim() || undefined })} /></label>
            <button className="zweit" onClick={() => einzelton(note.midi + lied.transponiert)}>Anhören</button>
            <button className="zweit" onClick={einfuegen}>Note dahinter</button>
            <button className="zweit" onClick={loeschen}>Löschen</button>
          </>
        ) : <span>Ton anklicken, um ihn zu ändern. Takt anklicken, um ihn als „nicht singen“ zu markieren, etwa bei einem Zwischenspiel.</span>}
        <button className="still rechts" disabled={!verlauf.length} onClick={zurueck}>Rückgängig</button>
        <button onClick={() => gehe(`singen/${lied.id}`)}>Singen</button>
      </div>
      <Rolle lied={lied} gewaehlt={wahl}
        onNote={(n) => { setWahl(n.id); einzelton(n.midi + lied.transponiert, 0.4); }}
        onTakt={(i) => { if (note) { setWahl(undefined); return; } setzen({ ...lied, takte: lied.takte.map((t, k) => (k === i ? { ...t, pause: !t.pause } : t)) }); }} />
      {note && <p className="leise">Takt {lied.takte[taktIndex(lied.takte, note.start)].nummer}. Tasten: ↑ ↓ Tonhöhe, ← → nächster Ton, Entf löschen.</p>}
    </>
  );
}
