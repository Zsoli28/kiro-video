'use strict';

/**
 * Video encoder built on the bundled static ffmpeg (ffmpeg-static).
 *
 * The core streaming path accepts JPEG frame buffers on ffmpeg's stdin as an
 * MJPEG stream (image2pipe) and encodes them to an H.264 MP4. This avoids
 * writing thousands of intermediate PNG files to disk.
 *
 * Also provides GIF and raw-PNG-frame fallbacks that reuse the same binary.
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ffmpegPath = require('ffmpeg-static');

const DEFAULT_WIDTH = 540;
const DEFAULT_HEIGHT = 960;
const DEFAULT_FPS = 24;

/**
 * Streams MJPEG frames to ffmpeg-static and encodes an H.264 MP4.
 */
class Encoder {
  /**
   * @param {object} opts
   * @param {string} opts.outPath   Destination .mp4 path.
   * @param {number} [opts.width]   Expected frame width (metadata/documentation only).
   * @param {number} [opts.height]  Expected frame height.
   * @param {number} [opts.fps]     Output frame rate.
   */
  constructor({ outPath, width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT, fps = DEFAULT_FPS } = {}) {
    if (!outPath) throw new Error('Encoder requires an outPath');
    this.outPath = outPath;
    this.width = width;
    this.height = height;
    this.fps = fps;
    this.proc = null;
    this._stderr = '';
    this._closed = null;
  }

  /** Spawn ffmpeg and prepare the stdin pipe. */
  start() {
    if (this.proc) throw new Error('Encoder already started');

    const args = [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-r', String(this.fps),
      '-i', 'pipe:0',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      this.outPath,
    ];

    this.proc = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    this.proc.stderr.on('data', (d) => { this._stderr += d.toString(); });

    this._closed = new Promise((resolve, reject) => {
      this.proc.on('error', reject);
      this.proc.on('close', (code) => {
        if (code === 0) {
          resolve({ outPath: this.outPath, width: this.width, height: this.height, fps: this.fps });
        } else {
          reject(new Error(`ffmpeg exited with code ${code}\n${this._stderr}`));
        }
      });
    });

    // Surface pipe errors (e.g. EPIPE if ffmpeg dies) on the close promise.
    this.proc.stdin.on('error', () => { /* handled via close code / stderr */ });

    return this;
  }

  /**
   * Write one JPEG frame buffer, respecting stdin backpressure.
   * @param {Buffer} jpegBuffer JPEG-encoded frame (from canvas.toBuffer('image/jpeg')).
   * @returns {Promise<void>} resolves when the buffer is accepted (after 'drain' if needed).
   */
  writeFrame(jpegBuffer) {
    if (!this.proc) throw new Error('Encoder not started; call start() first');
    return new Promise((resolve, reject) => {
      const ok = this.proc.stdin.write(jpegBuffer, (err) => {
        if (err) return reject(err);
        if (ok) resolve();
      });
      if (!ok) {
        this.proc.stdin.once('drain', resolve);
      }
    });
  }

  /**
   * Close stdin and wait for ffmpeg to finish.
   * @returns {Promise<{outPath:string,width:number,height:number,fps:number}>}
   */
  finish() {
    if (!this.proc) throw new Error('Encoder not started; call start() first');
    this.proc.stdin.end();
    return this._closed;
  }
}

/**
 * Encode a sequence of JPEG frame buffers into a GIF using ffmpeg's
 * palettegen/paletteuse filters (single pass via split) for decent quality.
 *
 * @param {Buffer[]} frameBuffers Array of JPEG-encoded frames.
 * @param {string} outPath        Destination .gif path.
 * @param {object} [opts]
 * @param {number} [opts.fps]     Output frame rate (default 15 for GIF).
 * @returns {Promise<{outPath:string,frames:number,fps:number}>}
 */
function encodeGif(frameBuffers, outPath, { fps = 15 } = {}) {
  if (!Array.isArray(frameBuffers) || frameBuffers.length === 0) {
    return Promise.reject(new Error('encodeGif requires a non-empty array of frame buffers'));
  }

  const args = [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-r', String(fps),
    '-i', 'pipe:0',
    '-filter_complex', '[0:v]split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer',
    '-loop', '0',
    outPath,
  ];

  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve({ outPath, frames: frameBuffers.length, fps });
      else reject(new Error(`ffmpeg (gif) exited with code ${code}\n${stderr}`));
    });
    proc.stdin.on('error', () => { /* reported via close */ });

    (async () => {
      for (const buf of frameBuffers) {
        if (!proc.stdin.write(buf)) {
          await new Promise((r) => proc.stdin.once('drain', r));
        }
      }
      proc.stdin.end();
    })().catch(reject);
  });
}

/**
 * Dump raw PNG frame buffers to a directory as zero-padded files.
 * Used when the CLI is run with --format frames.
 *
 * @param {Buffer[]} pngBuffers Array of PNG-encoded frames.
 * @param {string} framesDir    Target directory (created if missing).
 * @returns {Promise<{dir:string,frames:number}>}
 */
async function dumpPngFrames(pngBuffers, framesDir) {
  if (!Array.isArray(pngBuffers) || pngBuffers.length === 0) {
    throw new Error('dumpPngFrames requires a non-empty array of PNG buffers');
  }
  await fs.promises.mkdir(framesDir, { recursive: true });
  const pad = Math.max(4, String(pngBuffers.length).length);
  for (let i = 0; i < pngBuffers.length; i++) {
    const name = `frame_${String(i).padStart(pad, '0')}.png`;
    await fs.promises.writeFile(path.join(framesDir, name), pngBuffers[i]);
  }
  return { dir: framesDir, frames: pngBuffers.length };
}

module.exports = {
  Encoder,
  encodeGif,
  dumpPngFrames,
  ffmpegPath,
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  DEFAULT_FPS,
};
