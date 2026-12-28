import type { Aufnahme, Lied, Profil } from '../types';

const STANDARD: Profil = { stufe: 0, melodieLautstaerke: 0.5, metronom: true };

let verbindung: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  verbindung ??= new Promise((ok, fehler) => {
    const r = indexedDB.open('gesangscoach', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('lieder', { keyPath: 'id' });
      r.result.createObjectStore('aufnahmen', { keyPath: 'id' });
      r.result.createObjectStore('werte');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fehler(r.error);
  });
  return verbindung;
}

async function tun<T>(store: string, modus: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, fehler) => {
    const tx = d.transaction(store, modus);
    const r = f(tx.objectStore(store));
    tx.oncomplete = () => ok(r.result);
    tx.onerror = tx.onabort = () => fehler(tx.error ?? r.error);
  });
}

export const liederLaden = () => tun<Lied[]>('lieder', 'readonly', (s) => s.getAll());
export const liedSpeichern = (l: Lied) => tun('lieder', 'readwrite', (s) => s.put(l));
export const liedLoeschen = (id: string) => tun('lieder', 'readwrite', (s) => s.delete(id));
export const aufnahmenLaden = () => tun<Aufnahme[]>('aufnahmen', 'readonly', (s) => s.getAll());
export const aufnahmeSpeichern = (a: Aufnahme) => tun('aufnahmen', 'readwrite', (s) => s.put(a));
export const aufnahmeLoeschen = (id: string) => tun('aufnahmen', 'readwrite', (s) => s.delete(id));
export const profilLaden = async (): Promise<Profil> => ({ ...STANDARD, ...((await tun<Profil | undefined>('werte', 'readonly', (s) => s.get('profil'))) ?? {}) });
export const profilSpeichern = (p: Profil) => tun('werte', 'readwrite', (s) => s.put(p, 'profil'));

const alsDataUrl = (b: Blob) => new Promise<string>((ok, f) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => f(r.error); r.readAsDataURL(b); });

function blobAusDataUrl(u: string): Blob {
  const komma = u.indexOf(',');
  const bin = atob(u.slice(komma + 1));
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new Blob([b], { type: u.slice(5, komma).replace(/;base64$/, '') });
}

export async function sicherungErstellen(mitAudio: boolean): Promise<Blob> {
  const teile: string[] = [];
  for (const a of await aufnahmenLaden()) {
    const { audio, ...rest } = a;
    teile.push(JSON.stringify({ ...rest, audioDaten: mitAudio && audio ? await alsDataUrl(audio) : undefined }));
  }
  const kopf = JSON.stringify({ app: 'gesangscoach', version: 1, profil: await profilLaden(), lieder: await liederLaden() });
  return new Blob([kopf.slice(0, -1), ',"aufnahmen":[', teile.join(','), ']}'], { type: 'application/json' });
}

/** Ergänzt vorhandene Daten. Gleiche Einträge werden ersetzt, nichts wird gelöscht. */
export async function sicherungEinlesen(datei: Blob): Promise<{ lieder: number; aufnahmen: number }> {
  let d: { app?: string; version?: number; profil?: Profil; lieder?: Lied[]; aufnahmen?: (Aufnahme & { audioDaten?: string })[] };
  try { d = JSON.parse(await datei.text()); } catch { throw new Error('Die Datei ist keine gültige Sicherung.'); }
  if (d.app !== 'gesangscoach' || d.version !== 1) throw new Error('Die Datei ist keine Sicherung des Gesangscoachs.');
  const alt = new Map((await aufnahmenLaden()).map((a) => [a.id, a]));
  for (const l of d.lieder ?? []) await liedSpeichern(l);
  for (const { audioDaten, ...a } of d.aufnahmen ?? []) {
    await aufnahmeSpeichern({ ...a, audio: audioDaten ? blobAusDataUrl(audioDaten) : alt.get(a.id)?.audio });
  }
  if (d.profil) await profilSpeichern(d.profil);
  return { lieder: d.lieder?.length ?? 0, aufnahmen: d.aufnahmen?.length ?? 0 };
}
