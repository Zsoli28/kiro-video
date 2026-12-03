'use strict';

const { test } = require('node:test');
const assert = require('node:assert');

const {
  Rasterizer,
  vec3,
  matMul,
  matTranslate,
  matPerspective,
  transformPoint,
} = require('../src/render/raster3d');

const WIDTH = 200;
const HEIGHT = 200;

function viewProj() {
  const proj = matPerspective(Math.PI / 2, WIDTH / HEIGHT, 0.1, 100);
  const view = matTranslate(0, 0, -5); // camera backed off along +z
  return matMul(proj, view);
}

test('a point on the view axis projects to the screen center', () => {
  const r = new Rasterizer(WIDTH, HEIGHT, { retro: false });
  const vp = viewProj();
  const p = r.project(vp, vec3(0, 0, 0));
  assert.ok(p, 'point in front of camera must project');
  assert.ok(Math.abs(p.x - WIDTH / 2) < 1e-6, `expected center x, got ${p.x}`);
  assert.ok(Math.abs(p.y - HEIGHT / 2) < 1e-6, `expected center y, got ${p.y}`);
});

test('a point above the axis projects to the upper half of the screen', () => {
  const r = new Rasterizer(WIDTH, HEIGHT, { retro: false });
  const vp = viewProj();
  const center = r.project(vp, vec3(0, 0, 0));
  const up = r.project(vp, vec3(0, 1, 0));
  // +y in world is up; screen y grows downward, so a +y point sits ABOVE center.
  assert.ok(up.y < center.y, `expected upper-half y (<${center.y}), got ${up.y}`);
  assert.ok(Math.abs(up.x - WIDTH / 2) < 1e-6, 'x stays centered for a purely vertical offset');
});

test('a point to the right projects right of center; symmetric left mirrors it', () => {
  const r = new Rasterizer(WIDTH, HEIGHT, { retro: false });
  const vp = viewProj();
  const right = r.project(vp, vec3(1, 0, 0));
  const left = r.project(vp, vec3(-1, 0, 0));
  assert.ok(right.x > WIDTH / 2, `right point x should exceed center, got ${right.x}`);
  assert.ok(left.x < WIDTH / 2, `left point x should be under center, got ${left.x}`);
  // Mirror symmetry about the center.
  assert.ok(Math.abs((right.x - WIDTH / 2) - (WIDTH / 2 - left.x)) < 1e-6, 'left/right must mirror');
});

test('perspective: a farther point projects closer to center than a near one', () => {
  const r = new Rasterizer(WIDTH, HEIGHT, { retro: false });
  const vp = viewProj();
  // Same world x, different depth. Farther from camera => smaller screen offset.
  const near = r.project(vp, vec3(1, 0, 1)); // closer to camera (z=1)
  const far = r.project(vp, vec3(1, 0, -1)); // farther (z=-1)
  const nearOff = Math.abs(near.x - WIDTH / 2);
  const farOff = Math.abs(far.x - WIDTH / 2);
  assert.ok(nearOff > farOff, `nearer point must project wider (${nearOff} vs ${farOff})`);
});

test('a point behind the camera does not project (returns null)', () => {
  const r = new Rasterizer(WIDTH, HEIGHT, { retro: false });
  const vp = viewProj();
  // View translates by -5 in z, so world z = +10 is behind the camera.
  const p = r.project(vp, vec3(0, 0, 10));
  assert.strictEqual(p, null);
});

test('retro mode snaps projected coordinates to the grid', () => {
  const grid = 8;
  const retro = new Rasterizer(WIDTH, HEIGHT, { retro: true, grid });
  const plain = new Rasterizer(WIDTH, HEIGHT, { retro: false });
  const vp = viewProj();
  // Pick an off-axis point so its un-snapped projection is NOT grid-aligned.
  const target = vec3(0.37, -0.21, 0.13);
  const snapped = retro.project(vp, target);
  const raw = plain.project(vp, target);

  assert.strictEqual(snapped.x % grid, 0, `snapped x (${snapped.x}) must land on the grid`);
  assert.strictEqual(snapped.y % grid, 0, `snapped y (${snapped.y}) must land on the grid`);
  // Confirm snapping actually moved the coordinate (not already grid-aligned).
  assert.ok(raw.x % grid !== 0 || raw.y % grid !== 0, 'raw projection should be off-grid for this point');
  assert.strictEqual(snapped.x, Math.round(raw.x / grid) * grid);
  assert.strictEqual(snapped.y, Math.round(raw.y / grid) * grid);
});

test('matrix helpers: translate then project matches manual transform', () => {
  const model = matTranslate(2, 3, -4);
  const clip = transformPoint(model, vec3(1, 1, 1));
  assert.deepStrictEqual(
    { x: clip.x, y: clip.y, z: clip.z, w: clip.w },
    { x: 3, y: 4, z: -3, w: 1 },
  );
});

test('drawMesh fills visible geometry into the color buffer over the background', () => {
  const r = new Rasterizer(WIDTH, HEIGHT, { retro: false });
  const bg = [10, 20, 30];
  r.begin(bg);
  // A big front-facing triangle (clockwise in screen space) centered on-axis.
  const mesh = {
    vertices: [vec3(-1.2, -1.2, 0), vec3(0, 1.4, 0), vec3(1.2, -1.2, 0)],
    faces: [[0, 1, 2]],
    faceColors: [[240, 40, 40]],
  };
  r.drawMesh(mesh, matTranslate(0, 0, 0), viewProj());

  // Center pixel should now be the (shaded) red face, not the background.
  const ci = (HEIGHT / 2) * WIDTH + WIDTH / 2;
  const red = r.color[ci * 4];
  const green = r.color[ci * 4 + 1];
  const blue = r.color[ci * 4 + 2];
  assert.ok(
    red !== bg[0] || green !== bg[1] || blue !== bg[2],
    'center pixel must be overwritten by the drawn triangle',
  );
  assert.ok(red > green && red > blue, `red channel should dominate for a red face (r=${red}, g=${green}, b=${blue})`);
  // A far corner should remain the background color.
  assert.strictEqual(r.color[0], bg[0]);
  assert.strictEqual(r.color[1], bg[1]);
  assert.strictEqual(r.color[2], bg[2]);
});
