// The cities: each far bigger than it is, a square grid of streets on its plain, its blocks built in its own manner
// (Paris's cream fronts and grey mansards, London's brick rows, Rome's ochre and terracotta, Moscow's pastels, the towers
// of New York, Tokyo or Dubai…), its windows lit, its shops, its monument on a square in its middle, a lamp at each crossing. Streets are the car's ground;
// buildings its walls. All known by construction: a point's street or block from its place in the grid.
import * as THREE from 'three';
import { PALETTE, GLOW, glow, box, frustum, gable, prism, quad, paint, moved, mesh } from './style.js';
import { LANDMARKS } from './landmarks.js';
import { R, fromLonLat, rand, spot } from './world.js';
import { PLAIN } from './earth.js';

const BLOCK = 16;              // a block's side, in world units
const STREET = 6;              // a street's width
const CELL = BLOCK + STREET;
const CURB = 0.18;             // the sidewalks' height over the street
const WALK = 1.4;              // their width, round each block
const FLOOR = 1.1;             // a storey's height
const STREETS = PLAIN + 0.02;  // the streets' height over R

// name: [longitude, latitude] (moved a little where two cities would touch), blocks a side, manner, monument
export const CITIES = {
  Paris: [[2.35, 48.6], 5, 'paris', 'eiffel'],
  London: [[-0.4, 51.9], 5, 'london', 'bigben'],
  Rome: [[12.5, 41.9], 5, 'rome', 'colosseum'],
  Moscow: [[37.62, 55.75], 5, 'moscow', 'basil'],
  'New York': [[-74.0, 40.7], 6, 'newyork', 'empire'],
  Berlin: [[13.4, 52.52], 5, 'berlin', 'brandenburg'],
  Istanbul: [[28.97, 41.01], 5, 'istanbul', 'sophia'],
  Cairo: [[31.24, 30.04], 5, 'cairo', 'pyramids'],
  Dubai: [[55.27, 25.2], 5, 'dubai', 'burj'],
  Tokyo: [[139.69, 35.69], 6, 'tokyo', 'tokyo'],
  Sydney: [[151.2, -33.87], 5, 'sydney', 'opera'],
  Rio: [[-43.2, -22.9], 5, 'rio', 'christ'],
};
// a city's half side, in world units
export const half = (n) => (n * BLOCK + (n + 1) * STREET) / 2;
// the middle of its k-th street (from its west or north edge), in world units from its middle
export const street = (n, k) => -half(n) + STREET / 2 + k * CELL;

// ── the buildings ─────────────────────────────────────────────
const SHOPS = [0xffd28a, 0xffb0c8, 0xa8e8ff, 0xfff0c0], AWNINGS = [0xd9473c, 0x2f7fc8, 0x3fa35a, 0xe8b84a, 0x7a4fb0];
// a building w wide (x), d deep (z), of floors, standing at the origin: its walls, its windows (lit ones glowing, the
// others dark), its roof (mansard, gable, hip, flat)
export function building(r, w, d, floors, wall, roof, roofColor, lit = 0.4) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const solid = [box(w, floors * FLOOR, d, wall)], lights = [], H = floors * FLOOR;
  const warm = [glow(PALETTE.window, 1.6), glow(0xffe0a8, 1.7), glow(PALETTE.cool, 1.4)];
  for (const [len, depth, turn] of [[w, d, 0], [d, w, Math.PI / 2], [w, d, Math.PI], [d, w, -Math.PI / 2]]) {
    const cols = Math.max(1, Math.floor(len / 1.3));
    // (some fronts a shop on the ground floor: a lit window along it under an awning)
    const shop = r() < 0.5;
    if (shop) lights.push(quad(len * 0.8, 0.7, glow(pick(SHOPS), 1.7), 0, 0.5, depth / 2 + 0.02).rotateY(turn)), solid.push(box(len * 0.86, 0.08, 0.55, pick(AWNINGS), 0, 0.95, depth / 2 + 0.27).rotateY(turn));
    for (let f = shop ? 1 : 0; f < floors; f++) for (let c = 0; c < cols; c++) {
      const x = -len / 2 + (c + 0.5) * (len / cols), y = f * FLOOR + 0.6, q = r() < lit;
      (q ? lights : solid).push(quad(0.5, 0.62, q ? warm[Math.floor(r() * (r() < 0.8 ? 2 : 3))] : PALETTE.dark, x, y, depth / 2 + 0.02).rotateY(turn));
    }
  }
  if (roof === 'mansard') {
    solid.push(frustum(w, 1.5, d, 0.62, roofColor, 0, H));
    for (let c = 0; c < Math.floor(w / 2.2); c++) lights.push(quad(0.4, 0.5, glow(PALETTE.window, 1.8), -w / 2 + 1.1 + c * 2.2, H + 0.6, d / 2 - 0.25));
  } else if (roof === 'gable') solid.push(gable(w, 1.5, d, roofColor, 0, H));
  else if (roof === 'hip') solid.push(frustum(w + 0.3, 1.1, d + 0.3, 0.35, roofColor, 0, H));
  else solid.push(box(w + 0.15, 0.25, d + 0.15, roofColor, 0, H));
  if (roof !== 'flat' && r() < 0.6) solid.push(box(0.5, 1.1, 0.5, roofColor, (r() - 0.5) * w * 0.6, H + 0.6, (r() - 0.5) * d * 0.4));
  return { solid, glow: lights };
}
// a tower of setbacks: sections each narrower, a water tank on the lower ones, a red light on the tall
function tower(r, w, d, floors, wall) {
  const solid = [], lights = [];
  let y = 0, k = 1, f = floors;
  while (f > 0) {
    const n = Math.min(f, 8 + Math.floor(r() * 14)), part = building(r, w * k, d * k, n, wall, 'flat', 0x6b6f86, 0.62);
    solid.push(...moved(part.solid, new THREE.Matrix4().makeTranslation(0, y, 0)));
    lights.push(...moved(part.glow, new THREE.Matrix4().makeTranslation(0, y, 0)));
    y += n * FLOOR + 0.25; f -= n; k *= 0.78;
  }
  if (floors < 20) solid.push(prism(0.7, 1.4, 8, 1, 0x8a6a4a, w * 0.2, y + 0.6), prism(0.8, 0.8, 8, 0.05, 0x5a4a3a, w * 0.2, y + 2));
  else lights.push(box(0.3, 0.3, 0.3, glow(PALETTE.red, 4), 0, y + 0.2));
  return { solid, glow: lights };
}

// the manners: each a block's buildings (on its footprint, F a side, at the origin)
const MANNERS = {
  paris: { walls: [0xf0e2c4, 0xe9d6b2, 0xf5ead2], roof: 0x5f6c8c, floors: [5, 7], kind: 'mansard' },
  london: { walls: [0xb5583e, 0xa34a36, 0xc9714f, 0xe8e0d0], roof: 0x4d4a5c, floors: [3, 5], kind: 'gable' },
  rome: { walls: [0xe2a95c, 0xd98a52, 0xefcf8f, 0xc96a44], roof: 0xc4623c, floors: [3, 6], kind: 'hip' },
  moscow: { walls: [0xf2d4c4, 0xcfe3d6, 0xf3e6b4, 0xd8d0ec], roof: 0x3f8a6a, floors: [4, 7], kind: 'hip' },
  newyork: { walls: [0xc8b9a2, 0x8e9fbe, 0xb07a62, 0x6e7c99, 0xd8d2c4], roof: 0x6b6f86, floors: [12, 46], kind: 'tower' },
  berlin: { walls: [0xe4e0d6, 0xcfd3d8, 0xe8d8b8, 0xb9c2c9], roof: 0x5c5e6e, floors: [5, 7], kind: 'hip' },
  istanbul: { walls: [0xf3e7d3, 0xe6b98f, 0xd9a3a0, 0xf0d8a8], roof: 0xb4553c, floors: [3, 5], kind: 'hip' },
  cairo: { walls: [0xe3c99a, 0xd6b07a, 0xeedbb4, 0xc99a6a], roof: 0xcfb07c, floors: [3, 7], kind: 'flat' },
  dubai: { walls: [0x9fb3cc, 0xc9d6e3, 0x7f93ad, 0xe6e2d6], roof: 0x6b6f86, floors: [14, 40], kind: 'tower' },
  tokyo: { walls: [0xd9dce6, 0xa8b2c8, 0xe6d8cc, 0x8d97ad], roof: 0x5c5e6e, floors: [8, 30], kind: 'tower' },
  sydney: { walls: [0xe8dcc8, 0xb9c8d6, 0xd6a888, 0x9fb0c4], roof: 0x6b6f86, floors: [10, 22], kind: 'tower' },
  rio: { walls: [0xf2c94c, 0x6fcf97, 0xf28c8c, 0x56ccf2, 0xf2f2e8], roof: 0xd0643c, floors: [2, 5], kind: 'hip' },
};
// a block in a manner: its buildings round a courtyard, or (a manner of towers) one to four towers
function block(r, manner, F) {
  const m = MANNERS[manner], solid = [], lights = [], pick = (a) => a[Math.floor(r() * a.length)];
  const add = (part, x, z, turn) => {
    const t = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z);
    solid.push(...moved(part.solid, t)); lights.push(...moved(part.glow, t));
  };
  const floors = () => m.floors[0] + Math.floor(r() * (m.floors[1] - m.floors[0] + 1));
  if (m.kind === 'tower') {
    const q = F / 2 - 0.3;
    if (r() < 0.35) add(tower(r, F - 1, F - 1, floors(), pick(m.walls)), 0, 0, 0);
    else for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(tower(r, q, q, Math.max(10, floors() - 12), pick(m.walls)), (x * F) / 4, (z * F) / 4, 0);
    return { solid, glow: lights };
  }
  // (round a courtyard: each side cut into fronts of their own width and height, their windows outward; side 0 the
  // south one, each next a quarter turn on; the east and west ones between the others)
  const D = 4.4, out = F / 2 - D / 2;
  for (let side = 0; side < 4; side++) {
    const len = side % 2 ? F - 2 * D : F, turn = (side * Math.PI) / 2;
    for (let x = -len / 2; x < len / 2 - 0.5;) {
      const w = Math.min(len / 2 - x, 3.2 + r() * 2.8), at = new THREE.Vector3(x + w / 2, 0, out).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
      add(building(r, w, D, floors(), pick(m.walls), m.kind, m.roof), at.x, at.z, turn);
      x += w;
    }
  }
  if (manner === 'rome' && r() < 0.25) solid.push(prism(2.2, 2, 8, 1, 0xefe0c0, 0, 6), paint(new THREE.SphereGeometry(2.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 8, 0), 0xb9b2a2));
  return { solid, glow: lights };
}
// a round tree: its trunk, its crown
const tree = (x, z, s) => [prism(0.18 * s, 1.2 * s, 5, 0.8, 0x6b4a3a, x, 0, z), paint(new THREE.IcosahedronGeometry(1.2 * s, 0).translate(x, 1.9 * s, z), PALETTE.forest)];
// a park: its lawn, paths across it, trees, a fountain in its middle
function park(r, F) {
  const gs = [box(F, 0.06, F, PALETTE.meadow), box(F, 0.08, 1.2, PALETTE.paving), box(1.2, 0.08, F, PALETTE.paving), prism(1.6, 0.5, 8, 1, 0xd8d0e6), prism(1.2, 0.55, 8, 1, 0x6fd6e6, 0, 0.05)];
  for (let k = 0; k < 10; k++) {
    const x = (r() - 0.5) * (F - 2), z = (r() - 0.5) * (F - 2);
    if (Math.abs(x) > 1.4 && Math.abs(z) > 1.4) gs.push(...tree(x, z, 0.7 + r() * 0.5));
  }
  return gs;
}
// a lamp: a pole and its glowing head
const lamp = (x, z) => [[prism(0.09, 3.2, 5, 0.7, PALETTE.lamp, x, 0, z)], [box(0.42, 0.3, 0.42, glow(0xffd9a0, 3.5), x, 3.2, z)]];

// ── a city ───────────────────────────────────────────────────
// returns { name, up, frame, half, n, group, tall, inside(p), ground(p), blocked(p) }; p on the unit sphere
export function makeCity(name) {
  const [at, n, manner, monument] = CITIES[name], up = fromLonLat(...at), s = spot(up), h = half(n), r = rand([...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
  const solid = [], lights = [], middle = Math.floor(n / 2), F = BLOCK - 2 * WALK, mark = LANDMARKS[monument]();
  const centre = (i) => -h + STREET + BLOCK / 2 + i * CELL;
  // (a few blocks parks, never beside the monument's square)
  const parks = new Set();
  for (let k = 0; k < n * n; k++) if (Math.abs((k / n | 0) - middle) + Math.abs((k % n) - middle) > 1 && r() < 0.1) parks.add(k);
  // the streets: one bent sheet over the whole square, its dashed middles
  const sheet = new THREE.PlaneGeometry(2 * h, 2 * h, Math.ceil(h / 2), Math.ceil(h / 2)).rotateX(-Math.PI / 2), pos = sheet.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.copy(s.dir(pos.getX(i), pos.getZ(i))).multiplyScalar(R + STREETS); pos.setXYZ(i, v.x, v.y, v.z); }
  const ground = [paint(sheet, PALETTE.asphalt)];
  for (let k = 0; k <= n; k++) {
    const c = -h + STREET / 2 + k * CELL;
    for (let t = -h + 1; t < h - 1; t += 4) {
      ground.push(...moved([box(0.25, 0.02, 1.8, PALETTE.line)], s.matrix(c, t + 1, STREETS)));
      ground.push(...moved([box(1.8, 0.02, 0.25, PALETTE.line)], s.matrix(t + 1, c, STREETS)));
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const m = s.matrix(centre(i), centre(j), STREETS);
    const plaza = i === middle && j === middle;
    ground.push(...moved([box(BLOCK, CURB, BLOCK, plaza ? PALETTE.paving : PALETTE.curb)], m));
    const at0 = new THREE.Matrix4().makeTranslation(0, CURB, 0), mm = m.clone().multiply(at0);
    if (plaza) {
      solid.push(...moved(mark.solid, mm)); lights.push(...moved(mark.glow, mm));
      for (const [x, z] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, -6.6], [-6.6, 0]]) solid.push(...moved(tree(x, z, 0.9), mm));
    } else if (parks.has(i * n + j)) {
      solid.push(...moved(park(r, F), mm));
    } else {
      const b = block(r, manner, F);
      const turn = new THREE.Matrix4().makeRotationY(Math.floor(r() * 4) * (Math.PI / 2));
      solid.push(...moved(b.solid, mm.clone().multiply(turn))); lights.push(...moved(b.glow, mm.clone().multiply(turn)));
    }
    // (a lamp at the block's corner)
    const [ls, lg] = lamp(BLOCK / 2 - 0.5, BLOCK / 2 - 0.5);
    solid.push(...moved(ls, mm)); lights.push(...moved(lg, mm));
  }
  const group = new THREE.Group().add(mesh([...ground]), mesh(solid), mesh(lights, GLOW));
  group.children[0].castShadow = false;
  group.name = name;
  // a point's place in the grid: on a street, or in a block (i, j) at (x, z) from its middle
  const place = (p) => {
    const [x, z] = s.xz(p);
    if (Math.abs(x) > h || Math.abs(z) > h) return null;
    const cell = (u) => { const k = Math.floor((u + h) / CELL), o = u + h - k * CELL; return o < STREET || k >= n ? null : [k, o - STREET - BLOCK / 2]; };
    const a = cell(x), b = cell(z);
    return a && b ? { i: a[0], j: b[0], x: a[1], z: b[1] } : { street: true };
  };
  return {
    name, up, frame: s, half: h, n, group, tall: MANNERS[manner].kind === 'tower',
    inside: (p) => place(p) !== null,
    ground: (p) => (place(p)?.street ? STREETS : STREETS + CURB),
    // a building's wall (or the monument) there
    blocked(p) {
      const q = place(p);
      if (!q || q.street) return false;
      if (q.i === middle && q.j === middle) return Math.hypot(q.x, q.z) < mark.r;
      if (parks.has(q.i * n + q.j)) return false;
      return Math.abs(q.x) < F / 2 && Math.abs(q.z) < F / 2;
    },
  };
}
