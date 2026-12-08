// The traffic: cars of many colours along the highways, each in its lane (the right one), turning back at a road's end;
// their lights on. They pass through the player's car: ghosts.
import * as THREE from 'three';
import { body } from './car.js';
import { R, rand } from './world.js';

const EVERY = 110;          // a car every so many points of road (STEP apart)
const LANE = 1.25;          // a lane's middle off the road's
const COLORS = [0x4f8fd8, 0xf2c94c, 0xeeeeee, 0x6fcf97, 0x9b6bd8, 0x3a3f5c, 0xff9a5a, 0x56ccf2];

export function makeTraffic(roads) {
  const r = rand(3), group = new THREE.Group(), cars = [];
  for (const lane of roads.lanes) for (let k = 0; k < lane.pts.length / EVERY; k++) {
    const m = body(COLORS[Math.floor(r() * COLORS.length)], false);
    m.matrixAutoUpdate = false;
    group.add(m);
    cars.push({ m, lane, t: r() * (lane.pts.length - 1), dir: r() < 0.5 ? 1 : -1, speed: 22 + r() * 14 });
  }
  const p = new THREE.Vector3(), f = new THREE.Vector3(), x = new THREE.Vector3();
  return {
    group,
    update(dt) {
      for (const c of cars) {
        const { pts, hs } = c.lane, last = pts.length - 1;
        c.t += c.dir * c.speed * dt;
        if (c.t <= 0 || c.t >= last) { c.dir = -c.dir; c.t = THREE.MathUtils.clamp(c.t, 0, last); }
        const i = Math.min(Math.floor(c.t), last - 1), u = c.t - i;
        p.copy(pts[i]).lerp(pts[i + 1], u).normalize();
        f.copy(pts[i + 1]).sub(pts[i]).multiplyScalar(c.dir).normalize();
        // (the model's x is up × forward: its left, a car's front on its +z; the lane to its right)
        x.copy(p).cross(f).normalize();
        p.addScaledVector(x, -LANE / R).normalize();
        c.m.matrix.makeBasis(x, p, f).setPosition(p.clone().multiplyScalar(R + THREE.MathUtils.lerp(hs[i], hs[i + 1], u)));
        c.m.matrixWorldNeedsUpdate = true;
      }
    },
  };
}
