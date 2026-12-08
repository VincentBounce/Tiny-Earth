// The car: low-poly, coral, its lights on; it drives on the globe along great circles: fast on a highway, gentler in a
// city's streets and off the roads, never into the sea (but on a bridge), never through a wall.
import * as THREE from 'three';
import { GLOW, glow, box, paint, mesh } from './style.js';
import { R } from './world.js';

const SPEED = { road: 42, city: 18, off: 14 };
const ACCEL = 24, BRAKE = 45, DRAG = 0.7, TURN = 2.2;
const CLIMB = 0.4;           // the most it goes up at a step: higher, a wall

// its shape: a side's outline drawn along (z forward, y up), pulled across its width; its glass, its wheels, its lights;
// a colour, and (the player's) a beam ahead
export function body(color = 0xff5d62, beam = true) {
  const W = 1.15, side = (pts, w, color) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), { depth: w, bevelEnabled: false });
    return paint(g.rotateY(-Math.PI / 2).translate(w / 2, 0, 0), color);
  };
  const solid = [
    // (its lower body; its cabin all glass, a roof over it, a pillar each side)
    side([[-1.2, 0.2], [1.2, 0.2], [1.22, 0.5], [1.05, 0.64], [0.45, 0.7], [-0.98, 0.7], [-1.22, 0.62]], W, color),
    side([[0.45, 0.7], [0.14, 1.0], [-0.62, 1.0], [-0.98, 0.7]], W - 0.12, 0x2b2f4c),
    box(W - 0.08, 0.07, 0.82, color, 0, 1.0, -0.24), box(W - 0.06, 0.3, 0.1, color, 0, 0.7, -0.2),
    box(W + 0.04, 0.12, 0.25, 0xe9e4f2, 0, 0.18, 1.18), box(W + 0.04, 0.12, 0.25, 0xe9e4f2, 0, 0.18, -1.18),
  ];
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) solid.push(paint(new THREE.CylinderGeometry(0.29, 0.29, 0.26, 10).rotateZ(Math.PI / 2).translate(x * 0.5, 0.29, z * 0.74), 0x1f1d2b));
  const lights = [box(0.3, 0.13, 0.06, glow(0xfff4cc, 5), 0.38, 0.44, 1.21), box(0.3, 0.13, 0.06, glow(0xfff4cc, 5), -0.38, 0.44, 1.21),
    box(0.3, 0.12, 0.06, glow(0xff1a1a, 6), 0.38, 0.5, -1.22), box(0.3, 0.12, 0.06, glow(0xff1a1a, 6), -0.38, 0.5, -1.22)];
  const group = new THREE.Group().add(mesh(solid), mesh(lights, GLOW));
  if (!beam) return group;
  // (its headlights lighting the road ahead)
  const light = new THREE.SpotLight(0xffe6b0, 40, 40, 0.55, 0.7, 1.4);
  light.position.set(0, 0.6, 1.3); light.target.position.set(0, -0.6, 12);
  return group.add(light, light.target);
}

// cities: makeCity's; roads: buildRoads'
export function makeCar(earth, roads, cities) {
  const model = body(), group = new THREE.Group().add(model);
  group.matrixAutoUpdate = false;
  // its place: p on the unit sphere, its heading h (a tangent there), its speed v, its height over R
  const p = new THREE.Vector3(0, 0, 1), h = new THREE.Vector3(1, 0, 0), axis = new THREE.Vector3();
  let v = 0, lift = 0;
  // the ground at a point: a highway's, a city's street (or a wall), the land's, or none (the sea)
  const groundOf = (q) => {
    const r = roads.under(q);
    if (r !== null) return { kind: 'road', h: r };
    const city = cities.find((c) => c.inside(q));
    if (city) return city.blocked(q) ? { kind: 'wall', h: Infinity } : { kind: 'city', h: city.ground(q) };
    const h = earth.surface(q);
    return h > 0 ? { kind: 'off', h } : null;
  };
  function place() {
    // (the model's x is up × forward, its left: its front on +z)
    group.matrix.makeBasis(p.clone().cross(h), p, h).setPosition(p.clone().multiplyScalar(R + lift));
    group.matrixWorldNeedsUpdate = true;
  }
  return {
    group, p, h,
    speed: () => v,
    // set at a point (on the unit sphere), facing a way (a vector, made a tangent there)
    put(at, way) {
      p.copy(at); v = 0;
      h.copy(way).addScaledVector(p, -way.dot(p)).normalize();
      lift = groundOf(p)?.h ?? 0;
      place();
    },
    // keys: { up, down, left, right }; dt in seconds
    update(dt, keys) {
      const top = SPEED[groundOf(p)?.kind] ?? SPEED.off;
      if (keys.up) v += ACCEL * dt;
      if (keys.down) v -= (v > 0 ? BRAKE : ACCEL * 0.6) * dt;
      if (!keys.up && !keys.down) v -= v * DRAG * dt;
      if (v > top) v = Math.max(top, v - BRAKE * dt);
      v = THREE.MathUtils.clamp(v, -top * 0.4, SPEED.road);
      // the wheels turn the car more as it gets going
      const steer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
      if (steer) h.applyAxisAngle(p, steer * TURN * dt * Math.min(1, Math.abs(v) / 6) * Math.sign(v));
      // forward along the great circle of its heading; the sea and the walls stop it
      axis.copy(p).cross(h).normalize();
      const step = (v * dt) / R, q = p.clone().applyAxisAngle(axis, step), ahead = p.clone().applyAxisAngle(axis, step + (Math.sign(v) * 1.2) / R);
      const next = groundOf(q), front = groundOf(ahead);
      if (next && front && front.h - lift < CLIMB && next.h - lift < CLIMB) {
        p.copy(q); h.applyAxisAngle(axis, step);
        lift = THREE.MathUtils.lerp(lift, next.h, 0.35);
      } else v = -v * 0.25;
      h.addScaledVector(p, -h.dot(p)).normalize();
      place();
    },
  };
}
