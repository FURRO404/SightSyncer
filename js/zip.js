// A small ZIP writer and reader. The writer stores files without compression.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
export function crc32(bytes) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

/** files: [{ path, bytes }] -> Blob */
export function makeZip(files, when = new Date()) {
  const enc = new TextEncoder(), parts = [], central = [];
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  let offset = 0;
  for (const { path, bytes } of files) {
    const name = enc.encode(path);
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true);
    common.setUint16(2, 0x0800, true);
    common.setUint16(6, time, true);
    common.setUint16(8, date, true);
    common.setUint32(10, crc32(bytes), true);
    common.setUint32(14, bytes.length, true);
    common.setUint32(18, bytes.length, true);
    common.setUint16(22, name.length, true);
    const head = Uint8Array.of(0x50, 0x4b, 3, 4), info = new Uint8Array(common.buffer);
    parts.push(head, info, name, bytes);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    central.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), info, new Uint8Array(tail.buffer), name);
    offset += 30 + name.length + bytes.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

/** Uint8Array -> [{ path, bytes(max) }]. Throws on anything that is not a plain ZIP. */
export function readZip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let e = buf.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a ZIP');
  const out = [];
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('damaged ZIP');
    const locked = v.getUint16(p + 8, true) & 1, method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const path = zipName(buf.subarray(p + 46, p + 46 + n)).replaceAll('\\', '/');
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (path.endsWith('/')) continue;
    out.push({
      path,
      async bytes(max = Infinity) {
        const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
        const raw = buf.slice(start, start + size);
        if (locked || (method !== 0 && method !== 8) || raw.length !== size) throw new Error('unreadable ZIP');
        if (!method && size > max) throw new Error('too large');
        return method ? inflate(raw, max) : raw;
      },
    });
  }
  return out;
}
/** Old Windows tools write Cyrillic names in code page 866. */
function zipName(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('ibm866').decode(bytes); }
}
/** Stops at max bytes, whatever size the ZIP claims. */
async function inflate(raw, max) {
  const parts = [], reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { reader.cancel().catch(() => {}); throw new Error('too large'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
