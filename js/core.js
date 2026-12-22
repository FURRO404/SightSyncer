// Reading and editing War Thunder settings. No DOM access, so it also runs in Node.
//
// Files are handled as "binary strings" (one character per byte), so every byte
// that is not part of an edited setup is written back exactly as it was.
import { UNITS, BUILTIN, BUILTIN_OTHER } from './data.js';

export const NATIONS = [
  ['usa', 'USA'], ['germany', 'Germany'], ['ussr', 'USSR'], ['britain', 'Great Britain'], ['japan', 'Japan'],
  ['china', 'China'], ['italy', 'Italy'], ['france', 'France'], ['sweden', 'Sweden'], ['israel', 'Israel'],
];
export const RANKS = [1, 2, 3, 4, 5, 6, 7, 8];
export const hasSlot = (nation, rank) => `${nation}_${rank}` in UNITS;
export const ALL_SLOTS = NATIONS.flatMap(([n]) => RANKS.filter((r) => hasSlot(n, r)).map((r) => `country_${n}_${r}`));
export const BUILTIN_NAMES = new Set([...BUILTIN.map(([n]) => n), ...BUILTIN_OTHER.split(' ')]);

const UNIT_SLOT = new Map(Object.entries(UNITS).flatMap(([slot, names]) => names.split(' ').map((n) => [n, 'country_' + slot])));
export const unitSlot = (name) => UNIT_SLOT.get(name) || null;

export function toBin(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  return s;
}
export function fromBin(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const utf8 = (bin) => new TextDecoder().decode(fromBin(bin));
export const binOf = (text) => toBin(new TextEncoder().encode(text));

// ---- the settings file, line by line ----

const OPEN = /^\s*"?([^"{}=]+?)"?\s*\{(\})?\s*$/;

function matchBlocks(lines) {
  const end = new Map(), stack = [];
  lines.forEach((line, i) => {
    const m = OPEN.exec(line);
    if (m) {
      if (m[2]) end.set(i, i); else stack.push(i);
    } else if (line.trim() === '}') {
      if (!stack.length) throw new Error('errBraces');
      end.set(stack.pop(), i);
    }
  });
  if (stack.length) throw new Error('errBraces');
  return end;
}

function childrenOf(lines, ends, from, to) {
  const out = [];
  for (let i = from; i < to; i++) {
    if (!ends.has(i)) continue;
    out.push({ name: OPEN.exec(lines[i])[1].trim(), start: i, end: ends.get(i) });
    i = ends.get(i);
  }
  return out;
}

const SECTION = ['content', 'settings', 'customSettings', 'tankSightSettings'];

export function openSettings(bin) {
  const eol = bin.includes('\r\n') ? '\r\n' : '\n';
  const lines = bin.split(eol);
  const ends = matchBlocks(lines);
  let from = 0, to = lines.length, parent = null, section = null;
  for (const name of SECTION) {
    const hit = childrenOf(lines, ends, from, to).find((c) => c.name === name);
    if (!hit) {
      if (name !== 'tankSightSettings') throw new Error('errNoSettings');
      break;
    }
    if (name === 'tankSightSettings') section = hit; else parent = hit;
    from = hit.start + 1;
    to = hit.end;
  }
  const setups = section ? childrenOf(lines, ends, section.start + 1, section.end).map((c) => ({
    name: c.name, raw: lines.slice(c.start, c.end + 1),
  })) : [];
  if (section) {
    const inside = lines.slice(section.start + 1, section.end).filter((l) => l.trim()).length;
    if (inside !== setups.reduce((n, s) => n + s.raw.filter((l) => l.trim()).length, 0) || !setups.every(isPlain)) throw new Error('errFormat');
  }
  return { eol, lines, parent, section, setups };
}

export function closeSettings(doc, setups) {
  const { eol, lines, parent, section } = doc;
  const body = [];
  setups.forEach((s, i) => { if (i) body.push(''); body.push(...s.raw); });
  const block = ['      tankSightSettings{', ...body, '      }'];
  let out;
  if (section) out = [...lines.slice(0, section.start), ...block, ...lines.slice(section.end + 1)];
  else if (parent.start === parent.end) out = [...lines.slice(0, parent.start), '    customSettings{', ...block, '    }', ...lines.slice(parent.end + 1)];
  else out = [...lines.slice(0, parent.start + 1), ...block, '', ...lines.slice(parent.start + 1)];
  const text = out.join(eol);
  matchBlocks(out);
  return text;
}

// ---- one setup ----
// A setup is a Map: "crosshairColor:c" or "rangefinder/visible:b" -> value text.

export function readSetup(lines) {
  const map = new Map();
  let block = '';
  for (const line of lines) {
    const open = OPEN.exec(line);
    if (open) { if (!open[2]) block = open[1].trim() + '/'; continue; }
    if (line.trim() === '}') { block = ''; continue; }
    const m = /^\s*([A-Za-z0-9_]+)\s*:\s*([a-z0-9]+)\s*=\s*(.*?)\s*;?\s*$/.exec(line);
    if (m) map.set(`${block}${m[1]}:${m[2]}`, m[3]);
  }
  return map;
}

export function writeSetup(name, map) {
  const top = [], blocks = new Map();
  for (const [key, value] of map) {
    const cut = key.indexOf('/');
    if (cut < 0) { top.push(`          ${key}=${value}`); continue; }
    const b = key.slice(0, cut);
    if (!blocks.has(b)) blocks.set(b, []);
    blocks.get(b).push(`            ${key.slice(cut + 1)}=${value}`);
  }
  const out = [`        ${name}{`, ...top];
  for (const [b, rows] of blocks) out.push('', `          ${b}{`, ...rows, '          }');
  out.push('        }');
  return out;
}

/** Whether readSetup and writeSetup keep every line of a setup. If not, the file is refused, so that nothing gets lost. */
function isPlain({ name, raw }) {
  const tidy = (lines) => lines.map((l) => l.replace(/\s|;\s*$/g, '').replace(/^"([^"]*)"\{/, '$1{')).filter(Boolean).sort().join('\n');
  let depth = 0;
  for (const l of raw) { if (OPEN.test(l)) { if (/\{\}\s*$/.test(l)) continue; if (++depth > 2) return false; } else if (l.trim() === '}') depth--; }
  return tidy(raw) === tidy(writeSetup(name, readSetup(raw.slice(1, -1))));
}

export const setupOf = (setup) => readSetup(setup.raw.slice(1, -1));
export const unquote = (v) => (v || '').replace(/^"([^]*)"$/, '$1');
export const sightOf = (map) => utf8(unquote(map.get('crosshair:t')));

/**
 * Apply one change to one account.
 *   slots:    Set of "country_usa_1" style names to change.
 *   sight:    the sight they switch to, or null to leave the choice of sight alone.
 *   fields:   Map of setup keys to value text, written to the same setups. The rest of a setup stays.
 * In game, a tank's own setup beats the one of its rank. So with a sight, such a tank gets
 * a copy of the whole setup of its rank. Without a sight it gets the fields and keeps the rest.
 */
export function applyChange(bin, { slots, sight = null, fields = new Map() }) {
  const doc = openSettings(bin);
  const stats = { changed: 0, created: 0, tanks: 0, unknown: 0 };
  const seen = new Set(), next = [], everything = ALL_SLOTS.every((s) => slots.has(s));
  const work = sight !== null || fields.size > 0;
  const merge = (map, isNew = false) => {
    const out = new Map(map);
    if (sight !== null) out.set('crosshair:t', `"${binOf(sight)}"`);
    else if (isNew) out.set('crosshair:t', '""'); // the default sight
    for (const [k, v] of fields) out.set(k, v);
    return out;
  };
  const differs = (a, b) => a.size !== b.size || [...b].some(([k, v]) => a.get(k) !== v);

  const ranks = new Map(doc.setups.filter((s) => slots.has(s.name)).map((s) => [s.name, setupOf(s)]));
  for (const setup of doc.setups) {
    const isRank = setup.name.startsWith('country_'), slot = isRank ? setup.name : unitSlot(setup.name);
    if (isRank) seen.add(slot);
    // The rank of a tank that is newer than data.js is not known.
    const hit = slots.has(slot) || (!isRank && !slot && everything);
    if (!isRank && !slot && !everything && work) stats.unknown++;
    const old = setupOf(setup), from = !isRank && slot && sight !== null ? ranks.get(slot) || new Map() : old;
    const now = hit && work ? merge(from) : old;
    if (!differs(old, now)) { next.push(setup); continue; }
    stats[isRank ? 'changed' : 'tanks']++;
    next.push({ name: setup.name, raw: writeSetup(setup.name, now) });
  }
  for (const slot of slots) {
    if (seen.has(slot) || !work) continue;
    stats.created++;
    next.push({ name: slot, raw: writeSetup(slot, merge(new Map(), true)) });
  }
  const touched = stats.changed + stats.created + stats.tanks > 0;
  return { text: touched ? closeSettings(doc, next) : bin, touched, stats };
}

// ---- sight files ----

/** Parse BLK text into [{name, type, value} | {name, items}]. */
export function parseBlk(text) {
  const re = /\/\/[^\n]*|\/\*[^]*?\*\/|"((?:[^"\\~\n]|[\\~].)*)"|'((?:[^'\\~\n]|[\\~].)*)'|[{};=:]|[^\s{};=:"']+/g;
  const root = { name: '', items: [] }, stack = [root];
  const src = text.replace(/^\uFEFF/, '');
  let word = null, m;
  while ((m = re.exec(src))) {
    const t = m[0];
    if (t.startsWith('//') || t.startsWith('/*')) continue;
    if (t === '{') {
      const node = { name: word || '', items: [] };
      stack[stack.length - 1].items.push(node);
      stack.push(node);
      word = null;
    } else if (t === '}') {
      if (stack.length > 1) stack.pop();
      word = null;
    } else if (t === ':' && word) {
      const head = /\s*([a-z0-9]+)\s*=[ \t]*/y;
      head.lastIndex = re.lastIndex;
      const h = head.exec(src);
      if (!h) { word = null; continue; }
      let at = head.lastIndex, value;
      const str = /"((?:[^"\\~\n]|[\\~].)*)"|'((?:[^'\\~\n]|[\\~].)*)'/y;
      str.lastIndex = at;
      const s = str.exec(src);
      if (s) { value = s[1] ?? s[2]; at = str.lastIndex; } else {
        const v = /[^;\n\r}]*/y;
        v.lastIndex = at;
        value = v.exec(src)[0];
        const c = value.indexOf('//');
        if (c >= 0) value = value.slice(0, c);
        at = v.lastIndex;
        value = value.trim();
      }
      re.lastIndex = at;
      stack[stack.length - 1].items.push({ name: word, type: h[1], value });
      word = null;
    } else if (t !== ';' && t !== '=' && t !== ':') word = m[1] ?? m[2] ?? t;
  }
  return root;
}

/** 'preset' for a saved sight preset, 'sight' for a reticle, or null. */
export function kindOf(text) {
  if (/^\s*crosshair:t\s*=/m.test(text)) return 'preset';
  return /\b(drawLines|drawQuads|drawTexts|drawCircles|crosshair_distances|crosshair_hor_ranges|crosshairColor)\b/.test(text) ? 'sight' : null;
}
