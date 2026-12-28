import type { Auswertung, Messpunkt, NotenErgebnis, Sprache } from '../types';

export type Bereich = 'Atmung' | 'Mund und Gesicht' | 'Gehör' | 'Rhythmus';

export interface Tipp {
  id: string;
  bereich: Bereich;
  titel: string;
  /** Was gemessen wurde */
  befund: string;
  /** Mögliche Ursache. Bei Muskulatur immer eine Vermutung, da nur der Klang bekannt ist. */
  ursache: string;
  vermutung: boolean;
  uebung: string[];
  takte: number[];
  gewicht: number;
}

export type Vokal = 'a' | 'e/i' | 'o/u' | 'ä/ö/ü';

const EN_WOERTER: Record<string, Vokal> = {
  you: 'o/u', do: 'o/u', to: 'o/u', who: 'o/u', two: 'o/u', me: 'e/i', be: 'e/i', we: 'e/i', he: 'e/i', she: 'e/i', the: 'a',
  i: 'a', my: 'a', by: 'a', why: 'a', like: 'a', find: 'a', light: 'a', what: 'a', love: 'a', some: 'a', come: 'a', blind: 'a',
  now: 'a', how: 'a', sound: 'a', once: 'a', was: 'a', word: 'ä/ö/ü', heard: 'ä/ö/ü', hard: 'a', all: 'o/u', talk: 'o/u', saved: 'e/i', have: 'a', it: 'e/i',
};

/** Ordnet einer Silbe ihren klingenden Vokal zu. Im Englischen nur angenähert. */
export function vokalVon(silbe: string | undefined, sprache: Sprache): Vokal | null {
  const w = (silbe ?? '').toLowerCase().replace(/[^a-zäöüß]/g, '');
  if (!w) return null;
  if (sprache === 'en') {
    if (EN_WOERTER[w]) return EN_WOERTER[w];
    if (/oo|ew|ou|oa|ow/.test(w)) return 'o/u';
    if (/ee|ea|ie|ay|ai|ey/.test(w)) return 'e/i';
    if (/[ae]r|ir|ur/.test(w)) return 'ä/ö/ü';
  } else {
    if (/äu|eu/.test(w)) return 'o/u';
    if (/ei|ai|au/.test(w)) return 'a';
    if (/ie/.test(w)) return 'e/i';
  }
  const v = /[aeiouyäöü]/.exec(w)?.[0];
  if (!v) return null;
  if (v === 'a') return 'a';
  if (v === 'e' || v === 'i') return 'e/i';
  if (v === 'o' || v === 'u') return 'o/u';
  if (v === 'y') return sprache === 'en' ? 'e/i' : 'ä/ö/ü';
  return 'ä/ö/ü';
}

const VOKAL_UEBUNG: Record<Vokal, { ursache: string; uebung: string[] }> = {
  a: {
    ursache: 'Beim A sinkt der Klang leicht nach hinten, wenn der Kiefer fest ist oder die Zunge zurückrutscht.',
    uebung: ['Kiefer locker nach unten fallen lassen, etwa zwei Finger breit.', 'Zungenspitze liegt entspannt hinter den unteren Schneidezähnen.', 'Den Ton fünfmal auf „mja“ singen und das A so hell lassen wie das J.'],
  },
  'e/i': {
    ursache: 'Bei E und I werden die Lippen oft breit gezogen und der Kiefer schließt sich. Dann wird der Klang eng.',
    uebung: ['Zeigefinger leicht an die Mundwinkel legen: Sie sollen nicht nach außen wandern.', 'Den Ton zuerst auf Ü singen, dann ohne Kieferbewegung zu I wechseln.', 'Dasselbe mit Ö zu E, je fünfmal.'],
  },
  'o/u': {
    ursache: 'Bei O und U fehlt oft die Lippenrundung, oder der Mundraum wird zu klein.',
    uebung: ['Lippen nach vorn runden wie bei einem Kuss, die Zähne bleiben dabei auseinander.', 'Innen Raum schaffen wie am Beginn eines Gähnens.', 'Den Ton auf „nu – no – nu“ singen, die Lippen führen die Bewegung.'],
  },
  'ä/ö/ü': {
    ursache: 'Bei gemischten Vokalen arbeiten Lippen und Zunge gleichzeitig. Ist eines davon zu träge, wird der Ton unklar.',
    uebung: ['Erst I singen, dann nur die Lippen runden: Es entsteht Ü.', 'Erst E singen, dann nur die Lippen runden: Es entsteht Ö.', 'Langsam hin und her wechseln, die Zunge bleibt still.'],
  },
};

const prozent = (x: number) => `${Math.round(x * 100)} %`;
const anteil = <T,>(x: T[], f: (t: T) => boolean) => (x.length ? x.filter(f).length / x.length : 0);
const takteVon = (n: NotenErgebnis[]) => [...new Set(n.map((x) => x.takt))].sort((a, b) => a - b);
const daneben = (n: NotenErgebnis) => n.status === 'hoch' || n.status === 'tief';

export function tippsErstellen(a: Auswertung, punkte: Messpunkt[], sprache: Sprache): Tipp[] {
  const tipps: Tipp[] = [];
  const gesungen = a.noten.filter((n) => n.abweichung != null);
  if (gesungen.length < 4) return tipps;
  const missRate = anteil(gesungen, daneben);

  // Atmung: Phrasenenden sinken ab
  const enden = gesungen.filter((n) => (n.phrasenEnde && n.dauer >= 0.35) || n.dauer >= 0.9);
  const sinkend = enden.filter((n) => (n.drift ?? 0) < -30 || (n.phrasenEnde && n.status === 'tief'));
  if (sinkend.length >= 2 && sinkend.length / enden.length >= 0.35) {
    tipps.push({
      id: 'phrasenende', bereich: 'Atmung', titel: 'Töne bis zum Schluss tragen', vermutung: false, takte: takteVon(sinkend), gewicht: 5 * (sinkend.length / enden.length) + 2,
      befund: `${sinkend.length} von ${enden.length} langen Tönen und Phrasenenden sinken ab oder enden zu tief.`,
      ursache: 'Häufigster Grund: Am Ende geht die Luft aus, oder der Atemdruck lässt zu früh nach.',
      uebung: ['Eine Hand auf den Bauch legen, durch die Nase einatmen. Der Bauch geht nach außen, die Schultern bleiben unten.', 'Auf „sss“ gleichmäßig ausatmen, erst 10, dann 15, dann 20 Sekunden. Der Ton soll am Ende so stark sein wie am Anfang.', 'Danach die markierten Takte singen und den letzten Ton innerlich „nach vorn“ weiterschicken.'],
    });
  }

  // Atmung: Lautstärke bricht innerhalb der Phrase ein
  const phrasen = new Map<number, NotenErgebnis[]>();
  a.noten.forEach((n) => phrasen.set(n.phrase, [...(phrasen.get(n.phrase) ?? []), n]));
  const lange = [...phrasen.values()].filter((p) => p[p.length - 1].start + p[p.length - 1].dauer - p[0].start >= 3);
  const leiser = lange.filter((p) => {
    const von = p[0].start + a.versatz;
    const bis = p[p.length - 1].start + p[p.length - 1].dauer + a.versatz;
    const d = (bis - von) / 3;
    const m = (x: number, y: number) => {
      const v = punkte.filter((q) => q.t >= x && q.t < y && q.midi != null).map((q) => q.pegel);
      return v.length > 5 ? v.reduce((s, w) => s + w, 0) / v.length : null;
    };
    const vorn = m(von, von + d);
    const hinten = m(bis - d, bis);
    return vorn != null && hinten != null && hinten < vorn * 0.4;
  });
  if (leiser.length >= 2 && leiser.length / lange.length >= 0.4) {
    tipps.push({
      id: 'einteilen', bereich: 'Atmung', titel: 'Luft besser einteilen', vermutung: false, takte: takteVon(leiser.map((p) => p[p.length - 1])), gewicht: 4 * (leiser.length / lange.length),
      befund: `In ${leiser.length} von ${lange.length} langen Phrasen wirst du zum Ende hin deutlich leiser.`,
      ursache: 'Meist wird am Anfang zu viel Luft auf einmal verbraucht. Manchmal ist das Leiserwerden auch gewollt, dann passt es so.',
      uebung: ['Vor der Phrase ruhig und tief einatmen, nicht bis zum Anschlag.', 'Die Phrase auf „w“ oder mit Lippenflattern (brrr) durchsingen. Reißt es ab, war der Luftstrom ungleichmäßig.', 'Dieselbe Phrase mit Text singen und die ersten Töne bewusst mit weniger Luft beginnen.'],
    });
  }

  // Atmung: lange Töne unruhig
  const lang = gesungen.filter((n) => n.dauer >= 0.7);
  const unruhig = lang.filter((n) => (n.schwankung ?? 0) > 28 || (n.gehalten ?? 1) < 0.55);
  if (unruhig.length >= 2 && unruhig.length / lang.length >= 0.35) {
    tipps.push({
      id: 'halten', bereich: 'Atmung', titel: 'Lange Töne ruhiger halten', vermutung: false, takte: takteVon(unruhig), gewicht: 5 * (unruhig.length / lang.length),
      befund: `${unruhig.length} von ${lang.length} langen Tönen schwanken oder verlassen den Zielbereich.`,
      ursache: 'Dahinter steckt oft ein ungleichmäßiger Luftstrom, manchmal auch Spannung in Hals oder Schultern.',
      uebung: ['Schultern einmal hochziehen und fallen lassen, Nacken locker bewegen.', 'Einen bequemen Ton 8 Sekunden auf „mmm“ summen. Das Vibrieren an den Lippen soll gleich bleiben.', 'Den Ton langsam von „mmm“ zu „ma“ öffnen, ohne dass sich der Luftstrom ändert.'],
    });
  }

  // Hohe Töne
  const hoehen = [...gesungen].sort((x, y) => x.midi - y.midi);
  const grenze = hoehen[Math.floor(hoehen.length * 0.8)].midi;
  const spanne = hoehen[hoehen.length - 1].midi - hoehen[0].midi;
  const oben = gesungen.filter((n) => n.midi >= grenze);
  const unten = gesungen.filter((n) => n.midi < grenze);
  const obenTief = oben.filter((n) => n.status === 'tief');
  if (spanne >= 5 && obenTief.length >= 3 && unten.length && obenTief.length / oben.length > anteil(unten, (n) => n.status === 'tief') + 0.2) {
    tipps.push({
      id: 'hoehe', bereich: 'Mund und Gesicht', titel: 'Mehr Raum für hohe Töne', vermutung: true, takte: takteVon(obenTief), gewicht: 5 * (obenTief.length / oben.length) + 1,
      befund: `${prozent(obenTief.length / oben.length)} der höchsten Töne sind zu tief, bei den übrigen nur ${prozent(anteil(unten, (n) => n.status === 'tief'))}.`,
      ursache: 'Möglicherweise sind Kiefer und Zunge angespannt, oder der Mund öffnet sich nach oben hin zu wenig.',
      uebung: ['Mit den Handballen die Kaumuskeln vor den Ohren in kleinen Kreisen lockern, etwa 30 Sekunden.', 'Ein Gähnen andeuten und den Raum im hinteren Mund spüren. Mit diesem Gefühl die Stelle singen.', 'Lippenflattern (brrr) vom tiefsten zum höchsten Ton gleiten, ohne zu drücken.', 'Bleibt es anstrengend: das Lied ein bis zwei Halbtöne tiefer stellen.'],
    });
  }

  // Vokale
  const proVokal = new Map<Vokal, NotenErgebnis[]>();
  gesungen.forEach((n) => { const v = vokalVon(n.text, sprache); if (v) proVokal.set(v, [...(proVokal.get(v) ?? []), n]); });
  let schlimmster: { v: Vokal; n: NotenErgebnis[]; diff: number } | null = null;
  for (const [v, n] of proVokal) {
    const rest = [...proVokal].filter(([w]) => w !== v).flatMap(([, x]) => x);
    if (n.length < 5 || rest.length < 5) continue;
    const diff = anteil(n, daneben) - anteil(rest, daneben);
    if (diff >= 0.2 && diff > (schlimmster?.diff ?? 0)) schlimmster = { v, n, diff };
  }
  if (schlimmster) {
    const { v, n, diff } = schlimmster;
    tipps.push({
      id: 'vokal', bereich: 'Mund und Gesicht', titel: `Vokale ${v.toUpperCase()} formen`, vermutung: true, takte: takteVon(n.filter(daneben)), gewicht: 4 * diff + 1.5,
      befund: `Auf ${v.toUpperCase()} liegen ${prozent(anteil(n, daneben))} der Töne daneben, auf den anderen Vokalen ${prozent(anteil(n, daneben) - diff)}.${sprache === 'en' ? ' Im Englischen sind die Vokale aus der Schreibweise geschätzt.' : ''}`,
      ...VOKAL_UEBUNG[v],
    });
  }

  // Sprünge
  const spruenge = gesungen.filter((n) => n.sprung != null && Math.abs(n.sprung) >= 4);
  const schritte = gesungen.filter((n) => n.sprung != null && Math.abs(n.sprung) < 4);
  if (spruenge.length >= 3 && schritte.length && anteil(spruenge, daneben) > anteil(schritte, daneben) + 0.2) {
    tipps.push({
      id: 'spruenge', bereich: 'Gehör', titel: 'Große Tonsprünge sichern', vermutung: false, takte: takteVon(spruenge.filter(daneben)), gewicht: 4 * anteil(spruenge, daneben),
      befund: `Nach großen Sprüngen gehen ${prozent(anteil(spruenge, daneben))} der Töne daneben, bei kleinen Schritten ${prozent(anteil(schritte, daneben))}.`,
      ursache: 'Der Zielton ist noch nicht fest im Ohr, bevor du ihn singst.',
      uebung: ['Die Stelle in der Schleife mit 60 % Tempo üben.', 'Beim ersten Durchgang nur zuhören, beim zweiten summen, beim dritten mit Text singen.', 'Den Zielton innerlich hören, bevor du losspringst.'],
    });
  }

  // Durchgehend zu tief oder zu hoch
  const mittlere = gesungen.reduce((s, n) => s + n.abweichung!, 0) / gesungen.length;
  const tief = anteil(gesungen, (n) => n.status === 'tief');
  const hoch = anteil(gesungen, (n) => n.status === 'hoch');
  if (tief >= 0.25 && mittlere < -15 && tief > hoch * 2) {
    tipps.push({
      id: 'tief', bereich: 'Gehör', titel: 'Töne von oben ansingen', vermutung: true, takte: takteVon(gesungen.filter((n) => n.status === 'tief')), gewicht: 4 * tief,
      befund: `${prozent(tief)} der Töne sind zu tief, im Mittel ${Math.round(-mittlere)} Cent.`,
      ursache: 'Möglicherweise singst du mit zu wenig Energie oder hörst dich selbst schlecht.',
      uebung: ['Einen Kopfhörer halb vom Ohr nehmen, damit du dich besser hörst.', 'Wangen leicht anheben, wie bei einem freundlichen Staunen.', 'Jeden Ton so denken, als würdest du von oben auf ihn landen.'],
    });
  } else if (hoch >= 0.25 && mittlere > 15 && hoch > tief * 2) {
    tipps.push({
      id: 'hoch', bereich: 'Atmung', titel: 'Mit weniger Druck singen', vermutung: true, takte: takteVon(gesungen.filter((n) => n.status === 'hoch')), gewicht: 4 * hoch,
      befund: `${prozent(hoch)} der Töne sind zu hoch, im Mittel ${Math.round(mittlere)} Cent.`,
      ursache: 'Zu hohe Töne entstehen häufig durch zu viel Atemdruck.',
      uebung: ['Die Stelle leise auf „uuu“ singen, etwa in Sprechlautstärke.', 'Vor dem Einsatz bewusst ausatmen, dann nur wenig Luft holen.', 'Lautstärke langsam steigern, ohne dass der Ton nach oben wandert.'],
    });
  } else if (missRate >= 0.45) {
    tipps.push({
      id: 'treffen', bereich: 'Gehör', titel: 'Erst die Melodie festigen', vermutung: false, takte: takteVon(gesungen.filter(daneben)).slice(0, 8), gewicht: 4 * missRate,
      befund: `${prozent(missRate)} der gesungenen Töne liegen daneben, teils zu hoch, teils zu tief.`,
      ursache: 'Die Melodie sitzt noch nicht sicher. Das ist am Anfang normal.',
      uebung: ['Zwei Takte in die Schleife nehmen und mit 60 % Tempo üben.', 'Zuerst auf „nu“ singen, den Text erst danach dazunehmen.', 'Die Melodie dabei etwas lauter stellen.'],
    });
  }

  // Einsätze
  const ein = a.noten.filter((n) => n.einsatz != null);
  const schleif = gesungen.filter((n) => n.angeschliffen);
  if (schleif.length >= 2 && schleif.length / Math.max(1, ein.length) >= 0.3) {
    tipps.push({
      id: 'schleifen', bereich: 'Gehör', titel: 'Töne direkt treffen', vermutung: false, takte: takteVon(schleif), gewicht: 3 * (schleif.length / ein.length),
      befund: `${schleif.length} Einsätze rutschen von unten in den Ton. Im Pop ist das manchmal Stilmittel, sonst wirkt es unsicher.`,
      ursache: 'Der Ton beginnt, bevor du die Höhe innerlich gehört hast.',
      uebung: ['Vor dem Einsatz kurz innehalten und den Ton lautlos denken.', 'Den Ton fünfmal kurz auf „nu“ antippen, jedes Mal sofort auf der Höhe.', 'Dann mit Text einsetzen.'],
    });
  }
  const spaet = ein.filter((n) => n.einsatz! > 0.12);
  const frueh = ein.filter((n) => n.einsatz! < -0.12);
  const mehr = spaet.length >= frueh.length ? spaet : frueh;
  if (mehr.length >= 2 && mehr.length / ein.length >= 0.3) {
    const s = mehr === spaet;
    tipps.push({
      id: 'einsatz', bereich: s ? 'Atmung' : 'Rhythmus', titel: s ? 'Früher einatmen' : 'Einsätze abwarten', vermutung: false, takte: takteVon(mehr), gewicht: 3 * (mehr.length / ein.length),
      befund: `${mehr.length} von ${ein.length} Einsätzen kommen zu ${s ? 'spät' : 'früh'}.`,
      ursache: s ? 'Oft beginnt das Einatmen erst dann, wenn der Ton schon klingen sollte.' : 'Der Puls läuft innerlich etwas voraus.',
      uebung: s
        ? ['Den Atemzug fest einplanen: einen Schlag vor dem Einsatz einatmen.', 'Metronom einschalten und nur das Atmen und den ersten Ton üben.', 'Danach die ganze Phrase singen.']
        : ['Metronom einschalten und den Fuß mitwippen.', 'Den Text zuerst nur im Rhythmus sprechen.', 'Dann singen und bewusst auf den Schlag warten.'],
    });
  }

  return tipps.sort((x, y) => y.gewicht - x.gewicht);
}

/** Etwas, das gut gelaufen ist */
export function lob(a: Auswertung): string | null {
  const gut = [...a.noten].filter((n) => n.status === 'getroffen');
  if (!gut.length) return null;
  let beste = 0;
  let lauf = 0;
  let ab = 0;
  a.noten.forEach((n, i) => {
    if (n.status === 'getroffen') { lauf++; if (lauf > beste) { beste = lauf; ab = i - lauf + 1; } } else if (n.status !== 'zukurz') lauf = 0;
  });
  const sinkt = a.noten.filter((n) => (n.drift ?? 0) < -30).length;
  if (a.halten != null && a.halten >= 0.8 && sinkt < 2) return `Deine langen Töne sind stabil: ${prozent(a.halten)} der Zeit im Zielbereich.`;
  if (beste >= 5) {
    const worte = a.noten.slice(ab, ab + beste).map((n) => n.text).filter(Boolean).slice(0, 6).join(' ').replace(/- /g, '');
    return `${beste} Töne in Folge getroffen${worte ? `, ab „${worte}“` : ''}.`;
  }
  if (a.einsaetze != null && a.einsaetze >= 0.8) return `${prozent(a.einsaetze)} deiner Einsätze sind pünktlich.`;
  return `${gut.length} Töne sauber getroffen.`;
}
