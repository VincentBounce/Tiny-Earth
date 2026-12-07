// The car: a sprite stack (stack.js) driving on the globe's surface: fast on the road, slow off it, never into the sea
// (but on a bridge) nor onto a rock.
import * as THREE from 'three';
import { PX, stackView } from './stack.js';

const SPEED = { road: 28, off: 9 };
const ACCEL = 22, BRAKE = 38, DRAG = 0.6, TURN = 2.3;

// a soft shadow under a stack of a size
function shadow([X, Y]) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(Y * PX * 1.25, X * PX * 1.5).rotateX(-Math.PI / 2).translate(0, 0.03, 0),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  m.matrixAutoUpdate = false;
  m.renderOrder = 1;   // (over the road, under every stack)
  return m;
}

// stack: the car's sprite stack
export function makeCar(cells, roads, R, stack) {
  const view = stackView(stack), under = shadow(stack.size), group = new THREE.Group().add(under, view.sprite);
  // its place: p on the unit sphere, its heading h (a tangent there), its speed v, the cell under it, its height
  const p = new THREE.Vector3(), h = new THREE.Vector3(), axis = new THREE.Vector3();
  let v = 0, cell = cells[0], lift = 0;

  // the cell under a point: the nearest middle among the cell and its neighbours
  const cellUnder = (from, q) => [from, ...from.nb.map((n) => cells[n])].reduce((a, b) => (b.center.dot(q) > a.center.dot(q) ? b : a));
  const groundOf = (c, q) => (roads.onRoad(c.id, q) ? 'road' : c.pent || c.kind === 'sea' ? null : 'off');
  function pose() {
    lift = THREE.MathUtils.lerp(lift, groundOf(cell, p) === 'road' ? roads.LIFT : Math.max(cell.height, 0), 0.3);
    const ground = p.clone().multiplyScalar(R + lift);
    under.matrix.makeBasis(h, p, h.clone().cross(p)).setPosition(ground);
    under.matrixWorldNeedsUpdate = true;
    view.pose(ground, h, p);
  }
  return {
    group, view, p, h,
    // set on a cell at a point (on the unit sphere), facing a way (a vector, made a tangent there)
    place(on, at, way) {
      cell = on; p.copy(at); v = 0;
      h.copy(way).addScaledVector(p, -way.dot(p)).normalize();
      lift = roads.onRoad(on.id, p) ? roads.LIFT : Math.max(on.height, 0);
      pose();
    },
    // keys: { up, down, left, right }; dt in seconds
    update(dt, keys) {
      const ground = groundOf(cell, p), top = SPEED[ground] ?? SPEED.off;
      if (keys.up) v += ACCEL * dt;
      if (keys.down) v -= (v > 0 ? BRAKE : ACCEL * 0.6) * dt;
      if (!keys.up && !keys.down) v -= v * DRAG * dt;
      if (v > top) v = Math.max(top, v - BRAKE * dt);
      v = THREE.MathUtils.clamp(v, -top * 0.4, SPEED.road);
      // the wheels turn the car more as it gets going
      const steer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
      if (steer) h.applyAxisAngle(p, steer * TURN * dt * Math.min(1, Math.abs(v) / 6) * Math.sign(v));
      // forward along the great circle of its heading; the sea and the rocks stop it
      axis.copy(p).cross(h).normalize();
      const q = p.clone().applyAxisAngle(axis, (v * dt) / R), next = cellUnder(cell, q);
      if (groundOf(next, q)) { p.copy(q); h.applyAxisAngle(axis, (v * dt) / R); cell = next; } else v = -v * 0.3;
      h.addScaledVector(p, -h.dot(p)).normalize();
      pose();
    },
    speed: () => v,
  };
}
