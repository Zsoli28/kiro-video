'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createCanvas } = require('canvas');

const { Encoder, encodeGif, ffmpegPath } = require('../src/encoder');

const OUTPUT_DIR = path.resolve(__dirname, '..', 'output');

function makeFrame(width, height, i, total) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const k = i / Math.max(1, total - 1);
  ctx.fillStyle = `hsl(${Math.round(k * 300)}, 80%, 45%)`;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.round(k * (width - 20)), height / 2 - 10, 20, 20);
  return canvas.toBuffer('image/jpeg', { quality: 0.9 });
}

function probe(file) {
  // ffmpeg prints stream info to stderr; -i on an existing file returns non-zero,
  // so capture stderr via a try/catch.
  try {
    return execFileSync(ffmpegPath, ['-i', file, '-hide_banner'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    }).toString();
  } catch (err) {
    return (err.stderr ? err.stderr.toString() : '') + (err.stdout ? err.stdout.toString() : '');
  }
}

test('Encoder encodes MJPEG frames to a probeable H.264 MP4', async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const width = 180;
  const height = 320;
  const fps = 24;
  const frameCount = 12;
  const outPath = path.join(OUTPUT_DIR, `_test_encoder_${process.pid}.mp4`);

  const encoder = new Encoder({ outPath, width, height, fps }).start();
  try {
    for (let i = 0; i < frameCount; i++) {
      await encoder.writeFrame(makeFrame(width, height, i, frameCount));
    }
    await encoder.finish();

    assert.ok(fs.existsSync(outPath), 'mp4 file should exist');
    assert.ok(fs.statSync(outPath).size > 0, 'mp4 file should be non-empty');

    const info = probe(outPath);
    assert.match(info, /Video:\s*h264/i, 'stream should be h264');
    assert.match(info, /yuv420p/i, 'pixel format should be yuv420p');
    assert.match(info, new RegExp(`${width}x${height}`), 'dimensions should match');
    const durMatch = info.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/);
    assert.ok(durMatch, 'duration should be present');
    const seconds =
      Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3]);
    assert.ok(seconds > 0, 'duration should be non-zero');
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
});

test('encodeGif produces a non-empty GIF', async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const width = 120;
  const height = 120;
  const frameCount = 8;
  const outPath = path.join(OUTPUT_DIR, `_test_encoder_${process.pid}.gif`);
  const frames = [];
  for (let i = 0; i < frameCount; i++) frames.push(makeFrame(width, height, i, frameCount));

  try {
    const res = await encodeGif(frames, outPath, { fps: 10 });
    assert.equal(res.frames, frameCount);
    assert.ok(fs.existsSync(outPath), 'gif file should exist');
    assert.ok(fs.statSync(outPath).size > 0, 'gif file should be non-empty');
    const header = fs.readFileSync(outPath).subarray(0, 6).toString('ascii');
    assert.match(header, /^GIF8/, 'file should start with GIF magic bytes');
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
});
