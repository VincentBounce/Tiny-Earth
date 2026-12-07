// Sprite stacks: a MagicaVoxel model (.vox) read as a pile of flat slices of pixel art, one per layer of the model,
// ground first, then drawn as sprite stacking draws them, in 2D, at one art pixel a pixel: each slice turned and squashed
// as the camera sees the ground, lifted by under one pixel over the one under it (so that the sides are whole, never
// striped), the finished stack outlined once; then shown, scaled up without smoothing, on a sprite facing the camera.
// Its axes on screen are the camera's own projection of the stack's axes at its ground point: it stands as a model
// there would, seen from any height and side.
// A stack's own frame: its front (the model's y), its right (its x), its up (its z).
import * as THREE from 'three';

export const PX = 0.07;    // a model's pixel, in the world's units (the catalogue's cars 2.2 long)
const OUTLINE = [24, 22, 30];
const FINE = 4;            // the most art pixels a model's pixel, drawn finer as the camera grazes the ground (so that
                           // no slice is under a pixel high: thin parts, a trunk, never vanish)

// a .vox file's first model: its size (x, y, z), its voxels (x, y, z, colour index each) and its palette (RGBA)
function readVox(buf) {
  const d = new DataView(buf), tag = (i) => String.fromCharCode(d.getUint8(i), d.getUint8(i + 1), d.getUint8(i + 2), d.getUint8(i + 3));
  let size = null, voxels = null, palette = null;
  // chunks after MAIN's head (at 8): an id, its content's length, its children's (none but MAIN's: the rest)
  for (let i = 20; i < buf.byteLength;) {
    const id = tag(i), n = d.getInt32(i + 4, true), at = i + 12;
    if (id === 'SIZE' && !size) size = [0, 4, 8].map((k) => d.getInt32(at + k, true));
    if (id === 'XYZI' && !voxels) voxels = new Uint8Array(buf, at + 4, d.getInt32(at, true) * 4);
    if (id === 'RGBA') palette = new Uint8Array(buf, at, 1024);
    i = at + n;
  }
  return { size, voxels, palette };
}

// a model as a stack: its slices side by side in one picture (slice z from u = z/Z), each darker toward the ground
function slicesOf({ size: [X, Y, Z], voxels, palette }) {
  const cv = document.createElement('canvas'); cv.width = Y * Z; cv.height = X;
  const g = cv.getContext('2d'), img = g.createImageData(cv.width, cv.height);
  for (let i = 0; i < voxels.length; i += 4) {
    const [x, y, z, c] = voxels.subarray(i, i + 4), p = (c - 1) * 4, k = 0.62 + 0.38 * (z / Math.max(1, Z - 1));
    const o = (x * cv.width + z * Y + y) * 4;
    img.data.set([palette[p] * k, palette[p + 1] * k, palette[p + 2] * k, 255], o);
  }
  g.putImageData(img, 0, 0);
  return cv;
}

// a stack drawn into a square canvas of side W, its axes as the camera sees them: F, S, N, the screen's offsets (x right,
// y down, in art pixels) of a pixel forward, to the right, up; the ground's middle where the box's middle falls at the
// canvas's. A slice lifted by over a pixel is drawn again in between. Then outlined: every empty pixel within `thick` of
// a full one. Returns the ground's middle, in the canvas.
function draw(g, stack, W, F, S, N, thick = 1) {
  const [X, Y, Z] = stack.size, ox = W / 2 - (N[0] * Z) / 2, oy = W / 2 - (N[1] * Z) / 2, steps = Math.max(1, Math.ceil(Math.hypot(...N)));
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, W);
  g.imageSmoothingEnabled = false;
  for (let t = 0; t < Z * steps; t++) {
    const z = t / steps;
    g.setTransform(F[0], F[1], S[0], S[1], Math.round(ox + z * N[0]), Math.round(oy + z * N[1]));
    g.drawImage(stack.canvas, Math.floor(z) * Y, 0, Y, X, -Y / 2, -X / 2, Y, X);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const img = g.getImageData(0, 0, W, W), a = img.data;
  let full = new Uint8Array(W * W);
  for (let i = 0; i < W * W; i++) full[i] = a[i * 4 + 3] >= 128;
  const solid = full.slice();
  // (the outline: the full pixels grown by one, thick times)
  for (let k = 0; k < thick; k++) {
    const grown = full.slice();
    for (let i = 0; i < W * W; i++) {
      const x = i % W;
      if (!full[i]) grown[i] = (x > 0 && full[i - 1]) || (x < W - 1 && full[i + 1]) || full[i - W] || full[i + W] ? 1 : 0;
    }
    full = grown;
  }
  for (let i = 0; i < W * W; i++) {
    if (solid[i]) a[i * 4 + 3] = 255; else a.set(full[i] ? [...OUTLINE, 255] : [0, 0, 0, 0], i * 4);
  }
  g.putImageData(img, 0, 0);
  return [ox, oy];
}
const sideOf = (W) => Math.ceil(W) + 4;   // (the outline's room)

// a stack loaded from its file: { name, size, canvas (its slices) }
export async function loadStack(name, url) {
  const vox = readVox(await (await fetch(url)).arrayBuffer());
  return { name, size: vox.size, canvas: slicesOf(vox) };
}

// a stack in the world: a sprite, posed at a ground point with a front and an up, redrawn as the camera sees it whenever
// that changes by half an art pixel at the stack's edge. Stacks are drawn whole, over the ground, the farthest first
// (sorted by their ground points, never cut by the ground: a flat picture facing the camera would sink into it); one
// whose ground point is under the globe's horizon is hidden.
export const STACKS_ORDER = 1e6;   // (sprites' draw order: over the ground, its things under this)
export function stackView(stack) {
  const [X, Y, Z] = stack.size, D = Math.hypot(X, Y, Z);
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const map = new THREE.CanvasTexture(canvas);
  map.magFilter = map.minFilter = THREE.NearestFilter; map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, alphaTest: 0.5, depthTest: false, depthWrite: false }));
  const at = new THREE.Vector3(), front = new THREE.Vector3(), up = new THREE.Vector3();
  const cam = new THREE.Vector3(), toCam = new THREE.Vector3(), a0 = new THREE.Vector3(), q = new THREE.Vector3();
  let key = '', ground = [0, 0], W = 1, fine = 1;
  return {
    sprite,
    pose(p, f, n) { at.copy(p); front.copy(f); up.copy(n); },
    update(camera) {
      cam.setFromMatrixPosition(camera.matrixWorld);
      toCam.copy(cam).sub(at);
      sprite.visible = toCam.dot(up) > 0;     // (its ground turned toward the camera)
      if (!sprite.visible) return;
      // a model's pixel along an axis, as the camera projects it at the ground point, in the sprite's plane (facing the
      // screen, at the ground point's depth), in model pixels; y down
      const depth = -q.copy(at).applyMatrix4(camera.matrixWorldInverse).z;
      const h = depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), w = h * camera.aspect;
      a0.copy(at).project(camera);
      const axis = (v) => { q.copy(at).addScaledVector(v, PX).project(camera); return [((q.x - a0.x) * w) / PX, (-(q.y - a0.y) * h) / PX]; };
      let F = axis(front), S = axis(front.clone().cross(up)), N = axis(up);
      // drawn finer as the ground is seen flatter: its narrowest way over a model's pixel at least one art pixel
      const narrow = Math.abs(F[0] * S[1] - F[1] * S[0]) / Math.max(Math.hypot(...F), Math.hypot(...S));
      const f = Math.min(FINE, Math.max(1, Math.ceil(1 / narrow)));
      [F, S, N] = [F, S, N].map(([x, y]) => [x * f, y * f]);
      const k = [f, ...F, ...S, ...N].map((x) => Math.round(x * 2 * Math.max(X, Y, Z))).join();
      if (k !== key) {
        key = k;
        if (f !== fine || W === 1) { fine = f; W = canvas.width = canvas.height = sideOf(D * f + 2 * f); map.dispose(); }
        ground = draw(g, stack, W, F, S, N, fine);
        map.needsUpdate = true;
      }
      // the sprite's anchor at the ground's middle
      sprite.center.set(ground[0] / W, 1 - ground[1] / W);
      sprite.position.copy(at);
      sprite.scale.setScalar((W * PX) / fine);
      sprite.renderOrder = STACKS_ORDER - toCam.length();
    },
  };
}

// a stack's picture, seen from the front's left and over it, in a square of px
export function thumbnail(stack, px = 56) {
  const [X, Y, Z] = stack.size, W = sideOf(Math.hypot(X, Y, Z)), a = Math.PI * 0.75, e = 0.6;
  const big = document.createElement('canvas'); big.width = big.height = W;
  const g = big.getContext('2d', { willReadFrequently: true });
  draw(g, stack, W, [Math.cos(a), -Math.sin(a) * Math.sin(e)], [Math.sin(a), Math.cos(a) * Math.sin(e)], [0, -Math.cos(e)]);
  // fitted: the drawn pixels' box, scaled up to fill the square
  const d = g.getImageData(0, 0, W, W).data;
  let x0 = W, y0 = W, x1 = 0, y1 = 0;
  for (let i = 0; i < W * W; i++) if (d[i * 4 + 3]) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const c = cv.getContext('2d'), side = Math.max(x1 - x0, y1 - y0) + 1, s = (px - 6) / side;
  c.imageSmoothingEnabled = false;
  c.drawImage(big, x0, y0, x1 - x0 + 1, y1 - y0 + 1, (px - (x1 - x0 + 1) * s) / 2, (px - (y1 - y0 + 1) * s) / 2, (x1 - x0 + 1) * s, (y1 - y0 + 1) * s);
  return cv;
}
