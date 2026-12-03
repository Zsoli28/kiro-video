'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const posterize = require('../src/shaders/posterize');
const dither = require('../src/shaders/dither');
const scanlines = require('../src/shaders/scanlines');
const chromaticAberration = require('../src/shaders/chromaticAberration');
const grain = require('../src/shaders/grain');
const vignette = require('../src/shaders/vignette');
const affineWarp = require('../src/shaders/affineWarp');
const vertexJitter = require('../src/shaders/vertexJitter');
const { applyChain } = require('../src/postchain');

/** Build an all-opaque ImageData of the given size, optional filler. */
function makeImage(width, height, fill) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    if (typeof fill === 'function') {
      const [r, g, b, a] = fill(i % width, Math.floor(i / width));
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = a == null ? 255 : a;
    } else {
      data[p + 3] = 255;
    }
  }
  return { data, width, height };
}

function distinctValues(data, channel) {
  const set = new Set();
  for (let p = channel; p < data.length; p += 4) set.add(data[p]);
  return set.size;
}

test('posterize reduces the number of distinct channel values', () => {
  // A smooth 256-wide gradient has up to 256 distinct red values.
  const img = makeImage(256, 1, (x) => [x, x, x, 255]);
  const before = distinctValues(img.data, 0);
  posterize(img, { levels: 4 });
  const after = distinctValues(img.data, 0);
  assert.ok(before > 100, `expected a rich gradient, got ${before} values`);
  assert.ok(after <= 4, `posterize to 4 levels should give <= 4 values, got ${after}`);
  assert.ok(after < before, 'posterize must reduce distinct values');
});

test('posterize snaps endpoints to pure black and white', () => {
  const img = makeImage(2, 1, (x) => (x === 0 ? [10, 10, 10] : [250, 250, 250]));
  posterize(img, { levels: 2 });
  assert.strictEqual(img.data[0], 0);
  assert.strictEqual(img.data[4], 255);
});

test('dither is deterministic and reduces color depth', () => {
  const build = () => makeImage(8, 8, (x) => [x * 16, x * 16, x * 16, 255]);
  const a = build();
  const b = build();
  dither(a, { levels: 4 });
  dither(b, { levels: 4 });
  assert.deepStrictEqual(Array.from(a.data), Array.from(b.data), 'same input => same output');
  // Dithering a flat-ish ramp to few levels should not keep 100+ values.
  assert.ok(distinctValues(a.data, 0) <= 8);
});

test('dither varies the threshold across the Bayer tile (not a flat posterize)', () => {
  // A uniform mid-gray: with ordered dithering, adjacent pixels in a tile
  // should quantize differently, producing more than one value.
  const img = makeImage(4, 4, () => [100, 100, 100, 255]);
  dither(img, { levels: 2, strength: 1 });
  assert.ok(distinctValues(img.data, 0) >= 2, 'ordered dither must break up a flat field');
});

test('scanlines darken alternate rows and leave row 0 untouched', () => {
  const img = makeImage(4, 4, () => [200, 200, 200, 255]);
  scanlines(img, { strength: 0.5, period: 2 });
  const row = (y) => img.data[(y * 4) * 4];
  assert.strictEqual(row(0), 200, 'row 0 (y % 2 === 0) is a bright line');
  assert.ok(row(1) < 200, 'row 1 must be darkened');
  assert.strictEqual(row(2), 200, 'row 2 is a bright line');
  assert.ok(row(1) < row(0), 'dark rows are darker than bright rows');
});

test('chromaticAberration offsets R and B while keeping green', () => {
  // Diagonal split: color varies along the radial direction (away from center),
  // which is exactly where the R/B channels are displaced, so a shift is visible.
  const img = makeImage(16, 16, (x, y) => (x + y < 16 ? [255, 120, 0, 255] : [0, 120, 255, 255]));
  const greenBefore = [];
  for (let p = 1; p < img.data.length; p += 4) greenBefore.push(img.data[p]);
  const before = Array.from(img.data);
  chromaticAberration(img, { strength: 4 });
  const after = Array.from(img.data);
  // Green channel must be preserved exactly.
  const greenAfter = [];
  for (let p = 1; p < img.data.length; p += 4) greenAfter.push(img.data[p]);
  assert.deepStrictEqual(greenAfter, greenBefore, 'green channel is unchanged');
  // Overall the frame must change (R/B shifted somewhere).
  assert.notDeepStrictEqual(after, before, 'chromatic aberration must alter pixels');
});

test('grain is deterministic per frameIndex and differs across frames', () => {
  const base = () => makeImage(8, 8, () => [128, 128, 128, 255]);
  const f0a = base();
  const f0b = base();
  const f1 = base();
  grain(f0a, { strength: 20, frameIndex: 0 });
  grain(f0b, { strength: 20, frameIndex: 0 });
  grain(f1, { strength: 20, frameIndex: 1 });
  assert.deepStrictEqual(Array.from(f0a.data), Array.from(f0b.data), 'same frameIndex => identical noise');
  assert.notDeepStrictEqual(Array.from(f0a.data), Array.from(f1.data), 'different frameIndex => different noise');
  // The noise must actually move pixels off the flat 128.
  let moved = false;
  for (let p = 0; p < f0a.data.length; p += 4) {
    if (f0a.data[p] !== 128) { moved = true; break; }
  }
  assert.ok(moved, 'grain must perturb pixel values');
});

test('vignette darkens corners more than the center', () => {
  const img = makeImage(21, 21, () => [200, 200, 200, 255]);
  vignette(img, { strength: 0.8, radius: 0.2 });
  const at = (x, y) => img.data[(y * 21 + x) * 4];
  assert.strictEqual(at(10, 10), 200, 'center stays bright');
  assert.ok(at(0, 0) < 200, 'corner must be darkened');
  assert.ok(at(0, 0) < at(10, 10), 'corner darker than center');
});

test('affineWarp displaces rows horizontally (content moves)', () => {
  // Vertical stripe pattern so a horizontal shift is visible.
  const img = makeImage(32, 32, (x) => (x % 4 === 0 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
  const before = Array.from(img.data);
  affineWarp(img, { amplitude: 5, waves: 2, phase: 1 });
  assert.notDeepStrictEqual(Array.from(img.data), before, 'warp must shift content');
});

test('vertexJitter quantizes the frame onto a coarse grid', () => {
  // Diagonal ramp; after snapping to grid 4, 2x2... blocks must share a value.
  const img = makeImage(8, 8, (x, y) => [(x + y) * 8, 0, 0, 255]);
  vertexJitter(img, { grid: 4 });
  const at = (x, y) => img.data[(y * 8 + x) * 4];
  // All pixels in the top-left 4x4 block read from source (0,0).
  const expected = at(0, 0);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      assert.strictEqual(at(x, y), expected, `block pixel (${x},${y}) must match grid origin`);
    }
  }
});

test('applyChain runs passes in order and injects frameIndex into grain', () => {
  const img = makeImage(8, 8, () => [120, 120, 120, 255]);
  const chainResult = applyChain(img, [
    { effect: 'posterize', options: { levels: 3 } },
    { effect: 'grain', options: { strength: 15 } },
  ], 7);

  const ref = makeImage(8, 8, () => [120, 120, 120, 255]);
  const posterize2 = require('../src/shaders/posterize');
  const grain2 = require('../src/shaders/grain');
  posterize2(ref, { levels: 3 });
  grain2(ref, { strength: 15, frameIndex: 7 });

  assert.deepStrictEqual(Array.from(chainResult.data), Array.from(ref.data),
    'chain output must equal applying the same passes in order with frameIndex');
});

test('applyChain throws on an unknown effect', () => {
  const img = makeImage(2, 2);
  assert.throws(() => applyChain(img, [{ effect: 'nope' }], 0), /Unknown shader effect/);
});
