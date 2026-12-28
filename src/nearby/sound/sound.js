// This device's speaker and microphone.
//   await openSound(onBlock) -> { rate, play(samples), time(), settings, close() }    after a tap: browsers want one
// Everything phones do to make calls sound nice is turned off, since it takes the modem for noise.
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

export async function openSound(onBlock) {
  if (!navigator.mediaDevices) throw new Error("The microphone needs https or localhost.");
  if (navigator.audioSession) navigator.audioSession.type = "play-and-record";     // iPhones
  const ctx = new AudioContext({ latencyHint: "interactive" });
  let mic;
  try {
    ctx.resume();
    mic = await navigator.mediaDevices.getUserMedia({ audio: { ...RAW, channelCount: 1 } });
    await ctx.audioWorklet.addModule(new URL("./ear.js", import.meta.url));
  } catch (e) { mic?.getTracks().forEach(t => t.stop()); ctx.close(); throw e; }
  const ear = new AudioWorkletNode(ctx, "soundlink-ear", { numberOfOutputs: 0 });
  ear.port.onmessage = e => onBlock(e.data);
  ctx.createMediaStreamSource(mic).connect(ear);
  return {
    rate: ctx.sampleRate,
    time: () => ctx.currentTime,
    settings: mic.getAudioTracks()[0].getSettings(),
    play(samples) {
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate), source = ctx.createBufferSource();
      buffer.copyToChannel(samples, 0);
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
    },
    close() {
      mic.getTracks().forEach(t => t.stop());
      if (navigator.audioSession) navigator.audioSession.type = "auto";       // the games' sounds go back to the loud speaker
      return ctx.close();
    },
  };
}
