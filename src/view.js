// The drawing: the planet, its tracks, what stands on it, the vehicles, the sun and the camera. It reads the game, never
// changes it.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LAND, CARGO, INDUSTRY, random } from './world.js';
import { MODE, CAR } from './game.js';
import { MODELS, LIGHTS, solid } from './models.js';

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LIT = new THREE.Color(3.4, 1.9, 0.7), HEAD = new THREE.Color(5, 4.2, 2.6), BEAM = new THREE.Color(0.55, 0.45, 0.26);   // (brighter than white: they glow)
const LANE = 0.05;        // (each way keeps to its right: two trains meeting never touch)
const CHIMNEY = { Steelworks: 0xb9b4b8, Refinery: 0xd8d2cc, Mill: 0xf2eee6, Sawmill: 0xe9e2d6 };   // (their smoke)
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
    this.mesh = new THREE.InstancedMesh(LIGHTS[name] ?? solid(MODELS[name]), material, max);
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
  tri(color, ...points) { this.blend([color, color, color], ...points); }
  blend(colors, ...points) { points.forEach((p, i) => { this.pos.push(p.x, p.y, p.z); this.col.push(colors[i].r, colors[i].g, colors[i].b); }); }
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
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    this.look = { lon: 0, lat: 0.3, far: 30 };   // (where the camera is going)
    this.now = { ...this.look };                 // (where it is)
    this.sunAngle = 0; this.turning = true;
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
    // lights that shine on the night's side only: windows, headlights
    this.sunWay = { value: V(1) }; this.time = { value: 0 };   // (shared by the shaders below)
    this.night = new THREE.ShaderMaterial({
      uniforms: { sun: this.sunWay }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexColors: true,
      vertexShader: `uniform vec3 sun; varying float glow; varying vec3 tint;
        void main() {
          vec4 at = modelMatrix * instanceMatrix * vec4(position, 1.0);
          glow = 1.0 - smoothstep(-0.12, 0.1, dot(normalize(at.xyz), sun));
          tint = instanceColor * color;
          gl_Position = projectionMatrix * viewMatrix * at;
        }`,
      fragmentShader: `varying float glow; varying vec3 tint;
        void main() { if (glow < 0.01) discard; gl_FragColor = vec4(tint * glow, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.sea = this.seaMaterial();
    this.cloudy = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true });
    // the picture, then what is brighter than white glows
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.pass = new RenderPass(null, this.camera);
    for (const p of [this.pass, new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.6, 1.5), new OutputPass()]) this.composer.addPass(p);
    this.rich = true;   // (Light: no glow, one point a pixel)
  }

  // the sea: clear and foaming at its shores (shore: 1 on a coast, 0 far out), ripples tilting its light
  seaMaterial() {
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.3, specularIntensity: 0.35 });
    m.onBeforeCompile = (s) => {
      s.uniforms.time = this.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float shore; varying float vShore; varying vec3 vAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShore = shore; vAt = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform float time; varying float vShore; varying vec3 vAt;
        // a wave's slope along its own way; six of them, ways and lengths unlike, never seem to repeat
        vec3 wave(vec3 way, float speed) { return way * cos(dot(way, vAt) + time * speed); }
        vec3 ripple() {
          return wave(vec3(3.1, 5.3, -2.2), 0.9) * 0.10 + wave(vec3(-4.7, 2.9, 3.8), 1.1) * 0.09 + wave(vec3(6.9, -3.7, 5.1), 1.4) * 0.06
            + wave(vec3(-9.7, 8.3, 7.1), 1.9) * 0.03 + wave(vec3(13.1, 10.9, -12.3), 2.3) * 0.018 + wave(vec3(-17.9, 14.3, 19.1), 2.9) * 0.01;
        }`)
        .replace('#include <color_fragment>', `
          vec3 slope = ripple();
          float swell = slope.x + slope.y + slope.z;
          vec3 water = mix(vec3(0.012, 0.12, 0.27), vec3(0.03, 0.42, 0.52), smoothstep(0.0, 0.95, vShore));
          float foam = smoothstep(0.86, 0.95, vShore + 0.05 * swell + 0.04 * sin(time * 0.9 + vShore * 40.0));
          diffuseColor.rgb = mix(water, vec3(0.85, 0.95, 0.95), foam * 0.75);`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - (viewMatrix * vec4(slope, 0.0)).xyz * 0.13);');
    };
    return m;
  }

  // ============================================================================
  // PART 1 — A NEW PLANET
  // ============================================================================
  open(game) {
    this.game = game; this.R = game.radius; this.version = -1;
    const scene = this.scene = new THREE.Scene();
    this.pass.scene = scene;
    this.sun = new THREE.DirectionalLight(0xffe9c4, 3.6);
    this.moon = new THREE.DirectionalLight(0x7f9dff, 0.75);   // (across from the sun: the night is blue, never black)
    const reach = this.R + 1, cam = this.sun.shadow.camera;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(cam, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 4 * reach });
    this.sun.shadow.normalBias = 0.02;
    scene.add(this.sun, this.moon, new THREE.HemisphereLight(0xcfe0ff, 0x8f8fc4, 0.9));
    this.sky();
    this.ground();
    this.clouds();
    this.tracks = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    this.tracks.receiveShadow = this.tracks.castShadow = true;
    scene.add(this.tracks);
    const copies = (name, max, material = this.solid) => new Copies(scene, name, material, max);
    this.still = { tree: copies('tree', 9000), leaf: copies('leaf', 9000), bush: copies('bush', 6000), rock: copies('rock', 3000), peak: copies('peak', 900), house: copies('house', 2600), tower: copies('tower', 1200), spire: copies('spire', 60), lamp: copies('lamp', 6000, this.night), pool: copies('pool', 900, this.night) };
    for (const m of Object.keys(MODE)) this.still[`${m}_stop`] = copies(`${m}_stop`, 200);
    for (const k of Object.keys(INDUSTRY)) this.still[k] = copies(k, 12);
    this.moving = { loco: copies('loco', 400), wagon: copies('wagon', 1600), coach: copies('coach', 1600), puff: copies('puff', 1500), truck: copies('truck', 600), ship: copies('ship', 300), plane: copies('plane', 200), head: copies('lamp', 1500, this.night), beam: copies('beam', 1500, this.night) };
    this.puffs = [];
    // the cells pointed at: flat hexagons laid over the ground
    this.marks = new THREE.InstancedMesh(new THREE.CircleGeometry(0.3, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), 600);
    this.marks.frustumCulled = false; this.marks.count = 0;
    this.marks.setColorAt(0, new THREE.Color());
    scene.add(this.marks);
    this.goTo(game.towns[0].cell, this.R * 2.6);
    this.now = { lon: this.look.lon - 1.3, lat: 0, far: this.R * 7 };   // (it opens from afar, turning in)
  }

  // the stars, the sun's disc, and the air: each ray of the eye passes the planet's middle at a distance d, its light
  // strongest where d is the radius, thinning outward and inward, on the sun's side
  sky() {
    const paint = document.createElement('canvas'), c = paint.getContext('2d'), blobs = random(8);
    paint.width = 1024; paint.height = 512;
    c.fillStyle = '#0b1026'; c.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 26; i++) {
      const x = 150 + blobs() * 724, y = 256 + Math.sin(x / 163) * 90 + (blobs() - 0.5) * 120, r = 60 + blobs() * 90, g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, ['#3a2a6e55', '#1f4a7a50', '#6a2f6a40'][i % 3]); g.addColorStop(1, '#00000000');
      c.fillStyle = g; c.fillRect(0, 0, 1024, 512);
    }
    this.scene.background = new THREE.CanvasTexture(paint);
    this.scene.background.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.background.colorSpace = THREE.SRGBColorSpace;
    this.disc = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 6.5, 3.2) }));
    const air = new THREE.Mesh(new THREE.SphereGeometry(this.R * 1.25, 64, 48), new THREE.ShaderMaterial({
      uniforms: { sun: this.sunWay, R: { value: this.R } }, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 sun; uniform float R; varying vec3 at;
        void main() {
          vec3 ray = normalize(at - cameraPosition), near = cameraPosition - ray * dot(cameraPosition, ray);
          float d = length(near) / R, light = d < 1.0 ? pow(d, 9.0) : pow(max(0.0, 1.0 - (d - 1.0) / 0.24), 4.0);
          float day = dot(near / (d * R), sun);
          vec3 tint = mix(vec3(1.0, 0.42, 0.2), vec3(0.28, 0.6, 1.0), smoothstep(-0.05, 0.4, day));   // (its rim warm where the sun sets)
          gl_FragColor = vec4(tint * light * 0.55 * smoothstep(-0.3, 0.3, day) + vec3(0.03, 0.05, 0.14) * light, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    air.renderOrder = 9;
    this.scene.add(this.disc, air);
    const rnd = random(5), pos = [], col = [];
    for (let i = 0; i < 2600; i++) {
      const p = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).setLength(200), b = 0.25 + rnd() ** 5 * 2.6, warm = rnd();
      pos.push(p.x, p.y, p.z); col.push(b * (0.75 + warm * 0.25), b * 0.88, b * (1.1 - warm * 0.3));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.scene.add(new THREE.Points(g, new THREE.PointsMaterial({ vertexColors: true, size: 2, sizeAttenuation: false })));
  }

  clouds() {
    const rnd = random(21), n = this.R * 5;
    const sky = new Copies(this.scene, 'cloud', this.cloudy, n);
    sky.begin();
    for (let i = 0; i < n; i++) {
      const lat = (rnd() - 0.5) * 2.2, lon = rnd() * 7, up = V(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)), big = 0.6 + rnd() * 0.9;
      sky.add(stand(up.clone().multiplyScalar(this.R + 1.5 + rnd() * 0.5), V(0, 1, 0), 0, S.set(big * 1.5, big * 0.8, big)));
    }
    sky.end();
    sky.mesh.receiveShadow = false; sky.mesh.renderOrder = 5;
    this.cloudMesh = sky.mesh;
  }

  // each cell a flat top at its terrain's height, and a wall down to each lower neighbour (their edge is shared). Its
  // corner k is shared with its neighbours k - 1 and k: the land's colours, the sea's depths blend there by construction
  ground() {
    const { cells, land } = this.game, skin = new Skin(), sea = new Skin(), shore = [], rnd = random(11);
    const tints = land.map((l) => new THREE.Color(LAND[l].color).multiplyScalar(0.92 + rnd() * 0.14));
    // how near a coast each sea cell is: 0.75 beside one, less and less out to 0
    const near = land.map((l) => (l === 'sea' ? 0 : 1));
    for (const [from, to] of [[1, 0.75], [0.75, 0.5], [0.5, 0.25]]) cells.forEach(({ nb }, i) => { if (!near[i] && nb.some((j) => near[j] === from)) near[i] = to; });
    const CLIFF = new THREE.Color(0xc39a62), ROCK = new THREE.Color(0x7d7472), FOOT = new THREE.Color(0x9c7a50);
    cells.forEach(({ center, corners, nb }, i) => {
      const { h } = LAND[land[i]], n = corners.length, up = (c, H = h) => c.clone().multiplyScalar(this.R + H), wet = land[i] === 'sea';
      const beside = (k) => [i, nb[(k + n - 1) % n], nb[k]];
      const hue = (k) => { const c = new THREE.Color(0, 0, 0), on = beside(k).filter((j) => land[j] !== 'sea'); for (const j of on) c.add(tints[j]); return c.multiplyScalar(1 / on.length); };
      const depth = (k) => Math.max(...beside(k).map((j) => near[j]));
      corners.forEach((c, k) => {
        const m = (k + 1) % n, d = corners[m], low = LAND[land[nb[k]]].h;
        if (wet) { sea.tri(CLIFF, up(center), up(c), up(d)); shore.push(near[i], depth(k), depth(m)); }
        else skin.blend([tints[i], hue(k), hue(m)], up(center), up(c), up(d));
        if (low >= h) return;
        const [top, foot] = land[i] === 'mountain' ? [ROCK, ROCK] : [CLIFF, FOOT];
        skin.blend([foot, foot, top], up(c, low), up(d, low), up(d)); skin.blend([foot, top, top], up(c, low), up(d), up(c));
      });
    });
    const water = sea.geometry(), { position, normal } = water.attributes;
    for (let i = 0; i < position.count; i++) normal.setXYZ(i, ...V().fromBufferAttribute(position, i).normalize());   // (round, not faceted)
    water.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
    for (const [g, m] of [[skin.geometry(), this.solid], [water, this.sea]]) {
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = mesh.castShadow = true;
      this.scene.add(mesh);
    }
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
        still.pool.add(stand(heart.clone().setLength(heart.length() + 0.02), center.clone().sub(corners[0]), 0, S.set(1.1, 1, 1.1)), 0x6a3f14);
        const near = 1 - town.cells.indexOf(i) / 19, busy = town.pop / 9000;
        corners.forEach((_, k) => {
          const [a, b] = dice[k], tall = near * busy * (0.4 + a) > 0.16, at = corner(k, 0.6);
          const wide = 0.09 + b * 0.035, first = i === town.cell && !k, high = tall ? 0.12 + near * busy * 0.5 * (0.5 + a) : 0.07 + a * 0.05;
          if (first) return still.spire.add(stand(at, heart.clone().sub(at), 0, S.set(1.15, 1.15, 1.15)), 0x5f7f96);
          still[tall ? 'tower' : 'house'].add(stand(at, center, 0, S.set(wide, high, wide)), tall ? [0xdfe6ea, 0xf0d9b8, 0xb9cdd8][k % 3] : [0xc4594a, 0xd98b4a, 0x5f7f96, 0xb5704f][Math.floor(a * 4)]);
          for (let y = tall ? 0.17 : 0.28; y < (tall ? 0.9 : 0.5); y += tall ? 0.22 : 1) {
            const lit = at.clone().setLength(at.length() + high * y);
            still.lamp.add(stand(lit, center, 0, S.set(wide * 1.05, 0.014, wide * 1.05)), LIT);
          }
        });
        return;
      }
      if (land[i] === 'mountain') return still.peak.add(stand(heart, corners[0], 0, S.set(1, 0.7 + dice[0][0] * 0.7, 1)));
      const trees = { forest: 0.85, plain: 0.07, hill: 0.12, snow: 0.2 }[land[i]] ?? 0;
      corners.forEach((_, k) => {
        const [a, b] = dice[k], big = 0.75 + b * 0.6;
        const at = stand(corner(k, 0.55 + b * 0.2), corners[(k + 2) % corners.length].clone().sub(center), 0, S.set(big, big, big)), round = land[i] !== 'snow' && (i * 7 + k) % 5 < 2;
        if (a < trees) still[round ? 'leaf' : 'tree'].add(at, land[i] === 'snow' ? 0xdfe9ea : (round ? [0x7fb04a, 0x9abf4e, 0xd9a441] : [0x3f8a4f, 0x57964a, 0x2f7558])[(i + k) % 3]);
        else if (a > 0.86 && land[i] === 'plain') still.bush.add(at, [0x6fa347, 0x8bb552, 0xe7a9b8][(i + k) % 3]);
        else if (a > 0.9 && land[i] !== 'sea') still.rock.add(at, 0xa8a09a);
      });
    });
    for (const c of Object.values(still)) c.end();
  }

  // ============================================================================
  // PART 4 — WHAT MOVES: every frame
  // ============================================================================
  drawVehicles(dt) {
    const { game, moving } = this;
    for (const c of Object.values(moving)) c.begin();
    const beam = (at, along, right, ahead) => {
      const nose = at.clone().addScaledVector(along.clone().normalize(), ahead);
      moving.head.add(stand(nose, along, right, S.set(0.04, 0.02, 0.012)), HEAD);
      moving.beam.add(stand(nose.setLength(nose.length() - 0.02), along, right, S.set(1.2, 1, 1.6)), BEAM);
    };
    // smoke, steam and foam: a puff left behind, rising, swelling then gone
    const smoke = (at, color, size, rise, rate = 7) => {
      if (this.puffs.length < 1500 && Math.random() < dt * rate) this.puffs.push({ at: at.clone(), color, size: size * (0.7 + Math.random() * 0.6), rise, age: 0 });
    };
    for (const d of game.industries) {
      const { h } = LAND[game.land[d.cell]];
      if (this.now.far < 25 && CHIMNEY[d.kind]) smoke(this.heart(d.cell, h + 0.36), CHIMNEY[d.kind], 0.11, 0.22, 2.5);
    }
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
        moving.plane.add(stand(at, along), color); beam(at, along, 0, 0.18);
        smoke(at.clone().addScaledVector(along.clone().normalize(), -0.18), 0xffffff, 0.045, 0, 22);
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
        if (k) {
          const what = cargo[(k - 1) % cargo.length];
          if (!what || what === 'Passengers') moving.coach.add(stand(at, along, right), color); else moving.wagon.add(stand(at, along, right), CARGO[what].color);
        } else {
          const place = stand(at, along, right), from = (x, y, z) => V(x, y, z).applyMatrix4(place);
          if (mode === 'train') smoke(from(0, 0.11, 0.045), 0xf4f1ea, 0.06, 0.2);
          if (mode === 'ship') { smoke(from(0, 0.15, -0.08), 0xd8d6d2, 0.05, 0.15, 4); smoke(from((Math.random() - 0.5) * 0.09, -0.005, -0.12), 0xffffff, 0.05, 0, 16); } moving[mode === 'train' ? 'loco' : mode].add(stand(at, along, right), color); beam(at.clone().setLength(at.length() + 0.03), along, right, mode === 'ship' ? 0.17 : 0.075); this.places.set(v.id, at); }
      }
    }
    this.puffs = this.puffs.filter((p) => (p.age += dt / 1.8) < 1);
    for (const p of this.puffs) {
      p.at.setLength(p.at.length() + p.rise * dt);
      const r = p.size * Math.sin(Math.PI * (0.18 + 0.82 * p.age));
      moving.puff.add(stand(p.at, V(0.3, 1, 0.2), 0, S.set(r, p.rise ? r : r * 0.4, r)), p.color);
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
    const ratio = this.rich ? Math.min(2, devicePixelRatio) : 1;
    for (const r of [this.renderer, this.composer]) { r.setPixelRatio(ratio); r.setSize(innerWidth, innerHeight, false); }
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
  // dt: the eye's time; played: the game's (none when paused)
  frame(dt, played) {
    if (this.version !== this.game.version) { this.version = this.game.version; this.drawTracks(); this.drawStill(); }
    this.drawVehicles(played);
    this.time.value += dt;
    this.cloudMesh.rotation.y += dt * 0.006;
    this.cloudy.opacity = 0.92 * smoothstep(this.now.far, 9, 17);   // (gone when the eye comes under them; their shadows stay)
    this.marks.material.opacity = 0.5 + 0.15 * Math.sin(this.time.value * 5);
    const { now, look } = this, k = 1 - Math.exp(-dt * (now.far > this.R * 4 ? 2.2 : 7));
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
    const way = this.sunWay.value.set(Math.sin(this.sunAngle), 0.35, Math.cos(this.sunAngle)).normalize();
    this.sun.position.copy(way).multiplyScalar(2 * (this.R + 1));
    this.moon.position.copy(way).multiplyScalar(-10);
    this.disc.position.copy(way).multiplyScalar(180);
    if (this.rich) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }
}
