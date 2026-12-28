import type { Tipp } from '../lib/tipps';

export function TippKarte({ tipp, taktName, ueben }: { tipp: Tipp; taktName: (i: number) => string; ueben?: (von: number, bis: number) => void }) {
  const namen = [...new Set(tipp.takte.map(taktName))];
  return (
    <article className="tipp">
      <p className="bereich">{tipp.bereich}</p>
      <h3>{tipp.titel}</h3>
      <p>{tipp.befund}</p>
      <p>{tipp.vermutung && <strong>Vermutung aus dem Klang: </strong>}{tipp.ursache}</p>
      <ol>{tipp.uebung.map((u) => <li key={u}>{u}</li>)}</ol>
      {ueben && tipp.takte.length > 0 && (
        <div className="knoepfe">
          <span className="leise">{namen.length === 1 ? 'Takt' : 'Takte'} {namen.slice(0, 8).join(', ')}{namen.length > 8 ? ' …' : ''}</span>
          <button className="zweit" onClick={() => ueben(tipp.takte[0], tipp.takte[0])}>Takt {taktName(tipp.takte[0])} langsam üben</button>
        </div>
      )}
    </article>
  );
}
