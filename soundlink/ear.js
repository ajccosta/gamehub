// The microphone's side of the audio thread: hands over what it hears, a block at a time.
class Ear extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(1024); this.at = 0; }
  process([input]) {
    const heard = input[0];
    if (heard) for (const v of heard) {
      this.block[this.at++] = v;
      if (this.at === this.block.length) { this.port.postMessage(this.block); this.at = 0; }
    }
    return true;
  }
}
registerProcessor("soundlink-ear", Ear);
