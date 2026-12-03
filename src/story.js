'use strict';

/**
 * Story / caption layer.
 *
 * A "story" is an ordered list of timed caption segments shown across the
 * clip's timeline. Captions are drawn as a late overlay pass (see
 * makeCaptionOverlay) AFTER the post-processing shader chain, so the text
 * stays legible on top of the retro distortion while the frame underneath
 * keeps its CRT/VHS look.
 *
 * @typedef {object} StorySegment
 * @property {number} start  Window start in seconds (inclusive).
 * @property {number} end    Window end in seconds (exclusive).
 * @property {string} text   Caption text to display.
 *
 * @typedef {object} Story
 * @property {string} [title]
 * @property {StorySegment[]} segments
 */

const fs = require('node:fs');

/**
 * Built-in default micro-narrative. Fully original content: a tiny, unnamed
 * drifting spark on a small journey. No franchise names, no copyrighted
 * dialogue, no song lyrics.
 *
 * @type {Story}
 */
const DEFAULT_STORY = {
  title: 'A Small Spark',
  segments: [
    { start: 0, end: 1.1, text: 'A small spark blinked awake in the dark.' },
    { start: 1.1, end: 2.3, text: 'It drifted out, curious, into the humming night.' },
    { start: 2.3, end: 3.6, text: 'The road wound on, and the spark grew unsure.' },
    { start: 3.6, end: 4.7, text: 'Then a warm glow rose to meet it.' },
    { start: 4.7, end: 6.0, text: 'Side by side, they found the way home.' },
  ],
};

/**
 * Validate that a value is a well-formed story, throwing a clear Error if not.
 *
 * Note: segments may overlap or be out of order by design. activeCaptions
 * concatenates every active segment, so overlapping windows stack into a
 * single caption rather than being rejected here.
 *
 * @param {unknown} story
 * @param {string} [source] descriptive source label for error messages
 * @returns {Story}
 */
function validateStory(story, source = 'story') {
  if (!story || typeof story !== 'object' || Array.isArray(story)) {
    throw new Error(`Invalid ${source}: expected an object with a "segments" array`);
  }
  const { segments } = /** @type {any} */ (story);
  if (!Array.isArray(segments) || segments.length === 0) {
    throw new Error(`Invalid ${source}: "segments" must be a non-empty array`);
  }
  segments.forEach((seg, idx) => {
    if (!seg || typeof seg !== 'object') {
      throw new Error(`Invalid ${source}: segment ${idx} is not an object`);
    }
    if (typeof seg.start !== 'number' || typeof seg.end !== 'number') {
      throw new Error(`Invalid ${source}: segment ${idx} needs numeric "start" and "end"`);
    }
    if (seg.end <= seg.start) {
      throw new Error(`Invalid ${source}: segment ${idx} must have end > start`);
    }
    if (typeof seg.text !== 'string' || seg.text.length === 0) {
      throw new Error(`Invalid ${source}: segment ${idx} needs a non-empty "text" string`);
    }
  });
  return /** @type {Story} */ (story);
}

/**
 * Read and parse a story file, validating its shape.
 *
 * @param {string} filePath
 * @returns {Story}
 */
function loadStory(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) {
    throw new Error('loadStory requires a file path');
  }
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new Error(`Could not read story file "${filePath}": ${err.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Story file "${filePath}" is not valid JSON: ${err.message}`);
  }
  return validateStory(parsed, `story file "${filePath}"`);
}

/**
 * Resolve the story to use. Returns the built-in DEFAULT_STORY when no file is
 * supplied; otherwise loads and validates the file.
 *
 * @param {object} [opts]
 * @param {string|null} [opts.storyFile]
 * @returns {Story}
 */
function resolveStory(opts = {}) {
  const { storyFile = null } = opts;
  if (storyFile) return loadStory(storyFile);
  return DEFAULT_STORY;
}

/**
 * Return the segments active at timeSec using a [start, end) window rule.
 *
 * @param {Story} story
 * @param {number} timeSec
 * @returns {StorySegment[]}
 */
function activeCaptions(story, timeSec) {
  if (!story || !Array.isArray(story.segments)) return [];
  return story.segments.filter((seg) => timeSec >= seg.start && timeSec < seg.end);
}

/**
 * Word-wrap text into lines that fit within maxWidth using ctx.measureText.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} text
 * @param {number} maxWidth
 * @returns {string[]}
 */
function wrapText(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Draw a rounded rectangle path (manual, for broad node-canvas compatibility).
 */
function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Build an overlay(ctx, canvas, i, total, t) callback that draws the active
 * caption (if any) in the lower third of the frame. Pure 2D text drawing: no
 * shader pixel ops, so the text is not warped by the effects chain.
 *
 * @param {Story} story
 * @param {object} opts
 * @param {number} opts.durationSec
 * @returns {function(CanvasRenderingContext2D, import('canvas').Canvas, number, number, number): void}
 */
function makeCaptionOverlay(story, { durationSec } = {}) {
  const duration = Number(durationSec) || 0;
  return function overlay(ctx, canvas, i, total, t) {
    const timeSec = duration > 0 ? t * duration : 0;
    const active = activeCaptions(story, timeSec);
    if (active.length === 0) return;
    const text = active.map((seg) => seg.text).join(' ');

    const w = canvas.width;
    const h = canvas.height;
    const fontSize = Math.max(12, Math.round(w * 0.055));
    const pad = Math.round(fontSize * 0.6);
    const maxTextWidth = w * 0.86;

    ctx.save();
    ctx.font = `bold ${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    const lines = wrapText(ctx, text, maxTextWidth);
    const lineHeight = Math.round(fontSize * 1.25);
    const blockHeight = lines.length * lineHeight;

    // Anchor the caption block in the lower third of the frame.
    const centerX = w / 2;
    const baseY = Math.round(h * 0.82);
    const firstBaseline = baseY - blockHeight + lineHeight;

    // Semi-transparent rounded backing bar for contrast.
    let widest = 0;
    for (const line of lines) {
      widest = Math.max(widest, ctx.measureText(line).width);
    }
    const barW = Math.min(w - pad, widest + pad * 2);
    const barH = blockHeight + pad * 1.4;
    const barX = centerX - barW / 2;
    const barY = firstBaseline - lineHeight + (lineHeight - fontSize) / 2 - pad * 0.7;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    roundRectPath(ctx, barX, barY, barW, barH, Math.round(fontSize * 0.4));
    ctx.fill();

    // Dark outline + light fill for legibility over any scene.
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.12));
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
    ctx.fillStyle = 'rgba(245, 245, 245, 0.98)';
    for (let n = 0; n < lines.length; n++) {
      const y = firstBaseline + n * lineHeight;
      ctx.strokeText(lines[n], centerX, y);
      ctx.fillText(lines[n], centerX, y);
    }

    ctx.restore();
  };
}

module.exports = {
  DEFAULT_STORY,
  resolveStory,
  loadStory,
  activeCaptions,
  makeCaptionOverlay,
};
