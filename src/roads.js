// The highways: each city joined to its nearest neighbours along the great circle between them, when that way is mostly
// over land (over the sea, a bridge); each a ribbon on the ground, a dashed line down its middle, stopping at a city's
// piece (its streets then the car's way).
import * as THREE from 'three';
import { CITIES } from './cities.js';
import { fromLonLat } from './earth.js';

const WIDTH = 2.4;          // in the world's units
const STEP = 0.6;           // its points' spacing, in the world's units
const NEAREST = 2;          // each city's highways to its nearest neighbours
const FAR = 30;             // and none longer, in degrees
const SEA = 0.35;           // nor over more sea than this share of its way
const LIFT = 0.12;          // over the ground
const DECK = 0.35;          // a bridge's least height over the sea

// pieces: the cities' pieces (pieces.js)
export function buildRoads(earth, R, pieces) {
  const names = Object.keys(CITIES), at = Object.fromEntries(names.map((n) => [n, fromLonLat(...CITIES[n][0])]));
  // a way's points on the unit sphere, from a to b along their great circle
  const way = (a, b) => {
    const n = Math.max(2, Math.ceil((a.angleTo(b) * R) / STEP));
    return Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n).normalize());
  };
  const pairs = new Set();
  for (const a of names) {
    const others = names.filter((b) => b !== a && at[a].angleTo(at[b]) < (FAR * Math.PI) / 180).sort((b, c) => at[a].angleTo(at[b]) - at[a].angleTo(at[c]));
    for (const b of others.slice(0, NEAREST)) {
      const pts = way(at[a], at[b]);
      if (pts.filter((p) => !earth.land(p)).length <= pts.length * SEA) pairs.add([a, b].sort().join('|'));
    }
  }
  // every point of every highway, with its height: the car's ground
  const points = [], heights = [], asphalt = [], lines = [];
  for (const pair of pairs) {
    const [a, b] = pair.split('|'), all = way(at[a], at[b]);
    // (its run between the pieces it leaves and reaches)
    const out = all.map((p) => !pieces.some((c) => c.inside(p))), pts = all.slice(out.indexOf(true), out.lastIndexOf(true) + 1);
    const hs = pts.map((p) => Math.max(earth.height(p), DECK) + LIFT);
    // (smoothed: a road takes the ground's bumps gently)
    const smooth = hs.map((_, i) => { const s = hs.slice(Math.max(0, i - 4), i + 5); return s.reduce((x, y) => x + y) / s.length; });
    pts.forEach((p, i) => { points.push(p); heights.push(smooth[i]); });
    ribbon(asphalt, pts, smooth, WIDTH, R, false);
    ribbon(lines, pts, smooth.map((h) => h + 0.02), WIDTH * 0.06, R, true);
  }
  const mesh = (pos, color) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    return m;
  };
  const group = new THREE.Group().add(mesh(asphalt, 0x3b3e46), mesh(lines, 0xf1ead2));
  return {
    group,
    // the highways' ways out of a city: their angles from east
    ways(name) {
      const up = at[name], east = new THREE.Vector3(0, 1, 0).cross(up).normalize(), north = up.clone().cross(east);
      return [...pairs].filter((p) => p.split('|').includes(name)).map((p) => {
        const other = at[p.split('|').find((n) => n !== name)], d = other.clone().sub(up);
        return Math.atan2(d.dot(north), d.dot(east));
      });
    },
    // the highway's height under a point (on the unit sphere), or null off them
    under(p) {
      let best = -1, k = -1;
      for (let i = 0; i < points.length; i++) { const d = points[i].dot(p); if (d > best) { best = d; k = i; } }
      return k >= 0 && Math.acos(Math.min(1, best)) * R < WIDTH / 2 ? heights[k] : null;
    },
    start: (name) => at[name],
  };
}

// a ribbon of a width along points on the unit sphere, each at its height over R; dashes: every other piece only
function ribbon(out, pts, hs, width, R, dashes) {
  const last = pts.length - 1;
  for (let i = 0; i < last; i++) {
    if (dashes && i % 2) continue;
    const [[a, b], [c, d]] = [i, i + 1].map((n) => {
      const p = pts[n], t = pts[Math.min(n + 1, last)].clone().sub(pts[Math.max(n - 1, 0)]);
      const s = p.clone().cross(t).normalize().multiplyScalar(width / 2 / R), r = R + hs[n];
      return [p.clone().add(s).normalize().multiplyScalar(r), p.clone().sub(s).normalize().multiplyScalar(r)];
    });
    for (const v of [a, b, c, c, b, d]) out.push(v.x, v.y, v.z);
  }
}
