'use strict';

/**
 * Registry of all post-processing shader passes. Each entry is a pure function
 * (imageData, opts) -> imageData operating on raw RGBA pixel data.
 */

module.exports = {
  posterize: require('./posterize'),
  dither: require('./dither'),
  vertexJitter: require('./vertexJitter'),
  affineWarp: require('./affineWarp'),
  scanlines: require('./scanlines'),
  chromaticAberration: require('./chromaticAberration'),
  grain: require('./grain'),
  vignette: require('./vignette'),
};
