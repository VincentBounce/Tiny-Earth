// The car: a model (model.js) driving on the globe: fast on a highway, slow off it, never into the sea (but on a bridge);
// in a city's piece on its streets, its walls in the way.
import * as THREE from 'three';
import { PX, modelMesh, pose } from './model.js';

const SPEED = { road: 40, off: 12 };
const ACCEL = 26, BRAKE = 45, DRAG = 0.6, TURN = 2.3;
const CLIMB = 0.4;          // the most it goes up at a step: higher, a wall

// a soft shadow under a model of a size
function shadow([X, Y]) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(X * PX * 1.25, Y * PX * 1.5).rotateX(-Math.PI / 2).translate(0, 0.03, 0),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  m.matrixAutoUpdate = false;
  return m;
}

// model: the car's model
// pieces: the cities' pieces (pieces.js)
export function makeCar(earth, roads, pieces, R, model) {
  const mesh = Object.assign(modelMesh(model), { castShadow: true }), under = shadow(model.size), group = new THREE.Group().add(under, mesh);
  // its place: p on the unit sphere, its heading h (a tangent there), its speed v, its height over R
  const p = new THREE.Vector3(0, 0, 1), h = new THREE.Vector3(1, 0, 0), axis = new THREE.Vector3();
  let v = 0, lift = 0;
  // the ground at a point: on a highway (its height), in a piece (its streets'), on land (the ground's), or none (the sea)
  const groundOf = (q) => {
    const r = roads.under(q);
    if (r !== null) return { road: true, h: r };
    const h = pieces.find((c) => c.inside(q))?.ground(q);
    if (h != null) return { road: false, h };
    return earth.land(q) ? { road: false, h: Math.max(earth.height(q), 0) } : null;
  };
  function place() {
    const ground = p.clone().multiplyScalar(R + lift);
    under.matrix.makeBasis(h.clone().cross(p), p, h.clone().negate()).setPosition(ground);
    under.matrixWorldNeedsUpdate = true;
    pose(mesh, ground, h, p);
  }
  return {
    group, p, h,
    // set at a point (on the unit sphere), facing a way (a vector, made a tangent there)
    put(at, way) {
      p.copy(at); v = 0;
      h.copy(way).addScaledVector(p, -way.dot(p)).normalize();
      lift = groundOf(p)?.h ?? 0;
      place();
    },
    // keys: { up, down, left, right }; dt in seconds
    update(dt, keys) {
      const ground = groundOf(p), top = ground?.road ? SPEED.road : SPEED.off;
      if (keys.up) v += ACCEL * dt;
      if (keys.down) v -= (v > 0 ? BRAKE : ACCEL * 0.6) * dt;
      if (!keys.up && !keys.down) v -= v * DRAG * dt;
      if (v > top) v = Math.max(top, v - BRAKE * dt);
      v = THREE.MathUtils.clamp(v, -top * 0.4, SPEED.road);
      // the wheels turn the car more as it gets going
      const steer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
      if (steer) h.applyAxisAngle(p, steer * TURN * dt * Math.min(1, Math.abs(v) / 6) * Math.sign(v));
      // forward along the great circle of its heading; the sea stops it
      axis.copy(p).cross(h).normalize();
      const q = p.clone().applyAxisAngle(axis, (v * dt) / R), next = groundOf(q);
      if (next && next.h - lift < CLIMB) { p.copy(q); h.applyAxisAngle(axis, (v * dt) / R); lift = THREE.MathUtils.lerp(lift, next.h, 0.3); } else v = -v * 0.3;
      h.addScaledVector(p, -h.dot(p)).normalize();
      place();
    },
  };
}
