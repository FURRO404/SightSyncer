import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SECTIONS, MODES } from '../js/fields.js';
import { NATIONS } from '../js/core.js';
import { LANGS } from '../js/i18n.js';

const dir = new URL('../text/', import.meta.url);
const read = (c) => JSON.parse(readFileSync(new URL(`${c}.json`, dir), 'utf8'));
const en = read('en'), slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join();

test('every language of the menu has a file', () => {
  assert.deepEqual(readdirSync(dir).sort(), Object.keys(LANGS).map((c) => `${c}.json`).sort());
});
test('translations use only known keys and the same values', () => {
  for (const c in LANGS) for (const [k, v] of Object.entries(read(c))) assert.ok(k in en && v && slots(v) === slots(en[k]), `${c}: ${k}`);
});
test('every text the page uses exists', () => {
  const src = ['index.html', 'js/app.js', 'js/core.js', 'js/zip.js'].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
  const used = [...src.matchAll(/data-(?:t|label)="(\w+)"|\bT\('(\w+)'|Error\('(err\w+)'|'((?:need|err|veh_)[A-Z]\w+)'/g)].map((m) => m[1] || m[2] || m[3] || m[4]).filter((k) => k !== 'veh_');
  const fields = SECTIONS.flatMap((s) => [s.title, s.about, ...s.colors.map(([n]) => n), ...s.rows.map(([, n]) => n)]);
  for (const k of [...used, ...fields, ...MODES, ...NATIONS.map(([n]) => n)]) assert.ok(k in en, k);
});
