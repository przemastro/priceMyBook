class VoiceMicrophone extends AudioWorkletProcessor {
 constructor() {
  super();
  this.frame = new Int16Array(2400);
  this.offset = 0;
 }

 process(inputs) {
  const input = inputs[0]?.[0];
  if (!input) return true;
  for (const sample of input) {
   this.frame[this.offset++] = Math.max(-1, Math.min(1, sample)) * 32767;
   if (this.offset === this.frame.length) {
    this.port.postMessage(this.frame.buffer, [this.frame.buffer]);
    this.frame = new Int16Array(2400);
    this.offset = 0;
   }
  }
  return true;
 }
}

registerProcessor('estilibrum-microphone', VoiceMicrophone);
