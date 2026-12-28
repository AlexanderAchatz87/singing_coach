import { gesungeneNoten, notenName, tonartVorschlag, umfangVon, verschiebungText, vorzeichenNach } from '../lib/musik';
import { useDaten } from '../lib/daten';
import type { Lied } from '../types';

export function Tonart({ lied, aendern, gesperrt }: { lied: Lied; aendern: (t: number) => void; gesperrt?: boolean }) {
  const { profil } = useDaten();
  const u = umfangVon(gesungeneNoten(lied));
  const v = tonartVorschlag(lied, profil);
  const t = lied.transponiert;
  const vz = vorzeichenNach(lied.vorzeichen, t);
  return (
    <div className="feld">
      <span className="feld-name">Lage</span>
      <div className="knoepfe">
        <button className="zweit" disabled={gesperrt} onClick={() => aendern(t - 12)}>− Oktave</button>
        <button className="zweit" disabled={gesperrt} onClick={() => aendern(t - 1)} aria-label="Halbton tiefer">−1</button>
        <span>{verschiebungText(t)}</span>
        <button className="zweit" disabled={gesperrt} onClick={() => aendern(t + 1)} aria-label="Halbton höher">+1</button>
        <button className="zweit" disabled={gesperrt} onClick={() => aendern(t + 12)}>+ Oktave</button>
      </div>
      {u && <span className="leise">Tiefster Ton {notenName(u.tief + t, vz)}, höchster Ton {notenName(u.hoch + t, vz)}{profil.tief != null && `. Dein Umfang: ${notenName(profil.tief)} bis ${notenName(profil.hoch!)}`}</span>}
      {v && v.halbtoene !== t && (
        <button className="still" disabled={gesperrt} onClick={() => aendern(v.halbtoene)}>Vorschlag übernehmen: {verschiebungText(v.halbtoene)}</button>
      )}
      {v && v.halbtoene === t && <span className="gut-text">✓ Passt am besten zu deiner Stimme{v.ausserhalb > 0 ? `, trotzdem liegen ${v.ausserhalb} Töne außerhalb deines Umfangs` : ''}</span>}
    </div>
  );
}
