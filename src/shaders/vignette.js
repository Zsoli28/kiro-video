'use strict';

/**
 * Vignette: smoothly darken pixels toward the frame corners. Draws the eye to
 * the center and reinforces the vintage-optics feel.
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {object} [opts]
 * @param {number} [opts.strength=0.6] 0..1 darkening at the far corners.
 * @param {number} [opts.radius=0.75] 0..1 distance (as fraction of half-diagonal)
 *   below which no darkening is applied.
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the same imageData, mutated.
 */
function vignette(imageData, opts = {}) {
  const strength = opts.strength != null ? opts.strength : 0.6;
  const radius = opts.radius != null ? opts.radius : 0.75;
  const { data, width, height } = imageData;
  if (strength === 0) return imageData;

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const maxDist = Math.hypot(cx, cy) || 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dist = Math.hypot(x - cx, y - cy) / maxDist; // 0..1
      let k = (dist - radius) / (1 - radius); // 0 at radius, 1 at corner
      if (k <= 0) continue;
      k = Math.min(1, k);
      const factor = 1 - strength * k * k;
      const idx = (y * width + x) * 4;
      data[idx] = data[idx] * factor;
      data[idx + 1] = data[idx + 1] * factor;
      data[idx + 2] = data[idx + 2] * factor;
    }
  }
  return imageData;
}

module.exports = vignette;
