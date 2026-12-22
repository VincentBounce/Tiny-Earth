// The drawing: the planet, its tracks, what stands on it, the vehicles, the sun and the camera. It reads the game, never
// changes it.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { LAND, CARGO, INDUSTRY, random } from './world.js';
import { MODE, CAR, PLACES, BUILDS } from './game.js';
import { MODELS, LIGHTS, solid } from './models.js';

const { lerp, clamp, smoothstep } = THREE.MathUtils;
// a noise in space for the shaders, and its fine grain, fading out before it is finer than the screen's points
const NOISE = `
  float dice(vec3 p) { p = fract(p * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dice(i), dice(i + vec3(1, 0, 0)), f.x), mix(dice(i + vec3(0, 1, 0)), dice(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(dice(i + vec3(0, 0, 1)), dice(i + vec3(1, 0, 1)), f.x), mix(dice(i + vec3(0, 1, 1)), dice(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float seen(float often, float point) { return 1.0 - smoothstep(0.3, 0.9, point * often); }
  float grain(vec3 p, float often, float point) { return (noise(p * often) - 0.5) * seen(often, point); }`;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RED = new THREE.Color(5, 0.35, 0.3), GREEN = new THREE.Color(0.3, 4, 0.9);
const LIT = new THREE.Color(3.4, 1.9, 0.7), HEAD = new THREE.Color(5, 4.2, 2.6), BEAM = new THREE.Color(0.55, 0.45, 0.26);   // (brighter than white: they glow)
const LANE = 0.05;        // (each way keeps to its right: two trains meeting never touch)
const WALLS = [0xffb3a7, 0xffd97a, 0x9fe0d0, 0xa9cdf8, 0xf7b7dc, 0xfff0c9, 0xc9e88a], ROOFS = [0xff6b4a, 0xffa53d, 0x3fa9d9, 0xe0529c, 0x35b890];   // (a town's paints)
const SIGHTS = { sand: 'lighthouse', plain: 'windmill', hill: 'mast', forest: 'castle' };   // (what stands here and there, by terrain)
const CHIMNEY = { 'Power station': 0xffffff, Factory: 0xf3d9ff, Cannery: 0xffffff, Brickworks: 0xe8d6c8,  Steelworks: 0xb9b4b8, Refinery: 0xd8d2cc, Mill: 0xf2eee6, Sawmill: 0xe9e2d6 };   // (their smoke)
const PEAK = 2.1;   // (above the highest ground there can be: the top level's)
const BRIDGE = 0.2, DEEP = 0.3;   // (a track's height over the sea; its depth under a mountain: a tunnel)

// the matrix of a model at a point of the planet, looking along a way; tilt: leaning with it
const X = V(), Y = V(), Z = V(), P = V(), S = V();
function stand(at, along, size = S.set(1, 1, 1), tilt = false) {
  Y.copy(at).normalize(); X.crossVectors(Y, along).normalize();
  if (tilt) Y.crossVectors(Z.copy(along).normalize(), X); else Z.crossVectors(X, Y);
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(at).scale(size);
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
  // (its triangles as one mesh's)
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
    this.solid = this.grained({ flatShading: true, roughness: 0.85 }, 0.22);
    this.paving = this.grained({ roughness: 0.95, side: THREE.DoubleSide }, 0);
    this.earth = this.earthMaterial();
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
    this.plain = new THREE.MeshBasicMaterial();   // (lit by itself, day and night: a signal's lamp)
    this.sea = this.seaMaterial();
    this.cloudy = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true });
    // the picture, then what is brighter than white glows
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.pass = new RenderPass(null, this.camera);
    for (const p of [this.pass, new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.6, 1.5), new OutputPass()]) this.composer.addPass(p);
    this.rich = true;   // (Light: no glow, one point a pixel)
  }

  // what is built: a grain in its colour, its walls and roofs laid in courses (how dark their joints)
  grained(look, courses) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...look });
    m.customProgramCacheKey = () => `grained ${courses}`;
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = position;
        #ifdef USE_INSTANCING
          vAt *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt;${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float point = length(fwidth(vAt));
          float joint = smoothstep(0.32, 0.5, abs(fract(vAt.y * 62.0) - 0.5)) * seen(62.0, point);
          diffuseColor.rgb *= (1.0 + grain(vAt, 38.0, point) * 0.35 + grain(vAt, 170.0, point) * 0.5) * (1.0 - joint * ${courses.toFixed(2)});`);
    };
    return m;
  }

  // the ground: grass, sand, rock and snow, each its own texture; kind: how much of each at a corner, their borders frayed
  // by the noise; row: a field's furrows, across this way
  earthMaterial() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 kind; attribute vec3 row; varying vec4 vKind; varying vec3 vRow; varying vec3 vAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vKind = kind; vRow = row;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vKind; varying vec3 vRow; varying vec3 vAt;${NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float point = length(fwidth(vAt)), broad = noise(vAt * 1.6) - 0.5;
          float mid = grain(vAt, 7.0, point), small = grain(vAt, 29.0, point), tiny = grain(vAt, 115.0, point);
          vec4 part = pow(max(vKind + (mid + small * 0.6) * vec4(0.5, -0.5, 0.6, -0.6), 0.0), vec4(3.0));
          part /= dot(part, vec4(1.0)) + 0.0001;
          vec3 grass = diffuseColor.rgb * (1.0 + mid * 0.35 + small * 0.4 + tiny * 0.6);
          grass = mix(grass, grass * vec3(1.45, 1.12, 0.6), clamp(broad * 0.8 + mid * 0.5 + 0.1, 0.0, 0.7));
          if (dot(vRow, vRow) > 0.1) grass = mix(diffuseColor.rgb * 1.15, diffuseColor.rgb * vec3(0.62, 0.5, 0.4), (0.5 + 0.5 * sin(dot(vAt, vRow) * 95.0)) * seen(30.0, point)) * (1.0 + tiny);
          vec3 sand = vec3(0.98, 0.76, 0.42) * (1.0 + 0.07 * sin(dot(vAt, vec3(47.0, 33.0, -41.0)) + mid * 16.0) * seen(24.0, point) + small * 0.2 + tiny * 0.4);
          float bed = sin(length(vAt) * 80.0 + mid * 10.0 + broad * 8.0);
          vec3 rock = mix(vec3(0.38, 0.29, 0.27), vec3(0.72, 0.6, 0.48), clamp(0.5 + mid * 0.9 + small * 0.7 + bed * 0.2 * seen(16.0, point), 0.0, 1.0)) * (1.0 + tiny * 0.6);
          vec3 snow = vec3(0.93, 0.97, 1.0) * (1.0 + mid * 0.1 + small * 0.08 + tiny * 0.15);
          diffuseColor.rgb = grass * part.x + sand * part.y + rock * part.z + snow * part.w;
          float bump = part.x * (small * 0.005 + tiny * 0.0012) + part.y * small * 0.003 + part.z * (mid * 0.04 + small * 0.009) + part.w * mid * 0.012;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 across = dFdx(-vViewPosition), along = dFdy(-vViewPosition), r1 = cross(along, normal), r2 = cross(normal, across);
          float turn = dot(across, r1);
          normal = normalize(abs(turn) * normal - sign(turn) * (dFdx(bump) * r1 + dFdy(bump) * r2));`);
    };
    return m;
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
          vec3 water = mix(vec3(0.015, 0.25, 0.55), vec3(0.06, 0.68, 0.7), smoothstep(0.0, 0.95, vShore));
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
    this.game = game; this.R = game.radius; this.version = -1; this.landVersion = game.landVersion; this.tallVersion = -1;
    const scene = this.scene = new THREE.Scene();
    this.pass.scene = scene;
    this.sun = new THREE.DirectionalLight(0xfff0d0, 3.7);
    this.moon = new THREE.DirectionalLight(0x8fa6ff, 1.1);   // (across from the sun: the night is blue, never black)
    const reach = this.R + 1.5, cam = this.sun.shadow.camera;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(cam, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 4 * reach });
    this.sun.shadow.normalBias = 0.02;
    scene.add(this.sun, this.moon, new THREE.HemisphereLight(0xe4f0ff, 0xc9b8e8, 1.35));
    this.sky();
    this.ground();
    this.clouds();
    this.tracks = new THREE.Mesh(new THREE.BufferGeometry(), this.paving);
    this.slabs = new THREE.Mesh(new THREE.BufferGeometry(), this.paving);
    for (const m of [this.tracks, this.slabs]) { m.receiveShadow = m.castShadow = true; scene.add(m); }
    const copies = (name, max, material = this.solid) => new Copies(scene, name, material, Math.ceil(max * Math.max(1, game.cells.length / 4000)));
    this.still = { tree: copies('tree', 9000), leaf: copies('leaf', 9000), bush: copies('bush', 6000), rock: copies('rock', 3000), mouth: copies('mouth', 400), house: copies('house', 2600), tower: copies('tower', 1200), spire: copies('spire', 60), cottage: copies('cottage', 2600), flower: copies('flower', 4000), lamp: copies('lamp', 6000, this.night), pool: copies('pool', 900, this.night) };
    for (const b of ['shop', 'flats', 'hotel', 'bank', 'townhall', 'cinema', 'watertower', ...Object.values(PLACES), 'lighthouse', 'windmill', 'mast', 'castle', 'signal', 'depot']) this.still[b] = copies(b, 300);
    for (const m of Object.keys(MODE)) this.still[`${m}_stop`] = copies(`${m}_stop`, 200);
    for (const k of Object.keys(INDUSTRY)) this.still[k] = copies(k, 12);
    this.moving = { loco: copies('loco', 400), wagon: copies('wagon', 1600), coach: copies('coach', 1600), puff: copies('puff', 1500), truck: copies('truck', 600), tram: copies('tram', 800), heli: copies('heli', 200), rotor: copies('rotor', 200), light: copies('lamp', 2500, this.plain), ship: copies('ship', 300), plane: copies('plane', 200), head: copies('lamp', 1500, this.night), beam: copies('beam', 1500, this.night) };
    this.puffs = [];
    this.tall = { crane: copies('crane', 200), lamp: copies('lamp', 3000, this.night), ...Object.fromEntries(Object.keys(BUILDS).flatMap((k) => [[k, copies(k, 1500)], [`${k} top`, copies(`${k} top`, 100)]])) };
    // the cells pointed at, laid over the ground
    this.marks = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    this.marks.frustumCulled = false;
    scene.add(this.marks);
    this.goTo(game.towns[0].cell, this.R * 2.6);
    this.now = { lon: this.look.lon - 1.3, lat: 0, far: this.R * 7 };   // (it opens from afar, turning in)
  }

  // the stars, the sun's disc, and the air: each ray of the eye passes the planet's middle at a distance d, its light
  // strongest where d is the radius, thinning outward and inward, on the sun's side
  sky() {
    const paint = document.createElement('canvas'), c = paint.getContext('2d'), blobs = random(8);
    paint.width = 1024; paint.height = 512;
    c.fillStyle = '#141c5c'; c.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 26; i++) {
      const x = 150 + blobs() * 724, y = 256 + Math.sin(x / 163) * 90 + (blobs() - 0.5) * 120, r = 60 + blobs() * 90, g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, ['#7a4ad070', '#2a86d060', '#d0509a55'][i % 3]); g.addColorStop(1, '#00000000');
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
          float d = length(near) / R, light = d < 1.0 ? 0.7 * pow(d, 18.0) : pow(max(0.0, 1.0 - (d - 1.0) / 0.24), 5.0) * 0.7;
          float day = dot(near / (d * R), sun);
          vec3 tint = mix(vec3(1.0, 0.42, 0.2), vec3(0.3, 0.68, 1.0), smoothstep(-0.05, 0.4, day));   // (its rim warm where the sun sets)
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
    const rnd = random(21), n = Math.round(this.R * this.R / 2.4);
    const sky = new Copies(this.scene, 'cloud', this.cloudy, n);
    sky.begin();
    for (let i = 0; i < n; i++) {
      const lat = (rnd() - 0.5) * 2.2, lon = rnd() * 7, up = V(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)), big = 0.6 + rnd() * 0.9;
      sky.add(stand(up.clone().multiplyScalar(this.R + 2 + rnd() * 0.5), V(0, 1, 0), S.set(big * 1.5, big * 0.8, big)));
    }
    sky.end();
    sky.mesh.receiveShadow = false; sky.mesh.renderOrder = 5;
    this.cloudMesh = sky.mesh;
  }

  // a fan of triangles for each cell, its corners at the relief's heights (world.js); its corner k is shared with its
  // neighbours k - 1 and k: colours, textures and the sea's depths blend there by construction
  ground() {
    const { cells, land, tops, ground, industries } = this.game, skin = new Skin(), sea = new Skin(), cliff = new Skin(), shore = [], kinds = [], rows = [], rnd = random(11);
    const tints = land.map((l) => new THREE.Color(LAND[l].color).multiplyScalar(0.9 + rnd() * 0.16));
    // the fields round each farm, each its crop and the way of its furrows
    this.fields = new Map(industries.filter((d) => d.kind === 'Farm').flatMap((d) => cells[d.cell].nb).map((c) => {
      const { center, corners } = cells[c];
      const crop = [0xd8b63c, 0x9dbb48, 0xc79a4a, 0x7fa53c][Math.floor(rnd() * 4)], way = corners[Math.floor(rnd() * 3)].clone().sub(center).normalize();
      if (land[c] === 'plain') tints[c].set(crop);
      return [c, way];
    }).filter(([c]) => land[c] === 'plain'));
    // how near a coast each sea cell is: 0.75 beside one, less and less out to 0
    const near = land.map((l) => (l === 'sea' ? 0 : 1));
    for (const [from, to] of [[1, 0.75], [0.75, 0.5], [0.5, 0.25]]) cells.forEach(({ nb }, i) => { if (!near[i] && nb.some((j) => near[j] === from)) near[i] = to; });
    // grass, sand, rock, snow: the terrain's, then snow over the heights
    const KIND = { sand: [0, 1, 0, 0], mountain: [0, 0, 1, 0], snow: [0, 0, 0, 1], hill: [0.72, 0, 0.28, 0] };
    const mix = (list, h) => {
      const white = smoothstep(h, 0.95, 1.2), w = [0, 1, 2, 3].map((a) => list.reduce((sum, j) => sum + (KIND[land[j]] ?? [1, 0, 0, 0])[a], 0) / list.length * (1 - white));
      w[3] += white;
      return w;
    };
    const ROCK = new THREE.Color(0xe0b070), FOOT = new THREE.Color(0xa87848), NONE = V(), ids = [], corner = new Map();   // (a corner's own number: the grid gives the same object to its three cells)
    for (const { corners } of cells) for (const c of corners) if (!corner.has(c)) corner.set(c, cells.length + corner.size);
    cells.forEach(({ center, corners, nb }, i) => {
      const n = corners.length, up = (c, h) => c.clone().multiplyScalar(this.R + h), wet = land[i] === 'sea', field = this.fields.get(i);
      const beside = (k) => [i, nb[(k + n - 1) % n], nb[k]], dry = (k) => beside(k).filter((j) => land[j] !== 'sea');
      const hue = (k) => { const c = new THREE.Color(0, 0, 0), on = dry(k); for (const j of on) c.add(tints[j]); return c.multiplyScalar(1 / on.length); };
      const depth = (k) => Math.max(...beside(k).map((j) => near[j]));
      corners.forEach((c, k) => {
        const m = (k + 1) % n, d = corners[m];
        if (wet) { sea.tri(ROCK, up(center, 0), up(c, 0), up(d, 0)); shore.push(near[i], depth(k), depth(m)); return; }
        skin.blend(field ? [tints[i], tints[i], tints[i]] : [tints[i], hue(k), hue(m)], up(center, ground[i]), up(c, tops[i][k]), up(d, tops[i][m]));
        kinds.push(...mix([i], ground[i]), ...mix(dry(k), tops[i][k]), ...mix(dry(m), tops[i][m]));
        for (let v = 0; v < 3; v++) rows.push(...(field ?? NONE));
        ids.push(i, corner.get(c), corner.get(d));
        if (land[nb[k]] !== 'sea') return;
        cliff.blend([FOOT, FOOT, ROCK], up(c, -0.05), up(d, -0.05), up(d, tops[i][m])); cliff.blend([FOOT, ROCK, ROCK], up(c, -0.05), up(d, tops[i][m]), up(c, tops[i][k]));
      });
    });
    const soil = skin.geometry(), water = sea.geometry();
    soil.setAttribute('kind', new THREE.Float32BufferAttribute(kinds, 4));
    soil.setAttribute('row', new THREE.Float32BufferAttribute(rows, 3));
    water.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
    // the slopes round, not faceted: a point's normal is the sum of its triangles'
    const normal = soil.attributes.normal, sums = new Float32Array((cells.length + corner.size) * 3);
    ids.forEach((id, v) => { for (let x = 0; x < 3; x++) sums[id * 3 + x] += normal.array[v * 3 + x]; });
    ids.forEach((id, v) => normal.setXYZ(v, ...P.fromArray(sums, id * 3).normalize()));
    for (let v = 0; v < water.attributes.position.count; v++) water.attributes.normal.setXYZ(v, ...P.fromBufferAttribute(water.attributes.position, v).normalize());
    for (const old of this.layers ?? []) { old.removeFromParent(); old.geometry.dispose(); }
    this.layers = [[soil, this.earth], [water, this.sea], [cliff.geometry(), this.solid]].map(([g, m]) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = mesh.castShadow = true;
      this.scene.add(mesh);
      return mesh;
    });
    this.faces = [];   // (the planes of the ground before, forgotten)
  }

  // ============================================================================
  // PART 2 — WAYS: a track's curve through a cell, the same for its drawing and for what runs on it
  // ============================================================================
  // the ground's distance to the planet's middle along a way from it: the plane of the triangle it goes through
  surface(cell, way) {
    const { cells, tops, ground } = this.game;
    this.faces[cell] ??= cells[cell].corners.map((c, k, all) => {
      const m = (k + 1) % all.length, { center } = cells[cell], a = center.clone().multiplyScalar(this.R + ground[cell]);
      const b = c.clone().multiplyScalar(this.R + tops[cell][k]), d = all[m].clone().multiplyScalar(this.R + tops[cell][m]), n = b.sub(a).cross(d.sub(a));
      return { from: center.clone().cross(c), to: all[m].clone().cross(center), n, far: n.dot(a) };
    });
    const f = this.faces[cell].find(({ from, to }) => way.dot(from) >= 0 && way.dot(to) >= 0) ?? this.faces[cell][0];
    return f.far * way.length() / f.n.dot(way);
  }
  // a cell's middle, so high above its ground
  heart(cell, above = 0) { return this.game.cells[cell].center.clone().multiplyScalar(this.R + this.game.ground[cell] + above); }
  // the middle of a cell's edge k, on the ground; between two sea cells, a bridge's height; inside a mountain, a tunnel's
  edge(cell, k) {
    const { cells, land, tops } = this.game, { corners, nb } = cells[cell], m = (k + 1) % corners.length, both = [land[cell], land[nb[k]]];
    const on = (tops[cell][k] + tops[cell][m]) / 2, h = both.every((l) => l === 'sea') ? BRIDGE : both.every((l) => l === 'mountain') ? on - DEEP : on;
    return corners[k].clone().add(corners[m]).normalize().multiplyScalar(this.R + h);
  }
  // the point t (0 to 1) from edge a to edge b, bent toward the cell's heart, so far to the right; an end missing: the
  // heart itself. On land it lies on the ground; level: at that height (a ship)
  bend(cell, a, b, t, right = 0, level) {
    const l = this.game.land[cell], c = this.heart(cell, l === 'sea' ? BRIDGE : l === 'mountain' ? -DEEP : 0), p = a < 0 ? c : this.edge(cell, a), q = b < 0 ? c : this.edge(cell, b);
    const m = a < 0 || b < 0 ? p.clone().add(q).multiplyScalar(0.5) : c, u = 1 - t;
    const at = V().addScaledVector(p, u * u).addScaledVector(m, 2 * u * t).addScaledVector(q, t * t), high = at.length();
    const along = V().addScaledVector(p, -u).addScaledVector(m, u - t).addScaledVector(q, t);
    at.addScaledVector(along.cross(at).normalize(), right);
    return at.setLength(level !== undefined ? this.R + level : l === 'sea' || l === 'mountain' ? high : this.surface(cell, at));
  }
  // where a vehicle is, s cells along its path (each cell's heart a whole number), and its way, up and down the slopes
  along(path, s, right, level) {
    const i = Math.round(s), nb = this.game.cells[path[i]].nb, arm = (j) => (j < 0 || j >= path.length ? -1 : nb.indexOf(path[j]));
    const a = arm(i - 1), b = arm(i + 1), half = s - i + 0.5, t = a < 0 ? half * 2 - 1 : b < 0 ? half * 2 : half;
    const on = (u) => this.bend(path[i], a, b, clamp(u, 0, 1), right, level);
    return { at: on(t), along: on(t + 0.08).sub(on(t - 0.08)) };
  }

  drawTracks() {
    const { game } = this, skin = new Skin(), tint = (c) => new THREE.Color(c);
    const BED = tint(0xa08d70), STEEL = tint(0x59606b), ROAD = tint(0x5a5f69), LINE = tint(0xf2e9cf), WALL = tint(0x9d9280), LAWN = tint(0x74c04a), SHINE = tint(0xc3ccd6);
    // a band of a way through a cell, from x to y across, lifted off the ground, with walls down its sides
    const band = (color, [cell, a, b], x, y, lift, wall = 0) => {
      let before;
      for (let i = 0; i <= 8; i++) {
        const p = (d, l) => { const v = this.bend(cell, a, b, i / 8, d); return v.setLength(v.length() + l); };
        const now = [p(x, lift), p(y, lift), p(x, lift - wall), p(y, lift - wall)];
        if (before) {
          skin.quad(color, before[0], before[1], now[1], now[0]);
          if (wall) { skin.quad(WALL, before[2], before[0], now[0], now[2]); skin.quad(WALL, before[1], before[3], now[3], now[1]); }
        }
        before = now;
      }
    };
    for (const track of ['road', 'rail', 'tramway']) {
      game[track].forEach((mask, cell) => {
        if (!mask) return;
        const { nb } = game.cells[cell], arms = nb.map((_, k) => k).filter((k) => mask >> k & 1);
        // an end or a stop: straight to its heart; elsewhere, a curve from each arm to each other
        const ways = arms.length === 1 || game.stationAt.has(cell) ? arms.map((k) => [k, -1]) : arms.flatMap((a, i) => arms.slice(i + 1).map((b) => [a, b]));
        // (inside a mountain, a tunnel: only its mouths are seen, among what stands)
        for (const [a, b] of game.land[cell] === 'mountain' ? [] : ways) {
          const way = [cell, a, b];
          if (track === 'road') { band(ROAD, way, -0.1, 0.1, 0.026, 0.08); band(LINE, way, -0.005, 0.005, 0.031); continue; }
          // (a tramway on a street: its rails alone, in the road; elsewhere, on a lawn)
          const street = track === 'tramway' && game.road[cell];
          if (!street) band(track === 'rail' ? BED : LAWN, way, -0.1, 0.1, 0.022, 0.08);
          for (const x of [-LANE, LANE]) for (const r of [-0.02, 0.02]) band(street ? SHINE : STEEL, way, x + r - 0.005, x + r + 0.005, street ? 0.034 : 0.03);
        }
        // a bridge's pier under its edge
        if (game.land[cell] === 'sea') for (const k of arms) {
          const e = this.edge(cell, k), low = e.clone().setLength(this.R - 0.02), across = this.heart(cell).sub(low).cross(low).setLength(0.06);
          skin.quad(WALL, low.clone().sub(across), low.clone().add(across), e.clone().add(across), e.clone().sub(across));
        }
      });
    }
    this.tracks.geometry.dispose();
    this.tracks.geometry = skin.geometry();
    // (lit as one smooth band: laid on a slope, each of its pieces folds in two facets)
    const { position, normal } = this.tracks.geometry.attributes;
    for (let v = 0; v < position.count; v++) normal.setXYZ(v, ...P.fromBufferAttribute(position, v).normalize());
  }

  // ============================================================================
  // PART 3 — WHAT STANDS: laid again when the map changes
  // ============================================================================
  // (houses and trees stand toward a cell's corners, tracks leave by its edges: they never meet)
  // a cell with a terrace: a tower, a depot, a place to land; no track enters it
  terraced(cell) { const { game } = this; return game.buildAt.has(cell) || game.depotAt.has(cell) || !!MODE[game.stationAt.get(cell)?.mode]?.air; }
  // where what is built on a cell stands: its heart, or its terrace, level with the cell's highest corner
  floor(cell) {
    const { ground, tops } = this.game;
    return this.heart(cell, this.terraced(cell) ? Math.max(0, ...tops[cell].map((h) => h - ground[cell])) + 0.04 : 0);
  }
  // under each thing built, a slab cut from its own cell, a kerb round it: the grid is seen
  drawSlabs() {
    const { game } = this, { cells, land, tops, ground } = game, skin = new Skin(), tint = (c) => new THREE.Color(c);
    const KERB = tint(0xfff3da), WALL = tint(0x9d9280), PAVED = tint(0xc4beb4), YARD = tint(0xd9bd8b), LAWN = tint(0x8fd860);
    const slab = (cell, color) => {
      if (land[cell] === 'sea') return;
      const { center, corners } = cells[cell], high = this.terraced(cell), heart = this.floor(cell), top = heart.length();
      const at = (k, r, lift) => center.clone().lerp(corners[k % corners.length], r).normalize().multiplyScalar(this.R + lerp(ground[cell], tops[cell][k % corners.length], r) + lift);
      const on = (k, r) => (high ? at(k, r, 0).setLength(top) : at(k, r, 0.014));
      if (!high) heart.setLength(top + 0.014);
      corners.forEach((_, k) => {
        skin.tri(color, heart, on(k, 0.82), on(k + 1, 0.82));
        skin.quad(KERB, on(k, 0.82), on(k, 0.9), on(k + 1, 0.9), on(k + 1, 0.82));
        skin.quad(WALL, on(k, 0.9), at(k, 0.9, -0.05), at(k + 1, 0.9, -0.05), on(k + 1, 0.9));
      });
    };
    for (const cell of [...game.stationAt.keys(), ...game.buildAt.keys(), ...game.depotAt.keys()]) slab(cell, PAVED);
    for (const { cell, kind } of game.industries) slab(cell, ['Logging camp', 'Sawmill', 'Farm', 'Mill', 'Ore mine', 'Quarry'].includes(kind) ? YARD : PAVED);
    for (const t of game.towns) for (const [rank, kind] of Object.entries(PLACES)) if (t.cells[rank] !== undefined && this.isPlace(t, t.cells[rank])) slab(t.cells[rank], kind === 'park' ? LAWN : PAVED);
    this.slabs.geometry.dispose();
    this.slabs.geometry = skin.geometry();
  }
  // a town's cell held by one of its great places: no street goes through it
  isPlace(town, cell) { const { nb } = this.game.cells[cell]; return !!PLACES[town.cells.indexOf(cell)] && nb.filter((_, k) => (this.game.road[cell] | this.game.tramway[cell]) >> k & 1).length < 2; }

  drawStill() {
    const { game, still } = this, { cells, land, tops, ground } = game, rnd = random(3);
    for (const c of Object.values(still)) c.begin();
    cells.forEach(({ center, corners }, i) => {
      const dice = corners.map(() => [rnd(), rnd()]);   // (drawn for every cell: one built on never moves the others)
      const corner = (k, r) => center.clone().lerp(corners[k], r).normalize().multiplyScalar(this.R + lerp(ground[i], tops[i][k], r));
      const heart = this.heart(i), town = game.townAt.get(i), stop = game.stationAt.get(i);
      if (game.industryAt.has(i)) return still[game.industryAt.get(i).kind].add(stand(heart, corners[0]));
      if (stop) {
        const track = MODE[stop.mode].track, arm = track ? cells[i].nb.findIndex((_, k) => game[track][i] >> k & 1) : -1;
        // (a dock looks away from its shore)
        const shore = stop.mode === 'ship' ? cells[i].nb.findIndex((j) => land[j] !== 'sea' || game.industryAt.has(j)) : -1;
        const way = arm >= 0 ? this.edge(i, arm) : shore >= 0 ? heart.clone().multiplyScalar(2).sub(this.edge(i, shore)) : corners[0];
        return still[`${stop.mode}_stop`].add(stand(this.floor(i), way.clone().sub(heart)));
      }
      if (town) {
        still.pool.add(stand(heart.clone().setLength(heart.length() + 0.035), center.clone().sub(corners[0]), S.set(1.1, 1, 1.1)), 0x6a3f14);
        const rank = town.cells.indexOf(i), near = 1 - rank / 19, busy = Math.min(1, town.pop / 5000);
        if (this.isPlace(town, i)) return still[PLACES[rank]].add(stand(heart, corners[0].clone().sub(center)));
        corners.forEach((_, k) => {
          const [a, b] = dice[k], at = corner(k, 0.6), face = heart.clone().sub(at), own = rank ? undefined : ['spire', , 'townhall', town.pop > 700 && 'bank'][k];
          if (own) return still[own].add(stand(at, face), 0x4f8fd0);
          // (shops everywhere, the rest as the town grows)
          const pick = Math.floor(b * 16), big = [, , , town.pop > 900 && 'flats', town.pop > 900 && 'flats', town.pop > 1100 && 'cinema', town.pop > 1500 && 'hotel', town.pop > 500 && 'watertower'][pick] || (pick < 3 && 'shop');
          if (big && near > 0.3) return still[big].add(stand(at, face), WALLS[Math.floor(a * WALLS.length)]);
          const tall = near * busy * (0.4 + a) > 0.2, wide = 0.09 + b * 0.035, high = tall ? 0.14 + near * busy * 0.4 * (0.5 + a) : 0.07 + a * 0.05;
          const kind = tall ? 'tower' : k % 2 ? 'cottage' : 'house', tint = tall ? [0xffffff, 0xffd9a0, 0xa8e0ff, 0xffb8c8][k % 4] : k % 2 ? WALLS[Math.floor(a * WALLS.length)] : ROOFS[Math.floor(a * ROOFS.length)];
          still[kind].add(stand(at, face, S.set(wide, high, wide)), tint);
          for (let y = tall ? 0.17 : 0.28; y < (tall ? 0.9 : 0.5); y += tall ? 0.22 : 1) {
            still.lamp.add(stand(at.clone().setLength(at.length() + high * y), face, S.set(wide * 1.05, 0.014, wide * 1.05)), LIT);
          }
        });
        return;
      }
      if (game.buildAt.has(i)) return;   // (a tower: drawn apart, it grows)
      if (game.depotAt.has(i)) {
        const door = cells[i].nb.findIndex((j) => game.tracked(j).length);
        return still.depot.add(stand(this.floor(i), this.edge(i, Math.max(0, door)).sub(heart)));
      }
      if (game.signals.has(i)) this.arms(i, 'rail').forEach((k) => still.signal.add(stand(corner(k, 0.62), this.edge(i, k).sub(heart))));
      if (this.fields.has(i)) return;
      // a tunnel's mouths, looking out of the mountain
      if (land[i] === 'mountain') cells[i].nb.forEach((j, k) => { if ((game.rail[i] | game.road[i] | game.tramway[i]) >> k & 1 && land[j] !== 'mountain') { const e = this.edge(i, k); still.mouth.add(stand(e, this.heart(j).sub(e))); } });
      const trees = { forest: 0.85, plain: 0.07, hill: 0.12, snow: 0.2, mountain: ground[i] < 0.85 ? 0.22 : 0 }[land[i]] ?? 0;
      corners.forEach((_, k) => {
        const [a, b] = dice[k], big = 0.75 + b * 0.6;
        const at = stand(corner(k, 0.55 + b * 0.2), corners[(k + 2) % corners.length].clone().sub(center), S.set(big, big, big)), round = land[i] !== 'snow' && (i * 7 + k) % 5 < 2;
        const sight = k === i % corners.length && Math.floor(b * 997) % 9 === 0 && SIGHTS[land[i]];
        if (sight && a > 0.3) still[sight].add(stand(corner(k, 0.5), center.clone().sub(corners[k])));
        else if (a < trees) still[round ? 'leaf' : 'tree'].add(at, land[i] === 'snow' ? 0xe8f6f8 : (round ? [0x8fdc4a, 0xff9ebb, 0xffb83d, 0x6fd05a] : [0x2fae62, 0x55c257, 0x22986a, 0x3fbf7a])[(i + k) % 4]);
        else if (a > 0.7 && land[i] === 'plain') still.flower.add(at, [0xff6b8a, 0xffd23f, 0xffffff, 0xb67bff][(i * 3 + k) % 4]);
        else if (a > 0.6 && land[i] === 'plain') still.bush.add(at, [0x6fcf4a, 0x9be05a, 0xff9ebb][(i + k) % 3]);
        else if (a > (land[i] === 'mountain' ? 0.7 : 0.93) && land[i] !== 'sea') still.rock.add(at, 0xa8a09a);
      });
    });
    for (const c of Object.values(still)) c.end();
  }

  // ============================================================================
  // PART 4 — WHAT MOVES: every frame
  // ============================================================================
  arms(cell, track) { return this.game.cells[cell].nb.map((_, k) => k).filter((k) => this.game[track][cell] >> k & 1); }
  // the towers, floor on floor, each its way of rising; a crane on one still climbing
  drawTall() {
    const { game, tall } = this, FLOOR = 0.038;
    for (const c of Object.values(tall)) c.begin();
    for (const b of game.buildAt.values()) {
      const foot = this.floor(b.cell), { center, corners } = game.cells[b.cell], ahead = corners[0].clone().sub(center), top = BUILDS[b.kind].max;
      // (its turn and its width at a floor)
      const turn = (n) => (b.kind === 'Sky homes' ? n * 0.09 : 0), wide = (n) => ({ 'Office tower': n < top * 0.45 ? 1 : n < top * 0.75 ? 0.8 : 0.58, 'Garden tower': 1 - 0.09 * Math.floor(n / 5), 'Twin spires': 1, 'Sky needle': 1 + 0.5 * (1 - n / top) ** 2 })[b.kind] ?? 1;
      const at = (n) => stand(foot.clone().setLength(foot.length() + n * FLOOR), ahead.clone().applyAxisAngle(center, turn(n)), S.set(wide(n), 1, wide(n)));
      for (let n = 0; n < b.floors; n++) {
        tall[b.kind].add(at(n));
        if (n % 2 && b.kind !== 'Sky needle') {
          const w = wide(n), [x, z] = { 'Grand hotel': [0.3, 0.172], 'Sky homes': [0.15, 0.15], 'Garden tower': [0.228, 0.228], 'Twin spires': [0.146, 0.05] }[b.kind] ?? [0.256, 0.256];
          const lit = stand(foot.clone().setLength(foot.length() + (n + 0.45) * FLOOR), ahead.clone().applyAxisAngle(center, turn(n)), S.set(x * w, 0.012, z * w)).clone();
          // (two spires: a lamp in each)
          for (const side of b.kind === 'Twin spires' ? [-0.1, 0.1] : [0]) tall.lamp.add(lit.clone().multiply(new THREE.Matrix4().makeTranslation(side / x, 0, 0)), LIT);
        }
      }
      tall[`${b.kind} top`].add(at(b.floors));
      if (game.height(b) > b.floors) tall.crane.add(at(b.floors));
    }
    for (const c of Object.values(tall)) c.end();
  }
  drawVehicles(dt) {
    const { game, moving } = this;
    for (const c of Object.values(moving)) c.begin();
    const beam = (at, along, ahead) => {
      const nose = at.clone().addScaledVector(along.clone().normalize(), ahead);
      moving.head.add(stand(nose, along, S.set(0.04, 0.02, 0.012)), HEAD);
      moving.beam.add(stand(nose.setLength(nose.length() - 0.015), along, S.set(1.2, 1, 1.6), true), BEAM);
    };
    // smoke, steam and foam: a puff left behind, rising, swelling then gone
    const smoke = (at, color, size, rise, rate = 7) => {
      if (this.puffs.length < 1500 && Math.random() < dt * rate) this.puffs.push({ at: at.clone(), color, size: size * (0.7 + Math.random() * 0.6), rise, age: 0 });
    };
    for (const d of game.industries) {
      if (this.now.far < 25 && CHIMNEY[d.kind]) smoke(this.heart(d.cell, 0.36), CHIMNEY[d.kind], 0.11, 0.22, 2.5);
    }
    // each signal's lamps, one for each way out of its cell: red while a train holds it
    for (const cell of game.signals) for (const k of this.arms(cell, 'rail')) {
      const { center, corners, nb } = game.cells[cell], at = center.clone().lerp(corners[k], 0.62).normalize().multiplyScalar(this.R + lerp(game.ground[cell], game.tops[cell][k], 0.62) + 0.14);
      moving.light.add(stand(at, this.edge(cell, k).sub(this.heart(cell)), S.set(0.034, 0.024, 0.024)), game.busy.has(game.stretch(cell, nb[k], true)) ? RED : GREEN);
    }
    this.places = new Map();   // (each vehicle's point: what the camera follows)
    for (const v of game.vehicles) {
      const line = game.line(v.line), { mode, color } = line, station = game.station(line.stops[v.at]);
      this.places.set(v.id, game.cells[station.cell].center);
      if (!v.path) continue;   // (at its stop: inside it)
      const last = v.path.length - 1;
      if (MODE[mode].air) {
        const [a, b] = v.path.map((c) => game.cells[c].center), t = v.s, wide = a.angleTo(b);
        const on = (u) => a.clone().multiplyScalar(Math.sin((1 - u) * wide)).addScaledVector(b, Math.sin(u * wide)).normalize()
          .multiplyScalar(this.R + 0.05 + lerp(...v.path.map((c) => this.floor(c).length() - this.R), u) + (mode === 'plane' ? 1.6 : 1.2) * smoothstep(Math.min(u, 1 - u) * wide * this.R, 0, mode === 'plane' ? 4 : 1.5));
        const at = on(t), along = on(Math.min(1, t + 0.01)).sub(on(Math.max(0, t - 0.01)));
        moving[mode].add(stand(at, along), color); beam(at, along, mode === 'plane' ? 0.18 : 0.09);
        if (mode === 'plane') smoke(at.clone().addScaledVector(along.clone().normalize(), -0.18), 0xffffff, 0.045, 0, 22);
        else moving.rotor.add(stand(at.clone().setLength(at.length() + 0.105), along.clone().applyAxisAngle(at.clone().normalize(), this.time.value * 21)));
        this.places.set(v.id, at);
        continue;
      }
      const cargo = Object.keys(v.load), ship = mode === 'ship';
      for (let k = 0; k < MODE[mode].cars; k++) {
        const s = v.s - k * CAR;
        if (s <= 0 || s >= last) continue;   // (still, or already, inside a stop)
        const { at, along } = this.along(v.path, s, ship ? 0.09 : LANE, ship ? 0.004 : undefined);
        at.setLength(at.length() + (ship ? 0 : 0.03));
        const place = stand(at, along, undefined, true);
        if (k && mode === 'tram') moving.tram.add(place, color);
        else if (k) {
          const what = cargo[(k - 1) % cargo.length];
          if (!what || what === 'Passengers') moving.coach.add(place, color); else moving.wagon.add(place, CARGO[what].color);
        } else {
          const from = (x, y, z) => V(x, y, z).applyMatrix4(place);
          if (v.broken > 0) smoke(from(0, 0.08, 0), 0x3b3b44, 0.09, 0.3, 16);
          else if (mode === 'train') smoke(from(0, 0.11, 0.045), 0xf4f1ea, 0.06, 0.2);
          if (mode === 'ship') { smoke(from(0, 0.15, -0.08), 0xd8d6d2, 0.05, 0.15, 4); smoke(from((Math.random() - 0.5) * 0.09, -0.005, -0.12), 0xffffff, 0.05, 0, 16); } moving[mode === 'train' ? 'loco' : mode].add(place, color); beam(at.clone().setLength(at.length() + 0.03), along, mode === 'ship' ? 0.17 : 0.075); this.places.set(v.id, at); }
      }
    }
    this.puffs = this.puffs.filter((p) => (p.age += dt / 1.8) < 1);
    for (const p of this.puffs) {
      p.at.setLength(p.at.length() + p.rise * dt);
      const r = p.size * Math.sin(Math.PI * (0.18 + 0.82 * p.age));
      moving.puff.add(stand(p.at, V(0.3, 1, 0.2), S.set(r, p.rise ? r : r * 0.4, r)), p.color);
    }
    for (const c of Object.values(moving)) c.end();
  }

  // the cells pointed at: [cell, colour]
  mark(list) {
    const color = new THREE.Color(), skin = new Skin(), { cells, tops } = this.game;
    for (const [cell, c] of list) {
      const { corners } = cells[cell], top = this.floor(cell).length() + 0.035, on = (k) => corners[k].clone().lerp(cells[cell].center, 0.08).setLength(this.terraced(cell) ? top : this.R + tops[cell][k] * (this.game.land[cell] === 'sea' ? 0 : 1) + 0.035);
      corners.forEach((_, k) => skin.tri(color.set(c), this.heart(cell).setLength(top), on(k), on((k + 1) % corners.length)));
    }
    this.marks.geometry.dispose();
    this.marks.geometry = skin.geometry();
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

  // the cell under a point of the screen: the eye's ray walked down, from cell to nearer cell, till it meets the ground
  pick(x, y) {
    const ray = new THREE.Raycaster(), { cells } = this.game, p = V();
    ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    const { origin, direction } = ray.ray, mid = -origin.dot(direction), side = this.R + PEAK, deep = side * side - origin.lengthSq() + mid * mid;
    if (deep < 0) return -1;
    let c = this.picked ?? 0;
    if (c >= cells.length) c = 0;
    for (let t = Math.max(0, mid - Math.sqrt(deep)); t < mid + Math.sqrt(deep); t += 0.06) {
      p.copy(direction).multiplyScalar(t).add(origin);
      for (let best = -1; best !== c;) {
        if (best >= 0) c = best;
        best = cells[c].nb.reduce((a, b) => (cells[b].center.dot(p) > cells[a].center.dot(p) ? b : a), c);
      }
      if (p.length() <= (this.game.land[c] === 'sea' ? this.R : this.surface(c, p))) return this.picked = c;
    }
    return -1;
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
    if (this.landVersion !== this.game.landVersion) { this.landVersion = this.game.landVersion; this.ground(); this.tallVersion = -1; }
    if (this.version !== this.game.version) { this.version = this.game.version; this.drawTracks(); this.drawSlabs(); this.drawStill(); }
    if (this.tallVersion !== this.game.tallVersion) { this.tallVersion = this.game.tallVersion; this.drawTall(); }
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
    const cam = this.sun.shadow.camera, half = Math.min(this.R + 1.5, now.far * 1.3 + 2);
    Object.assign(cam, { left: -half, right: half, top: half, bottom: -half });
    cam.updateProjectionMatrix();
    this.sun.target.position.copy(at).multiplyScalar(1 - half / (this.R + 1.5));
    this.sun.target.updateMatrixWorld();
    this.sun.position.copy(way).multiplyScalar(2 * (this.R + 1)).add(this.sun.target.position);
    this.moon.position.copy(way).multiplyScalar(-10);
    this.disc.position.copy(way).multiplyScalar(180);
    if (this.rich) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }
}
