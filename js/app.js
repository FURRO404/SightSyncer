import * as C from './core.js';
import { SECTIONS, MODES, DEFAULTS, keysOf } from './fields.js';
import { LANGS, T, setLang, firstLang } from './i18n.js';
import { BUILTIN } from './data.js';
import { buildSight, drawSight } from './preview.js';
import { fromDrop, fromPicker, fromInput } from './files.js';
import { makeZip } from './zip.js';
import { feed, postFiles, postIds } from './live.js';
import { addSight, fileFor, usableName } from './library.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const LABELS = new Map(BUILTIN);
const label = (name) => (name === '' ? T('defaultSight') : !LABELS.has(name) || S.sights.has(name) ? name : T(name) === name ? LABELS.get(name) : T(name));
const S = {
  accounts: new Map(),  // uid -> { uid, read, modified, setups, sights: file name -> name in S.sights, picked, error }
  sights: new Map(),    // name -> { name, base, bytes, live, model }
  presets: new Map(),   // name -> setup Map
  last: null,
  chosen: [],           // names of the selected sights
  active: undefined,    // the sight to set in game: a name, null for none, undefined for the automatic choice
  used: [],             // saved sights of the ranks, most common first
  slots: new Set(),     // the ranks to change, as "country_usa_1"
  edits: new Map(),     // setup key -> new value
  base: new Map(),      // setup key -> the most common saved value, shown until it is edited
  hud: new Map(),       // the most common setup, for the preview
  tab: 0,
  mode: 'day',
  posts: new Map(),     // WT Live post number -> names of its sights
};

// ---- loading ----

// The message is kept as text keys, so that it follows the language.
let said = () => {};
function say(id, ...lines) {
  said = () => { $('err').textContent = $('note').textContent = ''; $(id).textContent = lines.map(([key, v]) => T(key, v)).join(' '); };
  said();
  if (id === 'err') $('err').scrollIntoView({ block: 'nearest' });
}

// One folder at a time, so that two drops cannot mix.
let loading = Promise.resolve();
function load(files) {
  const job = loading.then(() => loadNow(files));
  loading = job.catch(() => {});
  return job;
}

/** A folder with accounts replaces what was loaded before, except for sights from WT Live. Loose sights are added. */
async function loadNow(files) {
  const accounts = new Map(), found = [], presets = new Map();
  let skipped = 0, last = null;
  for (const f of files) {
    const parts = f.path.split('/'), file = parts.pop();
    const at = parts.lastIndexOf('production');
    const uid = at >= 0 ? parts[at - 1] ?? '' : null;
    if (file === 'lastlogin.blk') {
      last = /uid:i64\s*=\s*(\d+)/.exec(C.toBin(await f.read()))?.[1] || last;
      continue;
    }
    // "last" is the game's own copy. Without its number an account has no place in the ZIP.
    if (uid !== null && !/^\d+$/.test(uid)) continue;
    if (file === 'global.blk' && at === parts.length - 1) {
      const a = { uid, read: f.read, modified: f.modified, sights: new Map(), picked: true, setups: new Map(), error: '' };
      try { a.setups = readSetups(C.toBin(await f.read())); } catch (e) { a.error = e.message; a.picked = false; }
      accounts.set(uid, a);
      continue;
    }
    if (!/\.blk$/i.test(file)) continue;
    const us = parts.lastIndexOf('UserSights');
    if (at >= 0 && us < 0) continue; // the game's own settings
    if (parts.includes('dev') || parts.includes('last')) continue;
    const folder = us >= 0 ? parts[us + 1] : parts.at(-1);
    if (us >= 0 && folder && folder !== 'all_tanks' && folder !== 'tank_sight_presets') { skipped++; continue; }
    const name = file.replace(/\.blk$/i, ''), bytes = await f.read();
    if (bytes.length > 64e6 || bytes[0] < 9 || !usableName(name)) { skipped++; continue; }
    const kind = C.kindOf(new TextDecoder().decode(bytes));
    if (kind === 'preset') presets.set(name, C.readSetup(C.toBin(bytes).split(/\r?\n/)));
    else if (kind === 'sight') found.push({ name, bytes, uid: us >= 0 ? uid : null });
    else skipped++;
  }
  if (!accounts.size && !(S.accounts.size && (found.length || presets.size))) { say('err', ['errNone']); return; }

  const known = new Set(S.sights.keys());
  if (accounts.size) {
    for (const [name, s] of S.sights) if (!s.live) S.sights.delete(name);
    S.presets.clear();
    S.last = last;
    for (const a of accounts.values()) {
      const before = S.accounts.get(a.uid);
      if (!a.error) a.picked = before && !before.error ? before.picked : accounts.size === 1 || !accounts.has(last) || a.uid === last;
    }
    S.accounts = accounts;
  }
  for (const [name, map] of presets) S.presets.set(name, map);
  for (const { name, bytes, uid } of found) {
    const listed = addSight(S.sights, name, bytes);
    if (accounts.size) accounts.get(uid)?.sights.set(name, listed);
  }
  S.chosen = S.chosen.filter((n) => S.sights.has(n) || n === '' || LABELS.has(n));
  for (const f of [...$('views').children]) dropView(f); // a file can have changed under the same name
  document.body.classList.add('loaded');
  $('work').hidden = false;
  $('paths').hidden = true;
  $('again').append($('pathList')); // needed again when the ZIP is extracted
  say('note', ['loaded', { a: accounts.size, s: [...S.sights.keys()].filter((n) => !known.has(n)).length }], ...(skipped ? [['skipped', { n: skipped }]] : []));
  renderAll();
}

function readSetups(bin) {
  return new Map(C.openSettings(bin).setups.map((s) => [s.name, C.setupOf(s)]));
}

async function run(job) {
  try { await job(); } catch (e) {
    if (e.name === 'AbortError') return;
    say('err', [e.name === 'NotReadableError' || e.name === 'NotFoundError' ? 'errMoved' : e.message || String(e)]);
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
$('dirInput').onchange = (e) => run(async () => { const list = await fromInput(e.target.files); e.target.value = ''; await load(list); });
$('pathList').addEventListener('click', async (e) => {
  if (e.target.tagName !== 'BUTTON') return;
  const code = e.target.closest('tr').querySelector('code');
  try { await navigator.clipboard.writeText(code.textContent); } catch { getSelection().selectAllChildren(code); return; } // ready for Ctrl+C
  e.target.textContent = T('copied');
  setTimeout(() => { e.target.textContent = T('copy'); }, 1500);
});

// ---- sights and preview ----

const model = (s) => (s.model ??= buildSight(new TextDecoder().decode(s.bytes)));
const value = (key) => S.edits.get(key) ?? S.base.get(key) ?? DEFAULTS.get(key);
const colorOf = (key) => value(key).split(',').map(Number);

const seen = new IntersectionObserver((list) => {
  for (const { isIntersecting, target } of list) {
    if (!isIntersecting) continue;
    seen.unobserve(target);
    drawSight(target, model(S.sights.get(target.dataset.name)));
  }
}, { root: $('sights'), rootMargin: '200px' });

/** The sight that the ranks have when the game starts. By default a selected one that is already in use, else the first. */
function activeSight() {
  if (S.active === null || !S.chosen.length) return null;
  return S.chosen.includes(S.active) ? S.active : S.used.find((n) => S.chosen.includes(n)) ?? S.chosen[0];
}
function choose(names) {
  S.chosen = names;
  if (!names.length) S.active = undefined;
  markSights();
  renderPreview();
  renderReview();
}
function toggleSight(name) {
  choose(S.chosen.includes(name) ? S.chosen.filter((n) => n !== name) : [...S.chosen, name]);
}
function markSights() {
  markPosts();
  for (const b of document.querySelectorAll('[data-sight]')) b.setAttribute('aria-pressed', S.chosen.includes(b.dataset.sight));
  $('chosen').textContent = T('selected', { n: S.chosen.length });
}
$('allSights').onclick = () => choose([...new Set([...S.chosen, ...foundSights().map((s) => s.name)])]);
$('noSights').onclick = () => choose([]);
const sortedSights = () => [...S.sights.values()].sort((a, b) => a.name.localeCompare(b.name));

const query = () => $('find').value.trim().toLowerCase();
const foundSights = () => sortedSights().filter((s) => s.name.toLowerCase().includes(query()));

function renderSights() {
  const q = query();
  seen.disconnect();
  const pick = (name, text, ...kids) => {
    const b = el('button', { type: 'button', title: text, onclick: () => toggleSight(name) }, ...kids);
    b.dataset.sight = name;
    return b;
  };
  const cards = [];
  for (const s of foundSights()) {
    const c = el('canvas', { width: 320, height: 180 });
    c.dataset.name = s.name;
    seen.observe(c);
    const b = pick(s.name, s.name, c, el('b', { textContent: s.name }));
    b.className = 'sight';
    cards.push(b);
  }
  $('sights').replaceChildren(...(cards.length ? cards : [el('p', { className: 'dim', textContent: T(S.sights.size ? 'noMatch' : 'noSights') })]));
  $('builtins').replaceChildren(...['', ...LABELS.keys()].map((n) => [n, label(n)]).filter(([n, t]) => t.toLowerCase().includes(q) || n.includes(q)).map(([n, t]) => pick(n, t, t)));
  markSights();
}
$('find').oninput = renderSights;

// ---- WT Live ----

/** Adds the sights of a post and returns their names. */
async function addPost(id, file) {
  if (S.posts.has(id)) return S.posts.get(id);
  const names = [];
  for (const { name, bytes } of await postFiles(id, file)) {
    if (bytes[0] < 9 || C.kindOf(new TextDecoder().decode(bytes)) !== 'sight') continue;
    const listed = addSight(S.sights, name, bytes, { post: String(id), reserved: C.BUILTIN_NAMES });
    if (!names.includes(listed)) names.push(listed);
  }
  if (!names.length) throw new Error('errPost');
  S.posts.set(id, names);
  return names;
}

let liveSaid = () => {};
function liveSay(...lines) {
  liveSaid = () => { $('liveNote').textContent = lines.map(([key, v]) => T(key, v)).join(' '); };
  liveSaid();
}

/** Loads posts, three at a time, and selects what they hold. Returns the posts that failed. */
const busy = new Set();
async function addPosts(list) {
  const queue = list.filter(([id]) => !busy.has(id)), got = [], failed = [];
  for (const [id] of queue) busy.add(id);
  markPosts();
  liveSay(['loading']);
  await Promise.all([1, 2, 3].map(async () => {
    for (let next; (next = queue.shift());) {
      const [id, file] = next;
      try { got.push(...await addPost(id, file)); } catch (e) { failed.push([id, e.message]); }
      busy.delete(id);
      markPosts();
    }
  }));
  const down = failed.some(([, m]) => m !== 'errPost'), bad = failed.filter(([, m]) => m === 'errPost').map(([id]) => id);
  liveSay(...(got.length ? [['liveAdded', { n: got.length }]] : []), ...(bad.length ? [['errPost', { id: bad.join(', ') }]] : []), ...(down ? [['errLive']] : []));
  if (got.length) {
    S.chosen = [...new Set([...S.chosen, ...got])];
    renderSights();
    choose(S.chosen);
  }
  return failed.map(([id]) => id);
}

const postOn = (id) => S.posts.get(id)?.some((n) => S.chosen.includes(n)) || false;
function markPosts() {
  for (const b of document.querySelectorAll('[data-post]')) {
    b.setAttribute('aria-pressed', postOn(+b.dataset.post));
    b.disabled = busy.has(+b.dataset.post);
  }
}
function postCard(p) {
  const title = p.file.name.replace(/\.zip$/i, '');
  const b = el('button', { type: 'button', className: 'sight', title, onclick: () => {
    if (postOn(p.id)) choose(S.chosen.filter((n) => !S.posts.get(p.id).includes(n)));
    else addPosts([[p.id, p.file]]);
  } }, p.image ? el('img', { src: p.image, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : el('span', { className: 'blank' }), el('b', { textContent: title }));
  b.dataset.post = p.id;
  return el('div', {}, b, el('a', { href: `https://live.warthunder.com/post/${p.id}/en/`, target: '_blank', rel: 'noreferrer', className: 'small', textContent: p.author || p.id }), el('span', { className: 'dim small', textContent: ` ♥ ${p.likes} ↓ ${p.downloads}` }));
}

let page = 0, asked = 0;
async function showFeed(next) {
  const mine = ++asked;
  page = next ? page + 1 : 0;
  if (!next) $('posts').replaceChildren();
  $('more').hidden = true;
  liveSay(['loading']);
  try {
    const list = await feed({ sort: $('liveSort').value, search: $('liveFind').value, page });
    if (mine !== asked) return;
    // New posts move the pages along, so a post can come twice.
    const have = new Set([...document.querySelectorAll('[data-post]')].map((b) => +b.dataset.post));
    $('posts').append(...list.filter((p) => !have.has(p.id)).map(postCard));
    $('more').hidden = !list.length;
    markPosts();
    liveSay(...($('posts').children.length ? [] : [['noPosts']]));
  } catch (e) {
    if (mine !== asked) return;
    if (next) { page--; $('more').hidden = false; }
    liveSay([e.message]);
  }
}
$('live').ontoggle = () => { if ($('live').open && !$('posts').children.length) showFeed(); };
$('liveSort').onchange = () => showFeed();
$('liveFind').onchange = () => showFeed();
$('more').onclick = () => showFeed(true);
$('linkForm').onsubmit = async (e) => {
  e.preventDefault();
  const ids = postIds($('links').value);
  if (!ids.length) { liveSay(['noLinks']); return; }
  $('addLinks').disabled = true;
  const failed = await addPosts(ids.map((id) => [id]));
  $('addLinks').disabled = false;
  $('links').value = failed.map((id) => `https://live.warthunder.com/post/${id}/en/`).join('\n');
};

// ---- preview ----

function renderModes() {
  $('modes').replaceChildren(...MODES.map((id) => {
    const b = el('button', { type: 'button', textContent: T(id), onclick: () => { S.mode = id; renderPreview(); } });
    b.dataset.mode = id;
    return b;
  }));
}
// Only the pictures in view are drawn, a few per frame, because a sight can have thousands of lines.
const visible = new Set();
const views = new IntersectionObserver((list) => {
  for (const { isIntersecting, target } of list) visible[isIntersecting ? 'add' : 'delete'](target);
  drawViews();
}, { root: $('views'), rootMargin: '200px' });
const inMode = (mode) => ({ mode, color: colorOf(SECTIONS[0].colors[0][1][MODES.indexOf(mode)]) });
let look = {}, frame = 0;
function drawViews() {
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    const start = performance.now();
    for (const f of visible) {
      if (f.look === look) continue;
      if (performance.now() - start > 20) { drawViews(); return; } // the rest in the next frame
      f.look = look;
      const c = f.firstChild, s = S.sights.get(f.name), width = look.columns > 2 ? 640 : look.columns > 1 ? 960 : 1280;
      c.width = width; c.height = width * 9 / 16;
      drawSight(c, s ? model(s) : null, look);
    }
  });
}
function dropView(f) { views.unobserve(f); visible.delete(f); f.remove(); }
/** Redraws a row of buttons and keeps the keyboard focus on the same one. */
function keepFocus(box, draw) {
  const at = [...box.querySelectorAll('button')].indexOf(document.activeElement);
  draw();
  if (at >= 0) box.querySelectorAll('button')[at]?.focus({ preventScroll: true });
}
$('size').oninput = () => renderPreview();
function renderPreview() {
  for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.mode === S.mode);
  // One picture for each selected sight, or an empty scene.
  const names = S.chosen.length ? S.chosen : [null], several = names.length > 1;
  const have = new Map([...$('views').children].map((f) => [f.name, f]));
  for (const [name, f] of have) if (!names.includes(name)) dropView(f);
  for (const name of names) {
    if (have.has(name)) continue;
    const f = el('figure', { name }, el('canvas'), el('figcaption'));
    $('views').append(f);
    views.observe(f);
  }
  const active = activeSight();
  keepFocus($('views'), () => { for (const f of $('views').children) {
    if (f.name === null) continue;
    const on = f.name === active;
    const b = el('button', { type: 'button', textContent: T('setInGame'), onclick: () => { S.active = on ? null : f.name; renderPreview(); renderReview(); } });
    b.setAttribute('aria-pressed', on);
    f.lastChild.replaceChildren(el('span', { textContent: label(f.name), title: label(f.name) }), b);
  } });
  $('size').hidden = !several;
  const columns = several ? 5 - $('size').value : 1;
  $('views').style.setProperty('--n', columns);
  // One real setup, because values mixed from several ranks can overlap.
  const hud = new Map([...DEFAULTS].filter(([key]) => [...S.hud.keys(), ...S.edits.keys()].some((x) => x.split('/')[0] === key.split('/')[0])));
  for (const part of [S.hud, S.edits]) for (const [key, v] of part) hud.set(key, v);
  for (const key of [...hud.keys()]) if (!key.includes('/')) hud.delete(key);
  look = { columns, hud, reload: SECTIONS[S.tab].title === 'gunReady', ...inMode(S.mode) };
  drawViews();
}

// ---- settings ----

const hex = (v) => '#' + v.split(',').slice(0, 3).map((n) => Math.max(0, Math.min(255, +n || 0)).toString(16).padStart(2, '0')).join('');
const alpha = (v) => Number(v.split(',')[3] ?? 255);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ');

function control(key, name, kind, opacity) {
  const v = value(key), set = (x) => { if (x === '') S.edits.delete(key); else S.edits.set(key, x); edited(key); };
  if (kind === 'color') {
    const col = el('input', { type: 'color', value: hex(v), ariaLabel: name });
    if (!opacity) { col.oninput = () => set(`${rgb(col.value)}, 255`); return [col]; }
    const a = el('input', { type: 'number', min: 0, max: 100, value: Math.round(alpha(v) / 2.55), title: T('opacity'), ariaLabel: `${name}, ${T('opacity')}` });
    col.oninput = () => { if (+a.value === 0) a.value = 100; set(`${rgb(col.value)}, ${Math.round(a.value * 2.55)}`); };
    a.onchange = () => { a.value = Math.max(0, Math.min(100, Math.round(+a.value || 0))); set(`${rgb(col.value)}, ${Math.round(a.value * 2.55)}`); };
    return [col, a, '%'];
  }
  if (kind === 'point') {
    const [x, y] = v.split(',').map((n) => +n);
    const mk = (n, axis) => el('input', { type: 'number', step: 'any', value: n, ariaLabel: `${name}, ${axis}`, onchange: () => set(`${+X.value || 0}, ${+Y.value || 0}`) });
    const X = mk(x, 'X'), Y = mk(y, 'Y');
    return ['X', X, 'Y', Y];
  }
  if (kind === 'int') {
    const n = el('input', { type: 'number', step: 1, value: S.edits.get(key) ?? '', placeholder: v, ariaLabel: name, onchange: () => set(n.value === '' ? '' : String(Math.round(+n.value || 0))) });
    return [n];
  }
  const opts = kind === 'bool' ? [['yes', 'on'], ['no', 'off']] : [...kind];
  if (!opts.some(([o]) => o === v)) opts.push([v, C.unquote(v) || 'standard']);
  const s = el('select', { ariaLabel: name, onchange: () => set(s.value) }, el('option', { value: '', textContent: T('noChange') }), ...opts.map(([o, t]) => el('option', { value: o, textContent: T(t) })));
  s.value = S.edits.get(key) ?? '';
  return [s];
}

/** The most common saved values of all accounts. They do not depend on what is selected, so the settings never move on their own. */
function readBase() {
  const count = new Map(), kinds = new Map(), used = new Map();
  for (const a of S.accounts.values()) {
    for (const [name, m] of a.setups) {
      tally(count, m);
      if (!name.startsWith('country_')) continue;
      const file = C.sightOf(m), sight = a.sights.get(file) ?? file;
      used.set(sight, (used.get(sight) || 0) + 1);
      const id = [...m].filter(([key]) => key.includes('/')).join();
      kinds.set(id, { map: m, n: (kinds.get(id)?.n || 0) + 1 });
    }
  }
  S.used = [...used].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  S.hud = [...kinds.values()].sort((a, b) => b.n - a.n)[0]?.map || new Map();
  S.base = new Map([...count].map(([k, c]) => [k, [...c].sort((x, y) => y[1] - x[1])[0][0]]));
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
  const on = S.edits.has(key);
  box.classList.toggle('edited', on);
  if (on) note.replaceChildren(el('button', { type: 'button', textContent: T('undo'), onclick: () => { S.edits.delete(key); renderPane(); after(); states.get(key)?.box.querySelector('input, select')?.focus({ preventScroll: true }); } }));
  else note.replaceChildren(box.querySelector('select') ? '' : T('noChange')); // a list shows it itself
}
function edited(key) { showState(key); after(); }
function after() { renderTabs(); renderPreview(); renderReview(); }

function renderTabs() {
  keepFocus($('tabs'), () => $('tabs').replaceChildren(...SECTIONS.map((sec, i) => {
    const n = keysOf(sec).filter((k) => S.edits.has(k)).length;
    const b = el('button', { type: 'button', onclick: () => { S.tab = i; renderTabs(); renderPane(); renderPreview(); } }, T(sec.title), ...(n ? [el('i', { textContent: n })] : []));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', S.tab === i);
    b.setAttribute('aria-controls', 'pane');
    b.tabIndex = S.tab === i ? 0 : -1;
    return b;
  })));
}
$('tabs').addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const b = $('tabs').children[(S.tab + step + SECTIONS.length) % SECTIONS.length];
  b.focus();
  b.click();
});
function renderPane() {
  const sec = SECTIONS[S.tab], out = [el('h3', { textContent: T(sec.title) }), el('p', { className: 'dim', textContent: T(sec.about) })];
  states.clear();
  for (const [name, keys, , opacity] of sec.colors) {
    out.push(el('div', { className: 'sub', textContent: T(name) }), el('div', { className: 'modes' }, ...keys.map((key, i) => {
      const note = el('div', { className: 'state' });
      const box = el('div', { className: 'cell' }, el('span', { textContent: T(MODES[i]) }), el('div', { className: 'ctl' }, ...control(key, [sec.title, name, MODES[i]].map((k) => T(k)).join(', '), 'color', opacity)), note);
      states.set(key, { box, note });
      return box;
    })));
  }
  out.push(el('div', { className: 'sub', textContent: T('options') }));
  for (const [key, name, kind] of sec.rows) {
    const note = el('div', { className: 'state' });
    const box = el('div', { className: 'field' }, el('span', { className: 'lab', textContent: T(name) }), note, el('div', { className: 'ctl' }, ...control(key, `${T(sec.title)}, ${T(name)}`, kind, true)));
    states.set(key, { box, note });
    out.push(box);
  }
  $('pane').replaceChildren(...out);
  for (const key of states.keys()) showState(key);
}
$('undoAll').onclick = () => { S.edits.clear(); $('source').value = ''; renderPane(); after(); };

const slotText = (name) => {
  const m = /^country_(\w+)_(\d)$/.exec(name);
  return m ? T('slot', { nation: T(m[1]), r: roman(+m[2]) }) : name;
};
const roman = (n) => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][n];

function renderSource() {
  const groups = [];
  if (S.presets.size) groups.push(el('optgroup', { label: T('presets') }, ...[...S.presets.keys()].sort().map((n) => el('option', { value: 'p/' + n, textContent: n }))));
  for (const a of sortedAccounts()) {
    if (a.setups.size) groups.push(el('optgroup', { label: a.uid }, ...[...a.setups].map(([n, m]) => el('option', { value: `${a.uid}/${n}`, textContent: `${slotText(n)}: ${label(C.sightOf(m))}` }))));
  }
  $('source').replaceChildren(el('option', { value: '', textContent: T('chooseSetup') }), ...groups);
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
  for (const slot of list) S.slots[on ? 'add' : 'delete'](slot);
  markCells();
}
const cells = new Map();
function markCells() {
  for (const [slot, b] of cells) b.setAttribute('aria-pressed', S.slots.has(slot));
}
function flip(list) {
  paint(list, !list.every((s) => S.slots.has(s)));
  renderReview();
}

// Dragging covers the rectangle between the first and the current cell.
let drag = null, dragEnd = -Infinity;
const place = (slot) => { const [, n, r] = /^country_(\w+)_(\d)$/.exec(slot); return [C.NATIONS.findIndex(([x]) => x === n), +r]; };
function dragTo(slot) {
  const [r1, c1] = place(drag.from), [r2, c2] = place(slot);
  S.slots = new Set(drag.before);
  paint(C.ALL_SLOTS.filter((s) => { const [r, c] = place(s); return (r - r1) * (r - r2) <= 0 && (c - c1) * (c - c2) <= 0; }), drag.on);
}
$('grid').addEventListener('pointerdown', (e) => {
  const slot = e.target.dataset.slot;
  if (!slot || e.button) return;
  e.preventDefault();
  drag = { from: slot, before: new Set(S.slots), on: !S.slots.has(slot) };
  dragTo(slot);
});
addEventListener('pointermove', (e) => {
  if (!drag) return;
  const slot = document.elementFromPoint(e.clientX, e.clientY)?.dataset?.slot;
  if (slot) dragTo(slot);
});
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (drag) { drag = null; dragEnd = performance.now(); renderReview(); } });

function renderGrid() {
  cells.clear();
  const head = el('tr', {}, el('th'), ...C.RANKS.map((r) => el('th', {}, el('button', { type: 'button', className: 'top', textContent: roman(r), title: T('slot', { nation: T('allNations'), r: roman(r) }), onclick: () => flip(C.ALL_SLOTS.filter((s) => s.endsWith('_' + r))) }))));
  $('grid').replaceChildren(head, ...C.NATIONS.map(([id]) => el('tr', {},
    el('td', {}, el('button', { type: 'button', className: 'name', textContent: T(id), onclick: () => flip(C.ALL_SLOTS.filter((s) => s.startsWith(`country_${id}_`))) })),
    ...C.RANKS.map((r) => {
      const td = el('td');
      if (!C.hasSlot(id, r)) return td;
      const slot = `country_${id}_${r}`;
      // The pointer events above handle the mouse. A click without one is the keyboard.
      const b = el('button', { type: 'button', textContent: roman(r), className: 'cellb', ariaLabel: slotText(slot), onclick: (e) => { if (e.detail === 0 || performance.now() - dragEnd > 700) flip([slot]); } });
      b.dataset.slot = slot;
      cells.set(slot, b);
      td.append(b);
      return td;
    }))));
  markCells();
}
$('allSlots').onclick = () => { paint(C.ALL_SLOTS, true); renderReview(); };
$('noSlots').onclick = () => { paint(C.ALL_SLOTS, false); renderReview(); };

function renderAccounts() {
  $('accounts').replaceChildren(...sortedAccounts().map((a) => {
    const box = el('input', { type: 'checkbox', checked: a.picked, disabled: !!a.error, onchange: () => { a.picked = box.checked; renderReview(); } });
    const info = a.error ? T(a.error) : a.uid === S.last ? T('lastUsed') : '';
    return el('label', { className: 'acc' }, box, el('span', {}, a.uid, ...(info ? [el('span', { className: a.error ? 'bad' : '', textContent: info })] : [])));
  }));
}
for (const [id, on] of [['allAcc', true], ['noAcc', false]]) $(id).onclick = () => { for (const a of S.accounts.values()) a.picked = on && !a.error; renderAccounts(); renderReview(); };

// ---- result ----

const change = () => ({ slots: new Set(S.slots), sight: activeSight(), fields: new Map(S.edits), sights: S.chosen.filter((n) => S.sights.has(n)) });
/** The change for one account, with the file names it has or gets for the sights. */
function changeFor(a, ch) {
  const add = ch.sights.map((n) => ({ name: n, ...fileFor(a.sights, n) }));
  return { ch: { ...ch, sight: add.find((x) => x.name === ch.sight)?.file ?? ch.sight }, add: add.filter((x) => x.copy) };
}

/** For example "USA I–III, V; Japan I–VIII". */
function ranksText() {
  const mine = S.slots;
  if (mine.size === C.ALL_SLOTS.length) return T('everywhere');
  return C.NATIONS.map(([id]) => {
    const runs = [];
    for (const r of C.RANKS) if (mine.has(`country_${id}_${r}`)) { const last = runs.at(-1); if (last?.[1] === r - 1) last[1] = r; else runs.push([r, r]); }
    return runs.length ? `${T(id)} ${runs.map(([a, b]) => (a === b ? roman(a) : `${roman(a)}–${roman(b)}`)).join(', ')}` : '';
  }).filter(Boolean).join('; ');
}
function settingsText(sec) {
  const parts = [];
  const add = (name, key, kind) => {
    if (!S.edits.has(key)) return;
    const v = S.edits.get(key);
    if (parts.length) parts.push(', ');
    parts.push(name + ': ');
    if (kind === 'color') {
      const pct = Math.round(alpha(v) / 2.55);
      if (!pct) parts.push(T('invisible'));
      else { const box = el('span', { className: 'sw', title: hex(v) }); box.style.background = hex(v); parts.push(box, pct < 100 ? ` ${pct}%` : ''); }
    } else parts.push(kind === 'bool' ? T(v === 'yes' ? 'on' : 'off') : Array.isArray(kind) ? T(kind.find(([o]) => o === v)?.[1] || C.unquote(v)) : v);
  };
  for (const [name, keys] of sec.colors) keys.forEach((k, i) => add(`${T(name)} (${T(MODES[i])})`, k, 'color'));
  for (const [key, name, kind] of sec.rows) add(T(name), key, kind);
  return el('div', {}, el('b', { textContent: T(sec.title) }), ' – ', ...parts);
}

// A sight in the summary. Pointing at it shows a picture, and each click shows the next view.
let tipFor = null, tipMode = 'day', wasOpen = false, pressed = -Infinity;
function showTip(b) {
  const s = S.sights.get(b.dataset.chip), tip = $('tip');
  tipFor = b;
  drawSight(tip.firstElementChild, s ? model(s) : null, { ...look, ...inMode(tipMode) });
  tip.lastElementChild.replaceChildren(...MODES.map((m) => el('span', { className: m === tipMode ? 'now' : '', textContent: T(m) })));
  tip.hidden = false;
  const at = b.getBoundingClientRect(), box = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(at.left, document.documentElement.clientWidth - box.width - 8))}px`;
  tip.style.top = `${at.top > box.height + 14 ? at.top - box.height - 6 : at.bottom + 6}px`;
}
function hideTip() { tipFor = null; $('tip').hidden = true; }
addEventListener('scroll', hideTip, { passive: true });
addEventListener('pointerdown', (e) => {
  pressed = performance.now();
  wasOpen = !!tipFor && tipFor === e.target.closest?.('[data-chip]');
  if (!wasOpen) hideTip();
}, true);
function chip(name, star) {
  const b = el('button', { type: 'button', className: 'chip', textContent: (star ? '★ ' : '') + label(name) });
  if (star) b.ariaLabel = `${label(name)}, ${T('setInGame')}`;
  b.dataset.chip = name;
  b.onpointerenter = (e) => { if (e.pointerType !== 'touch') showTip(b); };
  b.onpointerleave = (e) => { if (e.pointerType !== 'touch') hideTip(); };
  b.onfocus = () => { if (b.matches(':focus-visible')) showTip(b); };
  b.onblur = hideTip;
  b.onclick = (e) => {
    // The first tap on a touch screen only opens the picture.
    if (wasOpen || e.detail === 0 || performance.now() - pressed > 700) tipMode = MODES[(MODES.indexOf(tipMode) + 1) % MODES.length];
    showTip(b);
  };
  return b;
}

let timer, turn = 0;
function renderReview() { $('zipNote').firstChild.hidden = true; clearTimeout(timer); timer = setTimeout(() => run(review), 60); }
async function review() {
  const mine = ++turn, acc = picked(), ch = change();
  const missing = !S.accounts.size ? 'needFolder' : !S.chosen.length ? 'needSight' : !S.slots.size ? 'needRanks' : !acc.length ? 'needAccount' : '';
  let tanks = 0, copies = 0, unknown = 0, hit = 0;
  for (const a of missing ? [] : acc) {
    a.bin ??= C.toBin(await a.read());
    const mineOnly = changeFor(a, ch), { stats: s, touched } = C.applyChange(a.bin, mineOnly.ch), add = mineOnly.add.length;
    tanks += s.tanks; unknown += s.unknown; copies += add;
    hit += touched || add > 0;
  }
  if (mine !== turn) return;
  hideTip();
  if (missing) $('summary').replaceChildren(el('p', { textContent: T(missing) }));
  else {
    const rows = [
      ['sights', [el('div', { className: 'chips' }, ...S.chosen.map((n) => chip(n, n === ch.sight)))]],
      ['ranks', [ranksText()]],
      ['settings', S.edits.size ? SECTIONS.filter((x) => keysOf(x).some((k) => S.edits.has(k))).map(settingsText) : [T('noEdits')]],
      ['accounts', [`${acc.map((a) => a.uid).join(', ')} (${acc.length})`]],
      ...(tanks || unknown ? [['ownSight', [...(tanks ? [el('div', { textContent: T(ch.sight === null ? 'ownKept' : 'ownToo', { n: tanks }) })] : []), ...(unknown ? [el('div', { textContent: T('unknown', { n: unknown }) })] : [])]]] : []),
      ...(copies ? [['sumFiles', [String(copies)]]] : []),
    ];
    $('summary').replaceChildren(...(hit ? [] : [el('p', { textContent: T('same') })]), el('dl', {}, ...rows.flatMap(([t, d]) => [el('dt', { textContent: T(t) }), el('dd', {}, ...d)])));
  }
  $('zip').disabled = !!missing || !hit;
}

const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/** Files are read again here, so a change made by the game since loading is not lost. */
async function build(a, when, change) {
  const { ch, add } = changeFor(a, change), old = await a.read(), { text, touched } = C.applyChange(C.toBin(old), ch);
  return {
    settings: touched ? [[`global.blk.bak-${when}`, old], ['global.blk', C.fromBin(text)]] : [],
    sights: add.map((x) => [x.file + '.blk', S.sights.get(x.name).bytes]),
  };
}

$('zip').onclick = () => run(async () => {
  const when = stamp(), files = [], ch = change();
  for (const a of picked()) {
    const base = `${a.uid}/production/`, { settings, sights } = await build(a, when, ch);
    for (const [n, bytes] of settings) files.push({ path: base + n, bytes });
    for (const [n, bytes] of sights) files.push({ path: `${base}UserSights/all_tanks/${n}`, bytes });
  }
  if (!files.length) { renderReview(); return; }
  const url = URL.createObjectURL(makeZip(files));
  el('a', { href: url, download: `SightSyncer-${when}.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  $('zipNote').firstChild.hidden = false;
});

function renderAll() {
  renderSights();
  renderAccounts();
  renderSource();
  renderGrid();
  readBase();
  renderPane();
  after();
}

// ---- language ----

for (const c in LANGS) $('lang').add(new Option(LANGS[c], c));
$('lang').value = firstLang();
async function language() {
  if (!await setLang($('lang').value)) return;
  said();
  liveSaid();
  renderModes();
  renderAll();
}
$('lang').onchange = () => {
  try { localStorage.setItem('lang', $('lang').value); } catch { /* storage is blocked */ }
  language();
};
language();
