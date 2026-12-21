import * as C from './core.js';
import { SECTIONS, FIELD_KEYS } from './fields.js';
import { BUILTIN } from './data.js';
import { buildSight, drawSight } from './preview.js';
import { fromDrop, fromPicker, fromInput, writeFile } from './files.js';
import { makeZip } from './zip.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const KEEP = '\0keep';
const LABELS = new Map(BUILTIN);
const label = (name) => (name === '' ? 'Default sight' : LABELS.get(name) || name);
const store = (() => { try { return JSON.parse(localStorage.getItem('names')) || {}; } catch { return {}; } })();

const S = {
  accounts: new Map(),  // uid -> { uid, read, dir, root, modified, setups, sights: Set, picked, error }
  sights: new Map(),    // name -> { name, read, model }
  presets: new Map(),   // name -> setup Map
  last: null,
  sight: KEEP,
  values: new Map(SECTIONS.flatMap(([, f]) => f.map(([k, , , d]) => [k, d]))),
  on: new Set(),
  slots: new Set(C.ALL_SLOTS),
  mode: 'day',
};

// ---- loading ----

const say = (id, text) => { $('err').textContent = ''; $('note').textContent = ''; if (id) $(id).textContent = text; };

async function load(files) {
  let sights = 0, skipped = 0, accounts = 0;
  for (const f of files) {
    const parts = f.path.split('/'), file = parts.pop();
    const at = parts.lastIndexOf('production');
    const uid = at >= 0 ? parts[at - 1] ?? '' : null;
    if (file === 'lastlogin.blk') {
      S.last = /uid:i64\s*=\s*(\d+)/.exec(C.toBin(await f.read()))?.[1] || S.last;
      continue;
    }
    if (file === 'global.blk' && at === parts.length - 1 && !f.zip) {
      if (!/^\d*$/.test(uid)) continue; // "last" is the game's own copy
      const id = uid || 'production';
      const a = { uid: id, read: f.read, dir: f.dir, root: f.root, modified: f.modified, sights: S.accounts.get(id)?.sights || new Set(), picked: true, setups: new Map(), error: '' };
      try { a.setups = readSetups(C.toBin(await f.read())); } catch (e) { a.error = e.message; a.picked = false; }
      S.accounts.set(id, a);
      accounts++;
      continue;
    }
    if (!/\.blk$/i.test(file)) continue;
    const us = parts.lastIndexOf('UserSights');
    if (at >= 0 && us < 0) continue; // the game's own settings
    if (parts.includes('dev') || parts.includes('last')) continue;
    const folder = us >= 0 ? parts[us + 1] : parts.at(-1);
    if (us >= 0 && folder && folder !== 'all_tanks' && folder !== 'tank_sight_presets') { skipped++; continue; }
    const name = file.replace(/\.blk$/i, '');
    const bytes = await f.read();
    if (bytes.length > 64e6 || bytes[0] < 9) { skipped++; continue; }
    const text = new TextDecoder().decode(bytes), kind = C.kindOf(text);
    if (kind === 'preset') S.presets.set(name, C.readSetup(C.toBin(bytes).split(/\r?\n/)));
    else if (kind === 'sight') {
      if (!S.sights.has(name)) { S.sights.set(name, { name, bytes }); sights++; }
      if (uid !== null && us >= 0) (S.pending ??= []).push([uid || 'production', name]);
    } else skipped++;
  }
  for (const [uid, name] of S.pending || []) S.accounts.get(uid)?.sights.add(name);
  if (S.last && accounts) for (const a of S.accounts.values()) a.picked = !a.error && (S.accounts.size === 1 || !S.accounts.has(S.last) || a.uid === S.last);
  if (!S.accounts.size && !S.sights.size) { say('err', 'No sight settings or sights found. Drop the Saves folder that holds one numbered folder per account.'); return; }
  document.body.classList.add('loaded');
  $('work').hidden = false;
  $('paths').hidden = S.accounts.size > 0;
  const got = [accounts && `${accounts} account${accounts > 1 ? 's' : ''}`, sights && `${sights} new sight${sights > 1 ? 's' : ''}`].filter(Boolean).join(' and ') || 'nothing new';
  say(S.accounts.size ? 'note' : 'err', S.accounts.size
    ? `Loaded ${got}.${skipped ? ` ${skipped} other file${skipped > 1 ? 's' : ''} skipped.` : ''}`
    : `Loaded ${got}. The choice of sight per rank is not in the UserSights folder. Drop the Saves folder too, so that it can be changed.`);
  renderAll();
}

function readSetups(bin) {
  return new Map(C.openSettings(bin).setups.map((s) => [s.name, C.setupOf(s)]));
}

async function run(job) {
  try { await job(); } catch (e) {
    if (e.name === 'AbortError') return;
    say('err', e.name === 'NotReadableError' || e.name === 'NotFoundError' ? 'A file changed or moved since you added it. Drop the Saves folder again.' : e.message || String(e));
  }
}

for (const t of ['dragenter', 'dragover']) addEventListener(t, (e) => { e.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('over');
  const files = fromDrop(e.dataTransfer);
  run(async () => load(await files));
});
$('pick').onclick = () => (window.showDirectoryPicker ? run(async () => load(await fromPicker())) : $('dirInput').click());
$('pickFiles').onclick = () => $('fileInput').click();
for (const id of ['dirInput', 'fileInput']) $(id).onchange = (e) => run(async () => { const list = await fromInput(e.target.files); e.target.value = ''; await load(list); });
$('paths').onclick = async (e) => {
  if (e.target.tagName !== 'BUTTON') return;
  try { await navigator.clipboard.writeText(e.target.closest('tr').querySelector('code').textContent); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select the path and copy it'; }
};

// ---- sights and preview ----

const model = (s) => (s.model ??= buildSight(new TextDecoder().decode(s.bytes)));
const colorOf = (key) => S.values.get(key).split(',').map(Number);
const MODES = [['day', 'Day', 'crosshairColor:c'], ['light', 'Backlight', 'crosshairLightColor:c'], ['nv', 'NV', 'crosshairNvColor:c'], ['thermal', 'Thermal', 'crosshairThermalColor:c']];

const seen = new IntersectionObserver((list) => {
  for (const { isIntersecting, target } of list) {
    if (!isIntersecting) continue;
    seen.unobserve(target);
    drawSight(target, model(S.sights.get(target.dataset.name)));
  }
}, { root: $('sights'), rootMargin: '200px' });

function renderSights() {
  const q = $('find').value.trim().toLowerCase(), box = $('sights');
  seen.disconnect();
  const card = (name, pic, text) => {
    const b = el('button', { type: 'button', className: 'sight', title: text, onclick: () => { S.sight = name; renderSights(); renderPreview(); renderReview(); } }, pic, el('b', { textContent: text }));
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', S.sight === name);
    return b;
  };
  const cards = [];
  if (!q) cards.push(card(KEEP, el('div', { className: 'blank', textContent: 'Change only the settings below' }), 'Keep current sights'));
  for (const s of [...S.sights.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!s.name.toLowerCase().includes(q)) continue;
    const c = el('canvas', { width: 320, height: 180 });
    c.dataset.name = s.name;
    seen.observe(c);
    cards.push(card(s.name, c, s.name));
  }
  for (const [name, text] of [['', 'Default sight'], ...BUILTIN]) {
    if (text.toLowerCase().includes(q) || name.includes(q)) cards.push(card(name, el('div', { className: 'blank', textContent: 'Built into the game' }), text));
  }
  const top = box.scrollTop;
  box.replaceChildren(...cards);
  box.scrollTop = top;
}
$('find').oninput = renderSights;

$('modes').append(...MODES.map(([id, text]) => {
  const b = el('button', { type: 'button', textContent: text, onclick: () => { S.mode = id; renderPreview(); } });
  b.dataset.mode = id;
  return b;
}));
function renderPreview() {
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === S.mode);
  const s = S.sights.get(S.sight);
  drawSight($('view'), s ? model(s) : null, { mode: S.mode, color: colorOf(MODES.find(([m]) => m === S.mode)[2]), hud: new Map([...S.values].filter(([k]) => S.on.has(k))) });
}

// ---- settings ----

const hex = (v) => '#' + v.split(',').slice(0, 3).map((n) => Math.max(0, Math.min(255, +n || 0)).toString(16).padStart(2, '0')).join('');
const alpha = (v) => Number(v.split(',')[3] ?? 255);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ');

function control(key, name, kind) {
  const v = S.values.get(key), set = (value) => { S.values.set(key, value); S.on.add(key); fieldChanged(key); };
  if (kind === 'color') {
    const col = el('input', { type: 'color', value: hex(v), ariaLabel: name });
    const a = el('input', { type: 'number', min: 0, max: 100, value: Math.round(alpha(v) / 2.55), title: 'Opacity in percent', ariaLabel: `${name}, opacity in percent` });
    col.oninput = () => { if (+a.value === 0) a.value = 100; set(`${rgb(col.value)}, ${Math.round(a.value * 2.55)}`); };
    a.onchange = () => { a.value = Math.max(0, Math.min(100, Math.round(+a.value || 0))); set(`${rgb(col.value)}, ${Math.round(a.value * 2.55)}`); };
    return [col, a, '%'];
  }
  if (kind === 'point') {
    const [x, y] = v.split(',').map((n) => +n);
    const mk = (n, axis) => el('input', { type: 'number', step: 'any', value: n, ariaLabel: `${name}, ${axis}`, onchange: () => set(`${+X.value || 0}, ${+Y.value || 0}`) });
    const X = mk(x, 'horizontal'), Y = mk(y, 'vertical');
    return [X, Y];
  }
  if (kind === 'int') {
    const n = el('input', { type: 'number', step: 1, value: v, ariaLabel: name, onchange: () => set(String(Math.round(+n.value || 0))) });
    return [n];
  }
  const opts = kind === 'bool' ? [['yes', 'On'], ['no', 'Off']] : [...kind];
  if (!opts.some(([o]) => o === v)) opts.push([v, C.unquote(v) || 'Default']);
  const s = el('select', { ariaLabel: name, onchange: () => set(s.value) }, ...opts.map(([o, t]) => el('option', { value: o, textContent: t })));
  s.value = v;
  return [s];
}

const rows = new Map(), heads = [];
function renderFields() {
  const open = [...$('fields').children].map((d) => d.open);
  rows.clear();
  heads.length = 0;
  $('fields').replaceChildren(...SECTIONS.map(([title, fields], i) => {
    const keys = fields.map(([k]) => k);
    const all = el('input', { type: 'checkbox', ariaLabel: `Write all: ${title}` }), count = el('span');
    all.onclick = (e) => e.stopPropagation();
    all.onchange = () => { for (const k of keys) S.on[all.checked ? 'add' : 'delete'](k); fieldChanged(); };
    heads.push({ keys, all, count });
    return el('details', { open: open[i] ?? i === 0 }, el('summary', {}, all, title, count),
      el('div', { className: 'rows' }, ...fields.map(([key, name, kind], n) => {
        const box = el('input', { type: 'checkbox', id: `f${i}_${n}` });
        box.onchange = () => { S.on[box.checked ? 'add' : 'delete'](key); fieldChanged(); };
        const row = el('div', { className: 'field' }, box, el('label', { htmlFor: box.id, textContent: name }), el('div', { className: 'ctl' }, ...control(key, name, kind)));
        rows.set(key, { row, box });
        return row;
      })));
  }));
  fieldChanged();
}
function fieldChanged() {
  for (const [key, { row, box }] of rows) { box.checked = S.on.has(key); row.classList.toggle('off', !box.checked); }
  for (const { keys, all, count } of heads) {
    const n = keys.filter((k) => S.on.has(k)).length;
    all.checked = n === keys.length;
    all.indeterminate = n > 0 && n < keys.length;
    count.textContent = n ? `${n} of ${keys.length}` : 'not changed';
  }
  renderPreview();
  renderReview();
}
$('untick').onclick = () => { S.on.clear(); fieldChanged(); };

const slotText = (name) => {
  const m = /^country_(\w+)_(\d)$/.exec(name);
  return m ? `${C.NATIONS.find(([n]) => n === m[1])?.[1] || m[1]}, rank ${roman(+m[2])}` : name;
};
const roman = (n) => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][n];
const accName = (uid) => store[uid] || uid;

function renderSource() {
  const groups = [];
  if (S.presets.size) groups.push(el('optgroup', { label: 'Saved presets' }, ...[...S.presets.keys()].sort().map((n) => el('option', { value: 'p/' + n, textContent: n }))));
  for (const a of sortedAccounts()) {
    if (a.setups.size) groups.push(el('optgroup', { label: accName(a.uid) }, ...[...a.setups].map(([n, m]) => el('option', { value: `${a.uid}/${n}`, textContent: `${slotText(n)}: ${label(C.sightOf(m))}` }))));
  }
  $('source').replaceChildren(el('option', { value: '', textContent: 'Choose a saved setup' }), ...groups);
}
$('source').onchange = (e) => {
  const v = e.target.value, cut = v.indexOf('/'), name = v.slice(cut + 1);
  const map = v.startsWith('p/') ? S.presets.get(name) : S.accounts.get(v.slice(0, cut))?.setups.get(name);
  if (!map) return;
  S.on.clear();
  for (const [k, val] of map) if (FIELD_KEYS.has(k)) { S.values.set(k, val); S.on.add(k); }
  const sight = C.sightOf(map);
  S.sight = sight === '' || S.sights.has(sight) || LABELS.has(sight) ? sight : KEEP;
  say(S.sight === KEEP ? 'err' : null, S.sight === KEEP ? `Settings copied. The sight "${label(sight)}" was not found in your files, so the current sights are kept.` : '');
  renderFields();
  renderSights();
  renderPreview();
};

// ---- targets ----

const sortedAccounts = () => [...S.accounts.values()].sort((a, b) => (b.uid === S.last) - (a.uid === S.last) || b.modified - a.modified);
const picked = () => sortedAccounts().filter((a) => a.picked && !a.error);

function flip(list) {
  const add = !list.every((s) => S.slots.has(s));
  for (const s of list) S.slots[add ? 'add' : 'delete'](s);
  renderGrid();
  renderReview();
}
function renderGrid() {
  const acc = picked();
  const head = el('tr', {}, el('th'), ...C.RANKS.map((r) => el('th', {}, el('button', { type: 'button', className: 'top', textContent: roman(r), title: `Rank ${roman(r)}, all nations`, onclick: () => flip(C.ALL_SLOTS.filter((s) => s.endsWith('_' + r))) }))));
  const body = C.NATIONS.map(([n, text]) => el('tr', {},
    el('td', {}, el('button', { type: 'button', className: 'name', textContent: text, onclick: () => flip(C.ALL_SLOTS.filter((s) => s.startsWith(`country_${n}_`))) })),
    ...C.RANKS.map((r) => {
      const td = el('td');
      if (!C.hasSlot(n, r)) return td;
      const slot = `country_${n}_${r}`, saved = acc.filter((a) => a.setups.has(slot));
      const names = [...new Set(saved.map((a) => label(C.sightOf(a.setups.get(slot)))))];
      const b = el('button', { type: 'button', textContent: roman(r), className: saved.length ? 'has' : '', title: `${text}, rank ${roman(r)}: ${names.join(', ') || 'no saved setup'}`, onclick: () => flip([slot]) });
      b.setAttribute('aria-pressed', S.slots.has(slot));
      b.setAttribute('aria-label', b.title);
      td.append(b);
      return td;
    })));
  $('grid').replaceChildren(head, ...body);
}
$('allSlots').onclick = () => { S.slots = new Set(C.ALL_SLOTS); renderGrid(); renderReview(); };
$('noSlots').onclick = () => { S.slots.clear(); renderGrid(); renderReview(); };

function renderFilter() {
  const old = $('filter').value, used = new Set();
  for (const a of S.accounts.values()) for (const m of a.setups.values()) used.add(C.sightOf(m));
  $('filter').replaceChildren(
    el('option', { value: 'all', textContent: 'Every selected rank' }),
    el('option', { value: 'custom', textContent: 'Only setups with a custom sight' }),
    el('option', { value: 'builtin', textContent: 'Only setups with a built-in sight' }),
    el('optgroup', { label: 'Only setups with this sight' }, ...[...used].sort().map((n) => el('option', { value: '=' + n, textContent: label(n) }))));
  $('filter').value = old;
  if (!$('filter').value) $('filter').value = 'all';
}
const isBuiltin = (n) => n === '' || C.BUILTIN_NAMES.has(n);
const FILTERS = { all: null, custom: (n) => !isBuiltin(n), builtin: isBuiltin };
const filter = () => { const v = $('filter').value; return v in FILTERS ? FILTERS[v] : (n) => '=' + n === v; };
for (const id of ['filter', 'vehicles', 'copyAll']) $(id).onchange = () => renderReview();

function renderAccounts() {
  $('accounts').replaceChildren(...sortedAccounts().map((a) => {
    const box = el('input', { type: 'checkbox', id: 'a' + a.uid, checked: a.picked, disabled: !!a.error, onchange: () => { a.picked = box.checked; renderGrid(); renderReview(); } });
    const info = a.error || [a.uid === S.last && 'last login', a.modified && new Date(a.modified).toLocaleDateString(), `${a.setups.size} setups`].filter(Boolean).join(', ');
    const name = el('input', { type: 'text', value: store[a.uid] || '', placeholder: 'Name', ariaLabel: `Name for account ${a.uid}`, maxLength: 40 });
    name.onchange = () => {
      store[a.uid] = name.value.trim();
      if (!store[a.uid]) delete store[a.uid];
      try { localStorage.setItem('names', JSON.stringify(store)); } catch { /* private window */ }
      renderSource();
      renderReview();
    };
    return el('div', { className: 'acc' }, box, el('label', { htmlFor: box.id }, a.uid, el('span', { className: a.error ? 'bad' : '', textContent: info })), name);
  }));
}
for (const [id, on] of [['allAcc', true], ['noAcc', false]]) $(id).onclick = () => { for (const a of S.accounts.values()) a.picked = on && !a.error; renderAccounts(); renderGrid(); renderReview(); };

// ---- result ----

function change() {
  const fields = new Map([...S.values].filter(([k]) => S.on.has(k)));
  if (S.sight !== KEEP) fields.set('crosshair:t', `"${C.binOf(S.sight)}"`);
  return { fields, slots: S.slots, filter: filter(), vehicles: $('vehicles').value };
}
function newSights(a) {
  const want = $('copyAll').checked ? [...S.sights.keys()] : S.sights.has(S.sight) ? [S.sight] : [];
  return want.filter((n) => !a.sights.has(n));
}

let timer;
function renderReview() { clearTimeout(timer); timer = setTimeout(() => run(review), 60); }
async function review() {
  const acc = picked(), ch = change(), out = [];
  let any = false;
  for (const a of acc) {
    const { stats: s, touched } = C.applyChange(C.toBin(await a.read()), ch), add = newSights(a).length;
    any ||= touched || add > 0;
    const v = [s.vehiclesChanged && `${s.vehiclesChanged} changed`, s.vehiclesRemoved && `${s.vehiclesRemoved} removed`, s.vehiclesKept && `${s.vehiclesKept} left alone`, s.vehiclesUnknown && `${s.vehiclesUnknown} not recognized`].filter(Boolean).join(', ') || 'none';
    out.push(el('tr', {}, el('td', { textContent: accName(a.uid) }), el('td', { textContent: `${s.changed} changed, ${s.created} new, ${s.same} already set` }), el('td', { textContent: v }), el('td', { textContent: add ? `${add} added` : 'none needed' })));
  }
  $('summary').replaceChildren(el('tr', {}, ...['Account', 'Nation and rank setups', 'Single vehicles', 'Sight files'].map((t) => el('th', { textContent: t }))),
    ...(out.length ? out : [el('tr', {}, el('td', { colSpan: 4, className: 'dim', textContent: S.accounts.size ? 'Select at least one account.' : 'Drop the Saves folder to load your accounts.' }))]));
  const direct = acc.length > 0 && acc.every((a) => a.dir);
  $('save').hidden = !direct;
  $('zip').classList.toggle('main', !direct);
  $('save').disabled = $('zip').disabled = !any;
  $('how').textContent = !any ? 'Nothing to change yet. Choose a sight or tick a setting.'
    : direct ? 'A dated backup of each settings file is saved next to it.' : 'Extract the ZIP into the Saves folder and replace the files. It includes a dated backup of each settings file.';
}

const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/** Files are read again here, so a change made by the game since loading is not lost. */
async function build(a, when) {
  const old = await a.read(), { text, touched } = C.applyChange(C.toBin(old), change());
  return {
    settings: touched ? [[`global.blk.bak-${when}`, old], ['global.blk', C.fromBin(text)]] : [],
    sights: newSights(a).map((n) => [n + '.blk', S.sights.get(n).bytes]),
  };
}

$('zip').onclick = () => run(async () => {
  const when = stamp(), files = [];
  for (const a of picked()) {
    const base = a.uid === 'production' ? 'production/' : `${a.uid}/production/`, { settings, sights } = await build(a, when);
    for (const [n, bytes] of settings) files.push({ path: base + n, bytes });
    for (const [n, bytes] of sights) files.push({ path: `${base}UserSights/all_tanks/${n}`, bytes });
  }
  const url = URL.createObjectURL(makeZip(files));
  el('a', { href: url, download: `SightSyncer-${when}.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  say('note', 'ZIP created. Close War Thunder, extract it into the Saves folder and replace the files. Then start the game.');
});

$('save').onclick = () => run(async () => {
  const acc = picked();
  for (const root of new Set(acc.map((a) => a.root))) {
    if (await root.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('The browser did not get permission to write. Use the ZIP instead.');
  }
  $('save').disabled = true;
  const when = stamp();
  let done = 0;
  for (const a of acc) {
    const { settings, sights } = await build(a, when);
    if (sights.length) {
      const dir = await (await a.dir.getDirectoryHandle('UserSights', { create: true })).getDirectoryHandle('all_tanks', { create: true });
      for (const [n, bytes] of sights) { await writeFile(dir, n, bytes); a.sights.add(n.replace(/\.blk$/, '')); }
    }
    for (const [n, bytes] of settings) await writeFile(a.dir, n, bytes);
    a.setups = readSetups(C.toBin(await a.read()));
    done++;
  }
  say('note', `Saved ${done} account${done > 1 ? 's' : ''}. Start War Thunder to see the sights.`);
  renderAll();
});

function renderAll() {
  renderSights();
  renderAccounts();
  renderSource();
  renderFilter();
  renderGrid();
  renderFields();
}
