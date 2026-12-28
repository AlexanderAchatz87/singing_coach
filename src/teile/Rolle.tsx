import { sekProViertel } from '../lib/auswertung';
import { notenName, taktIndex, vorzeichenNach } from '../lib/musik';
import type { Lied, Messpunkt, Note, NotenErgebnis } from '../types';

const BREITE = 1000;
const HT = 9; // Höhe eines Halbtons

interface Props {
  lied: Lied;
  von?: number;
  bis?: number;
  ergebnis?: Map<string, NotenErgebnis>;
  spur?: { punkte: Messpunkt[]; versatz: number; tempoFaktor: number };
  gewaehlt?: string;
  onNote?: (n: Note) => void;
  onTakt?: (i: number) => void;
  /** Position in Vierteln */
  zeiger?: number;
}

/** Weicht auf eine zweite Textzeile aus, wenn Silben sonst übereinander stünden */
export function textZeilen(silben: { id: string; x: number; breite: number }[]): Map<string, number> {
  const ende = [-Infinity, -Infinity];
  const aus = new Map<string, number>();
  for (const s of silben) {
    const z = s.x >= ende[0] || ende[0] <= ende[1] ? 0 : 1;
    aus.set(s.id, z);
    ende[z] = s.x + s.breite;
  }
  return aus;
}

/** Noten als Balken in Zeilen zu vier Takten (zwei bei dichtem Text), wahlweise mit gesungener Linie */
export function Rolle({ lied, von = 0, bis = lied.takte.length - 1, ergebnis, spur, gewaehlt, onNote, onTakt, zeiger }: Props) {
  const mitText = lied.stimmen[lied.stimme].noten.filter((n) => n.text);
  const eng = mitText.filter((n, i) => mitText[i + 1] && mitText[i + 1].start - n.start < 0.4).length > mitText.length * 0.15;
  const proZeile = eng ? 2 : 4;
  const zeilen: number[][] = [];
  for (let i = von; i <= bis; i++) {
    const z = zeilen[zeilen.length - 1];
    if (!z || z.length >= proZeile) zeilen.push([i]);
    else z.push(i);
  }
  const vz = vorzeichenNach(lied.vorzeichen, lied.transponiert);
  const alle = lied.stimmen[lied.stimme].noten;
  const maxBeats = Math.max(...zeilen.map((z) => z.reduce((s, i) => s + lied.takte[i].laenge, 0)));
  const x = BREITE / maxBeats;

  return (
    <div className="rolle">
      {zeilen.map((z) => {
        const a = lied.takte[z[0]].start;
        const l = lied.takte[z[z.length - 1]];
        const e = l.start + l.laenge;
        const noten = alle.filter((n) => n.start >= a - 1e-6 && n.start < e - 1e-6);
        const m = noten.map((n) => n.midi + lied.transponiert);
        const oben = (m.length ? Math.max(...m) : 62) + 3;
        const unten = (m.length ? Math.min(...m) : 58) - 3;
        const hoehe = (oben - unten + 1) * HT;
        const y = (midi: number) => 18 + (oben - midi) * HT;
        const lage = textZeilen(noten.filter((n) => n.text).map((n) => ({ id: n.id, x: (n.start - a) * x, breite: n.text!.length * 7.2 + 5 })));
        const linien: string[] = [];
        if (spur) {
          const s = sekProViertel(lied, spur.tempoFaktor);
          const start = lied.takte[von].start;
          let akt = '';
          let vor: { b: number; m: number } | null = null;
          for (const p of spur.punkte) {
            const b = start + (p.t - spur.versatz) / s;
            if (b < a || b > e || p.midi == null) { if (vor) { linien.push(akt); vor = null; } continue; }
            const ziel = noten.find((n) => b >= n.start && b < n.start + n.dur) ?? noten.reduce<Note | undefined>((q, n) => (!q || Math.abs(n.start - b) < Math.abs(q.start - b) ? n : q), undefined);
            const soll = (ziel?.midi ?? 60) + lied.transponiert;
            const mm = p.midi - 12 * Math.round((p.midi - soll) / 12);
            if (mm > oben + 0.5 || mm < unten - 0.5) { if (vor) { linien.push(akt); vor = null; } continue; }
            const punkt = `${((b - a) * x).toFixed(1)} ${(y(mm) + HT / 2).toFixed(1)}`;
            if (vor && Math.abs(vor.m - mm) < 4) akt += ` L${punkt}`;
            else { if (vor) linien.push(akt); akt = `M${punkt}`; }
            vor = { b, m: mm };
          }
          if (vor) linien.push(akt);
        }
        return (
          <svg key={z[0]} viewBox={`0 0 ${BREITE} ${hoehe + 58}`} role="group" aria-label={`Takte ${lied.takte[z[0]].nummer} bis ${l.nummer}`}>
            {z.map((i) => {
              const t = lied.takte[i];
              return (
                <g key={i} className={`r-takt${t.pause ? ' pause' : ''}${onTakt ? ' klick' : ''}`} onClick={onTakt && (() => onTakt(i))}>
                  <rect x={(t.start - a) * x} y={16} width={t.laenge * x} height={hoehe + 4} />
                  <text x={(t.start - a) * x + 4} y={11}>{t.nummer}{t.pause ? ' · nicht singen' : ''}</text>
                </g>
              );
            })}
            {noten.map((n) => {
              const r = ergebnis?.get(n.id);
              const midi = n.midi + lied.transponiert;
              const pause = lied.takte[taktIndex(lied.takte, n.start)].pause;
              const name = notenName(midi, vz);
              const w = Math.max(3, n.dur * x - 2);
              return (
                <g key={n.id} className={`r-note ${r?.status ?? ''}${pause ? ' pause' : ''}${gewaehlt === n.id ? ' gewaehlt' : ''}${onNote ? ' klick' : ''}`}
                  onClick={onNote && ((ev) => { ev.stopPropagation(); onNote(n); })}
                  role={onNote && 'button'} tabIndex={onNote && 0} aria-label={`${name}${n.text ? `, ${n.text}` : ''}`}
                  onKeyDown={onNote && ((ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onNote(n); } })}>
                  <rect x={(n.start - a) * x + 1} y={y(midi) - 2} width={w} height={HT + 4} rx={4} />
                  {w > 20 && <text className="r-name" x={(n.start - a) * x + 1 + w / 2} y={y(midi) - 5}>{r?.status === 'hoch' ? '▲ ' : r?.status === 'tief' ? '▼ ' : ''}{name}</text>}
                  {n.text && <text className="r-silbe" x={(n.start - a) * x + 2} y={hoehe + 36 + (lage.get(n.id) ?? 0) * 15}>{n.text}</text>}
                </g>
              );
            })}
            {linien.map((d, i) => <path key={i} className="r-spur" d={d} />)}
            {zeiger != null && zeiger >= a && zeiger < e && <line className="r-zeiger" x1={(zeiger - a) * x} x2={(zeiger - a) * x} y1={16} y2={hoehe + 20} />}
          </svg>
        );
      })}
    </div>
  );
}
