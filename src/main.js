// Tiny Earth: a toy globe, its great cities far bigger than they are, joined by highways, driven round in a car.
//   ?at=City: Drive there at once (else the globe)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadEarth } from './earth.js';
import { CITIES, SPAN, buildCities, entries, near } from './cities.js';
import { buildRoads } from './roads.js';
import { makeCar } from './car.js';
import { loadModel } from './model.js';
import { landmarks } from './landmarks.js';
import { googlePiece } from './google.js';

const R = 600;           // the globe's radius, in the world's units (a car 2.2 long)

// ── renderer, scene, camera, light ───────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e1a);
const camera = new THREE.PerspectiveCamera(45, 1, 0.3, R * 6);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xd8e8ff, 0x50604a, 1.3));
// the sun: in Drive, high in the car's south-west, its shadows round the car; over the globe, over the camera's shoulder
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 400 });
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
// the sky: in Drive, deep blue overhead to a pale haze at the horizon, the distance fading into it; over the globe, space
const HAZE = 0xd3e4f1, SPACE = new THREE.Color(0x0b0e1a);
const skyMap = (() => {
  const cv = document.createElement('canvas'); cv.width = 2; cv.height = 256;
  const g = cv.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3f78c4'); grad.addColorStop(0.55, '#8fb8e3'); grad.addColorStop(1, '#' + HAZE.toString(16));
  g.fillStyle = grad; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const fog = new THREE.Fog(HAZE, 90, 520);

// ── the world ────────────────────────────────────────────────
const earth = await loadEarth(Object.values(CITIES).map(([[lon, lat]]) => [lon, lat, SPAN]));
scene.add(earth.mesh(R));
const roads = buildRoads(earth, R);
scene.add(roads.group);
const models = new Map(landmarks().map((m) => [m.name, m]));
models.set('veh_car1', await loadModel('veh_car1', 'assets/mmmm/veh_car1.vox'));
const cities = buildCities(earth, models, R, roads.ways);
scene.add(cities);
const car = makeCar(earth, roads, R, models.get('veh_car1'));
scene.add(car.group);
// a city's real piece from Google, opened the first time it is driven into, in the place of our blocks there
const pieces = new Map();
function open(name) {
  if (pieces.has(name)) return;
  pieces.set(name, null);
  googlePiece(name, CITIES[name][0], earth, R).then((g) => {
    if (!g) return;
    pieces.set(name, g);
    scene.add(g.group);
    cities.getObjectByName(name).visible = false;
  });
}
// ── the two views ────────────────────────────────────────────
// the globe: turned with the mouse, each city's name on it; a click on one drives there. Drive: the car, a chase camera;
// Escape or M back to the globe
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: R * 1.08, maxDistance: R * 4, rotateSpeed: 0.4 });
const labels = Object.keys(CITIES).map((name) => {
  const b = document.createElement('button');
  b.className = 'city'; b.textContent = name; b.title = 'Drive into ' + name;
  b.onclick = () => drive(name);
  document.getElementById('labels').appendChild(b);
  return { b, at: roads.start(name) };
});
const hint = document.getElementById('hint'), google = document.getElementById('google');
let view = 'globe';
function setView(v) {
  view = v;
  controls.enabled = v === 'globe';
  document.getElementById('labels').hidden = v !== 'globe';
  hint.textContent = v === 'globe' ? 'Drag to turn the globe · wheel to zoom · click a city to drive there'
    : 'Arrows or WASD to drive · fast on the highways, slow off them · Escape for the globe';
  camera.near = v === 'globe' ? 5 : 0.3; camera.updateProjectionMatrix();
  scene.background = v === 'globe' ? SPACE : skyMap;
  scene.fog = v === 'globe' ? null : fog;
  sun.castShadow = v === 'drive';
}
// the car coming into a city by its first way in, facing its square
function drive(name) {
  const middle = roads.start(name), from = near(middle, entries(roads.ways, name)[0], 12, R);
  car.put(from, middle.clone().sub(from));
  open(name);
  setView('drive');
  chase(1);
}
function globe() {
  camera.up.set(0, 1, 0);
  camera.position.copy(car.p).multiplyScalar(R * 2.4);
  setView('globe');
}

// ── the keys, the frame ──────────────────────────────────────
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const held = {};
addEventListener('keydown', (e) => {
  if (KEYS[e.code]) { held[KEYS[e.code]] = true; e.preventDefault(); }
  if ((e.code === 'Escape' || e.code === 'KeyM') && view === 'drive') globe();
});
addEventListener('keyup', (e) => { if (KEYS[e.code]) held[KEYS[e.code]] = false; });
function layout() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
layout();
addEventListener('resize', layout);
// the chase camera: behind the car and over it, looking a little ahead
const BEHIND = 11, OVER = 6, AHEAD = 4;
function chase(k) {
  const at = car.p.clone().multiplyScalar(R + 1);
  camera.position.lerp(at.clone().addScaledVector(car.p, OVER).addScaledVector(car.h, -BEHIND), k);
  camera.up.lerp(car.p, k).normalize();
  camera.lookAt(at.addScaledVector(car.h, AHEAD));
}
function light() {
  if (view === 'globe') { sun.position.copy(camera.position).applyAxisAngle(camera.up, 0.5).multiplyScalar(1.2); sun.target.position.set(0, 0, 0); return; }
  const at = car.p.clone().multiplyScalar(R), east = new THREE.Vector3(0, 1, 0).cross(car.p).normalize(), north = car.p.clone().cross(east);
  sun.target.position.copy(at);
  sun.position.copy(at).addScaledVector(car.p, 160).addScaledVector(east, -70).addScaledVector(north, -90);
}
// each city's name where the city is, on the globe's side toward the camera
const v = new THREE.Vector3();
function placeLabels() {
  const eye = camera.position.clone().normalize();
  for (const { b, at } of labels) {
    v.copy(at).multiplyScalar(R + 2).project(camera);
    b.hidden = at.dot(eye) < 0.25;
    b.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight - 6}px)`;
  }
}
// (?at=City: Drive there at once)
const asked = new URLSearchParams(location.search).get('at');
if (CITIES[asked]) drive(asked); else { car.put(roads.start('Paris'), new THREE.Vector3(1, 0, 0)); globe(); camera.position.copy(roads.start('Paris')).multiplyScalar(R * 2.4); }
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (view === 'drive') { car.update(dt, held); chase(1 - Math.exp(-dt * 5)); }
  else { controls.update(); placeLabels(); }
  light();
  for (const g of pieces.values()) g?.update(camera, renderer);
  if (renderer.info.render.frame % 60 === 0) google.textContent = [...pieces.values()].filter(Boolean).map((g) => ' · 3D: ' + g.credit()).join('');
  renderer.render(scene, camera);
});
window.tinyEarth = { THREE, scene, camera, earth, roads, car, models, pieces, R, held, drive, globe };
