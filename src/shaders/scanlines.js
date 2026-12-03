'use strict';

/**
 * CRT scanlines: darken alternate rows and optionally apply a slow brightness
 * pulse over the whole frame to mimic a cathode-ray tube refresh.
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {object} [opts]
 * @param {number} [opts.strength=0.35] 0..1 darkening applied to dark rows.
 * @param {number} [opts.period=2] row period (every Nth row is darkened).
 * @param {number} [opts.frameIndex=0] used only for the optional pulse phase.
 * @param {number} [opts.pulse=0] 0..1 amount of global brightness pulse.
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the same imageData, mutated.
 */
function scanlines(imageData, opts = {}) {
  const strength = opts.strength != null ? opts.strength : 0.35;
  const period = Math.max(2, Math.floor(opts.period != null ? opts.period : 2));
  const pulse = opts.pulse != null ? opts.pulse : 0;
  const frameIndex = opts.frameIndex != null ? opts.frameIndex : 0;
  const { data, width, height } = imageData;

  const pulseFactor = 1 + pulse * 0.5 * Math.sin((frameIndex / 12) * Math.PI * 2);

  for (let y = 0; y < height; y++) {
    const dark = y % period !== 0;
    const rowFactor = (dark ? 1 - strength : 1) * pulseFactor;
    if (rowFactor === 1) continue;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      data[idx] = data[idx] * rowFactor;
      data[idx + 1] = data[idx + 1] * rowFactor;
      data[idx + 2] = data[idx + 2] * rowFactor;
    }
  }
  return imageData;
}

module.exports = scanlines;
