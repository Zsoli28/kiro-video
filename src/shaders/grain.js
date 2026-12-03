'use strict';

/**
 * Animated film/VHS grain. Adds per-pixel noise whose value is a deterministic
 * function of (x, y, frameIndex), so a given frame index always reproduces the
 * same grain (important for reproducible tests) while the pattern still changes
 * frame to frame for a lively "moving noise" look.
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {object} [opts]
 * @param {number} [opts.strength=16] max +/- luminance offset added.
 * @param {number} [opts.frameIndex=0] seed; same index => same noise.
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the same imageData, mutated.
 */

// Deterministic hash -> [0, 1). Integer bit-mixing (no Math.random).
function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

function grain(imageData, opts = {}) {
  const strength = opts.strength != null ? opts.strength : 16;
  const frameIndex = Math.floor(opts.frameIndex != null ? opts.frameIndex : 0);
  const { data, width, height } = imageData;
  if (strength === 0) return imageData;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = (hash(x, y, frameIndex + 1) - 0.5) * 2 * strength;
      const idx = (y * width + x) * 4;
      data[idx] = data[idx] + n;
      data[idx + 1] = data[idx + 1] + n;
      data[idx + 2] = data[idx + 2] + n;
    }
  }
  return imageData;
}

module.exports = grain;
module.exports.hash = hash;
