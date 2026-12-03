'use strict';

/**
 * Posterize / bit-crush: reduce the number of distinct values per channel.
 *
 * Quantizes each of R, G, B to `levels` evenly spaced steps, which collapses
 * smooth gradients into visible color bands -- the low-color-depth look of
 * early 3D hardware. Alpha is left untouched.
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {object} [opts]
 * @param {number} [opts.levels=5] distinct steps per channel (>= 2).
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the same imageData, mutated.
 */
function posterize(imageData, opts = {}) {
  const levels = Math.max(2, Math.floor(opts.levels != null ? opts.levels : 5));
  const { data } = imageData;
  const step = 255 / (levels - 1);
  for (let p = 0; p < data.length; p += 4) {
    data[p] = Math.round(Math.round(data[p] / step) * step);
    data[p + 1] = Math.round(Math.round(data[p + 1] / step) * step);
    data[p + 2] = Math.round(Math.round(data[p + 2] / step) * step);
  }
  return imageData;
}

module.exports = posterize;
