import { useEffect, useRef, useState } from 'react';
import { useDaten } from '../lib/daten';
import { sicherungEinlesen, sicherungErstellen } from '../lib/speicher';

export function Daten() {
  const { neuLaden, aufnahmen } = useDaten();
  const [mitAudio, setMitAudio] = useState(true);
  const [meldung, setMeldung] = useState('');
  const [fehler, setFehler] = useState('');
  const [belegt, setBelegt] = useState<number>();
  const wahl = useRef<HTMLInputElement>(null);
  useEffect(() => { navigator.storage?.estimate?.().then((e) => setBelegt(e.usage)); }, [aufnahmen]);

  async function sichern() {
    setFehler('');
    try {
      const url = URL.createObjectURL(await sicherungErstellen(mitAudio));
      const a = document.createElement('a');
      a.href = url;
      a.download = `gesangscoach-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setMeldung('Die Sicherung liegt in deinem Download-Ordner.');
    } catch (e) { setFehler((e as Error).message); }
  }
  async function einlesen(f?: File) {
    if (!f) return;
    setFehler('');
    setMeldung('');
    try {
      const n = await sicherungEinlesen(f);
      await neuLaden();
      setMeldung(`Wiederhergestellt: ${n.lieder} Lieder und ${n.aufnahmen} Aufnahmen.`);
    } catch (e) { setFehler((e as Error).message); }
  }
  return (
    <>
      <h1>Sicherung</h1>
      <p>Lieder, Aufnahmen und Ergebnisse liegen nur in diesem Browser auf diesem Gerät. Nichts davon wird übertragen. Nur wenn du ein Original von YouTube mitlaufen lässt, verbindet sich die App mit YouTube. Löschst du die Browserdaten, sind sie weg. Safari kann sie außerdem entfernen, wenn du die App länger nicht öffnest. Sichere sie deshalb regelmäßig.</p>
      {belegt != null && <p className="leise">Belegter Speicher: {(belegt / 1e6).toLocaleString('de', { maximumFractionDigits: 1 })} MB</p>}
      <section className="felder">
        <label className="haken"><input type="checkbox" checked={mitAudio} onChange={(e) => setMitAudio(e.target.checked)} /> Tonaufnahmen mitsichern (größere Datei)</label>
        <div className="knoepfe"><button onClick={sichern}>Sicherung herunterladen</button><button className="zweit" onClick={() => wahl.current?.click()}>Sicherung einlesen</button></div>
        <input ref={wahl} type="file" hidden accept=".json,application/json" onChange={(e) => { einlesen(e.target.files?.[0]); e.target.value = ''; }} />
        <p className="leise">Beim Einlesen werden gleiche Einträge ersetzt. Gelöscht wird nichts.</p>
      </section>
      {meldung && <p className="lob" role="status">{meldung}</p>}
      {fehler && <p className="fehler" role="alert">{fehler}</p>}
    </>
  );
}
