'use strict';

/**
 * Original procedural low-poly 3D scene.
 *
 * A slowly rotating faceted crystal (an octahedron stretched into a gem) floats
 * above a flat ground plane, under a vertical gradient sky. All geometry is
 * generated here from scratch -- no imported models, no trademarked IP. The
 * animation is driven entirely by t in [0, 1] so the clip loops seamlessly.
 *
 * Rendered by the CPU software rasterizer in raster3d.js (retro mode on), then
 * handed to node-canvas via ctx.putImageData. The retro vertex jitter and
 * affine shading warp come from the rasterizer; additional CRT/VHS grading is
 * applied later by the post-processing chain.
 *
 * Signature: renderFrame(ctx, canvas, i, total, t), t in [0, 1].
 */

const {
  Rasterizer,
  vec3,
  matMul,
  matTranslate,
  matRotX,
  matRotY,
  matPerspective,
} = require('./raster3d');

const TAU = Math.PI * 2;

/** Build a faceted "crystal": a bipyramid with a stretched middle band. */
function buildCrystal() {
  const top = vec3(0, 1.5, 0);
  const bottom = vec3(0, -1.5, 0);
  const ring = [];
  const sides = 6;
  for (let s = 0; s < sides; s++) {
    const a = (s / sides) * TAU;
    ring.push(vec3(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9));
  }
  const vertices = [top, bottom, ...ring];
  const faces = [];
  const faceColors = [];
  // Warm/cool facet palette for a gem-like read.
  const palette = [
    [255, 99, 146],
    [120, 190, 255],
    [255, 205, 112],
    [150, 255, 196],
    [196, 150, 255],
    [255, 150, 120],
  ];
  for (let s = 0; s < sides; s++) {
    const r0 = 2 + s;
    const r1 = 2 + ((s + 1) % sides);
    // Top cap triangle (top, ring[s], ring[s+1]).
    faces.push([0, r0, r1]);
    faceColors.push(palette[s % palette.length]);
    // Bottom cap triangle (bottom, ring[s+1], ring[s]).
    faces.push([1, r1, r0]);
    faceColors.push(palette[(s + 3) % palette.length]);
  }
  return { vertices, faces, faceColors };
}

/** Build a flat ground quad (two triangles) well below the crystal. */
function buildGround() {
  const y = -2.2;
  const s = 8;
  const vertices = [
    vec3(-s, y, -s),
    vec3(s, y, -s),
    vec3(s, y, s),
    vec3(-s, y, s),
  ];
  const faces = [
    [0, 1, 2],
    [0, 2, 3],
  ];
  const faceColors = [
    [60, 70, 110],
    [60, 70, 110],
  ];
  return { vertices, faces, faceColors };
}

const CRYSTAL = buildCrystal();
const GROUND = buildGround();

// Reuse one rasterizer sized to the canvas across frames.
let raster = null;

function paintSky(ctx, w, h, t) {
  const phase = t * TAU;
  const hueTop = (255 + Math.sin(phase) * 25 + 360) % 360;
  const hueBottom = (205 + Math.cos(phase * 0.6) * 30 + 360) % 360;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, `hsl(${hueTop}, 60%, 16%)`);
  grad.addColorStop(1, `hsl(${hueBottom}, 55%, 34%)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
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

  // Sky gradient first, straight onto the canvas.
  paintSky(ctx, w, h, t);
  const imageData = ctx.getImageData(0, 0, w, h);

  if (!raster || raster.width !== w || raster.height !== h) {
    raster = new Rasterizer(w, h, { retro: true, grid: 3 });
  }

  // Seed the rasterizer color buffer with the sky so empty pixels keep it.
  raster.color.set(imageData.data);
  for (let p = 0; p < raster.depth.length; p++) raster.depth[p] = Infinity;

  const aspect = w / h;
  const proj = matPerspective((55 * Math.PI) / 180, aspect, 0.1, 100);
  // Camera at z = 6 looking down -z: bake the view as a translation.
  const view = matTranslate(0, -0.2, -6);
  const viewProj = matMul(proj, view);

  // Ground stays fixed.
  raster.drawMesh(GROUND, matTranslate(0, 0, 0), viewProj);

  // Crystal: continuous spin + gentle bob, looping over t.
  const spin = t * TAU;
  const bob = Math.sin(t * TAU) * 0.35;
  const model = matMul(
    matTranslate(0, bob, 0),
    matMul(matRotY(spin), matRotX(Math.sin(spin * 0.5) * 0.3)),
  );
  raster.drawMesh(CRYSTAL, model, viewProj);

  raster.blit(imageData);
  ctx.putImageData(imageData, 0, 0);
}

module.exports = { renderFrame, name: 'lowpoly' };
