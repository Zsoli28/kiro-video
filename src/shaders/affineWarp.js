'use strict';

/**
 * Affine / per-scanline UV warp. Horizontally displaces each row by a smooth
 * sinusoidal amount, reproducing the wobbly "swimming texture" look of
 * affine (non-perspective-correct) sampling and unstable video sync.
 *
 * The displacement is a function of row and an optional time phase, so it can
 * be animated by passing a per-frame phase.
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {object} [opts]
 * @param {number} [opts.amplitude=3] max horizontal shift in pixels.
 * @param {number} [opts.waves=3] number of sine periods down the frame height.
 * @param {number} [opts.phase=0] phase offset in radians (animate per frame).
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the same imageData, mutated.
 */
function affineWarp(imageData, opts = {}) {
  const amplitude = opts.amplitude != null ? opts.amplitude : 3;
  const waves = opts.waves != null ? opts.waves : 3;
  const phase = opts.phase != null ? opts.phase : 0;
  const { data, width, height } = imageData;
  if (amplitude === 0) return imageData;

  const src = Uint8ClampedArray.from(data);
  for (let y = 0; y < height; y++) {
    const shift = Math.round(
      Math.sin((y / height) * waves * Math.PI * 2 + phase) * amplitude,
    );
    if (shift === 0) continue;
    for (let x = 0; x < width; x++) {
      let sx = x - shift;
      if (sx < 0) sx = 0;
      else if (sx >= width) sx = width - 1;
      const dst = (y * width + x) * 4;
      const srcIdx = (y * width + sx) * 4;
      data[dst] = src[srcIdx];
      data[dst + 1] = src[srcIdx + 1];
      data[dst + 2] = src[srcIdx + 2];
      data[dst + 3] = src[srcIdx + 3];
    }
  }
  return imageData;
}

module.exports = affineWarp;
