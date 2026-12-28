// Sammelt Mikrofonblöcke und schickt sie mit genauer Zeit an die App.
class Mikrofon extends AudioWorkletProcessor {
  constructor() {
    super();
    this.faktor = Math.max(1, Math.floor(sampleRate / 44100));
    this.puffer = new Float32Array(1024);
    this.n = 0;
    this.summe = 0;
    this.k = 0;
  }
  process(eingaenge) {
    const ein = eingaenge[0];
    if (!ein || !ein[0]) return true;
    for (let i = 0; i < ein[0].length; i++) {
      let s = 0;
      for (let c = 0; c < ein.length; c++) s += ein[c][i];
      this.summe += s / ein.length;
      if (++this.k < this.faktor) continue;
      this.puffer[this.n++] = this.summe / this.faktor;
      this.summe = 0;
      this.k = 0;
      if (this.n === this.puffer.length) {
        this.port.postMessage({ ende: currentTime + (i + 1) / sampleRate, rate: sampleRate / this.faktor, daten: this.puffer.slice() });
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('mikrofon', Mikrofon);
