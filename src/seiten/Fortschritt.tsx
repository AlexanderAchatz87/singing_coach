import { useState } from 'react';
import { STUFEN_NAMEN } from '../lib/auswertung';
import { useDaten } from '../lib/daten';
import type { Aufnahme } from '../types';

const p = (x: number | null) => (x == null ? '–' : `${Math.round(x * 100)} %`);

function Verlauf({ a }: { a: Aufnahme[] }) {
  const x = (i: number) => 44 + (i * 700) / Math.max(1, a.length - 1);
  const y = (v: number) => 10 + (1 - v) * 150;
  return (
    <svg className="verlauf" viewBox="0 0 760 190" role="img" aria-label={`Getroffene Töne, von ${p(a[0].auswertung.treffer)} auf ${p(a[a.length - 1].auswertung.treffer)}`}>
      {[0, 0.5, 1].map((v) => <g key={v}><line x1={44} x2={744} y1={y(v)} y2={y(v)} /><text x={36} y={y(v) + 4} textAnchor="end">{v * 100} %</text></g>)}
      <polyline points={a.map((q, i) => `${x(i)},${y(q.auswertung.treffer)}`).join(' ')} />
      {a.map((q, i) => <a key={q.id} href={`#auswertung/${q.id}`}><circle cx={x(i)} cy={y(q.auswertung.treffer)} r={5}><title>{`${new Date(q.datum).toLocaleDateString('de')}: ${p(q.auswertung.treffer)}`}</title></circle></a>)}
      <text x={44} y={184}>{new Date(a[0].datum).toLocaleDateString('de')}</text>
      <text x={744} y={184} textAnchor="end">{new Date(a[a.length - 1].datum).toLocaleDateString('de')}</text>
    </svg>
  );
}

export function Fortschritt() {
  const { aufnahmen, aufnahmeWeg } = useDaten();
  const lieder = [...new Map(aufnahmen.map((a) => [a.liedId, a.titel]))];
  const [wahl, setWahl] = useState('');
  const id = lieder.some(([l]) => l === wahl) ? wahl : lieder[0]?.[0];
  if (!id) return <><h1>Fortschritt</h1><p>Hier erscheint deine Entwicklung, sobald du ein <a href="#lieder">Lied</a> aufgenommen hast.</p></>;
  const a = aufnahmen.filter((x) => x.liedId === id);
  const zeit = [...a].reverse();
  return (
    <>
      <h1>Fortschritt</h1>
      <label className="feld"><span className="feld-name">Lied</span><select value={id} onChange={(e) => setWahl(e.target.value)}>{lieder.map(([l, t]) => <option key={l} value={l}>{t}</option>)}</select></label>
      {zeit.length > 1 && <><h2>Getroffene Töne</h2><Verlauf a={zeit} /><p className="leise">Vergleichbar sind nur Aufnahmen mit gleicher Bewertungsstufe, gleichem Tempo und gleichem Abschnitt.</p></>}
      <h2>Aufnahmen</h2>
      <div className="tabelle"><table>
        <thead><tr><th>Datum</th><th>Getroffen</th><th>Gehalten</th><th>Einsätze</th><th>Tempo</th><th>Bewertung</th><th>Takte</th><th /></tr></thead>
        <tbody>{a.map((x) => (
          <tr key={x.id}><td><a href={`#auswertung/${x.id}`}>{new Date(x.datum).toLocaleString('de', { dateStyle: 'medium', timeStyle: 'short' })}</a></td>
            <td>{p(x.auswertung.treffer)}</td><td>{p(x.auswertung.halten)}</td><td>{p(x.auswertung.einsaetze)}</td><td>{Math.round(x.tempoFaktor * 100)} %</td><td>{STUFEN_NAMEN[x.stufe]}</td><td>{x.bisTakt - x.vonTakt + 1}</td>
            <td><button className="still" onClick={() => { if (confirm('Diese Aufnahme endgültig löschen?')) aufnahmeWeg(x.id); }}>Löschen</button></td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
