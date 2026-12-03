'use strict';

/**
 * Original 2D cartoon scene.
 *
 * A bouncing round "blob" character with big expressive eyes hops across a
 * flat two-tone background while a couple of simple shapes drift behind it.
 * Drawn entirely with node-canvas 2D primitives: bold black outlines, flat
 * fills, and classic squash/stretch on the bounce. All art is original and
 * generic -- no trademarked characters.
 *
 * Signature: renderFrame(ctx, canvas, i, total, t), t in [0, 1].
 */

const TAU = Math.PI * 2;

function lerp(a, b, k) {
  return a + (b - a) * k;
}

/** Bold-outline filled ellipse helper. */
function blob(ctx, x, y, rx, ry, fill, lineW) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineW;
  ctx.strokeStyle = '#1b1b2b';
  ctx.stroke();
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {import('canvas').Canvas} canvas
 * @param {number} i
 * @param {number} total
 * @param {number} t normalized time [0, 1]
 */
function renderFrame(ctx, canvas, i, total, t) {
  const w = canvas.width;
  const h = canvas.height;

  // --- Two-tone flat background with a ground band ---
  ctx.fillStyle = '#ffd76b';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ff8f3f';
  const groundY = h * 0.72;
  ctx.fillRect(0, groundY, w, h - groundY);

  // --- Drifting background clouds (simple overlapping circles) ---
  ctx.save();
  for (let c = 0; c < 3; c++) {
    const drift = ((t + c / 3) % 1) * (w + 160) - 80;
    const cy = h * (0.18 + c * 0.1);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.arc(drift + k * 26, cy, 22 - Math.abs(k) * 4, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();

  // --- Bouncing character ---
  // Two hops across the clip; height follows abs(sin) for a lively bounce.
  const hops = 2;
  const hopPhase = (t * hops) % 1;
  const bounce = Math.abs(Math.sin(hopPhase * Math.PI));
  const cx = lerp(w * 0.2, w * 0.8, t);
  const baseY = groundY - 70;
  const cy = baseY - bounce * (h * 0.22);

  // Squash on landing (bounce near 0), stretch at the apex (bounce near 1).
  const squash = 1 - (1 - bounce) * 0.35;
  const rx = 70 / squash;
  const ry = 70 * squash;

  // Contact shadow on the ground, shrinking as the blob rises.
  ctx.save();
  ctx.globalAlpha = 0.25 * (1 - bounce * 0.7);
  ctx.fillStyle = '#1b1b2b';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 6, rx * 0.8, 14, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Body.
  blob(ctx, cx, cy, rx, ry, '#4fd1ff', 7);

  // Eyes (whites + pupils that look toward travel direction).
  const look = 6;
  const eyeDx = rx * 0.34;
  const eyeY = cy - ry * 0.18;
  for (const sign of [-1, 1]) {
    const ex = cx + sign * eyeDx;
    blob(ctx, ex, eyeY, 18, 22, '#ffffff', 4);
    ctx.beginPath();
    ctx.fillStyle = '#1b1b2b';
    ctx.arc(ex + look, eyeY + 4, 8, 0, TAU);
    ctx.fill();
  }

  // Smile: a simple arc that widens at the apex of the hop.
  ctx.beginPath();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#1b1b2b';
  ctx.lineCap = 'round';
  ctx.arc(cx, cy + ry * 0.2, 26, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Little cheeks for charm.
  ctx.fillStyle = 'rgba(255,120,150,0.8)';
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + sign * rx * 0.55, cy + ry * 0.1, 9, 0, TAU);
    ctx.fill();
  }
}

module.exports = { renderFrame, name: 'cartoon' };
