import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { postIds, hashtags, cleanName } from '../js/live.js';
import { makeZip, readZip } from '../js/zip.js';

test('post numbers come from links and bare numbers, once each', () => {
  assert.deepEqual(postIds('https://live.warthunder.com/post/1199604/en/\nlive.warthunder.com/post/1200770/ru/ 1200770, 1200381'), [1199604, 1200770, 1200381]);
  assert.deepEqual(postIds('https://live.warthunder.com/feed/sights/ https://live.warthunder.com/user/145763365/'), []);
});
test('search words become hashtags', () => assert.equal(hashtags(' fox  #anime,cat '), '#fox #anime #cat'));
test('names from a ZIP cannot leave the folder', () => {
  assert.equal(cleanName('../../a/b.BLK'), 'b');
  assert.equal(cleanName('x/..blk'), 'sight');
  assert.equal(cleanName('a"b:c.blk'), 'a_b_c');
  assert.equal(cleanName('Прицел 1.blk'), 'Прицел 1');
});

/** Turns the stored file of makeZip into a compressed one. */
async function packed(name, data) {
  const raw = deflateRawSync(data), z = new Uint8Array(await makeZip([{ path: name, bytes: new Uint8Array(raw) }]).arrayBuffer()), v = new DataView(z.buffer);
  const at = v.getUint32(z.length - 6, true);
  v.setUint16(8, 8, true); v.setUint16(at + 10, 8, true); v.setUint32(at + 24, data.length, true);
  return z;
}
test('compressed files are read, up to the limit', async () => {
  const data = Buffer.alloc(300000, 'sight '), [f] = readZip(await packed('a/b.blk', data));
  assert.equal(f.path, 'a/b.blk');
  assert.ok(Buffer.from(await f.bytes()).equals(data));
  await assert.rejects(f.bytes(1000));
});
test('other files are refused', () => { assert.throws(() => readZip(new Uint8Array(100))); assert.throws(() => readZip(new Uint8Array(3))); });
