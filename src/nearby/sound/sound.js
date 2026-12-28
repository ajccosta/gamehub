// This device's speaker and microphone.
//   await openSound(onBlock) -> { rate, play(samples), time(), running(), wake(), settings, close() }    after a tap: browsers want one
// Everything phones do to make calls sound nice is turned off, since it takes the modem for noise.
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
// A speaker that has been silent takes a moment to come on (Bluetooth ones the longest), and that would swallow the
// start of a frame, without which nobody finds it. So a soft hum goes first: LEAD seconds, on top of the samples'.
export const LEAD = .35;
const HUM = 400, SOFT = .08;             // Hz, below the pitches that mean something; loudness
const START = 1500;                      // ms to wait for the browser to let the sound start

export function withLead(samples, rate) {
  const lead = Math.round(LEAD * rate), out = new Float32Array(lead + samples.length), edge = rate * .02;
  for (let i = 0; i < lead; i++) out[i] = SOFT * Math.min(1, i / edge, (lead - i) / edge) * Math.sin(2 * Math.PI * HUM * i / rate);
  out.set(samples, lead);
  return out;
}

export async function openSound(onBlock) {
  if (!navigator.mediaDevices) throw new Error("The microphone needs https or localhost.");
  if (navigator.audioSession) navigator.audioSession.type = "play-and-record";     // iPhones
  const ctx = new AudioContext({ latencyHint: "interactive" });
  let mic;
  const wake = () => ctx.state === "running" ? null : ctx.resume().catch(() => {});
  try {
    wake();
    mic = await navigator.mediaDevices.getUserMedia({ audio: { ...RAW, channelCount: 1 } });
    await ctx.audioWorklet.addModule(new URL("./ear.js", import.meta.url));
    await Promise.race([wake(), new Promise(done => setTimeout(done, START))]);      // the question about the microphone may have paused it
  } catch (e) { mic?.getTracks().forEach(t => t.stop()); ctx.close(); throw e; }
  const ear = new AudioWorkletNode(ctx, "soundlink-ear", { numberOfOutputs: 0 });
  ear.port.onmessage = e => onBlock(e.data);
  const from = ctx.createMediaStreamSource(mic);
  from.connect(ear);
  return {
    rate: ctx.sampleRate,
    time: () => ctx.currentTime,
    running: () => ctx.state === "running",
    wake,
    settings: mic.getAudioTracks()[0].getSettings(),
    play(plain) {
      wake();
      const samples = withLead(plain, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate), source = ctx.createBufferSource();
      buffer.copyToChannel(samples, 0);
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
    },
    close() {
      from.disconnect();                 // also keeps hold of the microphone's node until now: browsers drop forgotten ones
      mic.getTracks().forEach(t => t.stop());
      if (navigator.audioSession) navigator.audioSession.type = "auto";       // the games' sounds go back to the loud speaker
      return ctx.close();
    },
  };
}
