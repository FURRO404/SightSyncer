// Turns a dropped or picked folder into one list of
// { path, modified, read() }.

const SKIP = /^(\.game_logs|cache|content(\.hq)?|levels|replays|sound|ui|patch|downloads|compiledshaders|linux64|win64|userskins)$/i;
const WANT = /\.blk$/i;

const fromFile = (path, file) => ({ path, modified: file.lastModified, read: async () => new Uint8Array(await file.arrayBuffer()) });

async function walkHandle(dir, path, out) {
  for await (const h of dir.values()) {
    if (h.kind === 'directory') { if (!SKIP.test(h.name)) await walkHandle(h, `${path}${h.name}/`, out); } else if (WANT.test(h.name)) {
      out.push({
        path: path + h.name, modified: (await h.getFile()).lastModified,
        read: async () => new Uint8Array(await (await h.getFile()).arrayBuffer()),
      });
    }
  }
}

const entryFile = (e) => new Promise((ok, no) => e.file(ok, no));
async function walkEntry(entry, path, out) {
  if (entry.isFile) {
    if (WANT.test(entry.name)) out.push(fromFile(path + entry.name, await entryFile(entry)));
    return;
  }
  const reader = entry.createReader();
  for (;;) {
    const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
    if (!batch.length) return;
    for (const e of batch) if (!(e.isDirectory && SKIP.test(e.name))) await walkEntry(e, `${path}${entry.name}/`, out);
  }
}

export async function fromDrop(data) {
  // Both calls must happen before the first await, or the browser drops the items.
  const items = [...data.items].filter((i) => i.kind === 'file').map((i) => ({
    entry: i.webkitGetAsEntry?.(), handle: i.getAsFileSystemHandle?.().catch(() => null),
  }));
  const out = [];
  for (const { entry, handle } of items) {
    const h = await handle;
    if (h?.kind === 'directory') {
      const got = [];
      try { await walkHandle(h, h.name + '/', got); out.push(...got); continue; } catch { /* the older way below */ }
    }
    if (entry) await walkEntry(entry, '', out);
  }
  return out;
}

export async function fromPicker() {
  const h = await window.showDirectoryPicker({ id: 'saves', mode: 'read' });
  const out = [];
  await walkHandle(h, h.name + '/', out);
  return out;
}

export const fromInput = (files) => [...files].filter((f) => WANT.test(f.name)).map((f) => fromFile(f.webkitRelativePath || f.name, f));
