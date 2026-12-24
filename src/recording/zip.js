// Text to gzipped bytes and back, with what the browser has. `unzip` stops at `max` bytes of text, so a
// tiny file can't unfold into gigabytes.
export const canZip = typeof CompressionStream !== "undefined";

export async function zip(text) {
  return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}
export async function unzip(bytes, max = 80_000_000) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader(), parts = [];
  for (let size = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > max) { reader.cancel(); throw new Error("too big"); }
    parts.push(value);
  }
  return new Blob(parts).text();
}
