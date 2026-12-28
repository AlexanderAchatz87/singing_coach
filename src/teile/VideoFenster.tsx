import { useEffect, useRef, useState } from 'react';
import { Spieler, type Zustand } from '../lib/youtube';

/** Bindet das YouTube-Video ein. Erst dieses Bauteil stellt eine Verbindung zu YouTube her. */
export function VideoFenster({ id, bereit, zustand }: { id: string; bereit: (s: Spieler | null) => void; zustand?: (z: Zustand) => void }) {
  const platz = useRef<HTMLDivElement>(null);
  const [fehler, setFehler] = useState('');
  const rufe = useRef({ bereit, zustand });
  rufe.current = { bereit, zustand };
  useEffect(() => {
    let weg = false;
    let s: Spieler | undefined;
    setFehler('');
    // Kurz warten: React öffnet Bauteile beim Entwickeln doppelt
    const warte = setTimeout(() => {
      Spieler.oeffnen(platz.current!, id, (z) => rufe.current.zustand?.(z), (t) => { if (!weg) setFehler(t); })
        .then((x) => { if (weg) x.schliessen(); else { s = x; rufe.current.bereit(x); } })
        .catch((e: Error) => { if (!weg) setFehler(e.message); });
    });
    return () => { weg = true; clearTimeout(warte); s?.schliessen(); rufe.current.bereit(null); };
  }, [id]);
  return <div className="video-rahmen"><div ref={platz} className="video" />{fehler && <p className="fehler" role="alert">{fehler}</p>}</div>;
}
