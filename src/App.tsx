import { useEffect, useState } from 'react';
import { useDaten } from './lib/daten';
import { Auswertung } from './seiten/Auswertung';
import { Daten } from './seiten/Daten';
import { Einsingen } from './seiten/Einsingen';
import { Fortschritt } from './seiten/Fortschritt';
import { Lieder } from './seiten/Lieder';
import { Pruefen } from './seiten/Pruefen';
import { Singen } from './seiten/Singen';
import { Umfang } from './seiten/Umfang';
import { Video } from './seiten/Video';

const NAVI: [string, string][] = [['lieder', 'Lieder'], ['einsingen', 'Einsingen'], ['umfang', 'Stimmumfang'], ['fortschritt', 'Fortschritt'], ['daten', 'Sicherung']];

export function App() {
  const [weg, setWeg] = useState(location.hash.slice(1));
  const { lieder, aufnahmen } = useDaten();
  useEffect(() => {
    const f = () => { setWeg(location.hash.slice(1)); window.scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  const [seite = 'lieder', id, zusatz] = (weg || 'lieder').split('/');
  const lied = lieder.find((l) => l.id === id);
  const aufnahme = aufnahmen.find((a) => a.id === id);

  let inhalt = <Lieder />;
  if (seite === 'einsingen') inhalt = <Einsingen />;
  else if (seite === 'umfang') inhalt = <Umfang />;
  else if (seite === 'fortschritt') inhalt = <Fortschritt />;
  else if (seite === 'daten') inhalt = <Daten />;
  else if (seite === 'pruefen' && lied) inhalt = <Pruefen key={id} lied={lied} />;
  else if (seite === 'video' && lied) inhalt = <Video key={id} lied={lied} />;
  else if (seite === 'singen' && lied) inhalt = <Singen key={weg} lied={lied} takte={zusatz} />;
  else if (seite === 'auswertung' && aufnahme) inhalt = <Auswertung key={id} aufnahme={aufnahme} />;
  const aktiv = ['pruefen', 'singen', 'video', 'auswertung'].includes(seite) ? 'lieder' : seite;

  return (
    <>
      <header className="kopf">
        <a className="marke" href="#lieder">Gesangscoach</a>
        <nav>{NAVI.map(([k, t]) => <a key={k} href={`#${k}`} aria-current={aktiv === k ? 'page' : undefined}>{t}</a>)}</nav>
      </header>
      <main>{inhalt}</main>
    </>
  );
}
