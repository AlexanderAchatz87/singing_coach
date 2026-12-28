import { Midi } from '@tonejs/midi';
import type { Lied, Note, Stimme, Takt } from '../types';
import { neueId, spracheRaten } from './musik';

const QUINTEN: Record<string, number> = { Cb: -7, Gb: -6, Db: -5, Ab: -4, Eb: -3, Bb: -2, F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7 };

export function liedAusMidi(daten: Uint8Array, dateiname: string): Lied {
  const midi = new Midi(daten);
  const ppq = midi.header.ppq;
  const texte = midi.header.meta.filter((m) => m.type === 'lyrics' && m.text.trim());

  const stimmen: Stimme[] = midi.tracks
    .filter((t) => t.notes.length && !t.instrument.percussion)
    .map((t, i) => {
      const noten: Note[] = [];
      for (const n of [...t.notes].sort((a, b) => a.ticks - b.ticks || b.midi - a.midi)) {
        const start = n.ticks / ppq;
        const v = noten[noten.length - 1];
        if (v && Math.abs(v.start - start) < 0.03) continue; // Oberstimme behalten
        if (v && v.start + v.dur > start) v.dur = start - v.start;
        const text = texte.find((x) => Math.abs(x.ticks / ppq - start) < 0.03)?.text.trim();
        noten.push({ id: neueId(), midi: n.midi, start, dur: Math.max(0.05, n.durationTicks / ppq), text });
      }
      return { name: t.name.trim() || `Spur ${i + 1}`, noten };
    });
  if (!stimmen.length) throw new Error('In der MIDI-Datei wurden keine Noten gefunden.');

  const ende = Math.max(...stimmen.flatMap((s) => s.noten.map((n) => n.start + n.dur)));
  const zeiten = midi.header.timeSignatures.map((z) => ({ ab: z.ticks / ppq, z: z.timeSignature[0], n: z.timeSignature[1] }));
  const takte: Takt[] = [];
  for (let pos = 0; pos < ende - 1e-6;) {
    const z = [...zeiten].reverse().find((x) => x.ab <= pos + 1e-6) ?? { z: 4, n: 4 };
    const laenge = (z.z * 4) / z.n;
    takte.push({ nummer: String(takte.length + 1), start: pos, laenge, schlaege: z.z, schlagLaenge: 4 / z.n });
    pos += laenge;
  }
  const gesang = stimmen.findIndex((s) => /vocal|voice|gesang|melod|lead|sing/i.test(s.name));
  const stimme = Math.max(0, gesang);
  const key = midi.header.keySignatures[0];
  const hinweise = ['MIDI-Dateien enthalten oft keinen Liedtext. Tipps zu Vokalen gibt es nur mit Text.'];
  if (midi.header.tempos.length > 1) hinweise.push('Die Datei enthält Tempowechsel. Die App verwendet durchgehend das Anfangstempo.');
  return {
    id: neueId(), titel: midi.name.trim() || dateiname.replace(/\.[^.]+$/, ''), tempo: Math.round(midi.header.tempos[0]?.bpm ?? 90),
    vorzeichen: QUINTEN[key?.key ?? 'C'] ?? 0, takte, stimmen, stimme, transponiert: 0,
    sprache: spracheRaten(stimmen[stimme].noten), angelegt: Date.now(), art: 'eigen', hinweise,
  };
}
