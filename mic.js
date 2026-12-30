// Passes microphone sound to the page in small pieces.
registerProcessor("tap", class extends AudioWorkletProcessor {
  constructor() { super(); this.box = new Float32Array(2048); this.n = 0; }
  process([input]) {
    const x = input[0];
    if (x) for (const v of x) { this.box[this.n++] = v; if (this.n === this.box.length) { this.port.postMessage(this.box.slice()); this.n = 0; } }
    return true;
  }
});
