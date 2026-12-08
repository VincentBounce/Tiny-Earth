// The look, one for everything: a dusk palette, low-poly shapes each face one flat colour, and what glows (windows,
// lamps, lights) brighter than white for the bloom to take. Every piece is built of these shapes, merged into one mesh of
// solid faces and one of glowing faces.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PALETTE = {
  // the sky at dusk: deep overhead, a warm glow at the horizon; the haze the distance fades into
  zenith: 0x1d1745, sky: 0x5a3d8f, horizon: 0xff9a7a, haze: 0xc98aa8, space: 0x0c0a1e, sun: 0xffb27a,
  // the land, the sea
  grass: 0x5aae6e, meadow: 0x84c46c, forest: 0x2f7a5c, sand: 0xf2dca6, rock: 0x8f8d9c, snow: 0xf4f4ff, dry: 0xdcc28e,
  shallow: 0x3fc1c9, deep: 0x2b3f93,
  // the roads, the streets
  asphalt: 0x3b3654, line: 0xfff0c2, curb: 0xbfb4cf, paving: 0xd9cdb8, lamp: 0x2c2840,
  // what glows: windows, lamps, the car's lights
  window: 0xffcf7a, cool: 0xcfe2ff, red: 0xff3b3b, dark: 0x2a2744,
};
// a glowing colour: past white by k, for the bloom
export const glow = (hex, k = 3) => new THREE.Color(hex).multiplyScalar(k);

// the two materials: solid faces lit by the sun, flat; glowing faces, unlit
export const SOLID = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92 });
export const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });

// a shape painted one colour (a THREE.Color or a hex): non-indexed, only position and colour (merged later)
export function paint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, c = color.isColor ? color : new THREE.Color(color);
  const a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// the shapes, standing on y = 0 at (x, z): a box; a frustum of 4 sides (top k times the bottom: a mansard, a hip roof,
// a pyramid at 0); a gable roof (its ridge along x); a prism of n sides (a tower, a column; top k times its bottom)
export const box = (w, h, d, color, x = 0, y = 0, z = 0) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color);
export const frustum = (w, h, d, k, color, x = 0, y = 0, z = 0) =>
  paint(new THREE.CylinderGeometry(k, 1, h, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2, 1, d / Math.SQRT2).translate(x, y + h / 2, z), color);
export function gable(w, h, d, color, x = 0, y = 0, z = 0) {
  const s = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  return paint(new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x - w / 2, y, z), color);
}
export const prism = (r, h, n, k, color, x = 0, y = 0, z = 0) => paint(new THREE.CylinderGeometry(r * k, r, h, n).translate(x, y + h / 2, z), color);
// a lathe's shape about y (points [radius, height]), of n sides: a dome, an onion
export const lathe = (pts, n, color, x = 0, y = 0, z = 0) => paint(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), n).translate(x, y, z), color);
// a beam of a thickness from a to b (Vector3s)
export function beam(a, b, t, color) {
  const d = b.clone().sub(a), g = new THREE.BoxGeometry(t, d.length(), t).translate(0, d.length() / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate(a.x, a.y, a.z), color);
}
// a flat quad facing +z, centred at (x, y, z), for windows and faces of clocks: turned by the caller
export const quad = (w, h, color, x = 0, y = 0, z = 0) => paint(new THREE.PlaneGeometry(w, h).translate(x, y, z), color);

// shapes moved by a matrix
export const moved = (gs, m) => gs.map((g) => g.applyMatrix4(m));
// one mesh of shapes (null for none), its faces flat; solid ones cast and take shadows
export function mesh(gs, material = SOLID) {
  if (!gs.length) return null;
  const g = mergeGeometries(gs);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  if (material === SOLID) m.castShadow = m.receiveShadow = true;
  return m;
}
