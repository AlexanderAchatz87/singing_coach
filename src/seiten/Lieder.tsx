import { useRef, useState } from 'react';
import { gehe, useDaten } from '../lib/daten';
import { liedAusMidi } from '../lib/mididatei';
import { liedAusPdf } from '../lib/pdfnoten';
import { liedAusMusicXml, xmlAusDatei } from '../lib/musicxml';
import type { Lied } from '../types';

export function Lieder() {
  const { lieder, aufnahmen, liedSichern, liedWeg, profil } = useDaten();
  const [fehler, setFehler] = useState('');
  const [liest, setLiest] = useState(false);
  const [ueber, setUeber] = useState(false);
  const wahl = useRef<HTMLInputElement>(null);

  async function laden(datei?: File) {
    if (!datei) return;
    setFehler('');
    try {
      if (/\.(jpe?g|png|heic|webp)$/i.test(datei.name)) throw new Error('Fotos kann die App nicht lesen. Wie du daraus MusicXML machst, steht unten.');
      setLiest(true);
      const b = new Uint8Array(await datei.arrayBuffer());
      const midi = b[0] === 0x4d && b[1] === 0x54 && b[2] === 0x68 && b[3] === 0x64;
      const pdf = b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
      const lied = pdf ? await liedAusPdf(b, datei.name) : midi ? liedAusMidi(b, datei.name) : liedAusMusicXml(xmlAusDatei(b), datei.name);
      await liedSichern(lied);
      gehe(`pruefen/${lied.id}`);
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLiest(false);
    }
  }

  const eigene = lieder.filter((l) => l.art === 'eigen');
  const karte = (l: Lied) => {
    const a = aufnahmen.filter((x) => x.liedId === l.id);
    const beste = a.length ? Math.max(...a.map((x) => x.auswertung.treffer)) : null;
    return (
      <li key={l.id} className="lied">
        <div>
          <strong>{l.titel}</strong>
          <span className="leise">{l.urheber}</span>
          <span className="leise">{beste == null ? 'Noch keine Aufnahme' : `${a.length} ${a.length === 1 ? 'Aufnahme' : 'Aufnahmen'}, bestes Ergebnis ${Math.round(beste * 100)} % getroffen`}</span>
        </div>
        <div className="knoepfe">
          {l.art === 'eigen' && <button className="still" onClick={() => { if (confirm(`„${l.titel}“ löschen? Die Aufnahmen dazu bleiben erhalten.`)) liedWeg(l.id); }}>Löschen</button>}
          <a className="knopf zweit" href={`#pruefen/${l.id}`}>Noten prüfen</a>
          <a className="knopf" href={`#singen/${l.id}`}>Singen</a>
        </div>
      </li>
    );
  };

  return (
    <>
      <h1>Lieder</h1>
      {profil.tief == null && <p className="hinweis">Miss zuerst deinen <a href="#umfang">Stimmumfang</a>. Dann schlägt dir die App für jedes Lied eine passende Tonart vor.</p>}
      <div className={`ablage${ueber ? ' ueber' : ''}`} onDragOver={(e) => { e.preventDefault(); setUeber(true); }} onDragLeave={() => setUeber(false)}
        onDrop={(e) => { e.preventDefault(); setUeber(false); laden(e.dataTransfer.files[0]); }}>
        <p><strong>Noten hierher ziehen</strong><br /><span className="leise">PDF, MusicXML (.musicxml, .xml, .mxl) oder MIDI (.mid)</span></p>
        <button disabled={liest} onClick={() => wahl.current?.click()}>{liest ? 'Wird gelesen …' : 'Datei auswählen'}</button>
        <input ref={wahl} type="file" hidden accept=".pdf,.musicxml,.xml,.mxl,.mid,.midi" onChange={(e) => { laden(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {fehler && <p className="fehler" role="alert">{fehler}</p>}
      <details>
        <summary>Mein PDF wird nicht erkannt, oder ich habe nur ein Foto</summary>
        <p>Die App liest PDFs, in denen die Noten als Grafik gezeichnet sind, nicht aber Scans, Fotos und manche andere PDFs. Dafür gibt es diesen Umweg:</p>
        <ol>
          <li>Installiere das kostenlose Programm <a href="https://github.com/Audiveris/audiveris/releases" target="_blank" rel="noreferrer">Audiveris</a> auf deinem Mac.</li>
          <li>Öffne dort das PDF oder Foto, starte die Erkennung und exportiere das Ergebnis als MusicXML (.mxl).</li>
          <li>Lade die .mxl-Datei hier hoch und vergleiche sie unter „Noten prüfen“ mit deinem Blatt. Erkennungsfehler sind normal, du kannst sie dort korrigieren.</li>
        </ol>
      </details>
      {eigene.length > 0 && <><h2>Deine Lieder</h2><ul className="liste">{eigene.map(karte)}</ul></>}
      <h2>Zum Ausprobieren</h2>
      <ul className="liste">{lieder.filter((l) => l.art === 'beispiel').map(karte)}</ul>
    </>
  );
}
