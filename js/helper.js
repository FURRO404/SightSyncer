// Talks to helper.py, which reads and saves the files in browsers that cannot.
const BASE = 'http://127.0.0.1:47811';

async function call(path, options) {
  let r;
  try { r = await fetch(BASE + path, options); } catch { throw new Error('The helper does not answer. Start it, then press Connect. If the browser asks for access to this device, allow it.'); }
  if (!r.ok) {
    const e = new Error((await r.json().catch(() => ({}))).error || 'The helper reported an error.');
    e.busy = r.status === 409;
    throw e;
  }
  return r;
}
const at = (path) => '/file?path=' + encodeURIComponent(path);

export const running = async () => (await (await call('/status')).json()).running;
export const put = (path, bytes) => call(at(path), { method: 'PUT', body: bytes, headers: { 'Content-Type': 'application/octet-stream' } });
export async function files() {
  return (await (await call('/files')).json()).map((f) => ({
    ...f, helper: true, read: async () => new Uint8Array(await (await call(at(f.path))).arrayBuffer()),
  }));
}
