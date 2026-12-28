export interface Note {
  id: string;
  midi: number;
  /** Beginn und Dauer in Viertelnoten, ab Liedanfang */
  start: number;
  dur: number;
  text?: string;
}

export interface Takt {
  /** Taktnummer, wie sie im Notenblatt steht (bei Wiederholungen mehrfach) */
  nummer: string;
  start: number;
  laenge: number;
  /** Zähleinheiten im Takt und deren Länge in Viertelnoten */
  schlaege: number;
  schlagLaenge: number;
  /** z. B. Zwischenspiel: wird nicht gesungen und nicht gewertet */
  pause?: boolean;
}

export interface Stimme {
  name: string;
  noten: Note[];
}

export interface Videospur {
  /** YouTube-Kennung */
  id: string;
  /** Takt (Index), zu dem die erste Marke gehört */
  abTakt: number;
  /** Videozeit am Beginn jedes geklopften Takts */
  marken: number[];
  /** Tonart der Aufnahme gegenüber den Noten, in Halbtönen */
  halbtoene: number;
  /** Nur bei automatischem Angleich: Takte (Index), in denen die Melodie nicht zum Klang passte */
  unsicher?: number[];
}

export type Sprache = 'de' | 'en';

export interface Lied {
  id: string;
  titel: string;
  urheber?: string;
  /** Viertel pro Minute */
  tempo: number;
  /** Vorzeichen: negativ = b, positiv = Kreuz */
  vorzeichen: number;
  takte: Takt[];
  stimmen: Stimme[];
  stimme: number;
  /** Verschiebung in Halbtönen */
  transponiert: number;
  sprache: Sprache;
  angelegt: number;
  /** Mitgelieferte Lieder und Übungen */
  art: 'eigen' | 'beispiel' | 'uebung';
  hinweise?: string[];
  video?: Videospur;
  /** Wozu gesungen wird, wenn ein Video eingerichtet ist */
  zumVideo?: boolean;
}

/** Ein Messpunkt der Stimme. t in Sekunden ab Beginn des gesungenen Abschnitts. */
export interface Messpunkt {
  t: number;
  /** Tonhöhe als MIDI-Zahl mit Nachkommastellen, null = kein Ton erkannt */
  midi: number | null;
  pegel: number;
}

export interface NotenErgebnis {
  id: string;
  text?: string;
  /** Soll-Tonhöhe inklusive Transposition */
  midi: number;
  /** Sekunden im Abschnitt */
  start: number;
  dauer: number;
  takt: number;
  status: 'getroffen' | 'hoch' | 'tief' | 'fehlt' | 'zukurz';
  /** mittlere Abweichung in Cent, plus = zu hoch */
  abweichung: number | null;
  /** Anteil der Notendauer, in dem der Ton im Toleranzbereich lag */
  gehalten: number | null;
  /** Veränderung vom Anfang bis zum Ende des Tons in Cent */
  drift: number | null;
  /** Unruhe in Cent, ohne gleichmäßiges Vibrato */
  schwankung: number | null;
  vibrato: boolean;
  /** Von unten in den Ton hineingerutscht */
  angeschliffen: boolean;
  /** Einsatz nach einer Pause: Sekunden, plus = zu spät */
  einsatz: number | null;
  phrase: number;
  phrasenEnde: boolean;
  /** Abstand zur vorigen Note in Halbtönen, innerhalb der Phrase */
  sprung: number | null;
}

export interface Auswertung {
  toleranz: number;
  noten: NotenErgebnis[];
  /** Anteile 0..1 */
  treffer: number;
  halten: number | null;
  einsaetze: number | null;
  gesamt: number;
  /** Konstante Verzögerung (Technik und Reaktionszeit), die herausgerechnet wurde */
  versatz: number;
  /** Oktaven, um die tiefer/höher gesungen wurde */
  oktave: number;
  warnungen: string[];
}

export interface Aufnahme {
  id: string;
  liedId: string;
  /** Noten zum Zeitpunkt der Aufnahme, damit spätere Änderungen die Auswertung nicht verfälschen */
  lied: Lied;
  titel: string;
  datum: number;
  tempoFaktor: number;
  transponiert: number;
  vonTakt: number;
  bisTakt: number;
  stufe: number;
  punkte: Messpunkt[];
  auswertung: Auswertung;
  sprache: Sprache;
  audio?: Blob;
  /** Sekunden, die die Audiodatei vor dem Abschnitt beginnt */
  audioVorlauf: number;
  /** Nur beim Singen zum Original: [Zeit im Abschnitt, Zeit in der Audiodatei] */
  zeitkarte?: [number, number][];
}

export interface Profil {
  tief?: number;
  hoch?: number;
  stufe: number;
  melodieLautstaerke: number;
  metronom: boolean;
}
