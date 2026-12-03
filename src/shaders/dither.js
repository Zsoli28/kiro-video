'use strict';

/**
 * Ordered (Bayer-matrix) dithering.
 *
 * Adds a deterministic per-pixel threshold pattern before quantizing each
 * channel, trading color depth for a stippled texture that hides banding --
 * the classic look of low-bit-depth displays. Fully deterministic: the same
 * input always yields the same output (no RNG).
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {object} [opts]
 * @param {number} [opts.levels=4] quantization steps per channel (>= 2).
 * @param {number} [opts.strength=1] 0..1 scale of the dither threshold.
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the same imageData, mutated.
 */

// 4x4 Bayer matrix, normalized to [0, 1) and recentred around 0.
const BAYER_4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function dither(imageData, opts = {}) {
  const levels = Math.max(2, Math.floor(opts.levels != null ? opts.levels : 4));
  const strength = opts.strength != null ? opts.strength : 1;
  const { data, width, height } = imageData;
  const step = 255 / (levels - 1);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Bayer threshold in [-0.5, 0.5) scaled by one quantization step.
      const threshold = (BAYER_4[y & 3][x & 3] / 16 - 0.5) * step * strength;
      const idx = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = data[idx + c] + threshold;
        data[idx + c] = Math.round(Math.round(v / step) * step);
      }
    }
  }
  return imageData;
}

module.exports = dither;
