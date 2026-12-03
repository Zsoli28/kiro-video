'use strict';

/**
 * Whole-frame vertex-jitter / pixel-snap pass.
 *
 * The 3D rasterizer (raster3d.js) snaps geometry vertices to a coarse grid to
 * reproduce PS1 vertex wobble. For 2D scenes (or as an extra pass) this applies
 * the equivalent at the pixel level: it resamples the frame on a coarse integer
 * grid so positions quantize, producing the same chunky, slightly unstable feel.
 *
 * Each destination pixel reads from its grid-snapped source position.
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {object} [opts]
 * @param {number} [opts.grid=2] snap size in pixels (>= 1). 1 is a no-op.
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the same imageData, mutated.
 */
function vertexJitter(imageData, opts = {}) {
  const grid = Math.max(1, Math.floor(opts.grid != null ? opts.grid : 2));
  const { data, width, height } = imageData;
  if (grid === 1) return imageData;

  const src = Uint8ClampedArray.from(data);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(height - 1, Math.floor(y / grid) * grid);
    for (let x = 0; x < width; x++) {
      const sx = Math.min(width - 1, Math.floor(x / grid) * grid);
      const dst = (y * width + x) * 4;
      const srcIdx = (sy * width + sx) * 4;
      data[dst] = src[srcIdx];
      data[dst + 1] = src[srcIdx + 1];
      data[dst + 2] = src[srcIdx + 2];
      data[dst + 3] = src[srcIdx + 3];
    }
  }
  return imageData;
}

module.exports = vertexJitter;
