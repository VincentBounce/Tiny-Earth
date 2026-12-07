// Sprite stacks: a MagicaVoxel model (.vox) read as a pile of flat slices of pixel art, one per layer of the model,
// ground first. In the world each slice is a flat quad, the quads stacked one over the other; seen from above or three
// quarters they make a volume. Its own frame: x forward (the model's y), y up (its z), z to the right (its x).
import * as THREE from 'three';

export const PX = 0.07;    // a model's pixel, in the world's units (the catalogue's cars 2.2 long)
const SUB = 2;             // quads per slice: no gap seen between slices from a low camera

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

// the pile: quads in the stack's frame, each showing its slice
function pileOf([X, Y, Z]) {
  const pos = [], uv = [], idx = [], x = (Y / 2) * PX, z = (X / 2) * PX;
  for (let s = 0; s < Z * SUB; s++) {
    const y = (s / SUB + 0.5) * PX, u0 = Math.floor(s / SUB) / Z, u1 = u0 + 1 / Z, n = pos.length / 3;
    pos.push(-x, y, -z, x, y, -z, x, y, z, -x, y, z);
    uv.push(u0, 1, u1, 1, u1, 0, u0, 0);
    idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// a stack loaded from its file: { name, size, canvas, geometry, material, mesh() }
export async function loadStack(name, url) {
  const vox = readVox(await (await fetch(url)).arrayBuffer());
  const canvas = slicesOf(vox), map = new THREE.CanvasTexture(canvas);
  map.magFilter = map.minFilter = THREE.NearestFilter; map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false;
  const geometry = pileOf(vox.size), material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
  return { name, size: vox.size, canvas, geometry, material, mesh: () => new THREE.Mesh(geometry, material) };
}

// a stack's picture as sprite stacking draws it in 2D: each slice turned, squashed for the pitch and lifted, ground first
export function thumbnail(stack, px = 56) {
  const [X, Y, Z] = stack.size, cv = document.createElement('canvas'); cv.width = cv.height = px;
  const g = cv.getContext('2d'), SQUASH = 0.55, rise = Math.sqrt(1 - SQUASH * SQUASH);
  const s = (px * 0.8) / Math.max(Math.hypot(X, Y), Math.hypot(X, Y) * SQUASH + Z * rise);
  const base = px / 2 + (Z * rise * s) / 2, steps = Math.max(1, Math.ceil(rise * s));
  g.imageSmoothingEnabled = false;
  for (let z = 0; z < Z; z++) {
    for (let t = 0; t < steps; t++) {
      g.save();
      g.translate(px / 2, base - (z + t / steps) * rise * s);
      g.scale(s, s * SQUASH);
      g.rotate(-Math.PI / 4);
      g.drawImage(stack.canvas, z * Y, 0, Y, X, -Y / 2, -X / 2, Y, X);
      g.restore();
    }
  }
  return cv;
}
