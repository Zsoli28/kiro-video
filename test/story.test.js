'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createCanvas } = require('canvas');
const {
  DEFAULT_STORY,
  resolveStory,
  loadStory,
  activeCaptions,
  makeCaptionOverlay,
} = require('../src/story');

test('DEFAULT_STORY has a non-empty, ordered, non-overlapping set of segments', () => {
  assert.ok(Array.isArray(DEFAULT_STORY.segments), 'segments is an array');
  assert.ok(DEFAULT_STORY.segments.length >= 4, 'has several segments');
  let prevEnd = -Infinity;
  for (const seg of DEFAULT_STORY.segments) {
    assert.equal(typeof seg.text, 'string');
    assert.ok(seg.text.length > 0, 'text is non-empty');
    assert.equal(typeof seg.start, 'number');
    assert.equal(typeof seg.end, 'number');
    assert.ok(seg.end > seg.start, 'end after start');
    assert.ok(seg.start >= prevEnd, 'windows do not overlap and are ordered');
    prevEnd = seg.end;
  }
});

test('resolveStory returns DEFAULT_STORY when no file given', () => {
  assert.equal(resolveStory(), DEFAULT_STORY);
  assert.equal(resolveStory({ storyFile: null }), DEFAULT_STORY);
});

test('activeCaptions uses a [start, end) window rule', () => {
  const story = {
    segments: [
      { start: 0, end: 2, text: 'first' },
      { start: 2, end: 4, text: 'second' },
    ],
  };
  // inside first window
  assert.deepEqual(activeCaptions(story, 1).map((s) => s.text), ['first']);
  // exact start is inclusive
  assert.deepEqual(activeCaptions(story, 0).map((s) => s.text), ['first']);
  // exact boundary belongs to the next window (end exclusive)
  assert.deepEqual(activeCaptions(story, 2).map((s) => s.text), ['second']);
  // before everything
  assert.deepEqual(activeCaptions(story, -1), []);
  // after everything (end exclusive)
  assert.deepEqual(activeCaptions(story, 4), []);
  assert.deepEqual(activeCaptions(story, 10), []);
});

test('loadStory throws on invalid JSON', () => {
  const file = path.join(os.tmpdir(), `story_bad_${process.pid}.json`);
  fs.writeFileSync(file, '{ not valid json');
  try {
    assert.throws(() => loadStory(file), /not valid JSON/);
  } finally {
    fs.unlinkSync(file);
  }
});

test('loadStory throws when segments are missing or malformed', () => {
  const noSegs = path.join(os.tmpdir(), `story_nosegs_${process.pid}.json`);
  fs.writeFileSync(noSegs, JSON.stringify({ title: 'x' }));
  const badSeg = path.join(os.tmpdir(), `story_badseg_${process.pid}.json`);
  fs.writeFileSync(badSeg, JSON.stringify({ segments: [{ start: 0, text: 'y' }] }));
  try {
    assert.throws(() => loadStory(noSegs), /segments/);
    assert.throws(() => loadStory(badSeg), /start.*end|end/);
  } finally {
    fs.unlinkSync(noSegs);
    fs.unlinkSync(badSeg);
  }
});

test('loadStory reads and validates a well-formed file', () => {
  const file = path.join(os.tmpdir(), `story_ok_${process.pid}.json`);
  const story = { title: 'ok', segments: [{ start: 0, end: 1, text: 'hi' }] };
  fs.writeFileSync(file, JSON.stringify(story));
  try {
    const loaded = loadStory(file);
    assert.equal(loaded.title, 'ok');
    assert.equal(loaded.segments.length, 1);
  } finally {
    fs.unlinkSync(file);
  }
});

test('makeCaptionOverlay returns a function', () => {
  const overlay = makeCaptionOverlay(DEFAULT_STORY, { durationSec: 6 });
  assert.equal(typeof overlay, 'function');
});

function countNonBlankPixels(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h);
  let nonBlank = 0;
  for (let p = 0; p < data.length; p += 4) {
    if (data[p] !== 0 || data[p + 1] !== 0 || data[p + 2] !== 0) nonBlank++;
  }
  return nonBlank;
}

test('overlay draws pixels when a caption is active and nothing otherwise', () => {
  const w = 540;
  const h = 960;
  const story = { segments: [{ start: 0, end: 3, text: 'the quiet spark drifts along a winding road' }] };
  const overlay = makeCaptionOverlay(story, { durationSec: 6 });

  // t = 0.25 => 1.5s, inside [0,3): should draw.
  const canvasA = createCanvas(w, h);
  const ctxA = canvasA.getContext('2d');
  ctxA.fillStyle = '#000000';
  ctxA.fillRect(0, 0, w, h);
  overlay(ctxA, canvasA, 0, 10, 0.25);
  assert.ok(countNonBlankPixels(ctxA, w, h) > 0, 'caption drew visible pixels');

  // t = 0.9 => 5.4s, outside all windows: should draw nothing.
  const canvasB = createCanvas(w, h);
  const ctxB = canvasB.getContext('2d');
  ctxB.fillStyle = '#000000';
  ctxB.fillRect(0, 0, w, h);
  overlay(ctxB, canvasB, 9, 10, 0.9);
  assert.equal(countNonBlankPixels(ctxB, w, h), 0, 'no caption => canvas unchanged');
});
