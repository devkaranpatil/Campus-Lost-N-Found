import { test } from 'node:test';
import assert from 'node:assert/strict';
import { within } from './within.ts';

test('a quick answer is returned, a slow or failing one gives up', async () => {
  assert.equal(await within(50, Promise.resolve('hit')), 'hit');
  await assert.rejects(within(20, new Promise((done) => setTimeout(done, 5000).unref())), /took too long/);
  await assert.rejects(within(50, Promise.reject(new Error('down'))), /down/);
});
