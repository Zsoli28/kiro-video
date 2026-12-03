'use strict';

/**
 * Post-processing chain. Runs an ordered list of shader passes over a frame's
 * ImageData. Each pass is looked up by name in the shader registry and invoked
 * as pass(imageData, opts). Passes mutate and return the same ImageData, so the
 * chain threads a single buffer through every effect in order.
 *
 * The frame index is injected into every pass's options (as `frameIndex`) so
 * time-dependent effects (grain, scanline pulse, affine phase) stay in sync
 * with the timeline without the caller having to thread it manually.
 */

const shaders = require('./shaders');

/**
 * @typedef {{effect:string, options?:object}} EffectSpec
 */

/**
 * Apply an ordered list of effects to an ImageData.
 *
 * @param {{data:Uint8ClampedArray,width:number,height:number}} imageData
 * @param {EffectSpec[]} effectsList ordered passes; each { effect, options }.
 * @param {number} [frameIndex=0] current frame index, injected into each pass.
 * @returns {{data:Uint8ClampedArray,width:number,height:number}} the processed imageData.
 */
function applyChain(imageData, effectsList, frameIndex = 0) {
  if (!imageData) throw new Error('applyChain requires an imageData');
  if (!Array.isArray(effectsList)) {
    throw new Error('applyChain requires an array of effect specs');
  }

  let current = imageData;
  for (const spec of effectsList) {
    if (!spec) continue;
    const name = typeof spec === 'string' ? spec : spec.effect;
    const options = (typeof spec === 'string' ? {} : spec.options) || {};
    const fn = shaders[name];
    if (typeof fn !== 'function') {
      throw new Error(`Unknown shader effect: ${name}`);
    }
    current = fn(current, { ...options, frameIndex }) || current;
  }
  return current;
}

/**
 * Build a postProcess(imageData, meta) callback for runPipeline from an
 * effects list. The callback injects the live frame index and timeline phase
 * so effects animate across the clip.
 *
 * @param {EffectSpec[]} effectsList
 * @returns {function({data:Uint8ClampedArray,width:number,height:number}, object): object}
 */
function makePostProcess(effectsList) {
  if (!Array.isArray(effectsList) || effectsList.length === 0) return null;
  return function postProcess(imageData, meta = {}) {
    const i = meta.i != null ? meta.i : 0;
    const t = meta.t != null ? meta.t : 0;
    // Inject an animated phase into warp passes that accept one.
    const resolved = effectsList.map((spec) => {
      if (!spec || typeof spec === 'string') return spec;
      if (spec.effect === 'affineWarp' && (spec.options == null || spec.options.phase == null)) {
        return { ...spec, options: { ...(spec.options || {}), phase: t * Math.PI * 2 } };
      }
      return spec;
    });
    return applyChain(imageData, resolved, i);
  };
}

module.exports = { applyChain, makePostProcess };
