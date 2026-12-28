# Gesangscoach

Web-App zum Singenüben: Noten laden, singen, Ton für Ton sehen, was getroffen und gehalten wurde, und passende Übungen zu Atmung, Mund und Gehör bekommen.

Die App läuft vollständig im Browser. Lieder und Aufnahmen bleiben auf dem Gerät. Eine Verbindung nach außen gibt es nur, wenn man ein Original von YouTube mitlaufen lässt.

**Öffnen:** https://alexanderachatz87.github.io/singing_coach/

## Funktionen

- **Lieder laden:** PDF (siehe unten), MusicXML (`.musicxml`, `.xml`, `.mxl`) oder MIDI. Wiederholungen, D.S./D.C. und Coda werden berücksichtigt.
- **Noten prüfen:** Töne korrigieren, Gesangsstimme wählen, Zwischenspiele als „nicht singen“ markieren.
- **Singen:** Tonhöhe live über den Noten, Tempo 50 bis 110 %, Takte in Schleife.
- **Original mitlaufen lassen:** YouTube-Link einfügen und das Lied einmal durchlaufen lassen. Die App hört in Chrome den Ton des Tabs mit und findet Takte und Tonart selbst (`src/lib/abgleich.ts`, `src/lib/tabton.ts`), sonst klopft man einmal auf jede Eins. Die Noten folgen dann der Aufnahme, auch bei Tempowechseln, Werbung und Ladepausen (`src/lib/youtube.ts`, `src/lib/videositzung.ts`).
- **Auswertung:** je Ton Treffer, Haltedauer, Absinken, Schwanken, Vibrato und Einsatz. Die Toleranz wächst mit: 50, 40, 30, 25 Cent.
- **Tipps:** feste Regeln in `src/lib/tipps.ts`. Aussagen zur Muskulatur sind Vermutungen aus dem Klang und so gekennzeichnet.
- **Stimmumfang, Einsingen, Fortschritt, Sicherung als Datei.**

## Welche PDFs funktionieren

Lesbar sind PDFs, in denen die Noten als Vektorgrafik gezeichnet sind. Nicht lesbar sind Scans, Fotos und PDFs mit eingebetteter Notenschriftart. Dafür gibt es den Umweg über [Audiveris](https://github.com/Audiveris/audiveris/releases), das MusicXML exportiert.

## Entwicklung

Voraussetzung: Node.js ab Version 20.19.

```bash
npm install
npm run dev
```

| Befehl | Zweck |
|---|---|
| `npm test` | Tests für Tonerkennung, Auswertung, Tipps und Import |
| `npm run build` | Typprüfung und Produktions-Build |

Jeder Push auf `main` testet, baut und veröffentlicht die App über GitHub Pages.

Noten sind oft urheberrechtlich geschützt. PDF-, MusicXML- und MIDI-Dateien sind deshalb in `.gitignore` ausgeschlossen.
