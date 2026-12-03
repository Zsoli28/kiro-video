'use strict';

/**
 * Minimal original procedural placeholder scene.
 *
 * Draws a shifting vertical gradient background with a grid of orbiting
 * shapes and a rotating "low-poly" diamond in the center. Everything is drawn
 * from scratch with primitive shapes, so there is no trademarked content.
 *
 * Signature matches the pipeline's renderFrame contract:
 *   renderFrame(ctx, canvas, frameIndex, totalFrames, t)  with t in [0, 1].
 */

const TAU = Math.PI * 2;

function lerp(a, b, k) {
  return a + (b - a) * k;
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('canvas').Canvas} canvas
 * @param {number} i      current frame index
 * @param {number} total  total frame count
 * @param {number} t      normalized time [0, 1]
 */
function renderFrame(ctx, canvas, i, total, t) {
  const w = canvas.width;
  const h = canvas.height;
  const phase = t * TAU;

  // --- Animated gradient background ---
  const hueTop = (210 + Math.sin(phase) * 40 + 360) % 360;
  const hueBottom = (300 + Math.cos(phase * 0.7) * 50 + 360) % 360;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, `hsl(${hueTop}, 70%, 18%)`);
  grad.addColorStop(1, `hsl(${hueBottom}, 65%, 10%)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // --- Faint moving horizon grid for retro depth ---
  ctx.save();
  ctx.strokeStyle = 'rgba(120, 220, 255, 0.18)';
  ctx.lineWidth = 1;
  const horizon = h * 0.62;
  for (let gx = -4; gx <= 4; gx++) {
    const x = w / 2 + gx * (w / 8);
    ctx.beginPath();
    ctx.moveTo(w / 2, horizon);
    ctx.lineTo(x * 1.8 - w * 0.4, h);
    ctx.stroke();
  }
  const scroll = (t * 6) % 1;
  for (let row = 0; row < 10; row++) {
    const k = (row + scroll) / 10;
    const y = lerp(horizon, h, k * k);
    ctx.globalAlpha = 0.18 * (1 - k * 0.5);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // --- Orbiting shapes ---
  const cx = w / 2;
  const cy = h * 0.42;
  const orbitCount = 5;
  const orbitR = Math.min(w, h) * 0.26;
  for (let n = 0; n < orbitCount; n++) {
    const a = phase + (n / orbitCount) * TAU;
    const ox = cx + Math.cos(a) * orbitR;
    const oy = cy + Math.sin(a) * orbitR * 0.6;
    const size = 14 + 8 * Math.sin(phase * 2 + n);
    const hue = (n / orbitCount) * 360 + t * 120;
    ctx.fillStyle = `hsl(${hue % 360}, 85%, 60%)`;
    ctx.beginPath();
    ctx.arc(ox, oy, Math.abs(size), 0, TAU);
    ctx.fill();
  }

  // --- Central rotating diamond ("low-poly" look via facets) ---
  const spin = phase * 1.5;
  const r = Math.min(w, h) * 0.16 + Math.sin(phase * 2) * 8;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(spin);
  const facets = 6;
  for (let f = 0; f < facets; f++) {
    const a0 = (f / facets) * TAU;
    const a1 = ((f + 1) / facets) * TAU;
    const shade = 40 + 40 * Math.abs(Math.cos(a0 + spin));
    ctx.fillStyle = `hsl(${(t * 200 + f * 12) % 360}, 75%, ${shade}%)`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r * 1.3);
    ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r * 1.3);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // --- Progress tick at the bottom (confirms animation visually) ---
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillRect(0, h - 6, w * t, 6);
}

module.exports = { renderFrame, name: 'placeholder' };
