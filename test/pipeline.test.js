'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { runPipeline } = require('../src/pipeline');

const OUTPUT_DIR = path.resolve(__dirname, '..', 'output');

test('runPipeline invokes renderFrame total times with increasing index and t in [0,1]', async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const fps = 10;
  const durationSec = 1; // => 10 frames
  const expectedFrames = Math.round(fps * durationSec);
  const outPath = path.join(OUTPUT_DIR, `_test_pipeline_${process.pid}.mp4`);

  const seenIndices = [];
  const seenT = [];
  const renderFrame = (ctx, canvas, i, total, t) => {
    seenIndices.push(i);
    seenT.push(t);
    assert.equal(total, expectedFrames, 'total should equal frame count');
    ctx.fillStyle = '#123456';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  try {
    const summary = await runPipeline({
      width: 90,
      height: 160,
      fps,
      durationSec,
      renderFrame,
      outPath,
      format: 'mp4',
    });

    assert.equal(summary.frames, expectedFrames, 'summary frame count');
    assert.equal(summary.width, 90);
    assert.equal(summary.height, 160);
    assert.equal(summary.fps, fps);
    assert.equal(seenIndices.length, expectedFrames, 'renderFrame called total times');

    // monotonically increasing indices 0..n-1
    for (let i = 0; i < expectedFrames; i++) {
      assert.equal(seenIndices[i], i, `index ${i} in order`);
    }
    // t normalized in [0,1], first 0, last 1
    assert.equal(seenT[0], 0);
    assert.equal(seenT[seenT.length - 1], 1);
    for (const t of seenT) {
      assert.ok(t >= 0 && t <= 1, `t ${t} within [0,1]`);
    }
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
});

test('runPipeline applies postProcess when provided', async () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const outPath = path.join(OUTPUT_DIR, `_test_pipeline_pp_${process.pid}.mp4`);
  let ppCalls = 0;
  const renderFrame = (ctx, canvas) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };
  const postProcess = (imageData) => {
    ppCalls++;
    return imageData;
  };

  try {
    const summary = await runPipeline({
      width: 60,
      height: 100,
      fps: 6,
      durationSec: 1,
      renderFrame,
      postProcess,
      outPath,
      format: 'mp4',
    });
    assert.equal(ppCalls, summary.frames, 'postProcess called once per frame');
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
});

test('runPipeline rejects without renderFrame', async () => {
  await assert.rejects(
    () => runPipeline({ outPath: 'output/_test_none.mp4' }),
    /renderFrame/,
  );
});
