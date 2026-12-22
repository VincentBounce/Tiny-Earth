// The drawing: the planet, its tracks, what stands on it, the vehicles, the sun and the camera. It reads the game, never
// changes it.
import * as THREE from 'three';
import { LAND, CARGO, INDUSTRY, random } from './world.js';
import { MODE, CAR } from './game.js';
import { MODELS, solid } from './models.js';

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LANE = 0.05;        // (each way keeps to its right: two trains meeting never touch)
const BRIDGE = 0.2, LOW = 0.16;   // (a track's height over the sea; at most, under a mountain: a tunnel)

// the matrix of a model at a point of the planet, looking along a way, moved to its right
const X = V(), Y = V(), Z = V(), P = V(), S = V();
function stand(at, along, right = 0, size = S.set(1, 1, 1)) {
  Y.copy(at).normalize(); X.crossVectors(Y, along).normalize(); Z.crossVectors(X, Y);
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(P.copy(at).addScaledVector(X, -right)).scale(size);
}

// the copies of one model, laid anew each time: begin, add…, end
class Copies {
  constructor(scene, name, material, max) {
    this.mesh = new THREE.InstancedMesh(solid(MODELS[name]), material, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = !material.isShaderMaterial;
    this.mesh.setColorAt(0, this.color = new THREE.Color());
    this.max = max;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(matrix, color = 0xffffff) {
    if (this.n >= this.max) return;
    this.mesh.setMatrixAt(this.n, matrix);
    this.mesh.setColorAt(this.n++, this.color.set(color));
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true; }
}

// triangles gathered into one mesh
class Skin {
  constructor() { this.pos = []; this.col = []; }
  tri(color, ...points) { for (const p of points) { this.pos.push(p.x, p.y, p.z); this.col.push(color.r, color.g, color.b); } }
  quad(color, a, b, c, d) { this.tri(color, a, b, c); this.tri(color, a, c, d); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

export class View {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    this.look = { lon: 0, lat: 0.3, far: 30 };   // (where the camera is going)
    this.now = { ...this.look };                 // (where it is)
    this.sunAngle = 0; this.turning = true;
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    // lights that shine on the night's side only: windows, headlights
    this.night = new THREE.ShaderMaterial({
      uniforms: { sun: { value: V(1) } }, transparent: true, depthWrite: false,
      vertexShader: `uniform vec3 sun; varying float glow; varying vec3 tint;
        void main() {
          vec4 at = modelMatrix * instanceMatrix * vec4(position, 1.0);
          glow = 1.0 - smoothstep(-0.12, 0.1, dot(normalize(at.xyz), sun));
          tint = instanceColor;
          gl_Position = projectionMatrix * viewMatrix * at;
        }`,
      fragmentShader: `varying float glow; varying vec3 tint;
        void main() { if (glow < 0.01) discard; gl_FragColor = vec4(tint, glow); }`,
    });
  }

  // ============================================================================
  // PART 1 — A NEW PLANET
  // ============================================================================
  open(game) {
    this.game = game; this.R = game.radius; this.version = -1;
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141b33);
    this.sun = new THREE.DirectionalLight(0xfff1d8, 3.1);
    const reach = this.R + 1, cam = this.sun.shadow.camera;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(cam, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 4 * reach });
    this.sun.shadow.normalBias = 0.02;
    scene.add(this.sun, new THREE.HemisphereLight(0xdfeaff, 0x8b93b8, 0.75));
    this.stars();
    this.ground();
    this.tracks = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    this.tracks.receiveShadow = this.tracks.castShadow = true;
    scene.add(this.tracks);
    const copies = (name, max, material = this.solid) => new Copies(scene, name, material, max);
    this.still = { tree: copies('tree', 9000), peak: copies('peak', 900), house: copies('house', 2600), tower: copies('tower', 1200), lamp: copies('lamp', 4000, this.night) };
    for (const m of Object.keys(MODE)) this.still[`${m}_stop`] = copies(`${m}_stop`, 200);
    for (const k of Object.keys(INDUSTRY)) this.still[k] = copies(k, 12);
    this.moving = { loco: copies('loco', 400), wagon: copies('wagon', 1600), truck: copies('truck', 600), ship: copies('ship', 300), plane: copies('plane', 200), beam: copies('lamp', 1500, this.night) };
    // the cells pointed at: flat hexagons laid over the ground
    this.marks = new THREE.InstancedMesh(new THREE.CircleGeometry(0.3, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), 600);
    this.marks.frustumCulled = false; this.marks.count = 0;
    this.marks.setColorAt(0, new THREE.Color());
    scene.add(this.marks);
    this.goTo(game.towns[0].cell, this.R * 2.6);
    this.now = { ...this.look };
  }

  stars() {
    const rnd = random(5), pos = [];
    for (let i = 0; i < 1400; i++) { const p = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).setLength(200); pos.push(p.x, p.y, p.z); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.6, sizeAttenuation: false })));
  }

  // each cell a flat top at its terrain's height, and a wall down to each lower neighbour (their edge is shared)
  ground() {
    const { cells, land } = this.game, skin = new Skin(), rnd = random(11), top = new THREE.Color(), side = new THREE.Color();
    cells.forEach(({ center, corners, nb }, i) => {
      const { h, color } = LAND[land[i]], up = (c, H = h) => c.clone().multiplyScalar(this.R + H), n = corners.length;
      top.set(color).multiplyScalar(0.95 + rnd() * 0.08);
      side.set(land[i] === 'mountain' ? 0x857d76 : 0xb79a6b);
      corners.forEach((c, k) => {
        const d = corners[(k + 1) % n], low = LAND[land[nb[k]]].h;
        skin.tri(top, up(center), up(c), up(d));
        if (low < h) skin.quad(side, up(c, low), up(d, low), up(d), up(c));
      });
    });
    const mesh = new THREE.Mesh(skin.geometry(), this.solid);
    mesh.receiveShadow = mesh.castShadow = true;
    this.scene.add(mesh);
  }

  // ============================================================================
  // PART 2 — WAYS: a track's curve through a cell, the same for its drawing and for what runs on it
  // ============================================================================
  deck(cell) { const l = this.game.land[cell]; return l === 'sea' ? BRIDGE : Math.min(LAND[l].h, LOW) + 0.012; }
  heart(cell, h) { return this.game.cells[cell].center.clone().multiplyScalar(this.R + h); }
  // the middle of a cell's edge k, at the higher of the two cells it parts
  edge(cell, k, h) {
    const { corners, nb } = this.game.cells[cell];
    return corners[k].clone().add(corners[(k + 1) % corners.length]).normalize().multiplyScalar(this.R + (h ?? Math.max(this.deck(cell), this.deck(nb[k]))));
  }
  // the point t (0 to 1) from edge a to edge b, bent toward the cell's heart, and its way; an end missing: the heart itself
  bend(cell, a, b, t, h) {
    const c = this.heart(cell, h ?? this.deck(cell)), p = a < 0 ? c : this.edge(cell, a, h), q = b < 0 ? c : this.edge(cell, b, h);
    const m = a < 0 || b < 0 ? p.clone().add(q).multiplyScalar(0.5) : c, u = 1 - t;
    return { at: V().addScaledVector(p, u * u).addScaledVector(m, 2 * u * t).addScaledVector(q, t * t),
      along: V().addScaledVector(p, -u).addScaledVector(m, u - t).addScaledVector(q, t) };
  }
  // where a vehicle is, s cells along its path (each cell's heart a whole number)
  along(path, s, h) {
    const i = Math.round(s), nb = this.game.cells[path[i]].nb, arm = (j) => (j < 0 || j >= path.length ? -1 : nb.indexOf(path[j]));
    const a = arm(i - 1), b = arm(i + 1), t = s - i + 0.5;
    return this.bend(path[i], a, b, a < 0 ? t * 2 - 1 : b < 0 ? t * 2 : t, h);
  }

  drawTracks() {
    const { game } = this, skin = new Skin(), tint = (c) => new THREE.Color(c);
    const BED = tint(0xb9a684), STEEL = tint(0x59606b), ROAD = tint(0x5a5f69), LINE = tint(0xf2e9cf), WALL = tint(0x9d9280), HOLE = tint(0x26232a);
    // a band along a curve, from x to y across, lifted
    const band = (color, curve, x, y, lift, wall = 0) => {
      let before;
      for (const { at, along } of curve) {
        const up = at.clone().normalize(), right = along.clone().cross(up).normalize();
        const p = (d, l) => at.clone().addScaledVector(right, d).addScaledVector(up, l);
        const now = [p(x, lift), p(y, lift), p(x, lift - wall), p(y, lift - wall)];
        if (before) {
          skin.quad(color, before[0], before[1], now[1], now[0]);
          if (wall) { skin.quad(WALL, before[2], before[0], now[0], now[2]); skin.quad(WALL, before[1], before[3], now[3], now[1]); }
        }
        before = now;
      }
    };
    for (const track of ['road', 'rail']) {
      game[track].forEach((mask, cell) => {
        if (!mask) return;
        const { nb } = game.cells[cell], arms = nb.map((_, k) => k).filter((k) => mask >> k & 1);
        // an end or a stop: straight to its heart; elsewhere, a curve from each arm to each other
        const ways = arms.length === 1 || game.stationAt.has(cell) ? arms.map((k) => [k, -1]) : arms.flatMap((a, i) => arms.slice(i + 1).map((b) => [a, b]));
        for (const [a, b] of ways) {
          const curve = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => this.bend(cell, a, b, t));
          if (track === 'road') { band(ROAD, curve, -0.1, 0.1, 0.003, 0.06); band(LINE, curve, -0.005, 0.005, 0.006); continue; }
          band(BED, curve, -0.1, 0.1, 0.001, 0.06);
          for (const x of [-LANE, LANE]) for (const r of [-0.02, 0.02]) band(STEEL, curve, x + r - 0.005, x + r + 0.005, 0.009);
        }
        for (const k of arms) {
          // a bridge's pier under its edge, a tunnel's mouth at a mountain's foot
          const e = this.edge(cell, k), low = this.edge(cell, k, -0.02), across = this.heart(cell, 0).sub(low).cross(low).setLength(0.06);
          if (game.land[cell] === 'sea') skin.quad(WALL, low.clone().sub(across), low.clone().add(across), e.clone().add(across), e.clone().sub(across));
          if (game.land[cell] === 'mountain' && game.land[nb[k]] !== 'mountain') {
            const out = this.heart(nb[k], 0).sub(this.heart(cell, 0)).setLength(0.012), roof = this.edge(cell, k, LAND.mountain.h - 0.02).add(out);
            across.setLength(0.11); e.add(out);
            skin.quad(HOLE, e.clone().sub(across), e.clone().add(across), roof.clone().add(across), roof.clone().sub(across));
          }
        }
      });
    }
    this.tracks.geometry.dispose();
    this.tracks.geometry = skin.geometry();
  }

  // ============================================================================
  // PART 3 — WHAT STANDS: laid again when the map changes
  // ============================================================================
  // (houses and trees stand toward a cell's corners, tracks leave by its edges: they never meet)
  drawStill() {
    const { game, still } = this, { cells, land } = game, rnd = random(3);
    for (const c of Object.values(still)) c.begin();
    cells.forEach(({ center, corners }, i) => {
      const h = LAND[land[i]].h, dice = corners.map(() => [rnd(), rnd()]);   // (drawn for every cell: one built on never moves the others)
      const corner = (k, r) => center.clone().lerp(corners[k], r).normalize().multiplyScalar(this.R + h);
      const heart = this.heart(i, h), town = game.townAt.get(i), stop = game.stationAt.get(i);
      if (game.industryAt.has(i)) return still[game.industryAt.get(i).kind].add(stand(heart, corners[0]));
      if (stop) {
        const track = MODE[stop.mode].track, arm = track ? cells[i].nb.findIndex((_, k) => game[track][i] >> k & 1) : -1;
        // (a dock looks away from its shore)
        const shore = stop.mode === 'ship' ? cells[i].nb.findIndex((j) => land[j] !== 'sea' || game.industryAt.has(j)) : -1;
        const way = arm >= 0 ? this.edge(i, arm, h) : shore >= 0 ? heart.clone().multiplyScalar(2).sub(this.edge(i, shore, h)) : corners[0];
        return still[`${stop.mode}_stop`].add(stand(heart, way.clone().sub(heart)));
      }
      if (town) {
        const near = 1 - town.cells.indexOf(i) / 19, busy = town.pop / 9000;
        corners.forEach((_, k) => {
          const [a, b] = dice[k], tall = near * busy * (0.4 + a) > 0.16, at = corner(k, 0.6);
          const wide = 0.09 + b * 0.035, high = tall ? 0.12 + near * busy * 0.5 * (0.5 + a) : 0.07 + a * 0.05;
          still[tall ? 'tower' : 'house'].add(stand(at, center, 0, S.set(wide, high, wide)), tall ? [0xdfe6ea, 0xf0d9b8, 0xb9cdd8][k % 3] : [0xc4594a, 0xd98b4a, 0x5f7f96, 0xb5704f][Math.floor(a * 4)]);
          for (let y = 0.25; y < (tall ? 0.95 : 0.5); y += tall ? 0.25 : 1) {
            const lit = at.clone().setLength(at.length() + high * y);
            still.lamp.add(stand(lit, center, 0, S.set(wide * 1.04, 0.014, wide * 1.04)), 0xffd27a);
          }
        });
        return;
      }
      if (land[i] === 'mountain') return still.peak.add(stand(heart, corners[0], 0, S.set(1, 0.7 + dice[0][0] * 0.7, 1)));
      const trees = { forest: 0.85, plain: 0.07, hill: 0.12, snow: 0.2 }[land[i]] ?? 0;
      corners.forEach((_, k) => {
        const [a, b] = dice[k], big = 0.75 + b * 0.6;
        if (a < trees) still.tree.add(stand(corner(k, 0.55 + b * 0.2), center, 0, S.set(big, big, big)), land[i] === 'snow' ? 0xdfe9ea : [0x4f8a4b, 0x6a9c4a, 0x3f7a55][k % 3]);
      });
    });
    for (const c of Object.values(still)) c.end();
  }

  // ============================================================================
  // PART 4 — WHAT MOVES: every frame
  // ============================================================================
  drawVehicles() {
    const { game, moving } = this;
    for (const c of Object.values(moving)) c.begin();
    const beam = (at, along, right, ahead) => moving.beam.add(stand(at.clone().addScaledVector(along.clone().normalize(), ahead), along, right, S.set(0.05, 0.025, 0.02)), 0xfff2c4);
    this.places = new Map();   // (each vehicle's point: what the camera follows)
    for (const v of game.vehicles) {
      const line = game.line(v.line), { mode, color } = line, station = game.station(line.stops[v.at]);
      this.places.set(v.id, game.cells[station.cell].center);
      if (!v.path) continue;   // (at its stop: inside it)
      const last = v.path.length - 1;
      if (mode === 'plane') {
        const [a, b] = v.path.map((c) => game.cells[c].center), t = v.s, wide = a.angleTo(b);
        const on = (u) => a.clone().multiplyScalar(Math.sin((1 - u) * wide)).addScaledVector(b, Math.sin(u * wide)).normalize()
          .multiplyScalar(this.R + 0.1 + 1.1 * smoothstep(Math.min(u, 1 - u) * wide * this.R, 0, 4));
        const at = on(t), along = on(Math.min(1, t + 0.01)).sub(on(Math.max(0, t - 0.01)));
        moving.plane.add(stand(at, along), color); beam(at, along, 0, 0.16);
        this.places.set(v.id, at);
        continue;
      }
      const cargo = Object.keys(v.load), h = mode === 'ship' ? 0.004 : undefined;
      for (let k = 0; k < MODE[mode].cars; k++) {
        const s = v.s - k * CAR;
        if (s <= 0 || s >= last) continue;   // (still, or already, inside a stop)
        const { at, along } = this.along(v.path, s, h);
        at.setLength(at.length() + (h ?? 0.012));
        const right = mode === 'ship' ? 0.09 : LANE;
        if (k) moving.wagon.add(stand(at, along, right), cargo.length ? CARGO[cargo[(k - 1) % cargo.length]].color : 0x6f7a86);
        else { moving[mode === 'train' ? 'loco' : mode].add(stand(at, along, right), color); beam(at.clone().setLength(at.length() + 0.03), along, right, mode === 'ship' ? 0.17 : 0.075); this.places.set(v.id, at); }
      }
    }
    for (const c of Object.values(moving)) c.end();
  }

  // the cells pointed at: [cell, colour]
  mark(list) {
    const color = new THREE.Color();
    this.marks.count = Math.min(600, list.length);
    list.slice(0, 600).forEach(([cell, c], i) => {
      const { center, corners } = this.game.cells[cell];
      this.marks.setMatrixAt(i, stand(this.heart(cell, Math.max(LAND[this.game.land[cell]].h, 0) + 0.03), corners[0].clone().sub(center)));
      this.marks.setColorAt(i, color.set(c));
    });
    this.marks.instanceMatrix.needsUpdate = this.marks.instanceColor.needsUpdate = true;
  }

  // ============================================================================
  // PART 5 — THE CAMERA AND THE FRAME
  // ============================================================================
  goTo(cell, far = this.look.far) {
    const { x, y, z } = this.game.cells[cell].center;
    this.aim(Math.atan2(x, z), Math.asin(y), far);
  }
  // (the longitude the nearest turn to the camera's: never the long way round)
  aim(lon, lat, far) {
    const turn = 2 * Math.PI;
    lon += Math.round((this.now.lon - lon) / turn) * turn;
    this.look = { lon, lat: clamp(lat, -1.45, 1.45), far: clamp(far, 3, this.R * 4) };
  }
  // the planet dragged by so many pixels, its ground kept under the hand
  drag(dx, dy) {
    const { lon, lat, far } = this.look, a = (Math.min(far, this.R * 3) * 2 * Math.tan(this.camera.fov * Math.PI / 360)) / innerHeight / this.R;
    this.aim(lon - (dx * a) / Math.max(0.25, Math.cos(lat)), lat + dy * a, far);
  }
  zoom(by) { this.aim(this.look.lon, this.look.lat, this.look.far * by); }

  // the cell under a point of the screen: the ray's point on the planet, then from cell to nearer cell
  pick(x, y) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    const p = ray.ray.intersectSphere(new THREE.Sphere(V(), this.R + 0.08), V());
    if (!p) return -1;
    const { cells } = this.game, near = (c) => cells[c].center.dot(p);
    let c = this.picked ?? 0;
    if (c >= cells.length) c = 0;
    for (;;) {
      const best = cells[c].nb.reduce((a, b) => (near(b) > near(a) ? b : a), c);
      if (best === c) return this.picked = c;
      c = best;
    }
  }
  // a cell's place on the screen; null behind the planet
  onScreen(cell, lift = 0.3) {
    const p = this.heart(cell, lift), { position } = this.camera;
    if (p.clone().normalize().dot(position) < this.R) return null;
    p.project(this.camera);
    return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight];
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
  frame(dt) {
    if (this.version !== this.game.version) { this.version = this.game.version; this.drawTracks(); this.drawStill(); }
    this.drawVehicles();
    const { now, look } = this, k = 1 - Math.exp(-dt * 9);
    for (const a in now) now[a] = lerp(now[a], look[a], k);
    // from straight above when far, leaning from the south when near
    const up = V(Math.sin(now.lon) * Math.cos(now.lat), Math.sin(now.lat), Math.cos(now.lon) * Math.cos(now.lat));
    const north = V(0, 1, 0).addScaledVector(up, -up.y).normalize(), lean = 0.85 * (1 - smoothstep(now.far, 4, this.R * 2));
    const at = up.clone().multiplyScalar(this.R);
    this.camera.position.copy(at).addScaledVector(up, now.far * Math.cos(lean)).addScaledVector(north, -now.far * Math.sin(lean));
    this.camera.up.copy(north);
    this.camera.lookAt(at);
    this.camera.updateMatrixWorld();
    // the sun goes round in 2 minutes; Day: it stays over the camera's shoulder
    if (this.turning) this.sunAngle += dt * Math.PI / 60; else this.sunAngle = now.lon - 0.6;
    this.night.uniforms.sun.value.set(Math.sin(this.sunAngle), 0.35, Math.cos(this.sunAngle)).normalize();
    this.sun.position.copy(this.night.uniforms.sun.value).multiplyScalar(2 * (this.R + 1));
    this.renderer.render(this.scene, this.camera);
  }
}
