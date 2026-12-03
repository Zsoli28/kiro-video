'use strict';

/**
 * Render -> (post-process) -> encode pipeline.
 *
 * Creates an offscreen node-canvas, invokes a renderFrame callback for each
 * frame, optionally runs a postProcess pass on the raw pixel data, then routes
 * the frames to the requested deliverable (mp4 / gif / frames).
 */

const { createCanvas } = require('canvas');
const { Encoder, encodeGif, dumpPngFrames } = require('./encoder');

/**
 * @typedef {function(CanvasRenderingContext2D, import('canvas').Canvas, number, number, number): void} RenderFrame
 *   Called as renderFrame(ctx, canvas, frameIndex, totalFrames, t) where t is
 *   the normalized timeline position in [0, 1].
 */

/**
 * @typedef {function(ImageData, object): ImageData} PostProcess
 *   Pure-ish function (imageData, params) -> imageData applied after rendering.
 */

/**
 * @typedef {function(CanvasRenderingContext2D, import('canvas').Canvas, number, number, number): void} Overlay
 *   Called as overlay(ctx, canvas, frameIndex, totalFrames, t) AFTER the
 *   post-processing pass has been written back to the canvas and BEFORE the
 *   frame is encoded. Intended for pure 2D drawing (e.g. captions) that should
 *   sit on top of the final frame without being distorted by the shader chain.
 */

/**
 * Run the full generation pipeline.
 *
 * @param {object} opts
 * @param {number} [opts.width=540]
 * @param {number} [opts.height=960]
 * @param {number} [opts.fps=24]
 * @param {number} [opts.durationSec=6]
 * @param {RenderFrame} opts.renderFrame
 * @param {PostProcess} [opts.postProcess]
 * @param {Overlay} [opts.overlay]
 * @param {string} opts.outPath
 * @param {'mp4'|'gif'|'frames'} [opts.format='mp4']
 * @returns {Promise<{outPath:string,frames:number,width:number,height:number,fps:number,durationSec:number,format:string}>}
 */
async function runPipeline({
  width = 540,
  height = 960,
  fps = 24,
  durationSec = 6,
  renderFrame,
  postProcess = null,
  overlay = null,
  outPath,
  format = 'mp4',
} = {}) {
  if (typeof renderFrame !== 'function') {
    throw new Error('runPipeline requires a renderFrame(ctx, canvas, i, total, t) function');
  }
  if (!outPath) throw new Error('runPipeline requires an outPath');

  const totalFrames = Math.max(1, Math.round(fps * durationSec));
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  const streamToMp4 = format === 'mp4';
  const encoder = streamToMp4 ? new Encoder({ outPath, width, height, fps }).start() : null;

  // For gif/frames we collect buffers and hand them to the fallback helpers.
  // NOTE: unlike the streaming mp4 path, these fallbacks hold every encoded
  // frame in memory until the end (the GIF palette pass needs the whole
  // sequence), so peak memory scales with frame count. Fine for the documented
  // short durations; prefer mp4 for long clips. See README Troubleshooting.
  const collectedJpeg = [];
  const collectedPng = [];

  for (let i = 0; i < totalFrames; i++) {
    const t = totalFrames > 1 ? i / (totalFrames - 1) : 0;

    renderFrame(ctx, canvas, i, totalFrames, t);

    if (postProcess) {
      const imageData = ctx.getImageData(0, 0, width, height);
      const processed = postProcess(imageData, { width, height, i, totalFrames, t });
      ctx.putImageData(processed || imageData, 0, 0);
    }

    // Late overlay pass: drawn on the final frame, after post-processing, so
    // captions stay crisp and are not warped by the shader chain.
    if (overlay) {
      overlay(ctx, canvas, i, totalFrames, t);
    }

    if (streamToMp4) {
      const jpeg = canvas.toBuffer('image/jpeg', { quality: 0.9 });
      // eslint-disable-next-line no-await-in-loop
      await encoder.writeFrame(jpeg);
    } else if (format === 'gif') {
      collectedJpeg.push(canvas.toBuffer('image/jpeg', { quality: 0.9 }));
    } else if (format === 'frames') {
      collectedPng.push(canvas.toBuffer('image/png'));
    } else {
      throw new Error(`Unknown format: ${format}`);
    }
  }

  if (streamToMp4) {
    await encoder.finish();
  } else if (format === 'gif') {
    await encodeGif(collectedJpeg, outPath, { fps: Math.min(fps, 20) });
  } else if (format === 'frames') {
    await dumpPngFrames(collectedPng, outPath);
  }

  return { outPath, frames: totalFrames, width, height, fps, durationSec, format };
}

module.exports = { runPipeline };
