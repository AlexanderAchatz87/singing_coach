import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Aufnahme, Lied, Profil } from '../types';
import { BEISPIELE } from './lieder';
import * as sp from './speicher';

interface Daten {
  lieder: Lied[];
  aufnahmen: Aufnahme[];
  profil: Profil;
  liedSichern(l: Lied): Promise<void>;
  liedWeg(id: string): Promise<void>;
  aufnahmeSichern(a: Aufnahme): Promise<void>;
  aufnahmeWeg(id: string): Promise<void>;
  profilAendern(p: Partial<Profil>): Promise<void>;
  neuLaden(): Promise<void>;
}
const Kontext = createContext<Daten | null>(null);
export const useDaten = () => useContext(Kontext)!;

export function DatenProvider({ children }: { children: ReactNode }) {
  const [eigene, setEigene] = useState<Lied[]>([]);
  const [aufnahmen, setAufnahmen] = useState<Aufnahme[]>([]);
  const [profil, setProfil] = useState<Profil | null>(null);
  const [fehler, setFehler] = useState('');

  const neuLaden = useCallback(async () => {
    const [l, a, p] = await Promise.all([sp.liederLaden(), sp.aufnahmenLaden(), sp.profilLaden()]);
    setEigene(l);
    setAufnahmen(a.sort((x, y) => y.datum - x.datum));
    setProfil(p);
  }, []);
  useEffect(() => { neuLaden().catch(() => setFehler('Der Browserspeicher ist nicht verfügbar. Bitte kein privates Fenster verwenden.')); }, [neuLaden]);

  const wert = useMemo<Daten | null>(() => profil && {
    // Bearbeitete Beispiele (andere Tonart, Pausen) ersetzen das Original
    lieder: [...eigene.filter((l) => l.art === 'eigen').sort((a, b) => b.angelegt - a.angelegt), ...BEISPIELE.map((b) => eigene.find((e) => e.id === b.id) ?? b)],
    aufnahmen, profil, neuLaden,
    async liedSichern(l) { await sp.liedSpeichern(l); setEigene((x) => [...x.filter((y) => y.id !== l.id), l]); },
    async liedWeg(id) { await sp.liedLoeschen(id); setEigene((x) => x.filter((y) => y.id !== id)); },
    async aufnahmeSichern(a) { await sp.aufnahmeSpeichern(a); setAufnahmen((x) => [a, ...x.filter((y) => y.id !== a.id)]); },
    async aufnahmeWeg(id) { await sp.aufnahmeLoeschen(id); setAufnahmen((x) => x.filter((y) => y.id !== id)); },
    async profilAendern(p) { const n = { ...profil, ...p }; setProfil(n); await sp.profilSpeichern(n); },
  }, [eigene, aufnahmen, profil, neuLaden]);

  if (fehler) return <p className="laden">{fehler}</p>;
  if (!wert) return <p className="laden">Lädt …</p>;
  return <Kontext.Provider value={wert}>{children}</Kontext.Provider>;
}

export const gehe = (ziel: string) => { location.hash = ziel; };
