'use strict';

/**
 * Minimal CPU software 3D rasterizer drawing onto a node-canvas ImageData
 * framebuffer. No WebGL, no GPU, no external 3D libraries -- all math is done
 * here in plain JavaScript.
 *
 * Features:
 *   - 3D vector / 4x4 matrix math (perspective, rotation, translation).
 *   - Perspective projection to screen space.
 *   - Triangle fill with a per-pixel z-buffer (depth test) and barycentric
 *     interpolation of vertex colors (gouraud-ish) or flat per-face shading.
 *   - A 'retro' mode that reproduces two signature PS1 artifacts:
 *       (a) VERTEX JITTER: projected vertex screen coordinates are snapped to a
 *           coarse integer grid, so geometry wobbles as it moves.
 *       (b) AFFINE WARP: vertex attributes (color) are interpolated in screen
 *           space WITHOUT perspective correction, so shading/texturing swims
 *           across large triangles.
 *
 * The rasterizer owns its own color buffer + depth buffer. Call begin() per
 * frame, draw triangles/meshes, then blit() to copy pixels into a canvas
 * ImageData.
 */

// ---------------------------------------------------------------------------
// Vector math
// ---------------------------------------------------------------------------

function vec3(x, y, z) {
  return { x, y, z };
}

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize(a) {
  const len = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

// ---------------------------------------------------------------------------
// 4x4 matrices (column-vector convention: result = M * v), row-major storage.
// ---------------------------------------------------------------------------

function matIdentity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function matMul(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[r * 4 + k] * b[k * 4 + c];
      out[r * 4 + c] = s;
    }
  }
  return out;
}

function matTranslate(x, y, z) {
  return [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
}

function matRotX(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
}

function matRotY(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1];
}

function matRotZ(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/**
 * Perspective projection matrix.
 * @param {number} fovY vertical field of view in radians.
 * @param {number} aspect width / height.
 * @param {number} near near plane (> 0).
 * @param {number} far far plane.
 */
function matPerspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  return [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, 2 * far * near * nf,
    0, 0, -1, 0,
  ];
}

/** Transform a vec3 (w=1) by a 4x4 matrix, returning {x,y,z,w}. */
function transformPoint(m, v) {
  return {
    x: m[0] * v.x + m[1] * v.y + m[2] * v.z + m[3],
    y: m[4] * v.x + m[5] * v.y + m[6] * v.z + m[7],
    z: m[8] * v.x + m[9] * v.y + m[10] * v.z + m[11],
    w: m[12] * v.x + m[13] * v.y + m[14] * v.z + m[15],
  };
}

/**
 * Transform a direction vec3 (w=0) by a 4x4 matrix, ignoring translation.
 * Used to carry model-space normals into world space. For the rotation +
 * uniform-scale + translation matrices this rasterizer builds, the upper-left
 * 3x3 is the correct linear part to apply to a normal.
 */
function transformDirection(m, v) {
  return {
    x: m[0] * v.x + m[1] * v.y + m[2] * v.z,
    y: m[4] * v.x + m[5] * v.y + m[6] * v.z,
    z: m[8] * v.x + m[9] * v.y + m[10] * v.z,
  };
}

// ---------------------------------------------------------------------------
// Rasterizer
// ---------------------------------------------------------------------------

class Rasterizer {
  /**
   * @param {number} width
   * @param {number} height
   * @param {object} [opts]
   * @param {boolean} [opts.retro=false] enable PS1 vertex jitter + affine warp.
   * @param {number} [opts.grid=4] vertex-snap grid size in pixels (retro mode).
   */
  constructor(width, height, opts = {}) {
    this.width = width;
    this.height = height;
    this.retro = !!opts.retro;
    this.grid = Math.max(1, Math.floor(opts.grid != null ? opts.grid : 4));
    this.color = new Uint8ClampedArray(width * height * 4);
    this.depth = new Float32Array(width * height);
    this.light = normalize(opts.light || vec3(-0.4, -0.7, -0.6));
  }

  /** Clear color + depth buffers. Accepts an [r,g,b] background. */
  begin(bg = [0, 0, 0]) {
    const { color, depth } = this;
    for (let i = 0; i < depth.length; i++) {
      depth[i] = Infinity;
      const p = i * 4;
      color[p] = bg[0];
      color[p + 1] = bg[1];
      color[p + 2] = bg[2];
      color[p + 3] = 255;
    }
  }

  /**
   * Project a model-space point to screen space using the given MVP matrix.
   * Returns null if the point is behind the camera (w <= 0).
   * Applies retro vertex snapping when enabled.
   * @returns {{x:number,y:number,z:number,w:number}|null}
   */
  project(mvp, v) {
    const clip = transformPoint(mvp, v);
    if (clip.w <= 1e-6) return null;
    const invW = 1 / clip.w;
    const ndcX = clip.x * invW;
    const ndcY = clip.y * invW;
    const ndcZ = clip.z * invW;
    let sx = (ndcX * 0.5 + 0.5) * this.width;
    let sy = (1 - (ndcY * 0.5 + 0.5)) * this.height;
    if (this.retro) {
      // PS1 vertex jitter: snap integer screen coords to a coarse grid.
      sx = Math.round(sx / this.grid) * this.grid;
      sy = Math.round(sy / this.grid) * this.grid;
    }
    return { x: sx, y: sy, z: ndcZ, w: clip.w };
  }

  /**
   * Fill a screen-space triangle with per-vertex colors and depth testing.
   * In retro mode interpolation is affine (screen-space) -- not perspective
   * corrected -- which is the source of PS1 "texture swim".
   *
   * @param {{x,y,z,w}} a
   * @param {{x,y,z,w}} b
   * @param {{x,y,z,w}} c
   * @param {[number,number,number][]} colors per-vertex [r,g,b].
   */
  fillTriangle(a, b, c, colors) {
    const { color, depth, width, height, retro } = this;

    const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    if (minX > maxX || minY > maxY) return;

    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area) < 1e-6) return;
    const invArea = 1 / area;

    // Perspective-correct interpolation needs 1/w at each vertex; affine skips it.
    const iwa = 1 / a.w;
    const iwb = 1 / b.w;
    const iwc = 1 / c.w;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        // Barycentric weights.
        let w0 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) * invArea;
        let w1 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) * invArea;
        let w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;

        // Depth (always perspective-sane via NDC z).
        const z = w0 * a.z + w1 * b.z + w2 * c.z;
        const di = y * width + x;
        if (z >= depth[di]) continue;
        depth[di] = z;

        let r;
        let g;
        let bl;
        if (retro) {
          // Affine (screen-space) attribute interpolation: PS1 texture warp.
          r = w0 * colors[0][0] + w1 * colors[1][0] + w2 * colors[2][0];
          g = w0 * colors[0][1] + w1 * colors[1][1] + w2 * colors[2][1];
          bl = w0 * colors[0][2] + w1 * colors[1][2] + w2 * colors[2][2];
        } else {
          // Perspective-correct interpolation.
          const denom = w0 * iwa + w1 * iwb + w2 * iwc;
          const p0 = (w0 * iwa) / denom;
          const p1 = (w1 * iwb) / denom;
          const p2 = (w2 * iwc) / denom;
          r = p0 * colors[0][0] + p1 * colors[1][0] + p2 * colors[2][0];
          g = p0 * colors[0][1] + p1 * colors[1][1] + p2 * colors[2][1];
          bl = p0 * colors[0][2] + p1 * colors[1][2] + p2 * colors[2][2];
        }

        const p = di * 4;
        color[p] = r;
        color[p + 1] = g;
        color[p + 2] = bl;
        color[p + 3] = 255;
      }
    }
  }

  /**
   * Draw a mesh of triangles with a model matrix and a view-projection matrix.
   * Performs back-face culling, flat lighting (unless per-vertex colors given),
   * and painter-safe depth testing via the z-buffer.
   *
   * @param {object} mesh
   * @param {vec3[]} mesh.vertices model-space positions.
   * @param {number[][]} mesh.faces index triples into vertices.
   * @param {[number,number,number][]} [mesh.faceColors] base color per face.
   * @param {number[]} model 4x4 model matrix.
   * @param {number[]} viewProj 4x4 view*projection matrix.
   */
  drawMesh(mesh, model, viewProj) {
    const mvp = matMul(viewProj, model);
    const { vertices, faces } = mesh;
    const faceColors = mesh.faceColors || [];

    for (let fi = 0; fi < faces.length; fi++) {
      const [i0, i1, i2] = faces[fi];
      const v0 = vertices[i0];
      const v1 = vertices[i1];
      const v2 = vertices[i2];

      // World-space normal for lighting: build the normal from model-space
      // vertices, then carry it into world space with the model matrix so
      // shading tracks the mesh as it rotates. (Culling is done separately in
      // screen space from the projected winding, below.)
      const modelNormal = cross(sub(v1, v0), sub(v2, v0));
      const wn = normalize(transformDirection(model, modelNormal));

      const pa = this.project(mvp, v0);
      const pb = this.project(mvp, v1);
      const pc = this.project(mvp, v2);
      if (!pa || !pb || !pc) continue;

      // Back-face cull in screen space (clockwise winding is front-facing here).
      const screenArea = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
      if (screenArea <= 0) continue;

      // Flat diffuse shading from a single directional light.
      const base = faceColors[fi] || [200, 200, 200];
      const ndl = Math.max(0.15, -dot(wn, this.light));
      const shaded = [base[0] * ndl, base[1] * ndl, base[2] * ndl];
      this.fillTriangle(pa, pb, pc, [shaded, shaded, shaded]);
    }
  }

  /** Copy the color buffer into a canvas ImageData's data array. */
  blit(imageData) {
    imageData.data.set(this.color);
    return imageData;
  }
}

module.exports = {
  Rasterizer,
  vec3,
  sub,
  cross,
  dot,
  normalize,
  matIdentity,
  matMul,
  matTranslate,
  matRotX,
  matRotY,
  matRotZ,
  matPerspective,
  transformPoint,
  transformDirection,
};
