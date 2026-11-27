/** Asset-only checks: no network requests and no changes to the mobile app. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
assert.equal(manifest.brand, 'Levelwise');
assert.equal(manifest.images.length, 6);
assert.equal(readdirSync(join(here, 'exports')).filter((f) => f.endsWith('.png')).length, 6);
assert.equal(readdirSync(join(here, 'sources')).filter((f) => f.endsWith('.svg')).length, 6);
const ids = new Set();
for (const image of manifest.images) {
  assert(!ids.has(image.id), `Repeated ID: ${image.id}`);
  ids.add(image.id);
  const png = readFileSync(join(here, image.output));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', image.id);
  assert.equal(png.subarray(12, 16).toString(), 'IHDR', image.id);
  const expected = image.variant === 'square' ? [1080, 1080] : [1600, 900];
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], expected, image.id);
  assert.deepEqual([image.width, image.height], expected);
  assert.equal(png.length, image.bytes);
  assert(png.length < 250_000, `${image.id} exceeds the optimized size budget`);
  assert.equal(createHash('sha256').update(png).digest('hex'), image.sha256, image.id);
  const source = readFileSync(join(here, image.source), 'utf8');
  assert(source.includes(`viewBox="0 0 ${image.width} ${image.height}"`));
  assert(source.includes('Data from Yahoo Finance'), image.id);
  assert(source.includes('Illustrative data'), image.id);
  assert(source.includes('Not financial advice'), image.id);
  assert(source.includes('synthetic examples'), image.id);
  assert(source.includes('Promotional illustration, not an app screenshot'), image.id);
  assert(!/\b(?:href|src)="(?:https?:|\/)/i.test(source), 'SVG must not require external assets');
  if (image.id.startsWith('02-')) {
    assert(source.includes('Weight 3 / 4'));
    assert(source.includes('Weight counts methods, not certainty.'));
    for (const family of ['Swing extreme', 'Floor pivot', 'Moving average']) assert(source.includes(family));
  }
}
// Independently validate all synthetic financial figures depicted in both portfolio exports.
const holdings = [
  { shares: 10, cost: 120, quote: 128, expectedValue: 1280, expectedPL: 80 },
  { shares: 5, cost: 400, quote: 392, expectedValue: 1960, expectedPL: -40 },
  { shares: 20, cost: 180, quote: 196, expectedValue: 3920, expectedPL: 320 },
];
let invested = 0, value = 0;
for (const holding of holdings) {
  assert.equal(holding.shares * holding.quote, holding.expectedValue);
  assert.equal(holding.shares * (holding.quote - holding.cost), holding.expectedPL);
  invested += holding.shares * holding.cost;
  value += holding.expectedValue;
}
assert.equal(invested, 6800);
assert.equal(value, 7160);
assert.equal(value - invested, 360);
assert.equal(((value - invested) / invested * 100).toFixed(2), '5.29');
assert.equal(((121.9 + 122 + 122.1) / 3).toFixed(2), '122.00');
for (const variant of ['landscape', 'square']) {
  const source = readFileSync(join(here, `sources/03-portfolio-${variant}.svg`), 'utf8');
  for (const number of ['7,160.00', '6,800.00', '+360.00', '+5.29%', '−40.00']) assert(source.includes(number));
}
const gallery = readFileSync(join(here, 'gallery.html'), 'utf8');
assert.equal((gallery.match(/<figure>/g) ?? []).length, 6);
assert.equal((gallery.match(/download="levelwise-/g) ?? []).length, 6);
assert(!/\b(?:href|src)="https?:/i.test(gallery), 'Gallery must be usable offline');
console.log('Verified 6 image dimensions, hashes, size budgets, editable sources, attribution, example arithmetic and offline gallery.');
