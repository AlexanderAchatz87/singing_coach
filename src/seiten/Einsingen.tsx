import { useEffect, useMemo, useState } from 'react';
import { useDaten } from '../lib/daten';
import { uebungsLied } from '../lib/lieder';
import { notenName } from '../lib/musik';
import { Singen } from './Singen';

interface Uebung {
  id: string;
  titel: string;
  bereich: string;
  dauer: string;
  schritte: string[];
  atem?: { ein: number; halten: number; aus: number; runden: number; laut: string };
  muster?: { ton: [number, number][]; silben: string[]; tempo: number };
}

const UEBUNGEN: Uebung[] = [
  { id: 'lockern', titel: 'Kiefer und Gesicht lockern', bereich: 'Mund und Gesicht', dauer: '1 Minute',
    schritte: ['Schultern dreimal hochziehen und fallen lassen.', 'Mit den Handballen die Wangen vor den Ohren in kleinen Kreisen nach unten ausstreichen. Der Mund bleibt leicht offen.', 'Herzhaft kauen, als hättest du einen großen Kaugummi, und dabei summen.', 'Lippen spitzen und breit ziehen, je fünfmal im Wechsel.'] },
  { id: 'atem', titel: 'Tief einatmen, lang ausatmen', bereich: 'Atmung', dauer: '2 Minuten', atem: { ein: 4, halten: 2, aus: 10, runden: 6, laut: 'sss' },
    schritte: ['Aufrecht stehen, eine Hand auf den Bauch legen.', 'Durch die Nase einatmen: Der Bauch geht nach außen, die Schultern bleiben unten.', 'Auf „sss“ gleichmäßig ausatmen, ohne am Ende zu pressen. Wird dir schwindlig, atme normal weiter.'] },
  { id: 'lippen', titel: 'Lippenflattern', bereich: 'Atmung und Lippen', dauer: '2 Minuten', muster: { ton: [[0, 1], [2, 1], [4, 1], [2, 1], [0, 2]], silben: ['brr', '', '', '', ''], tempo: 90 },
    schritte: ['Lippen locker schließen und mit Luft zum Flattern bringen, wie ein schnaubendes Pferd.', 'Dabei die Töne mitsingen. Reißt das Flattern ab, schiebe die Mundwinkel mit zwei Fingern leicht nach oben.', 'Durch das Flattern erkennt die App die Töne ungenauer. Achte hier auf den gleichmäßigen Luftstrom, nicht auf die Prozente.'] },
  { id: 'summen', titel: 'Summen', bereich: 'Klang', dauer: '2 Minuten', muster: { ton: [[4, 1], [2, 1], [0, 2]], silben: ['mmm', '', ''], tempo: 80 },
    schritte: ['Lippen locker geschlossen, die Zähne berühren sich nicht.', 'Das Kribbeln an Lippen und Nase suchen.', 'Leise bleiben, der Ton soll mühelos kommen.'] },
  { id: 'fuenf', titel: 'Fünf Töne auf und ab', bereich: 'Töne treffen', dauer: '3 Minuten', muster: { ton: [[0, 0.5], [2, 0.5], [4, 0.5], [5, 0.5], [7, 1], [5, 0.5], [4, 0.5], [2, 0.5], [0, 1.5]], silben: ['nu', 'nu', 'nu', 'nu', 'nu', 'nu', 'nu', 'nu', 'nu'], tempo: 80 },
    schritte: ['Auf „nu“ singen, die Lippen bleiben rund.', 'Der Kiefer bleibt locker und bewegt sich kaum.', 'Mit jeder Wiederholung geht es einen Halbton höher. Hör auf, sobald es anstrengend wird.'] },
  { id: 'vokale', titel: 'Vokale auf einem Ton', bereich: 'Mund und Gesicht', dauer: '2 Minuten', muster: { ton: [[0, 1], [0, 1], [0, 1], [0, 1], [0, 2]], silben: ['mi', 'me', 'ma', 'mo', 'mu'], tempo: 72 },
    schritte: ['Alle fünf Vokale auf derselben Tonhöhe singen, möglichst gleich im Klang.', 'Der Kiefer öffnet sich von I zu A und schließt sich zu U, ganz ohne Kraft.', 'Achte darauf, dass der Ton beim Wechsel nicht absinkt.'] },
];

function Atemkreis({ a, ende }: { a: NonNullable<Uebung['atem']>; ende: () => void }) {
  const [t, setT] = useState(0);
  const runde = a.ein + a.halten + a.aus;
  useEffect(() => {
    const ab = performance.now();
    const i = setInterval(() => setT((performance.now() - ab) / 1000), 50);
    return () => clearInterval(i);
  }, []);
  const nr = Math.floor(t / runde);
  const r = t % runde;
  const [text, rest, f] = r < a.ein ? ['Einatmen', a.ein - r, r / a.ein] : r < a.ein + a.halten ? ['Kurz halten', a.ein + a.halten - r, 1] : [`Ausatmen auf „${a.laut}“`, runde - r, 1 - (r - a.ein - a.halten) / a.aus];
  if (nr >= a.runden) return <p className="lob">Geschafft. <button className="zweit" onClick={ende}>Schließen</button></p>;
  return (
    <div className="atem">
      <svg viewBox="0 0 220 220" role="img" aria-label={text}><circle className="aussen" cx="110" cy="110" r="104" /><circle className="innen" cx="110" cy="110" r={40 + 64 * f} /><text x="110" y="124">{Math.ceil(rest)}</text></svg>
      <p><strong>{text}</strong><br /><span className="leise">Runde {nr + 1} von {a.runden}</span></p>
      <button className="still" onClick={ende}>Beenden</button>
    </div>
  );
}

export function Einsingen() {
  const { profil } = useDaten();
  const [offen, setOffen] = useState<string>();
  const [atmen, setAtmen] = useState(false);
  const u = UEBUNGEN.find((x) => x.id === offen);
  const lied = useMemo(() => {
    if (!u?.muster) return undefined;
    const hoechster = Math.max(...u.muster.ton.map(([s]) => s));
    const spanne = profil.tief != null ? profil.hoch! - profil.tief : 0;
    // In der bequemen Mitte beginnen und oben Reserve lassen
    const grund = profil.tief != null ? profil.tief + Math.min(5, Math.round(spanne * 0.25)) : 48;
    const schritte = profil.tief != null ? Math.max(1, Math.min(8, profil.hoch! - 3 - hoechster - grund + 1)) : 5;
    return uebungsLied(`uebung-${u.id}`, u.titel, u.muster.ton, u.muster.silben, grund, schritte, u.muster.tempo);
  }, [u, profil.tief, profil.hoch]);

  if (u && lied) {
    return <><ol className="anleitung">{u.schritte.map((s) => <li key={s}>{s}</li>)}</ol><p><button className="still" onClick={() => setOffen(undefined)}>← Alle Übungen</button></p><Singen key={u.id} lied={lied} /></>;
  }
  return (
    <>
      <h1>Einsingen</h1>
      <p>Von oben nach unten dauert das etwa zwölf Minuten. Wenig Zeit? Dann reichen Lockern, Atmen und Summen.</p>
      {profil.tief == null && <p className="hinweis">Ohne <a href="#umfang">Stimmumfang</a> beginnen die Tonübungen bei {notenName(48)}. Du kannst sie eine Oktave höher mitsingen.</p>}
      <ul className="liste">
        {UEBUNGEN.map((x) => (
          <li key={x.id} className="lied">
            <div><strong>{x.titel}</strong><span className="leise">{x.bereich}, {x.dauer}</span></div>
            <button className={offen === x.id ? 'still' : 'zweit'} aria-expanded={offen === x.id} onClick={() => { setAtmen(false); setOffen(offen === x.id ? undefined : x.id); }}>{offen === x.id ? 'Schließen' : 'Öffnen'}</button>
            {offen === x.id && (
              <div className="ganz"><ol>{x.schritte.map((s) => <li key={s}>{s}</li>)}</ol>
                {x.atem && (atmen ? <Atemkreis a={x.atem} ende={() => setAtmen(false)} /> : <button onClick={() => setAtmen(true)}>Atemhilfe starten</button>)}</div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
