// The country: woods of low-poly pines and round trees (many copies of two shapes) round the cities and along the
// highways (where the car goes), in clumps, never on a road, a street, the sand or the rocks; and hamlets by the
// highways, a few cottages with their windows lit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, SOLID, GLOW, prism, paint, moved, mesh } from './style.js';
import { building } from './cities.js';
import { R, fbm, rand } from './world.js';

// the two shapes: a pine of two tiers; a round tree
const PINE = [prism(0.18, 1, 5, 0.8, 0x6b4a3a), prism(1.4, 2.3, 6, 0, 0x2c6e55, 0, 0.8), prism(1.05, 1.9, 6, 0, 0x3a8a62, 0, 2.2)];
const ROUND = [prism(0.2, 1.3, 5, 0.8, 0x6b4a3a), paint(new THREE.IcosahedronGeometry(1.35, 0).translate(0, 2.1, 0), PALETTE.grass)];

// a thing's frame on the globe at p (unit), h over R, turned and scaled
function at(p, h, turn, k) {
  const e = new THREE.Vector3(0, 1, 0).cross(p).normalize(), s = e.clone().cross(p);
  return new THREE.Matrix4().makeBasis(e, p, s).multiply(new THREE.Matrix4().makeRotationY(turn)).scale(new THREE.Vector3(k, k, k)).setPosition(p.clone().multiplyScalar(R + h));
}

export function makeTrees(earth, roads, cities) {
  const r = rand(5), spots = [];
  const tryAt = (p) => {
    const h = earth.surface(p);
    if (h < 0.7 || h > 7 || fbm(p, 90) < 0.56 - (r() < 0.06 ? 1 : 0) || cities.some((c) => c.inside(p)) || roads.under(p, 3) !== null) return;
    spots.push([p, h]);
  };
  // (round the cities, out to a few hundred units; along the highways, either side)
  for (const c of cities) for (let i = 0; i < 4000; i++) {
    const a = r() * Math.PI * 2, d = c.half + 14 + r() * 320;
    tryAt(c.frame.dir(Math.cos(a) * d, Math.sin(a) * d));
  }
  const pts = roads.points;
  for (let i = 0; i < pts.length; i += 2) {
    const p = pts[i], t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(p), side = p.clone().cross(t).normalize();
    for (let j = 0; j < 2; j++) tryAt(p.clone().addScaledVector(side, ((r() < 0.5 ? -1 : 1) * (5 + r() * 110)) / R).normalize());
  }
  const group = new THREE.Group(), tint = new THREE.Color();
  group.add(...hamlets(earth, roads, cities, r));
  for (const [shape, share] of [[PINE, 0.6], [ROUND, 0.4]]) {
    const mine = spots.filter(() => r() < share), m = new THREE.InstancedMesh(mergeGeometries(shape), SOLID, mine.length);
    m.geometry.computeVertexNormals();
    mine.forEach(([p, h], i) => { m.setMatrixAt(i, at(p, h - 0.1, r() * 6, 0.6 + r() * 0.7)); m.setColorAt(i, tint.setScalar(0.8 + r() * 0.35)); });
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

// hamlets: every so far along the highways, a few cottages off to one side, on the land
const HAMLET = 160;          // between two hamlets, in road points
function hamlets(earth, roads, cities, r) {
  const solid = [], lights = [], walls = [0xf3ead6, 0xe8d2b0, 0xf0dcc8], roofs = [0xb4553c, 0x7a4a3a, 0x5d6b8a];
  for (const { pts } of roads.lanes) for (let i = HAMLET / 2; i < pts.length - HAMLET / 2; i += HAMLET) {
    const p = pts[i], t = pts[i + 1].clone().sub(p), side = p.clone().cross(t).normalize().multiplyScalar(r() < 0.5 ? 1 : -1);
    const middle = p.clone().addScaledVector(side, (18 + r() * 10) / R).normalize();
    for (let k = 0; k < 3 + Math.floor(r() * 4); k++) {
      const q = middle.clone().addScaledVector(side, ((r() - 0.5) * 16) / R).addScaledVector(t.clone().normalize(), ((r() - 0.5) * 22) / R).normalize(), h = earth.surface(q);
      if (h < 0.6 || h > 7 || cities.some((c) => c.inside(q)) || roads.under(q, 4) !== null) continue;
      const b = building(r, 3 + r() * 1.5, 2.8 + r() * 0.8, 1 + Math.floor(r() * 2), walls[Math.floor(r() * 3)], 'gable', roofs[Math.floor(r() * 3)], 0.6);
      const m = at(q, h - 0.3, r() * 6, 1);
      solid.push(...moved(b.solid, m)); lights.push(...moved(b.glow, m));
    }
  }
  return [mesh(solid), mesh(lights, GLOW)].filter(Boolean);
}
