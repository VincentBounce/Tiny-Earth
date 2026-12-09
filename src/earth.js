// The Earth: its land drawn from Natural Earth's outlines (1:110m, public domain: assets/earth) into a map of longitude
// and latitude, blurred: the coasts' slope. Over it low hills; under the sea its floor; round each city a flat plain. The
// ground and the sea: low-poly globes, each face one colour (sand by the sea, woods, rock and snow up high or far north;
// the sea turquoise in the shallows, deep blue far out), and a glow of air round it all.
import * as THREE from 'three';
import { PALETTE } from './style.js';
import { R, lonLat, fbm, rand } from './world.js';
import LAND from '../assets/earth/ne_110m_land.json' with { type: 'json' };

const W = 2048, H = 1024;      // the map, in pixels
const BLUR = 6;                // the coasts' slope, in the map's pixels
const DETAIL = 128;            // the globes' faces: an icosahedron's, each cut so (a face about 36 units)
export const PLAIN = 1;        // a city's plain, over the sea
const MARGIN = 70;             // from a plain's edge to the hills, in world units
const GRID = 60;               // the cells the ground's faces are found by, in world units
const toMap = ([lon, lat]) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];

// plains: [{ at: [lon, lat], up (unit), r (its flat radius, world units) }], the cities'. Returns { height(v) over R (its
// shape), surface(v) (the ground as drawn, its faces flat), land(v), meshes() }
export function makeEarth(plains) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff';
  for (const { geometry: { coordinates: rings } } of LAND.features) {
    g.beginPath();
    for (const ring of rings) ring.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...toMap(p)));
    g.fill('evenodd');
  }
  // (each plain land, and land round it)
  for (const { at: [lon, lat], r } of plains) {
    const [x, y] = toMap([lon, lat]), d = ((r + MARGIN) / R) * (180 / Math.PI);
    g.beginPath(); g.ellipse(x, y, (d / 360) * W / Math.cos((lat * Math.PI) / 180), (d / 180) * H, 0, 0, 2 * Math.PI); g.fill();
  }
  const b = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  b.canvas.width = W; b.canvas.height = H;
  b.fillStyle = '#000'; b.fillRect(0, 0, W, H); b.filter = `blur(${BLUR}px)`; b.drawImage(cv, 0, 0);
  const soft = b.getImageData(0, 0, W, H).data;
  // the map's value at a point, between its pixels
  const coast = (v) => {
    const [x, y] = toMap(lonLat(v)), x0 = Math.floor(x - 0.5), y0 = THREE.MathUtils.clamp(Math.floor(y - 0.5), 0, H - 2), fx = x - 0.5 - x0, fy = y - 0.5 - y0;
    const at = (i, j) => soft[(((i % W) + W) % W + j * W) * 4] / 255, L = THREE.MathUtils.lerp;
    return L(L(at(x0, y0), at(x0 + 1, y0), fx), L(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
  };
  // the ground: the sea floor up to the coast, then low hills further in; flat on a plain, and gently to it
  const S = THREE.MathUtils.smoothstep;
  function height(v) {
    const c = coast(v), hills = S(c, 0.55, 0.95) * (fbm(v, 26) ** 3 * 16 + fbm(v, 70) * 1.2);
    let h = -5 + 5.5 * S(c, 0.12, 0.55) + hills;
    for (const p of plains) {
      const d = v.angleTo(p.up) * R;
      if (d < p.r + MARGIN) h = THREE.MathUtils.lerp(PLAIN, h, S(d, p.r, p.r + MARGIN));
    }
    return h;
  }
  // the ground as drawn: its faces (flat), each vertex at its height; found by cells of the globe
  const ground = new THREE.IcosahedronGeometry(1, DETAIL), pos = ground.attributes.position, n = pos.count, hs = new Float32Array(n);
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).normalize(); hs[i] = height(v); v.multiplyScalar(R + hs[i]); pos.setXYZ(i, v.x, v.y, v.z); }
  const cells = new Map(), cellOf = (x, y, z) => `${Math.floor((x * R) / GRID)},${Math.floor((y * R) / GRID)},${Math.floor((z * R) / GRID)}`;
  for (let i = 0; i < n; i += 3) {
    v.fromBufferAttribute(pos, i).add(w.fromBufferAttribute(pos, i + 1)).add(w.fromBufferAttribute(pos, i + 2)).normalize();
    const k = cellOf(v.x, v.y, v.z);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(i);
  }
  const fa = new THREE.Vector3(), fb = new THREE.Vector3(), fc = new THREE.Vector3(), ray = new THREE.Ray();
  // the drawn ground's height over R under a point (unit sphere): where the ray from the middle meets its face
  function surface(p) {
    ray.set(new THREE.Vector3(), p);
    const [x, y, z] = [p.x, p.y, p.z].map((t) => Math.floor((t * R) / GRID));
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++)
      for (const f of cells.get(`${x + i},${y + j},${z + k}`) ?? []) {
        fa.fromBufferAttribute(pos, f); fb.fromBufferAttribute(pos, f + 1); fc.fromBufferAttribute(pos, f + 2);
        const hit = ray.intersectTriangle(fa, fb, fc, false, w);
        if (hit) return hit.length() - R;
      }
    return height(p);
  }
  return {
    height, surface,
    land: (p) => surface(p) > 0,
    // the ground's globe, the sea's, the air's glow, the night's lights
    meshes() {
      const sea = new THREE.IcosahedronGeometry(R, DETAIL);
      const col = new Float32Array(n * 3), seaCol = new Float32Array(n * 3), c = new THREE.Color();
      const C = Object.fromEntries(Object.entries(PALETTE).map(([k, x]) => [k, new THREE.Color(x)]));
      for (let i = 0; i < n; i += 3) {
        v.fromBufferAttribute(pos, i).add(w.fromBufferAttribute(pos, i + 1)).add(w.fromBufferAttribute(pos, i + 2)).normalize();
        const h = (hs[i] + hs[i + 1] + hs[i + 2]) / 3, lat = Math.abs(lonLat(v)[1]), k = fbm(v, 18);
        // the ground's face: meadows and grass, woods in patches, dry toward the tropics, sand by the sea, rock and snow
        c.copy(k > 0.52 ? C.forest : k > 0.44 ? C.grass : C.meadow);
        if (Math.abs(lat - 24) < 9 && fbm(v, 6) > 0.42) c.copy(C.dry);
        if (h < 0.55) c.copy(C.sand);
        if (h > 7) c.copy(C.rock);
        if (h > 10 || lat > 64 + k * 6) c.copy(C.snow);
        // (each face a shade of its own: the facets show)
        c.multiplyScalar(0.93 + ((i * 2654435761) % 1000) / 1000 * 0.14);
        for (let j = 0; j < 3; j++) c.toArray(col, (i + j) * 3);
        // the sea's face: shallow by the coast, deep far out
        c.copy(C.deep).lerp(C.shallow, S(h, -4.2, -0.5));
        for (let j = 0; j < 3; j++) c.toArray(seaCol, (i + j) * 3);
      }
      ground.setAttribute('color', new THREE.BufferAttribute(col, 3)); ground.computeVertexNormals();
      sea.setAttribute('color', new THREE.BufferAttribute(seaCol, 3)); sea.computeVertexNormals();
      const land = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
      const water = new THREE.Mesh(sea, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6, metalness: 0.05 }));
      land.receiveShadow = water.receiveShadow = true;
      return { land, water, air: air(), night: night(height, coast, plains) };
    },
  };
}

// the night's lights: towns on the land, thicker by the coasts and round the cities, few in the deserts and the far north;
// seen on the night side only (its uniform sun: the sun's direction, set by the caller), fading in at dusk
const TOWNS = 30000;
function night(height, coast, plains) {
  const r = rand(9), pos = [], size = [], v = new THREE.Vector3(), S = THREE.MathUtils.smoothstep;
  for (let i = 0; pos.length < TOWNS * 3 && i < 40 * TOWNS; i++) {
    v.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
    if (v.lengthSq() > 1 || v.lengthSq() < 0.01) continue;
    v.normalize();
    const h = height(v);
    if (h < 0.2) continue;
    const lat = Math.abs(lonLat(v)[1]), near = Math.max(0, ...plains.map((p) => 1 - (v.angleTo(p.up) * R) / 350));
    let k = (0.25 + 0.75 * (1 - S(coast(v), 0.6, 0.95))) * (fbm(v, 30) > 0.5 ? 0.8 : 0.2) + near * 0.8;
    if (Math.abs(lat - 24) < 9 && fbm(v, 6) > 0.42) k *= 0.1;
    if (lat > 62) k *= 0.15;
    if (r() > k) continue;
    v.multiplyScalar(R + h + 0.6); pos.push(v.x, v.y, v.z); size.push(1 + r() * r() * 2.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
  return new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { sun: { value: new THREE.Vector3(1, 0, 0) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform vec3 sun; attribute float size; varying float a; void main() { a = smoothstep(0.05, -0.12, dot(normalize(position), sun)); gl_PointSize = size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float a; void main() { gl_FragColor = vec4(vec3(1.0, 0.78, 0.45) * 1.5 * a, a); }',
  }));
}

// the air: a glow round the globe's rim, seen from space
function air() {
  return new THREE.Mesh(new THREE.SphereGeometry(R * 1.02, 96, 48), new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(0xc88cff) } },
    vertexShader: 'varying vec3 n; varying vec3 e; void main() { n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 color; varying vec3 n; varying vec3 e; void main() { float k = pow(1.0 - abs(dot(n, e)), 5.0); gl_FragColor = vec4(color, k * 0.8); }',
    side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
}
