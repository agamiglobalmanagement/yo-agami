// Vinyl engine: plays a buffer at any speed, forwards or backwards, like a hand on a record.
class Scratch extends AudioWorkletProcessor {
  constructor() {
    super();
    this.L = null; this.R = null; this.n = 0; this.pos = 0; this.rate = 0; this.target = 0; this.k = 0.0001; this.tick = 0; this.lp = [0, 0];
    this.port.onmessage = e => {
      const d = e.data;
      if (d.L) { this.L = d.L; this.R = d.R || d.L; this.n = d.L.length; this.pos = 0; this.rate = 0; }
      if (d.clear) { this.L = null; }
      if (d.target !== undefined) this.target = d.target;
      if (d.k !== undefined) this.k = d.k;
    };
  }
  process(_, outs) {
    const o = outs[0], a = o[0], b = o[1] || o[0];
    if (!this.L) { a.fill(0); if (b !== a) b.fill(0); return true; }
    const n = this.n;
    for (let i = 0; i < a.length; i++) {
      this.rate += (this.target - this.rate) * this.k;
      let p = this.pos % n; if (p < 0) p += n;
      const i0 = p | 0, f = p - i0, i1 = i0 + 1 >= n ? 0 : i0 + 1;
      const s = Math.abs(this.rate), g = Math.min(1, s * 2.5);
      // slow vinyl sounds darker: simple one-pole lowpass that opens with speed
      const c = Math.min(1, 0.08 + s * 0.9);
      this.lp[0] += ((this.L[i0] * (1 - f) + this.L[i1] * f) - this.lp[0]) * c;
      this.lp[1] += ((this.R[i0] * (1 - f) + this.R[i1] * f) - this.lp[1]) * c;
      a[i] = this.lp[0] * g; b[i] = this.lp[1] * g;
      this.pos = p + this.rate;
    }
    if (++this.tick % 6 === 0) this.port.postMessage({ rate: this.rate, pos: this.pos / sampleRate });
    return true;
  }
}
registerProcessor('scratch', Scratch);
