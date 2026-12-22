import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
import { makeZip, readZip } from '../js/zip.js';
import { buildSight } from '../js/preview.js';

const setup = (name, sight, extra = '') => `        ${name}{\n          crosshair:t="${sight}"\n          crosshairColor:c=0, 0, 0, 255\n${extra}        }\n`;
const file = (body) => `version:i=7\n\ncontent{\n  profile{\n    a:t='{"pos":[1,2]}'\n  }\n\n  settings{\n    customSettings{\n${body}      wnd{\n        x:i=1\n      }\n    }\n  }\n}\n`.replaceAll('\n', '\r\n');
const section = (s) => `      tankSightSettings{\n${s}      }\n\n`;
const nested = '\n          rangefinder{\n            visible:b=no\n            position:p2=1, 2\n          }\n';
const settings = file(section([setup('country_usa_1', 'mine', nested), setup('us_m2a4', 'short_range_sight'), setup('ussr_new_tank', 'mine')].join('\n')));
const map = (bin) => new Map(C.openSettings(bin).setups.map((s) => [s.name, C.setupOf(s)]));
const red = new Map([['crosshairColor:c', '255, 0, 0, 255'], ['rangefinder/visible:b', 'yes']]);
const slots = new Set(['country_usa_1', 'country_ussr_3']), sight = 'mine';

test('an unchanged file keeps every byte', () => {
  const d = C.openSettings(settings);
  assert.equal(C.closeSettings(d, d.setups), settings);
  assert.equal(C.applyChange(settings, { slots: new Set(), sight }).text, settings);
});

test('changes selected ranks, creates missing ones and keeps other settings', () => {
  const r = C.applyChange(settings, { fields: red, slots, sight }), m = map(r.text);
  assert.deepEqual([r.stats.changed, r.stats.created], [1, 1]);
  assert.equal(m.get('country_usa_1').get('crosshairColor:c'), '255, 0, 0, 255');
  assert.equal(m.get('country_usa_1').get('rangefinder/position:p2'), '1, 2');
  assert.equal(m.get('country_ussr_3').get('rangefinder/visible:b'), 'yes');
  assert.equal(C.sightOf(m.get('country_usa_1')), 'mine');
  assert.equal(C.sightOf(m.get('country_ussr_3')), 'mine');
  assert.equal(C.applyChange(r.text, { fields: red, slots, sight }).touched, false);
  const cut = (s) => s.replace(/ {6}tankSightSettings\{[^]*?\r\n {6}\}/, '');
  assert.equal(cut(r.text), cut(settings));
});

test('a tank with its own setup gets the whole setup of its rank', () => {
  const r = C.applyChange(settings, { fields: red, slots, sight }), m = map(r.text);
  assert.deepEqual([r.stats.tanks, r.stats.unknown], [1, 1]);
  assert.equal(m.get('us_m2a4').get('crosshairColor:c'), '255, 0, 0, 255');
  assert.equal(C.sightOf(m.get('us_m2a4')), 'mine');
  assert.deepEqual([...m.get('us_m2a4')].sort(), [...m.get('country_usa_1')].sort());
  const kept = map(C.applyChange(settings, { fields: red, slots }).text).get('us_m2a4');
  assert.equal(C.sightOf(kept), 'short_range_sight');
  assert.equal(kept.get('crosshairColor:c'), '255, 0, 0, 255');
  assert.equal(m.get('ussr_new_tank').get('crosshairColor:c'), '0, 0, 0, 255');
});

test('without a sight only the settings change', () => {
  const start = settings.replace('"mine"', '"other"'), r = C.applyChange(start, { fields: red, slots }), m = map(r.text);
  assert.equal(C.sightOf(m.get('country_usa_1')), 'other');
  assert.equal(C.sightOf(m.get('country_ussr_3')), '');
  assert.equal(m.get('country_usa_1').get('crosshairColor:c'), '255, 0, 0, 255');
  assert.equal(C.applyChange(start, { slots }).text, start);
});

test('unknown tanks are included when every rank is selected', () => {
  const m = map(C.applyChange(settings, { fields: red, slots: new Set(C.ALL_SLOTS), sight }).text);
  assert.equal(m.get('ussr_new_tank').get('crosshairColor:c'), '255, 0, 0, 255');
});

test('adds the section when an account has none', () => {
  const r = C.applyChange(file(''), { fields: red, slots, sight });
  assert.equal(map(r.text).size, 2);
});

test('rejects a damaged file', () => {
  assert.throws(() => C.openSettings(settings.slice(0, -20)));
});

test('reads sight files in every common style', () => {
  const s = buildSight('drawCentralLineVert:b = no // note\nmatchExpClass {\nexp_tank:b = yes\n}drawLines{\n line {line:p4=0.1,0,0.2,0;move:b=false;}\n line { line:p4=1, 0, 2, 0; thousandth:b=yes; }\n}\ndrawTexts{ text{text:t="a;{b";pos:p2=0,0;color:c=1,2,3,255;} }\ncrosshair_hor_ranges{\n range:p2=-32, 32\n}');
  assert.equal(s.top.drawCentralLineVert, 'no');
  assert.deepEqual(s.shapes.map((x) => x.kind), ['line', 'line', 'text']);
  assert.equal(s.shapes[0].unit, 1);
  assert.ok(s.shapes[1].unit < 1);
  assert.equal(s.shapes[2].text, 'a;{b');
  assert.deepEqual(s.hor, [[-32, 32]]);
});

test('ZIP files survive a round trip', async () => {
  const bytes = new TextEncoder().encode('hello');
  const [f] = readZip(new Uint8Array(await makeZip([{ path: 'a/ä.blk', bytes }]).arrayBuffer()));
  assert.equal(f.path, 'a/ä.blk');
  assert.deepEqual(await f.bytes(), bytes);
});

test('a file with lines that would get lost is refused', () => {
  for (const extra of ['          // note\n', '          a{\n            b{\n              x:i=1\n            }\n          }\n', '          a{ x:i=1 }\n', '          x-y:i=1\n', '          x:i=1\n          x:i=2\n']) {
    assert.throws(() => C.openSettings(file(section(setup('country_usa_1', 'mine', extra)))), extra);
  }
  assert.throws(() => C.openSettings(file(section('        x:i=1\n' + setup('country_usa_1', 'mine')))), /errFormat/);
});

test('a setup without a sight stays without one', () => {
  const bare = settings.replace('          crosshair:t="short_range_sight"\r\n', '');
  assert.equal(map(C.applyChange(bare, { fields: red, slots }).text).get('us_m2a4').has('crosshair:t'), false);
});

test('LF files and Cyrillic names work', () => {
  const r = C.applyChange(settings.replaceAll('\r\n', '\n'), { slots, sight: 'Прицел 1' });
  assert.ok(!r.text.includes('\r'));
  assert.equal(C.sightOf(map(r.text).get('us_m2a4')), 'Прицел 1');
});
