// Reads sights from live.warthunder.com. The site allows requests from any page.
import { readZip } from './zip.js';

const HOST = 'https://live.warthunder.com';
const MAX_ZIP = 100e6, MAX_SIGHTS = 200e6, MAX_FILES = 200; // the limits of one post

async function get(url, ms, init = {}) {
  let r;
  try { r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(ms), ...init }); } catch { throw new Error('errLive'); }
  if (!r.ok) throw new Error('errLive');
  return r;
}
async function api(path, values) {
  const r = await get(`${HOST}/api/${path}/`, 20000, { method: 'POST', body: new URLSearchParams(values) });
  try { return await r.json(); } catch { throw new Error('errLive'); }
}

/** The post numbers in pasted text. Takes links and bare numbers, each number once. */
export const postIds = (text) => [...new Set([...text.matchAll(/\/post\/(\d+)|(?<![^\s,;])(\d{3,})(?![^\s,;])/g)].map((m) => +(m[1] || m[2])))];

/** "fox #anime" -> "#fox #anime", because the site only finds hashtags. */
export const hashtags = (text) => text.split(/[\s,]+/).map((w) => w.replace(/^#+/, '')).filter(Boolean).map((w) => '#' + w).join(' ');

/** One page of the sight feed. sort: created, rating or downloads. */
export async function feed({ sort, search, page }) {
  const d = await api('feed/get_regular', { content: 'sight', sort, user: '', period: sort === 'created' ? '' : 365, page, searchString: hashtags(search), subtype: 'all', featured: 0 });
  if (d?.status !== 'OK' || !Array.isArray(d.data?.list)) throw new Error('errLive');
  return d.data.list.filter((p) => p.type === 'sight' && p.file).map((p) => ({
    id: p.lang_group, file: p.file, author: p.author?.nickname || '', likes: p.likes, downloads: p.downloads, image: p.images?.[0]?.src || '',
  }));
}

/** A file name that every system and the settings file accept. */
export const cleanName = (path) => path.split('/').pop().replace(/\.blk$/i, '').replace(/[<>:"|?*~\\\x00-\x1f]/g, '_').replace(/^[. ]+|[. ]+$/g, '') || 'sight';

/** Stops at MAX_ZIP, whatever size the post claims. */
async function download(r) {
  const parts = [], reader = r.body.getReader();
  for (let size = 0; ;) {
    let step;
    try { step = await reader.read(); } catch { throw new Error('errLive'); }
    if (step.done) break;
    size += step.value.length;
    if (size > MAX_ZIP) { reader.cancel().catch(() => {}); throw new Error('errPost'); }
    parts.push(step.value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** The .blk files of a post, as [{ name, bytes }]. file is known when the post came from the feed. */
export async function postFiles(id, file) {
  file ||= (await api('posts/get', { lang_group: id, language: 'en' }))?.file;
  if (!file?.link || file.size > MAX_ZIP) throw new Error('errPost');
  const r = await get(file.link, 90000);
  const zip = await download(r);
  try {
    const out = [], files = readZip(zip).filter((f) => /\.blk$/i.test(f.path) && !f.path.startsWith('__MACOSX/'));
    if (files.length > MAX_FILES) throw new Error('errPost');
    let left = MAX_SIGHTS;
    for (const f of files) {
      const bytes = await f.bytes(left);
      left -= bytes.length;
      out.push({ name: cleanName(f.path), bytes });
    }
    return out;
  } catch { throw new Error('errPost'); }
}
