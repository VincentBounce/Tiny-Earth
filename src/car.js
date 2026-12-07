// The car, in sprite stacking: a pile of flat slices of pixel art, each a horizontal cut of the car, ground first, drawn
// one over the other; seen from above or three quarters, they make a volume. It drives on the globe's surface: fast on
// the road, slow off it, never into the sea (but on a bridge) nor onto a rock.
import * as THREE from 'three';

const L = 24, W = 12, H = 11;   // the car in pixels: its length (forward), width, height (its slices)
const PX = 0.085;                // a pixel, in the world's units
const SUB = 2;                   // quads per slice: no gap seen between slices from a low camera
const SPEED = { road: 28, off: 9 };
const ACCEL = 22, BRAKE = 38, DRAG = 0.6, TURN = 2.3;

// the slices, side by side in one picture (slice z from x = z·L): a red coupé, wheels, lights and glass
function slices() {
  const cv = document.createElement('canvas'); cv.width = L * H; cv.height = W;
  const g = cv.getContext('2d');
  const shade = (hex, z) => '#' + new THREE.Color(hex).multiplyScalar(0.62 + 0.38 * (z / (H - 1))).getHexString();
  const rect = (z, x0, y0, x1, y1, hex) => { g.fillStyle = shade(hex, z); g.fillRect(z * L + x0, y0, x1 - x0 + 1, y1 - y0 + 1); };
  for (let z = 0; z < H; z++) {
    if (z <= 2) {
      rect(z, 3, 2, 20, 9, 0x3a3a40);                                     // the floor
      for (const x of [3, 16]) for (const y of [0, 9]) rect(z, x, y, x + 4, y + 2, 0x18181c);   // the wheels
    } else if (z <= 6) {
      rect(z, 1, 1, 22, 10, 0xd8352b);                                    // the body
      if (z === 4 || z === 5) {
        rect(z, 22, 2, 22, 3, 0xfff2a0); rect(z, 22, 8, 22, 9, 0xfff2a0); // the headlights
        rect(z, 1, 2, 1, 3, 0x7a0d0d); rect(z, 1, 8, 1, 9, 0x7a0d0d);     // the tail lights
      }
      if (z === 6) rect(z, 17, 5, 22, 6, 0xf4f0e8);                       // a stripe on the bonnet
    } else if (z <= 9) {
      rect(z, 7, 2, 16, 9, 0x8fd0f0);                                     // the glass
      rect(z, 8, 3, 15, 8, 0x2a3a48);                                     // the inside
    } else {
      rect(z, 8, 2, 15, 9, 0xd8352b);                                     // the roof
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false;
  return t;
}

// the pile: quads in the car's own frame (x forward, y up, z to the right), each showing its slice
function pile() {
  const pos = [], uv = [], idx = [], x = (L / 2) * PX, z = (W / 2) * PX;
  for (let s = 0; s < H * SUB; s++) {
    const y = (s / SUB + 0.5) * PX, u0 = Math.floor(s / SUB) / H, u1 = u0 + 1 / H, n = pos.length / 3;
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

// a soft shadow under the car
function shadow() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(L * PX * 1.25, W * PX * 1.5).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  m.position.y = 0.03;
  return m;
}

export function makeCar(cells, roads, R) {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.add(shadow(), new THREE.Mesh(pile(), new THREE.MeshLambertMaterial({ map: slices(), alphaTest: 0.5, side: THREE.DoubleSide })));
  // its place: p on the unit sphere, its heading h (a tangent there), its speed v, the cell under it, its height
  const p = new THREE.Vector3(), h = new THREE.Vector3(), axis = new THREE.Vector3();
  let v = 0, cell = cells[0], lift = 0;

  // the cell under a point: the nearest middle among the cell and its neighbours
  const under = (from, q) => [from, ...from.nb.map((n) => cells[n])].reduce((a, b) => (b.center.dot(q) > a.center.dot(q) ? b : a));
  const groundOf = (c, q) => (roads.onRoad(c.id, q) ? 'road' : c.pent || c.kind === 'sea' ? null : 'off');
  function pose() {
    lift = THREE.MathUtils.lerp(lift, groundOf(cell, p) === 'road' ? roads.LIFT : Math.max(cell.height, 0), 0.3);
    const right = h.clone().cross(p);
    group.matrix.makeBasis(h, p, right).setPosition(p.clone().multiplyScalar(R + lift));
    group.matrixWorldNeedsUpdate = true;
  }
  return {
    group, p, h,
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
      const q = p.clone().applyAxisAngle(axis, (v * dt) / R), next = under(cell, q);
      if (groundOf(next, q)) { p.copy(q); h.applyAxisAngle(axis, (v * dt) / R); cell = next; } else v = -v * 0.3;
      h.addScaledVector(p, -h.dot(p)).normalize();
      pose();
    },
    speed: () => v,
  };
}
