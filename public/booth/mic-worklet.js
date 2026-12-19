// Takes mic audio at the context's rate, low-passes + resamples to 16 kHz, and posts
// 320-sample (20 ms) Float32 frames to the main thread.
class Mic16k extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0;          // fractional read position into the incoming stream
    this.prev = 0;         // last input sample (for interpolation across blocks)
    this.lp = 0;           // one-pole low-pass state
    this.a = Math.exp(-2 * Math.PI * 7000 / sampleRate);
    this.frame = new Float32Array(320);
    this.fi = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    const n = ch.length;
    // low-pass in place into a copy
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) { this.lp = (1 - this.a) * ch[i] + this.a * this.lp; x[i] = this.lp; }
    while (this.pos < n) {
      const i = Math.floor(this.pos), f = this.pos - i;
      const s0 = i === 0 ? this.prev : x[i - 1], s1 = x[i];
      // pos indexes "x[i-1]..x[i]" with prev bridging the block boundary
      this.frame[this.fi++] = s0 + (s1 - s0) * f;
      if (this.fi === 320) { this.port.postMessage(this.frame); this.frame = new Float32Array(320); this.fi = 0; }
      this.pos += this.ratio;
    }
    this.pos -= n;
    this.prev = x[n - 1];
    return true;
  }
}
registerProcessor("mic16k", Mic16k);
