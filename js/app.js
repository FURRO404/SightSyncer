import * as C from './core.js';
import { SECTIONS, MODES, DEFAULTS, keysOf } from './fields.js';
import * as helper from './helper.js';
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
const COLORS = ['#e8b04a', '#62a8f5', '#5fcb86', '#f2705f', '#c78bf0', '#4fd0d0', '#f08bbd', '#b9d255', '#ff9a5c', '#a7b4ff'];
const LABELS = new Map(BUILTIN);
const label = (name) => (name === '' ? 'Default sight' : LABELS.get(name) || name);
const S = {
  accounts: new Map(),  // uid -> { uid, read, dir, root, modified, path, setups, sights: Set, picked, error }
  sights: new Map(),    // name -> { name, read, model }
  presets: new Map(),   // name -> setup Map
  last: null,
  chosen: [],           // names of the selected sights
  brush: null,          // the selected sight that a click on a rank assigns
  shown: null,          // the sight in the preview
  ranks: new Map(),     // "country_usa_1" -> name of the sight it gets
  edits: new Map(),     // setup key -> new value
  base: new Map(),      // setup key -> { value, mixed } as saved now
  tab: 0,
  helper: false,
  mode: 'day',
};

// ---- loading ----

const say = (id, text) => { $('err').textContent = ''; $('note').textContent = ''; if (id) $(id).textContent = text; };

// The same sight is often in many accounts. One copy is enough.
const kindKnown = (name, us, parts) => us >= 0 && parts[us + 1] === 'all_tanks' && S.sights.has(name);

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
      const a = { uid: id, read: f.read, path: f.path, dir: f.dir, root: f.root, modified: f.modified, sights: S.accounts.get(id)?.sights || new Set(), picked: true, setups: new Map(), error: '' };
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
    if (kindKnown(name, us, parts)) { if (uid !== null) (S.pending ??= []).push([uid || 'production', name]); continue; }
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
  $('helper').hidden = S.helper || canSave();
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
for (const id of ['paths', 'helper']) $(id).addEventListener('click', async (e) => {
  if (e.target.tagName !== 'BUTTON' || e.target.id) return;
  try { await navigator.clipboard.writeText(e.target.closest('tr, p').querySelector('code').textContent); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select the text and copy it'; }
});

const canSave = () => 'showDirectoryPicker' in window;
async function connect() {
  const hint = setTimeout(() => say('note', 'Waiting for the helper. If the browser asks to let this site reach apps on this device, allow it.'), 700);
  try { await link(); } finally { clearTimeout(hint); }
}
async function link() {
  const files = await helper.files();
  S.helper = true;
  S.accounts.clear();
  try { localStorage.setItem('helper', '1'); } catch { /* private window */ }
  await load(files);
  $('live').hidden = false;
  $('live').textContent = 'Connected to the helper. Apply saves straight into the game folder.';
}
$('connect').onclick = () => run(connect);
$('helper').hidden = canSave();
// Only after an earlier Connect, so that new visitors get no permission question.
if (localStorage.getItem('helper')) connect().catch(() => { say(); $('helper').hidden = false; });

// ---- sights and preview ----

const model = (s) => (s.model ??= buildSight(new TextDecoder().decode(s.bytes)));
const value = (key) => S.edits.get(key) ?? S.base.get(key)?.value ?? DEFAULTS.get(key);
const colorOf = (key) => value(key).split(',').map(Number);

const seen = new IntersectionObserver((list) => {
  for (const { isIntersecting, target } of list) {
    if (!isIntersecting) continue;
    seen.unobserve(target);
    drawSight(target, model(S.sights.get(target.dataset.name)));
  }
}, { root: $('sights'), rootMargin: '200px' });

const tint = (name) => COLORS[S.chosen.indexOf(name) % COLORS.length] || '';
const tinted = (node, name) => { node.style.setProperty('--c', tint(name)); return node; };

function toggleSight(name) {
  if (S.chosen.includes(name)) {
    S.chosen = S.chosen.filter((n) => n !== name);
    for (const [slot, n] of S.ranks) if (n === name) S.ranks.delete(slot);
    if (S.brush === name) S.brush = S.chosen.at(-1) ?? null;
  } else {
    S.chosen.push(name);
    S.brush = S.shown = name;
  }
  markSights();
  renderGrid();
  retarget();
}
function markSights() {
  for (const b of document.querySelectorAll('[data-sight]')) { b.setAttribute('aria-pressed', S.chosen.includes(b.dataset.sight)); tinted(b, b.dataset.sight); }
  $('chosen').textContent = `${S.chosen.length} selected`;
  $('noSights').disabled = !S.chosen.length;
}
$('noSights').onclick = () => { S.chosen = []; S.brush = null; S.ranks.clear(); markSights(); renderGrid(); retarget(); };

function renderSights() {
  const q = $('find').value.trim().toLowerCase();
  seen.disconnect();
  const pick = (name, text, ...kids) => {
    const b = el('button', { type: 'button', title: text, onclick: () => toggleSight(name) }, ...kids);
    b.dataset.sight = name;
    return b;
  };
  const cards = [];
  for (const s of [...S.sights.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!s.name.toLowerCase().includes(q)) continue;
    const c = el('canvas', { width: 320, height: 180 });
    c.dataset.name = s.name;
    seen.observe(c);
    const b = pick(s.name, s.name, c, el('b', { textContent: s.name }));
    b.className = 'sight';
    cards.push(b);
  }
  $('sights').replaceChildren(...(cards.length ? cards : [el('p', { className: 'dim', textContent: S.sights.size ? 'No sight has this name.' : 'No custom sights yet. Add .blk or .zip files at the top.' })]));
  $('builtins').replaceChildren(...[['', 'Default sight'], ...BUILTIN].filter(([n, t]) => t.toLowerCase().includes(q) || n.includes(q)).map(([n, t]) => pick(n, t, t)));
  markSights();
}
$('find').oninput = renderSights;

$('modes').append(...MODES.map(([id, text]) => {
  const b = el('button', { type: 'button', textContent: text, onclick: () => { S.mode = id; renderPreview(); } });
  b.dataset.mode = id;
  return b;
}));
function renderPreview() {
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === S.mode);
  const s = S.sights.get(S.shown);
  $('viewName').textContent = S.shown === null ? 'Preview' : label(S.shown);
  const hud = new Map([...DEFAULTS.keys()].filter((k) => S.edits.has(k) || S.base.has(k)).map((k) => [k, value(k)]));
  drawSight($('view'), s ? model(s) : null, { mode: S.mode, color: colorOf(SECTIONS[0].colors[0][1][MODES.findIndex(([m]) => m === S.mode)]), hud });
}

// ---- settings ----

const hex = (v) => '#' + v.split(',').slice(0, 3).map((n) => Math.max(0, Math.min(255, +n || 0)).toString(16).padStart(2, '0')).join('');
const alpha = (v) => Number(v.split(',')[3] ?? 255);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ');

function control(key, name, kind, opacity) {
  const v = value(key), set = (x) => { S.edits.set(key, x); edited(key); };
  if (kind === 'color') {
    const col = el('input', { type: 'color', value: hex(v), ariaLabel: name });
    if (!opacity) { col.oninput = () => set(`${rgb(col.value)}, 255`); return [col]; }
    const a = el('input', { type: 'number', min: 0, max: 100, value: Math.round(alpha(v) / 2.55), title: 'Opacity in percent. 0 is invisible.', ariaLabel: `${name}, opacity in percent` });
    col.oninput = () => { if (+a.value === 0) a.value = 100; set(`${rgb(col.value)}, ${Math.round(a.value * 2.55)}`); };
    a.onchange = () => { a.value = Math.max(0, Math.min(100, Math.round(+a.value || 0))); set(`${rgb(col.value)}, ${Math.round(a.value * 2.55)}`); };
    return [col, a, '%'];
  }
  if (kind === 'point') {
    const [x, y] = v.split(',').map((n) => +n);
    const mk = (n, axis) => el('input', { type: 'number', step: 'any', value: n, title: axis, ariaLabel: `${name}, ${axis}`, onchange: () => set(`${+X.value || 0}, ${+Y.value || 0}`) });
    const X = mk(x, 'horizontal'), Y = mk(y, 'vertical');
    return ['X', X, 'Y', Y];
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

/** What the selected ranks and accounts have saved now, and whether they differ. */
function readBase() {
  const count = new Map(), fromVehicles = vehicles() === 'update', slots = S.ranks.size ? [...S.ranks.keys()] : C.ALL_SLOTS;
  let total = 0;
  for (const a of picked()) {
    for (const slot of slots) { total++; if (a.setups.has(slot)) tally(count, a.setups.get(slot)); }
    if (fromVehicles) for (const [n, m] of a.setups) if (S.ranks.has(C.unitSlot(n))) { total++; tally(count, m); }
  }
  S.base = new Map([...count].map(([k, c]) => {
    const [v, n] = [...c].sort((x, y) => y[1] - x[1])[0];
    return [k, { value: v, mixed: n < total }];
  }));
}
function tally(count, map) {
  for (const [k, v] of map) {
    if (!DEFAULTS.has(k)) continue;
    if (!count.has(k)) count.set(k, new Map());
    count.get(k).set(v, (count.get(k).get(v) || 0) + 1);
  }
}

const states = new Map();
function showState(key) {
  const { box, note } = states.get(key) || {};
  if (!box) return;
  const base = S.base.get(key), on = S.edits.has(key);
  box.classList.toggle('edited', on);
  if (on) note.replaceChildren(el('button', { type: 'button', textContent: 'Undo', onclick: () => { S.edits.delete(key); renderPane(); after(); } }));
  else if (base && !base.mixed) note.replaceChildren();
  else note.replaceChildren(base ? 'Not the same on all ranks ' : 'Not set yet ', el('button', { type: 'button', textContent: 'Use this', onclick: () => { S.edits.set(key, value(key)); edited(key); } }));
}
function edited(key) { showState(key); after(); }
function after() { renderTabs(); renderPreview(); renderReview(); }

function renderTabs() {
  $('tabs').replaceChildren(...SECTIONS.map((sec, i) => {
    const n = keysOf(sec).filter((k) => S.edits.has(k)).length;
    const b = el('button', { type: 'button', onclick: () => { S.tab = i; renderTabs(); renderPane(); } }, sec.title, ...(n ? [el('i', { textContent: n, title: `${n} edited` })] : []));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', S.tab === i);
    return b;
  }));
}
function renderPane() {
  const sec = SECTIONS[S.tab], out = [el('h3', { textContent: sec.title }), el('p', { className: 'dim', textContent: sec.about })];
  states.clear();
  for (const [name, keys, , opacity] of sec.colors) {
    out.push(el('div', { className: 'sub', textContent: name }), el('div', { className: 'modes' }, ...keys.map((key, i) => {
      const note = el('div', { className: 'state' });
      const box = el('div', { className: 'cell' }, el('span', { textContent: MODES[i][1] }), el('div', { className: 'ctl' }, ...control(key, `${sec.title}, ${name}, ${MODES[i][1]}`, 'color', opacity)), note);
      states.set(key, { box, note });
      return box;
    })));
  }
  out.push(el('div', { className: 'sub', textContent: 'Options' }));
  for (const [key, name, kind] of sec.rows) {
    const note = el('div', { className: 'state' });
    const box = el('div', { className: 'field' }, el('span', { className: 'lab', textContent: name }), note, el('div', { className: 'ctl' }, ...control(key, `${sec.title}, ${name}`, kind, true)));
    states.set(key, { box, note });
    out.push(box);
  }
  $('pane').replaceChildren(...out);
  for (const key of states.keys()) showState(key);
}
/** Call when the selected ranks, tanks or accounts change. */
function retarget() { readBase(); renderPane(); after(); }
$('undoAll').onclick = () => { S.edits.clear(); $('source').value = ''; renderPane(); after(); };

const slotText = (name) => {
  const m = /^country_(\w+)_(\d)$/.exec(name);
  return m ? `${C.NATIONS.find(([n]) => n === m[1])?.[1] || m[1]}, rank ${roman(+m[2])}` : name;
};
const roman = (n) => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][n];

function renderSource() {
  const groups = [];
  if (S.presets.size) groups.push(el('optgroup', { label: 'Saved presets' }, ...[...S.presets.keys()].sort().map((n) => el('option', { value: 'p/' + n, textContent: n }))));
  for (const a of sortedAccounts()) {
    if (a.setups.size) groups.push(el('optgroup', { label: a.uid }, ...[...a.setups].map(([n, m]) => el('option', { value: `${a.uid}/${n}`, textContent: `${slotText(n)}: ${label(C.sightOf(m))}` }))));
  }
  $('source').replaceChildren(el('option', { value: '', textContent: 'Choose a saved setup' }), ...groups);
}
$('source').onchange = (e) => {
  const v = e.target.value, cut = v.indexOf('/'), name = v.slice(cut + 1);
  const map = v.startsWith('p/') ? S.presets.get(name) : S.accounts.get(v.slice(0, cut))?.setups.get(name);
  if (!map) return;
  S.edits = new Map([...map].filter(([k]) => DEFAULTS.has(k)));
  renderPane();
  after();
};

// ---- targets ----

const sortedAccounts = () => [...S.accounts.values()].sort((a, b) => (b.uid === S.last) - (a.uid === S.last) || b.modified - a.modified);
const picked = () => sortedAccounts().filter((a) => a.picked && !a.error);

function paint(list, on) {
  for (const slot of list) if (on) S.ranks.set(slot, S.brush); else S.ranks.delete(slot);
}
const cells = new Map();
function markCells() {
  for (const [slot, b] of cells) {
    const name = S.ranks.get(slot), on = name !== undefined;
    b.setAttribute('aria-pressed', on);
    b.style.setProperty('--c', on ? tint(name) : '');
    b.title = `${slotText(slot)}: ${on ? label(name) : 'not changed'}`;
    b.setAttribute('aria-label', b.title);
  }
}
function flip(list) {
  if (S.brush === null) return;
  paint(list, !list.every((s) => S.ranks.get(s) === S.brush));
  markCells();
  retarget();
}

// Dragging covers the rectangle between the first and the current cell.
let drag = null;
const place = (slot) => { const [, n, r] = /^country_(\w+)_(\d)$/.exec(slot); return [C.NATIONS.findIndex(([x]) => x === n), +r]; };
function dragTo(slot) {
  const [r1, c1] = place(drag.from), [r2, c2] = place(slot);
  S.ranks = new Map(drag.before);
  paint(C.ALL_SLOTS.filter((s) => { const [r, c] = place(s); return (r - r1) * (r - r2) <= 0 && (c - c1) * (c - c2) <= 0; }), drag.on);
  markCells();
}
$('grid').addEventListener('pointerdown', (e) => {
  const slot = e.target.dataset.slot;
  if (!slot || S.brush === null || e.button) return;
  e.preventDefault();
  drag = { from: slot, before: new Map(S.ranks), on: S.ranks.get(slot) !== S.brush };
  dragTo(slot);
});
addEventListener('pointermove', (e) => {
  if (!drag) return;
  const slot = document.elementFromPoint(e.clientX, e.clientY)?.dataset?.slot;
  if (slot) dragTo(slot);
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (drag) { drag = null; retarget(); } });

function renderGrid() {
  const n = S.chosen.length;
  $('gridHelp').textContent = !n ? 'Select a sight in step 1 first.'
    : n === 1 ? 'Click or drag over the ranks that get this sight. Click a nation or a rank number for the whole row or column.'
      : 'A rank can hold one sight. Pick a sight here, then click or drag over the ranks that get it.';
  $('brushes').replaceChildren(...S.chosen.map((name) => {
    const b = tinted(el('button', { type: 'button', onclick: () => { S.brush = S.shown = name; renderGrid(); renderPreview(); } }, tinted(el('span', { className: 'dot' }), name), label(name)), name);
    b.setAttribute('aria-pressed', S.brush === name);
    return b;
  }), ...(n > 1 ? [el('button', { type: 'button', textContent: 'Spread evenly', title: 'Give the selected sights to all ranks in turn', onclick: () => { C.ALL_SLOTS.forEach((s, i) => S.ranks.set(s, S.chosen[i % n])); markCells(); retarget(); } })] : []));
  cells.clear();
  const head = el('tr', {}, el('th'), ...C.RANKS.map((r) => el('th', {}, el('button', { type: 'button', className: 'top', textContent: roman(r), title: `Rank ${roman(r)}, all nations`, disabled: !n, onclick: () => flip(C.ALL_SLOTS.filter((s) => s.endsWith('_' + r))) }))));
  $('grid').replaceChildren(head, ...C.NATIONS.map(([id, text]) => el('tr', {},
    el('td', {}, el('button', { type: 'button', className: 'name', textContent: text, disabled: !n, onclick: () => flip(C.ALL_SLOTS.filter((s) => s.startsWith(`country_${id}_`))) })),
    ...C.RANKS.map((r) => {
      const td = el('td');
      if (!C.hasSlot(id, r)) return td;
      const slot = `country_${id}_${r}`;
      // The pointer events above handle the mouse. A click without one is the keyboard.
      const b = el('button', { type: 'button', textContent: roman(r), className: 'cellb', disabled: !n, onclick: (e) => { if (e.detail === 0) flip([slot]); } });
      b.dataset.slot = slot;
      cells.set(slot, b);
      td.append(b);
      return td;
    }))));
  $('allSlots').disabled = $('noSlots').disabled = !n;
  markCells();
}
$('allSlots').onclick = () => { paint(C.ALL_SLOTS, true); markCells(); retarget(); };
$('noSlots').onclick = () => { S.ranks.clear(); markCells(); retarget(); };

const vehicles = () => document.querySelector('input[name=veh]:checked').value;
$('vehicles').addEventListener('change', () => retarget());

function renderAccounts() {
  $('accounts').replaceChildren(...sortedAccounts().map((a) => {
    const box = el('input', { type: 'checkbox', checked: a.picked, disabled: !!a.error, onchange: () => { a.picked = box.checked; retarget(); } });
    const info = a.error || (a.uid === S.last ? 'Last used' : '');
    return el('label', { className: 'acc' }, box, el('span', {}, a.uid, ...(info ? [el('span', { className: a.error ? 'bad' : '', textContent: info })] : [])));
  }));
}
for (const [id, on] of [['allAcc', true], ['noAcc', false]]) $(id).onclick = () => { for (const a of S.accounts.values()) a.picked = on && !a.error; renderAccounts(); retarget(); };

// ---- result ----

const change = () => ({ ranks: S.ranks, fields: S.edits, vehicles: vehicles() });
const newSights = (a) => [...new Set(S.ranks.values())].filter((n) => S.sights.has(n) && !a.sights.has(n));

/** "All nations, all ranks" or "USA I–III, V; Japan all ranks". */
function ranksText(name) {
  const mine = C.ALL_SLOTS.filter((s) => S.ranks.get(s) === name);
  if (mine.length === C.ALL_SLOTS.length) return 'All nations, all ranks';
  return C.NATIONS.map(([id, text]) => {
    const all = C.RANKS.filter((r) => C.hasSlot(id, r)), on = all.filter((r) => mine.includes(`country_${id}_${r}`));
    if (!on.length) return '';
    if (on.length === all.length) return `${text} all ranks`;
    const runs = [];
    for (const r of on) { const last = runs.at(-1); if (last && last[1] === r - 1) last[1] = r; else runs.push([r, r]); }
    return `${text} ${runs.map(([a, b]) => (a === b ? roman(a) : `${roman(a)}–${roman(b)}`)).join(', ')}`;
  }).filter(Boolean).join('; ');
}
function settingsText(sec) {
  const parts = [];
  const add = (name, key, kind) => {
    if (!S.edits.has(key)) return;
    const v = S.edits.get(key);
    if (parts.length) parts.push(', ');
    parts.push(name + ' ');
    if (kind === 'color') {
      const pct = Math.round(alpha(v) / 2.55);
      if (!pct) parts.push('invisible');
      else { const box = el('span', { className: 'sw', title: hex(v) }); box.style.background = hex(v); parts.push(box, pct < 100 ? ` ${pct}%` : ''); }
    } else parts.push(kind === 'bool' ? (v === 'yes' ? 'on' : 'off') : Array.isArray(kind) ? kind.find(([o]) => o === v)?.[1] || C.unquote(v) : v);
  };
  for (const [name, keys] of sec.colors) keys.forEach((k, i) => add(`${name.toLowerCase()} in ${MODES[i][1].toLowerCase()}`, k, 'color'));
  for (const [key, name, kind] of sec.rows) add(name.toLowerCase(), key, kind);
  return el('div', {}, el('b', { textContent: sec.title }), ': ', ...parts);
}

const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
let timer, turn = 0, waiting = false;
function renderReview() { clearTimeout(timer); timer = setTimeout(() => run(review), 60); }
async function review() {
  const mine = ++turn, acc = picked(), ch = change();
  let ranks = 0, tanks = 0, copies = 0, unknown = 0, hit = 0;
  for (const a of acc) {
    a.bin ??= C.toBin(await a.read());
    const { stats: s, touched } = C.applyChange(a.bin, ch), add = newSights(a).length;
    ranks += s.changed + s.created; tanks += s.vehiclesChanged + s.vehiclesRemoved; unknown += s.vehiclesUnknown; copies += add;
    hit += touched || add > 0;
  }
  if (mine !== turn) return;
  const missing = !S.accounts.size ? 'Add your Saves folder first.' : !S.chosen.length ? 'Select a sight in step 1.'
    : !S.ranks.size ? 'Choose nations and ranks in step 3.' : !acc.length ? 'Choose an account in step 4.' : '';
  if (missing) $('summary').replaceChildren(el('p', { textContent: missing }));
  else {
    const used = S.chosen.filter((n) => [...S.ranks.values()].includes(n)), idle = S.chosen.filter((n) => !used.includes(n));
    const rows = [
      ['Sights and ranks', [...used.map((n) => el('div', {}, tinted(el('span', { className: 'dot' }), n), ' ', el('b', { textContent: label(n) }), el('div', { textContent: ranksText(n) }))),
        ...(idle.length ? [el('div', { className: 'bad', textContent: `No ranks chosen, so not used: ${idle.map(label).join(', ')}` })] : [])]],
      ['Settings', S.edits.size ? SECTIONS.filter((x) => keysOf(x).some((k) => S.edits.has(k))).map(settingsText) : ['No settings edited. Only the sight changes.']],
      [many(acc.length, 'Account'), [acc.map((a) => a.uid).join(', ')]],
      ['Single tanks', [[tanks ? `${many(tanks, 'tank')} with their own sight ${vehicles() === 'remove' ? 'reset' : 'changed'}.` : 'Tanks with their own sight are left alone.', unknown ? `${many(unknown, 'unknown tank')} left alone.` : ''].filter(Boolean).join(' ')]],
      ...(copies ? [['Sight files', [`${many(copies, 'file')} copied to accounts that do not have them.`]]] : []),
      ['Result', [hit ? `${many(ranks, 'rank')} changed in ${many(hit, 'account')}.` : 'Everything is already set like this.']],
    ];
    $('summary').replaceChildren(el('dl', {}, ...rows.flatMap(([t, d]) => [el('dt', { textContent: t }), el('dd', {}, ...d)])));
  }
  hit = missing ? 0 : hit;
  const direct = S.helper || (acc.length > 0 && acc.every((a) => a.dir));
  $('apply').hidden = !direct;
  $('zip').hidden = S.helper;
  $('zip').textContent = direct ? 'Download ZIP instead' : 'Download ZIP';
  $('warn').hidden = S.helper;
  $('apply').disabled = $('zip').disabled = !hit || waiting;
  $('how').textContent = direct ? 'A dated backup of each settings file is kept next to it.' : 'To save without a ZIP, connect the helper at the top of the page.';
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

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** The helper sees the game, so Apply can wait until it is closed. */
async function gameClosed() {
  if (!await helper.running()) return true;
  waiting = true;
  $('apply').disabled = true;
  $('cancel').hidden = false;
  say('note', 'War Thunder is running. Close it, and the sights are applied right after. Keep this page open.');
  try {
    for (let free = 0; free < 3;) {
      await sleep(2000);
      if (!waiting) return false;
      free = await helper.running() ? 0 : free + 1;
    }
    return true;
  } finally { waiting = false; $('cancel').hidden = true; }
}
$('cancel').onclick = () => { waiting = false; say('note', 'Canceled. Nothing was changed.'); renderReview(); };

$('apply').onclick = () => run(async () => {
  const acc = picked();
  if (S.helper) { if (!await gameClosed()) return; } else {
    for (const root of new Set(acc.map((a) => a.root))) {
      if (await root.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('The browser did not get permission to save. Use the ZIP instead.');
    }
  }
  $('apply').disabled = true;
  say('note', 'Applying…');
  const when = stamp();
  let done = 0;
  try {
    for (const a of acc) {
      const { settings, sights } = await build(a, when);
      if (S.helper) {
        const base = a.path.slice(0, -'global.blk'.length);
        for (const [n, bytes] of sights) { await helper.put(`${base}UserSights/all_tanks/${n}`, bytes); a.sights.add(n.replace(/\.blk$/, '')); }
        if (settings.length) await helper.put(a.path, settings[1][1]); // the helper makes the backup
      } else {
        if (sights.length) {
          const dir = await (await a.dir.getDirectoryHandle('UserSights', { create: true })).getDirectoryHandle('all_tanks', { create: true });
          for (const [n, bytes] of sights) { await writeFile(dir, n, bytes); a.sights.add(n.replace(/\.blk$/, '')); }
        }
        for (const [n, bytes] of settings) await writeFile(a.dir, n, bytes);
      }
      a.bin = C.toBin(await a.read());
      a.setups = readSetups(a.bin);
      done++;
    }
  } catch (e) { throw new Error(`${e.message} ${many(done, 'account')} of ${acc.length} done.`); } finally { renderReview(); }
  S.edits.clear();
  renderAll();
  say('note', `Applied to ${many(done, 'account')}. Start War Thunder to see the sights.`);
});

function renderAll() {
  renderSights();
  renderAccounts();
  renderSource();
  renderGrid();
  retarget();
}
