import test from 'node:test';
import assert from 'node:assert/strict';
import { addSight, fileFor, usableName } from '../js/library.js';

const b = (s) => new TextEncoder().encode(s);

test('the same file is listed once, a different one gets its own name', () => {
  const list = new Map();
  assert.equal(addSight(list, 'fox', b('one')), 'fox');
  assert.equal(addSight(list, 'fox', b('one')), 'fox');
  assert.equal(addSight(list, 'FOX', b('two')), 'FOX_2');
  assert.equal(addSight(list, 'fox', b('two')), 'FOX_2');
  assert.equal(addSight(list, 'fox', b('three'), { post: '77' }), 'fox_77');
  assert.equal(addSight(list, 'fox', b('four'), { post: '77' }), 'fox_77_2');
  assert.equal(addSight(list, 'cross', b('x'), { post: '9', reserved: new Set(['cross']) }), 'cross_9');
});
test('an account keeps its own file when another sight has that name', () => {
  assert.deepEqual(fileFor(new Map(), 'fox'), { file: 'fox', copy: true });
  assert.deepEqual(fileFor(new Map([['fox', 'fox']]), 'fox'), { file: 'fox', copy: false });
  assert.deepEqual(fileFor(new Map([['Fox', 'fox_2']]), 'fox'), { file: 'fox_2', copy: true });
  assert.deepEqual(fileFor(new Map([['Fox', 'fox_2']]), 'fox_2'), { file: 'Fox', copy: false });
});
test('names that would break the settings file are refused', () => {
  assert.deepEqual(['ok (1)', 'a"b', 'a~b'].map(usableName), [true, false, false]);
});
