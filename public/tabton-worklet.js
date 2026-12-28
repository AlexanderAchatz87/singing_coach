// Reicht den Ton des Tabs in Stereoblöcken mit genauer Zeit an die App weiter.
class Tabton extends AudioWorkletProcessor {
  constructor() {
    super();
    this.l = new Float32Array(1024);
    this.r = new Float32Array(1024);
    this.n = 0;
  }
  process(eingaenge) {
    const ein = eingaenge[0];
    const l = ein && ein[0];
    const r = (ein && ein[1]) || l;
    // Auch Stille weiterreichen, damit die Zeit lückenlos bleibt
    for (let i = 0; i < 128; i++) {
      this.l[this.n] = l ? l[i] : 0;
      this.r[this.n] = r ? r[i] : 0;
      if (++this.n < 1024) continue;
      this.port.postMessage({ l: this.l.slice(), r: this.r.slice(), ende: currentTime + (i + 1) / sampleRate });
      this.n = 0;
    }
    return true;
  }
}
registerProcessor('tabton', Tabton);
