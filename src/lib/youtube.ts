import type { Lied, Videospur } from '../types';

/** Liest die Video-Kennung aus allen üblichen YouTube-Links */
export function youtubeId(eingabe: string): string | null {
  const t = eingabe.trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id: string | null | undefined;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') id = u.searchParams.get('v') ?? /^\/(?:embed|shorts|live|v)\/([^/]+)/.exec(u.pathname)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/**
 * YouTube meldet die Abspielzeit nur ruckweise und leicht verspätet. Diese Uhr macht daraus
 * eine gleichmäßige Zeit. Bei Werbung und Ladepausen bleibt sie stehen.
 */
export class Videouhr {
  private abstand: number | null = null;
  private proben: { jetzt: number; abstand: number }[] = [];
  private wert: number | null = null;
  private geaendert = -Infinity;
  private rate = 1;
  /** Zählt, wie oft im Video gesprungen wurde */
  spruenge = 0;

  melden(jetzt: number, wert: number, rate: number) {
    if (rate !== this.rate) { this.rate = rate; this.abstand = null; this.proben = []; }
    if (wert === this.wert) return;
    const stand = !this.laeuft(jetzt);
    const erwartet = this.abstand == null ? null : jetzt * rate + this.abstand;
    if (this.wert != null && (wert < this.wert - 0.3 || (erwartet != null && !stand && wert > erwartet + 0.7) || (stand && wert > this.wert + 1.2))) this.spruenge++;
    const neu = wert - jetzt * rate;
    if (this.abstand == null || stand || Math.abs(wert - erwartet!) > 0.35) { this.proben = []; this.abstand = neu; }
    this.proben.push({ jetzt, abstand: neu });
    while (jetzt - this.proben[0].jetzt > 4) this.proben.shift();
    // Meldungen kommen höchstens zu spät, nie zu früh: Die frischeste ist die richtigste
    const best = Math.max(...this.proben.map((p) => p.abstand));
    this.abstand += (best - this.abstand) * 0.3;
    this.wert = wert;
    this.geaendert = jetzt;
  }
  laeuft(jetzt: number) { return this.abstand != null && jetzt - this.geaendert < 0.7; }
  zeit(jetzt: number) { return this.laeuft(jetzt) ? jetzt * this.rate + this.abstand! : this.wert ?? 0; }
  anhalten() { this.geaendert = -Infinity; }
}

export const jetzt = () => performance.now() / 1000;

interface YTPlayer {
  playVideo(): void; pauseVideo(): void; seekTo(s: number, laden: boolean): void; setPlaybackRate(r: number): void; setVolume(v: number): void;
  getCurrentTime(): number; getPlayerState(): number; getPlaybackRate(): number; getIframe(): HTMLIFrameElement; destroy(): void;
}
interface YTApi { Player: new (el: HTMLElement, o: object) => YTPlayer }
declare global { interface Window { YT?: YTApi; onYouTubeIframeAPIReady?: () => void } }

let api: Promise<YTApi> | null = null;
function apiLaden(): Promise<YTApi> {
  api ??= new Promise<YTApi>((ok, fehler) => {
    if (window.YT?.Player) { ok(window.YT); return; }
    window.onYouTubeIframeAPIReady = () => ok(window.YT!);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { api = null; s.remove(); fehler(new Error('YouTube ist nicht erreichbar. Prüfe die Internetverbindung und ob ein Werbeblocker YouTube sperrt.')); };
    document.head.append(s);
  });
  return api;
}

function fehlerText(code: number): string {
  if (code === 2) return 'Dieser YouTube-Link ist ungültig.';
  if (code === 100) return 'Dieses Video gibt es nicht mehr, oder es ist privat.';
  if (code === 101 || code === 150) return 'Dieses Video darf nur auf YouTube selbst abgespielt werden. Nimm bitte eine andere Fassung des Liedes, etwa ein Lyric- oder Live-Video.';
  return `YouTube kann das Video nicht abspielen (Fehler ${code}). Versuche es noch einmal oder nimm ein anderes Video.`;
}

export type Zustand = 'bereit' | 'spielt' | 'pause' | 'laedt' | 'ende';

export class Spieler {
  readonly uhr = new Videouhr();
  zustand: Zustand = 'bereit';
  private takt: ReturnType<typeof setInterval>;
  private constructor(private p: YTPlayer, private melde: (z: Zustand) => void) {
    this.takt = setInterval(() => { if (this.zustand === 'spielt') this.uhr.melden(jetzt(), this.p.getCurrentTime(), this.p.getPlaybackRate()); }, 30);
  }

  static async oeffnen(platz: HTMLElement, videoId: string, melde: (z: Zustand) => void, fehler: (t: string) => void): Promise<Spieler> {
    const yt = await apiLaden();
    return new Promise((ok, nein) => {
      let s: Spieler | undefined;
      // YouTube ersetzt dieses Element durch seinen eigenen Rahmen
      const el = document.createElement('div');
      platz.replaceChildren(el);
      const p = new yt.Player(el, {
        width: '100%', height: '100%', videoId, host: 'https://www.youtube-nocookie.com',
        playerVars: { playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => { s = new Spieler(p, melde); ok(s); },
          onError: (e: { data: number }) => { const t = fehlerText(e.data); fehler(t); if (!s) nein(new Error(t)); },
          onStateChange: (e: { data: number }) => s?.wechsel(e.data),
        },
      });
    });
  }
  private wechsel(n: number) {
    this.zustand = ({ 0: 'ende', 1: 'spielt', 2: 'pause', 3: 'laedt' } as Record<number, Zustand>)[n] ?? 'bereit';
    if (this.zustand !== 'spielt') this.uhr.anhalten();
    // Tastendrücke sollen bei der App ankommen, nicht beim Video
    else this.p.getIframe().blur();
    this.melde(this.zustand);
  }
  laeuft() { return this.zustand === 'spielt' && this.uhr.laeuft(jetzt()); }
  zeit(t = jetzt()) { return this.uhr.zeit(t); }
  spielenAb(s: number, rate = 1) { this.p.setPlaybackRate(rate); this.p.seekTo(Math.max(0, s), true); this.p.playVideo(); }
  spielen() { this.p.playVideo(); }
  pausieren() { this.p.pauseVideo(); }
  lautstaerke(v: number) { this.p.setVolume(Math.round(v * 100)); }
  schliessen() { clearInterval(this.takt); this.p.destroy(); }
}

/** Verbindet Notenposition (Viertel) und Videozeit (Sekunden) anhand der geklopften Takte */
export class Zeitkarte {
  private b: number[] = [];
  private v: number[] = [];
  constructor(lied: Lied, spur: Videospur) {
    const roh = spur.marken.map((v, i) => ({ b: lied.takte[spur.abTakt + i].start, v }));
    // Kleine Ungenauigkeiten beim Klopfen über die Nachbartakte ausgleichen
    roh.forEach((m, i) => {
      const n = roh.slice(Math.max(0, i - 2), i + 3);
      let v = m.v;
      if (n.length >= 4) {
        const mb = n.reduce((s, x) => s + x.b, 0) / n.length;
        const mv = n.reduce((s, x) => s + x.v, 0) / n.length;
        const st = n.reduce((s, x) => s + (x.b - mb) * (x.v - mv), 0) / n.reduce((s, x) => s + (x.b - mb) ** 2, 0);
        v = mv + st * (m.b - mb);
      }
      this.b.push(m.b);
      this.v.push(v);
    });
  }
  private static um(x: number[], y: number[], w: number): number {
    let i = 1;
    while (i < x.length - 1 && w > x[i]) i++;
    return y[i - 1] + ((w - x[i - 1]) * (y[i] - y[i - 1])) / (x[i] - x[i - 1]);
  }
  /** Außerhalb der geklopften Takte wird das nächstgelegene Tempo fortgesetzt */
  video(viertel: number) { return Zeitkarte.um(this.b, this.v, viertel); }
  viertel(video: number) { return Zeitkarte.um(this.v, this.b, video); }
}

/** Takte, deren geklopfte Länge auffällig von den Nachbarn abweicht */
export function auffaelligeTakte(lied: Lied, spur: Videospur): number[] {
  const tempo = spur.marken.slice(1).map((v, i) => (v - spur.marken[i]) / lied.takte[spur.abTakt + i].laenge);
  return tempo.flatMap((t, i) => {
    const n = tempo.slice(Math.max(0, i - 3), i + 4).sort((a, b) => a - b);
    const m = n[n.length >> 1];
    return Math.abs(t / m - 1) > 0.25 ? [spur.abTakt + i] : [];
  });
}
