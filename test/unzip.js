/** Uint8Array -> [{ path, bytes() }] */
export function readZip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let e = buf.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('errZip');
  const out = [];
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('errZip');
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true);
    const n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const path = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + n)).replaceAll('\\', '/');
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (path.endsWith('/')) continue;
    out.push({
      path, size: full,
      async bytes() {
        const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
        const raw = buf.subarray(start, start + size);
        if (method === 0) return raw;
        if (method !== 8) throw new Error('errZip');
        const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      },
    });
  }
  return out;
}
