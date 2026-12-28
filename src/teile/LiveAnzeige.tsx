import { useEffect, useRef, type RefObject } from 'react';
import { centGefaltet, type SollNote } from '../lib/auswertung';
import { notenName } from '../lib/musik';
import { textZeilen } from './Rolle';
import type { Messpunkt } from '../types';
import type { Sitzung } from '../lib/audio';

interface Props {
  noten: SollNote[];
  taktZeiten: { t: number; nummer: string }[];
  schlag: number;
  laenge: number;
  vorzeichen: number;
  toleranz: number;
  sitzung: RefObject<Sitzung | null>;
  punkte: RefObject<Messpunkt[]>;
  versatz: RefObject<number>;
}


/** Durchlaufende Noten mit der eigenen Tonhöhe als Linie */
export function LiveAnzeige({ noten, taktZeiten, schlag, laenge, vorzeichen, toleranz, sitzung, punkte, versatz }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    let lauf = 0;
    const m = noten.map((n) => n.midi);
    // Schnelle Stellen bekommen mehr Platz, damit der Text lesbar bleibt
    const abstaende = noten.filter((n) => n.note.text).map((n, i, l) => (l[i + 1] ? l[i + 1].start - n.start : 9)).sort((p, q) => p - q);
    const PX_S = Math.min(210, Math.max(120, 40 / (abstaende[Math.floor(abstaende.length * 0.15)] ?? 1)));
    const lage = textZeilen(noten.filter((n) => n.note.text).map((n) => ({ id: n.note.id, x: n.start * PX_S, breite: n.note.text!.length * 9 + 6 })));
    const oben = (m.length ? Math.max(...m) : 64) + 3;
    const unten = (m.length ? Math.min(...m) : 57) - 3;
    // Die Zeichenfläche versteht keine CSS-Variablen, daher einmal je Farbschema auflösen
    let farben = new Map<string, string>();
    const f = (n: string) => {
      let w = farben.get(n);
      if (!w) { c.style.color = `var(${n})`; w = getComputedStyle(c).color; farben.set(n, w); }
      return w;
    };
    const schema = matchMedia('(prefers-color-scheme: dark)');
    const neu = () => { farben = new Map(); };
    schema.addEventListener('change', neu);
    const zeichnen = () => {
      lauf = requestAnimationFrame(zeichnen);
      const dpr = devicePixelRatio || 1;
      const b = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== Math.round(b * dpr)) c.width = Math.round(b * dpr);
      if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, b, h);
      const jetzt = sitzung.current?.position() ?? 0;
      const px = b * 0.3;
      const X = (t: number) => px + (t - jetzt) * PX_S;
      const platz = h - 86;
      const ht = platz / (oben - unten);
      const Y = (midi: number) => 28 + (oben - midi) * ht;
      g.font = '13px system-ui';
      g.textBaseline = 'middle';

      for (const t of [...taktZeiten, { t: laenge, nummer: '' }]) {
        const x = X(t.t);
        if (x < -20 || x > b + 20) continue;
        g.fillStyle = f('--linie');
        g.fillRect(x, 20, 1, h - 20);
        g.fillStyle = f('--leise');
        g.textAlign = 'left';
        g.fillText(t.nummer, x + 4, 11);
      }
      for (const n of noten) {
        const x = X(n.start);
        const w = n.dauer * PX_S;
        if (x + w < 0 || x > b) continue;
        const dran = jetzt >= n.start && jetzt < n.start + n.dauer;
        const hh = Math.max(14, Math.min(26, ht * 1.1));
        g.fillStyle = f(dran ? '--ton-aktiv' : '--ton');
        g.beginPath();
        g.roundRect(x + 1, Y(n.midi) - hh / 2, Math.max(3, w - 2), hh, 6);
        g.fill();
        if (w > 26) {
          g.fillStyle = f(dran ? '--auf-akzent' : '--schrift');
          g.fillText(notenName(n.midi, vorzeichen), x + 7, Y(n.midi) + 1);
        }
        if (n.note.text) {
          g.fillStyle = f('--schrift');
          g.font = `${dran ? '600 ' : ''}17px system-ui`;
          g.fillText(n.note.text, x + 1, h - 38 + (lage.get(n.note.id) ?? 0) * 22);
          g.font = '13px system-ui';
        }
      }
      g.fillStyle = f('--schrift');
      g.fillRect(px, 20, 2, h - 72);

      // Gesungene Linie
      g.lineWidth = 3.5;
      g.lineCap = 'round';
      let vor: { x: number; y: number; m: number } | null = null;
      let j = 0;
      const p = punkte.current;
      const ab = Math.max(0, p.length - 400);
      for (let i = ab; i < p.length; i++) {
        const t = p[i].t - versatz.current;
        const x = X(t);
        if (p[i].midi == null || x < -10) { vor = null; continue; }
        while (j < noten.length - 1 && noten[j].start + noten[j].dauer <= t) j++;
        const n = noten[j];
        const cent = n ? centGefaltet(p[i].midi!, n.midi) : 0;
        const mm = Math.min(oben, Math.max(unten, (n?.midi ?? 60) + cent / 100));
        const drin = n && t >= n.start && t < n.start + n.dauer;
        const y = Y(mm);
        if (vor && Math.abs(vor.m - mm) < 5) {
          g.strokeStyle = f(!drin ? '--leise' : Math.abs(cent) <= toleranz ? '--gut' : '--daneben');
          g.beginPath();
          g.moveTo(vor.x, vor.y);
          g.lineTo(x, y);
          g.stroke();
        }
        vor = { x, y, m: mm };
      }
      if (vor) { g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(vor.x, vor.y, 6, 0, 7); g.fill(); }

      if (sitzung.current && jetzt < 0 && jetzt >= -5 * schlag) {
        g.fillStyle = f('--schrift');
        g.font = '600 56px system-ui';
        g.textAlign = 'center';
        g.fillText(String(Math.ceil(-jetzt / schlag - 0.001) || 1), px, h / 2 - 10);
      }
    };
    zeichnen();
    return () => { cancelAnimationFrame(lauf); schema.removeEventListener('change', neu); };
  }, [noten, taktZeiten, schlag, laenge, vorzeichen, toleranz, sitzung, punkte, versatz]);
  return <canvas ref={ref} className="live" role="img" aria-label="Durchlaufende Noten mit deiner Tonhöhe" />;
}
