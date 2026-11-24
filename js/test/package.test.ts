// The published entry points load in both module systems.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

test('CommonJS build', () => {
  const require = createRequire(import.meta.url);
  const cjs = require('../../dist/cjs/index.js');
  assert.equal(typeof cjs.Flipzi, 'function');
  assert.equal(cjs.Marketplace.EBAY_DE, 'ebay_de');
});

test('ESM build', async () => {
  const esm = await import(new URL('../../dist/esm/index.js', import.meta.url).href);
  assert.equal(typeof esm.Flipzi, 'function');
  assert.equal(typeof esm.FlipziError, 'function');
});
