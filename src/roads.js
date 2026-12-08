// The highways: each city joined to its nearest neighbours along the great circle between them, when that way is mostly
// over land (over the sea, a bridge on pillars); each a ribbon on the ground, its edge lines and dashed middle, a lamp on
// alternate sides every so far. Each stops at the cities' squares, into their streets.
import * as THREE from 'three';
import { PALETTE, GLOW, glow, box, prism, paint, moved, mesh } from './style.js';
import { R } from './world.js';
import { street } from './cities.js';

const WIDTH = 5;            // in the world's units: two lanes
const STEP = 1;             // its points' spacing
const NEAREST = 2;          // each city's highways to its nearest neighbours
const FAR = 30;             // and none longer, in degrees
const SEA = 0.35;           // nor over more sea than this share of its way
const LIFT = 0.12;          // over the ground
const DECK = 1.2;           // a bridge's least height over the sea
const LAMPS = 26;           // between two lamps
const GRID = 8;             // the cells the points are found by
const OUT = 45;             // a highway leaves a city straight out of a street, so far, before it bends toward the other
const ROAD = 90;            // a lone city's road in, its length

// cities: makeCity's. Returns { group, ends(city), points, lanes, under(p, margin) }: where its highways leave a city (in
// its frame: the street's end on its edge, the way out); their points (unit sphere); each road's points and heights; the
// highway's height under a point, or null off them
export function buildRoads(earth, cities) {
  const way = (a, b) => {
    const n = Math.max(2, Math.ceil((a.angleTo(b) * R) / STEP));
    return Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n).normalize());
  };
  const pairs = [];
  for (const a of cities) {
    const others = cities.filter((b) => b !== a && a.up.angleTo(b.up) < (FAR * Math.PI) / 180).sort((b, c) => a.up.angleTo(b.up) - a.up.angleTo(c.up));
    for (const b of others.slice(0, NEAREST)) {
      const pts = way(a.up, b.up);
      if (pts.filter((p) => !earth.land(p)).length <= pts.length * SEA && !pairs.some(([x, y]) => x === b && y === a)) pairs.push([a, b]);
    }
  }
  // each highway's ends: out of the side of the city facing the other, along a street by its middle (the next one when
  // that is taken)
  const exits = new Map(cities.map((c) => [c, []]));
  const end = (c, toward) => {
    const [x, z] = c.frame.xz(toward), m = Math.floor(c.n / 2), alongX = Math.abs(x) >= Math.abs(z), sign = Math.sign(alongX ? x : z);
    let k = m;
    while (exits.get(c).some((e) => e.alongX === alongX && e.sign === sign && e.k === k)) k = k === m ? m + 1 : k === m + 1 ? m - 1 : k + 2;
    const e = { alongX, sign, k, x: alongX ? sign * c.half : street(c.n, k), z: alongX ? street(c.n, k) : sign * c.half, nx: alongX ? sign : 0, nz: alongX ? 0 : sign };
    exits.get(c).push(e);
    return e;
  };
  const points = [], heights = [], lanes = [], ground = [], solid = [], lights = [];
  // each run: straight out of a's street, a curve to b's, straight in; a city with none, a road in from its south
  const on = (c, e, d) => c.frame.dir(e.x + e.nx * d, e.z + e.nz * d).multiplyScalar(R);
  const runs = pairs.map(([a, b]) => {
    // (straight out the shorter where the cities are near: its bends never tight)
    const ea = end(a, b.up), eb = end(b, a.up), out = Math.min(OUT, on(a, ea, 0).distanceTo(on(b, eb, 0)) * 0.22);
    return [on(a, ea, 0), on(a, ea, out / 2), on(a, ea, out), on(b, eb, out), on(b, eb, out / 2), on(b, eb, 0)];
  });
  for (const c of cities) if (!exits.get(c).length) { const e = end(c, c.frame.dir(0, R)); runs.push([on(c, e, 0), on(c, e, ROAD / 2), on(c, e, ROAD)]); }
  for (const run of runs) {
    // (on the unit sphere, STEP apart)
    const curve = new THREE.CatmullRomCurve3(run, false, 'centripetal');
    const pts = curve.getSpacedPoints(Math.ceil(curve.getLength() / STEP)).map((p) => p.normalize());
    const below = pts.map((p) => earth.surface(p)), hs = below.map((h) => (h > 0.3 ? h : DECK));
    // (smoothed: a road takes the ground's bumps gently; flat at its ends, the streets' height)
    // (never under the drawn ground: over its bumps, its own height)
    const smooth = hs.map((_, i) => { const s = hs.slice(Math.max(0, i - 10), i + 11); return Math.max(s.reduce((x, y) => x + y) / s.length, below[i]) + LIFT; });
    pts.forEach((p, i) => { points.push(p); heights.push(smooth[i]); });
    lanes.push({ pts, hs: smooth });
    ribbon(ground, pts, smooth, 0, WIDTH, PALETTE.asphalt, 1);
    for (const e of [-1, 1]) ribbon(ground, pts, smooth.map((h) => h + 0.015), e * (WIDTH / 2 - 0.35), 0.18, PALETTE.line, 1);
    ribbon(ground, pts, smooth.map((h) => h + 0.015), 0, 0.18, PALETTE.line, 2);
    // (lamps on alternate sides; pillars under the bridges)
    for (let i = LAMPS / 2; i < pts.length - LAMPS / 2; i += LAMPS) {
      const side = (i / LAMPS) % 2 < 1 ? 1 : -1, m = frame(pts, i, smooth[i]);
      solid.push(...moved([prism(0.1, 4, 5, 0.7, PALETTE.lamp, side * (WIDTH / 2 + 0.6), 0, 0), box(1.4, 0.14, 0.14, PALETTE.lamp, side * (WIDTH / 2 - 0.05), 4, 0)], m));
      lights.push(...moved([box(0.6, 0.22, 0.5, glow(0xffd9a0, 2.4), side * (WIDTH / 2 - 0.6), 3.85, 0)], m));
    }
    for (let i = 8; i < pts.length - 8; i += 16) {
      const floor = earth.surface(pts[i]);
      if (floor < 0) solid.push(...moved([box(1.6, smooth[i] - floor, 1.6, 0xb7a9c9, 0, floor - smooth[i] - 0.1, 0)], frame(pts, i, smooth[i])));
    }
  }
  // (the points by cells of the globe, GRID a side: a point's nearest found among its cell's and its neighbours')
  const cells = new Map(), key = (x, y, z) => `${x},${y},${z}`, cellOf = (p) => [p.x, p.y, p.z].map((c) => Math.floor((c * R) / GRID));
  points.forEach((p, i) => { const k = key(...cellOf(p)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); });
  const g = mesh(ground);
  g.castShadow = false;
  const group = new THREE.Group().add(g, mesh(solid), mesh(lights, GLOW));
  return {
    group,
    ends: (city) => exits.get(city),
    points, lanes,
    // (margin: past its edge, world units; at most GRID)
    under(p, margin = 0.3) {
      let best = -1, k = -1;
      const [x, y, z] = cellOf(p);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++)
        for (const i of cells.get(key(x + a, y + b, z + c)) ?? []) { const d = points[i].dot(p); if (d > best) { best = d; k = i; } }
      return k >= 0 && Math.acos(Math.min(1, best)) * R < WIDTH / 2 + margin ? heights[k] : null;
    },
  };
}

// the frame of a way's point i: its x across the way, its y up, its z along; at a height over R
function frame(pts, i, h) {
  const p = pts[i], t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(), x = t.clone().cross(p).normalize();
  return new THREE.Matrix4().makeBasis(x, p, x.clone().cross(p)).setPosition(p.clone().multiplyScalar(R + h));
}
// a strip along points on the unit sphere, off their middle by `off`, of a width, at heights over R; every `every`-th piece
function ribbon(out, pts, hs, off, width, color, every) {
  const pos = [], last = pts.length - 1;
  for (let i = 0; i < last; i += every) {
    const [[a, b], [c, d]] = [i, i + 1].map((n) => {
      const p = pts[n], t = pts[Math.min(n + 1, last)].clone().sub(pts[Math.max(n - 1, 0)]);
      const s = p.clone().cross(t).normalize().multiplyScalar(1 / R), r = R + hs[n];
      return [p.clone().addScaledVector(s, off + width / 2).normalize().multiplyScalar(r), p.clone().addScaledVector(s, off - width / 2).normalize().multiplyScalar(r)];
    });
    for (const v of [a, b, c, b, d, c]) pos.push(v.x, v.y, v.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.push(paint(g, color));
}
