// Tiny Earth: a toy Earth at dusk, low-poly, its great cities far bigger than they are, joined by highways, driven round
// in a car. Two modes: Earth (the whole globe, turned with the mouse; a click on a city drives there) and Drive.
//   ?at=City: Drive there at once (else Earth); &tour: the camera round its monument instead of behind the car
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { R, spot, fromLonLat } from './world.js';
import { PALETTE } from './style.js';
import { makeEarth } from './earth.js';
import { CITIES, makeCity, half } from './cities.js';
import { buildRoads } from './roads.js';
import { makeCar } from './car.js';
import { makeSky, makeClouds } from './sky.js';
import { makeTrees } from './nature.js';
import { makeTraffic } from './traffic.js';

// ── renderer, scene, camera, light, the bloom ────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));   // (sharp enough under the bloom, and smooth on a Retina screen)
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.2, R * 30);
scene.add(camera);
// the dusk's light: violet from the sky, the low sun warm, its shadows long
const ambient = new THREE.HemisphereLight(0xa58cff, 0x2e2546, 1);
scene.add(ambient);
const sun = new THREE.DirectionalLight(PALETTE.sun, 2.2);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 600 });
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const composer = new EffectComposer(renderer);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 1.05);
composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

// ── the world ────────────────────────────────────────────────
const plains = Object.entries(CITIES).map(([, [at, n]]) => ({ at, up: fromLonLat(...at), r: half(n) * Math.SQRT2 + 4 }));
const earth = makeEarth(plains);
const { land, water, air, night } = earth.meshes();
scene.add(land, water, air, night);
// the sun over the Earth: still as the viewer sees it, from the left (the day on the screen's left, the night on its
// right): turning the Earth brings its lands from the day into the night
const SUN = new THREE.Vector3(-0.92, 0.25, 0.3).normalize(), sunDir = new THREE.Vector3();
const cities = Object.keys(CITIES).map(makeCity);
for (const c of cities) scene.add(c.group);
const roads = buildRoads(earth, cities);
scene.add(roads.group);
const sky = makeSky();
scene.add(sky.dome, sky.stars, sky.space, sky.moon);
scene.add(makeClouds(cities.map((c) => c.up), earth), makeTrees(earth, roads, cities));
const car = makeCar(earth, roads, cities), traffic = makeTraffic(roads);
scene.add(car.group, traffic.group);
const haze = new THREE.Fog(PALETTE.haze, 160, 1500);
// seen from space: each city a glow of its lights, the highways threads of light between them
const glowMap = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,214,150,1)'); grad.addColorStop(0.35, 'rgba(255,170,110,0.45)'); grad.addColorStop(1, 'rgba(255,140,100,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
})();
const fromSpace = new THREE.Group(), glows = [];
for (const c of cities) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: new THREE.Color(1.6, 1.4, 1.2), blending: THREE.AdditiveBlending, depthWrite: false }));
  s.position.copy(c.up).multiplyScalar(R + 20); s.scale.setScalar(c.half * 7);
  fromSpace.add(s); glows.push(s);
}
for (const { pts, hs } of roads.lanes) fromSpace.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p, i) => p.clone().multiplyScalar(R + hs[i] + 2))),
  new THREE.LineBasicMaterial({ color: new THREE.Color(2.2, 1.5, 0.9) })));
scene.add(fromSpace);

// ── the two modes ────────────────────────────────────────────
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: R * 1.06, maxDistance: R * 4, rotateSpeed: 0.35, zoomSpeed: 0.8, autoRotate: true, autoRotateSpeed: 0.25 });
// (turning slowly by itself until the mouse takes it)
controls.addEventListener('start', () => { controls.autoRotate = false; });
const labels = cities.map((c) => {
  const b = document.createElement('button');
  b.className = 'chip'; b.textContent = c.name; b.title = 'Drive in ' + c.name;
  b.onclick = () => drive(c);
  document.getElementById('labels').appendChild(b);
  return { b, c };
});
const hint = document.getElementById('hint'), toEarth = document.getElementById('toEarth'), toward = document.getElementById('toward');
toEarth.onclick = () => toGlobe();
let mode = 'earth';
function setMode(m) {
  mode = m;
  controls.enabled = m === 'earth';
  document.getElementById('labels').hidden = m !== 'earth';
  toEarth.hidden = toward.hidden = m === 'earth';
  hint.textContent = m === 'earth' ? 'Drag to turn the Earth · wheel to zoom · click a city to drive there'
    : 'Arrows or WASD to drive · Escape for the Earth';
  camera.near = m === 'earth' ? 10 : 0.2; camera.updateProjectionMatrix();
  scene.background = new THREE.Color(PALETTE.space);
  scene.fog = m === 'earth' ? null : haze;
  sky.dome.visible = sky.stars.visible = sky.moon.visible = m === 'drive';
  sky.space.visible = air.visible = fromSpace.visible = night.visible = m === 'earth';
  sun.castShadow = m === 'drive';
  // (over the Earth, its night side dark but for its lights)
  ambient.intensity = m === 'earth' ? 0.06 : 1;
  sun.intensity = m === 'earth' ? 4.2 : 2.2;
}
// the car coming into a city on its first road, just off its edge, facing into its street
function drive(c) {
  const e = roads.ends(c)[0];
  const at = c.frame.dir(e.x + e.nx * 10, e.z + e.nz * 10);
  car.put(at, c.frame.dir(e.x, e.z).sub(at));
  setMode('drive');
  chase(1);
}
function toGlobe() {
  touring = false;
  camera.up.set(0, 1, 0);
  camera.position.copy(car.p).multiplyScalar(R * 2.3);
  camera.lookAt(0, 0, 0);
  setMode('earth');
}

// ── the keys, the frame ──────────────────────────────────────
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const held = {};
addEventListener('keydown', (e) => {
  if (KEYS[e.code]) { held[KEYS[e.code]] = true; e.preventDefault(); }
  if ((e.code === 'Escape' || e.code === 'KeyM') && mode === 'drive') toGlobe();
});
addEventListener('keyup', (e) => { if (KEYS[e.code]) held[KEYS[e.code]] = false; });
function layout() {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
layout();
addEventListener('resize', layout);
// the chase camera: behind the car and over it, looking a little ahead; further back as it goes faster, nearer where
// a building stands behind
function chase(k) {
  const at = car.p.clone().multiplyScalar(R + 1), city = cities.find((c) => c.inside(car.p));
  let back = 7 + Math.abs(car.speed()) * 0.08;
  if (city) for (let d = 1; d <= back; d += 0.5) if (city.blocked(car.p.clone().addScaledVector(car.h, -d / R).normalize())) { back = Math.max(2.5, d - 1); break; }
  camera.position.lerp(at.clone().addScaledVector(car.p, 3 + back * 0.25).addScaledVector(car.h, -back), k);
  camera.up.lerp(car.p, k).normalize();
  camera.lookAt(at.addScaledVector(car.h, 6));
}
// the sun: in Drive low in the car's west, its shadows round the car; over the Earth, SUN in the camera's frame, a
// city's glow and the towns' lights only by night
function light() {
  if (mode === 'earth') {
    sunDir.copy(SUN).transformDirection(camera.matrixWorld);
    sun.position.copy(sunDir).multiplyScalar(R * 3); sun.target.position.set(0, 0, 0);
    night.material.uniforms.sun.value.copy(sunDir);
    for (const s of glows) s.material.opacity = THREE.MathUtils.smoothstep(-s.position.clone().normalize().dot(sunDir), -0.15, 0.2);
    return;
  }
  const s = spot(car.p);
  sunDir.copy(car.p).multiplyScalar(0.32).addScaledVector(s.east, -0.85).addScaledVector(s.south, 0.4).normalize();
  sun.target.position.copy(car.p).multiplyScalar(R);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 300);
  sky.update(camera, car.p, sunDir);
}
// in Drive, the nearest city: its name, in it or how far (the Earth's 6,371 km over R: about 2 km a unit), the way to it
function guide() {
  const c = cities.reduce((a, b) => (b.up.angleTo(car.p) < a.up.angleTo(car.p) ? b : a)), d = c.up.angleTo(car.p) * R;
  document.getElementById('where').textContent = c.inside(car.p) ? c.name : `${c.name} · ${Math.max(1, Math.round((d - c.half) * 2))} km`;
  const way = c.up.clone().addScaledVector(car.p, -c.up.dot(car.p)), a = Math.atan2(way.dot(car.p.clone().cross(car.h)), way.dot(car.h));
  document.getElementById('arrow').style.transform = `rotate(${-a}rad)`;
  document.getElementById('arrow').hidden = c.inside(car.p);
}
// each city's name where it is, on the Earth's side toward the camera
const v = new THREE.Vector3();
function placeLabels() {
  const eye = camera.position.clone().normalize();
  for (const { b, c } of labels) {
    v.copy(c.up).multiplyScalar(R + 30).project(camera);
    b.hidden = c.up.dot(eye) < 0.3;
    b.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight - 8}px)`;
  }
}
// (?at=City: Drive there at once; &tour: round its monument)
const query = new URLSearchParams(location.search), asked = cities.find((c) => c.name === query.get('at'));
let touring = !!asked && query.has('tour');
function tour(c, t) {
  const a = t * 0.15, k = c.tall ? 2.4 : 1, at = c.up.clone().multiplyScalar(R + 8 * k);
  camera.position.copy(c.frame.dir(Math.cos(a) * 34 * k, Math.sin(a) * 34 * k)).multiplyScalar(R + 20 * k);
  camera.up.copy(c.up); camera.lookAt(at);
}
car.put(cities[0].up, cities[0].frame.east);
if (asked) drive(asked); else { toGlobe(); camera.position.copy(cities[0].up).applyAxisAngle(new THREE.Vector3(1, 0, 0), 0.25).multiplyScalar(R * 2.3); camera.lookAt(0, 0, 0); }
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (mode === 'drive' && touring) { tour(asked, clock.elapsedTime); guide(); }
  else if (mode === 'drive') { car.update(dt, held); chase(1 - Math.exp(-dt * 5)); guide(); }
  else { controls.update(); placeLabels(); }
  traffic.update(dt);
  light();
  composer.render();
});
window.tinyEarth = { THREE, scene, camera, earth, roads, cities, car, R, held, drive, toGlobe, renderer };
