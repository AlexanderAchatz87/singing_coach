import type { PDFPageProxy } from 'pdfjs-dist';

export interface Form { x0: number; y0: number; x1: number; y1: number; /** Zahl der Teilpfade und Kurven */ teile: number; kurven: number; punkte: [number, number][] }
export interface Text { str: string; x: number; y: number; breite: number; groesse: number }
export interface Seite { formen: Form[]; texte: Text[] }

type M = [number, number, number, number, number, number];
const mal = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

/** Liest alle gezeichneten Formen und Texte einer PDF-Seite (Ursprung links unten). */
export async function seiteLesen(seite: PDFPageProxy, OPS: Record<string, number>): Promise<Seite> {
  const liste = await seite.getOperatorList();
  const formen: Form[] = [];
  let m: M = [1, 0, 0, 1, 0, 0];
  let strich = 1;
  const stapel: [M, number][] = [];
  const fuellen = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const linie = new Set([OPS.stroke, OPS.closeStroke]);
  liste.fnArray.forEach((fn, i) => {
    const a = liste.argsArray[i];
    if (fn === OPS.save) stapel.push([m, strich]);
    else if (fn === OPS.restore) { const s = stapel.pop(); if (s) [m, strich] = s; }
    else if (fn === OPS.transform) m = mal(m, a as M);
    else if (fn === OPS.setLineWidth) strich = a[0];
    else if (fn === OPS.paintFormXObjectBegin) { stapel.push([m, strich]); if (a[0]) m = mal(m, Array.from(a[0]) as M); }
    else if (fn === OPS.paintFormXObjectEnd) { const s = stapel.pop(); if (s) [m, strich] = s; }
    else if (fn === OPS.constructPath) {
      const gefuellt = fuellen.has(a[0]);
      if (!gefuellt && !linie.has(a[0])) return;
      const d = a[1]?.[0] as ArrayLike<number> | null;
      if (!d || typeof d.length !== 'number') return;
      const punkte: [number, number][] = [];
      let teile = 0;
      let kurven = 0;
      const p = (x: number, y: number) => punkte.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      for (let k = 0; k < d.length;) {
        switch (d[k++]) {
          case 0: teile++; p(d[k], d[k + 1]); k += 2; break;
          case 1: p(d[k], d[k + 1]); k += 2; break;
          case 2: kurven++; p(d[k + 4], d[k + 5]); k += 6; break;
          case 3: kurven++; p(d[k + 2], d[k + 3]); k += 4; break;
          default: break;
        }
      }
      if (!punkte.length) return;
      const xs = punkte.map((q) => q[0]);
      const ys = punkte.map((q) => q[1]);
      const r = gefuellt ? 0 : (strich * Math.hypot(m[0], m[1])) / 2;
      const f = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), teile, kurven, punkte };
      // Ein Strich ist so dick wie die Linienstärke
      if (f.x1 - f.x0 < 2 * r) { f.x0 -= r; f.x1 += r; }
      if (f.y1 - f.y0 < 2 * r) { f.y0 -= r; f.y1 += r; }
      formen.push(f);
    }
  });
  const t = await seite.getTextContent();
  const texte = t.items.flatMap((x) => ('str' in x && x.str.trim() ? [{ str: x.str, x: x.transform[4], y: x.transform[5], breite: x.width, groesse: Math.hypot(x.transform[2], x.transform[3]) }] : []));
  return { formen, texte };
}
