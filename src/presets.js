'use strict';

/**
 * Named style presets. Each preset bundles:
 *   - scene:    which scene module to render (lowpoly | cartoon)
 *   - effects:  an ordered post-processing chain (see src/shaders)
 *   - encoder:  default encoder params (fps) the CLI may apply
 *
 * The CLI selects a preset by name and can override the scene with --scene.
 * Ordering of effects matters: color reduction first, then optical artifacts,
 * then scanlines/grain/vignette last so they sit on top of everything.
 */

const lowpoly = require('./render/scene-lowpoly');
const cartoon = require('./render/scene-cartoon');
const placeholder = require('./render/scene-placeholder');

const SCENES = { lowpoly, cartoon, placeholder };

const PRESETS = {
  // PS1 / low-poly: bit-crushed color, dither, texture swim, CRT fringing.
  ps1: {
    name: 'ps1',
    scene: 'lowpoly',
    encoder: { fps: 24 },
    effects: [
      { effect: 'posterize', options: { levels: 5 } },
      { effect: 'dither', options: { levels: 5, strength: 0.8 } },
      { effect: 'affineWarp', options: { amplitude: 1.5, waves: 2 } },
      { effect: 'chromaticAberration', options: { strength: 2 } },
      { effect: 'scanlines', options: { strength: 0.25, period: 2 } },
      { effect: 'grain', options: { strength: 10 } },
      { effect: 'vignette', options: { strength: 0.45 } },
    ],
  },

  // VHS: heavier fringing, strong scanlines + grain, warp, vignette.
  vhs: {
    name: 'vhs',
    scene: 'lowpoly',
    encoder: { fps: 24 },
    effects: [
      { effect: 'posterize', options: { levels: 6 } },
      { effect: 'affineWarp', options: { amplitude: 3, waves: 3 } },
      { effect: 'chromaticAberration', options: { strength: 4 } },
      { effect: 'scanlines', options: { strength: 0.4, period: 2, pulse: 0.3 } },
      { effect: 'grain', options: { strength: 22 } },
      { effect: 'vignette', options: { strength: 0.65 } },
    ],
  },

  // Cartoon: keep it clean -- light posterize, subtle scanlines + grain.
  cartoon: {
    name: 'cartoon',
    scene: 'cartoon',
    encoder: { fps: 24 },
    effects: [
      { effect: 'posterize', options: { levels: 8 } },
      { effect: 'scanlines', options: { strength: 0.12, period: 3 } },
      { effect: 'grain', options: { strength: 6 } },
    ],
  },
};

/** @returns {string[]} available preset names. */
function presetNames() {
  return Object.keys(PRESETS);
}

/**
 * Resolve a preset by name, optionally overriding its scene.
 * @param {string} name preset name.
 * @param {string} [sceneOverride] 'lowpoly' | 'cartoon' | 'placeholder'.
 * @returns {{name:string, scene:object, sceneName:string, effects:object[], encoder:object}}
 */
function resolvePreset(name, sceneOverride) {
  const preset = PRESETS[name];
  if (!preset) {
    throw new Error(
      `Unknown preset "${name}". Available: ${presetNames().join(', ')}`,
    );
  }
  const sceneName = sceneOverride || preset.scene;
  const scene = SCENES[sceneName];
  if (!scene) {
    throw new Error(
      `Unknown scene "${sceneName}". Available: ${Object.keys(SCENES).join(', ')}`,
    );
  }
  return {
    name: preset.name,
    sceneName,
    scene,
    effects: preset.effects,
    encoder: preset.encoder || {},
  };
}

module.exports = { PRESETS, SCENES, presetNames, resolvePreset };
