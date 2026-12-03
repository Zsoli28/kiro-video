'use strict';

/**
 * Chromatic aberration: shift the red and blue channels in opposite directions
 * radially from the frame center, leaving green fixed. Reproduces the colored
 * fringing of cheap CRT optics / VHS signals. The shift grows toward the edges.
 *
 * Operates on a copy of the source so channel reads are not corrupted mid-pass.
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {object} [opts]
 * @param {number} [opts.strength=2] max channel offset in pixels at the edge.
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the same imageData, mutated.
 */
function chromaticAberration(imageData, opts = {}) {
  const strength = opts.strength != null ? opts.strength : 2;
  const { data, width, height } = imageData;
  if (strength === 0) return imageData;

  const src = Uint8ClampedArray.from(data);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const maxDist = Math.hypot(cx, cy) || 1;

  const sample = (x, y, c) => {
    const sx = Math.min(width - 1, Math.max(0, x));
    const sy = Math.min(height - 1, Math.max(0, y));
    return src[(sy * width + sx) * 4 + c];
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const f = (dist / maxDist) * strength;
      const ox = Math.round((dx / (dist || 1)) * f);
      const oy = Math.round((dy / (dist || 1)) * f);
      const idx = (y * width + x) * 4;
      // Red shifts outward, blue shifts inward, green stays put.
      data[idx] = sample(x + ox, y + oy, 0);
      data[idx + 1] = src[idx + 1];
      data[idx + 2] = sample(x - ox, y - oy, 2);
      data[idx + 3] = src[idx + 3];
    }
  }
  return imageData;
}

module.exports = chromaticAberration;
