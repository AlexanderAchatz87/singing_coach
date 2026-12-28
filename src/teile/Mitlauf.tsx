import { useEffect, useMemo, useState } from 'react';
import { taktIndex } from '../lib/musik';
import { Zeitkarte, type Spieler } from '../lib/youtube';
import type { Lied } from '../types';

/** Zeigt beim Abspielen Takt und Text, damit man den Gleichlauf mit dem Ohr prüfen kann */
export function Mitlauf({ lied, spieler }: { lied: Lied; spieler: Spieler }) {
  const spur = lied.video!;
  const karte = useMemo(() => new Zeitkarte(lied, spur), [lied, spur]);
  const [b, setB] = useState<number | null>(null);
  useEffect(() => {
    const t = setInterval(() => setB(spieler.zustand === 'spielt' ? Math.round(karte.viertel(spieler.zeit()) * 16) / 16 : null), 40);
    return () => clearInterval(t);
  }, [spieler, karte]);
  const ende = spur.abTakt + spur.marken.length;
  if (b == null) return <p className="mitlauf leise">Spiel das Video ab, dann läuft hier der Text mit.</p>;
  if (b < lied.takte[spur.abTakt].start) return <p className="mitlauf leise">Vorspiel …</p>;
  const i = taktIndex(lied.takte, b);
  const t = lied.takte[i];
  if (i >= ende || b > t.start + t.laenge) return <p className="mitlauf leise">Hier endet der verbundene Teil.</p>;
  const noten = lied.stimmen[lied.stimme].noten.filter((n) => n.start >= t.start - 1e-6 && n.start < t.start + t.laenge - 1e-6);
  return <p className="mitlauf"><span className="leise">Takt {t.nummer}</span> {noten.map((n) => <span key={n.id} className={b >= n.start && b < n.start + n.dur ? 'dran' : ''}>{n.text ?? '♪'} </span>)}{!noten.length && <span className="leise">ohne Gesang</span>}</p>;
}
