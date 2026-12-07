// Tiny Earth: a toy globe, its great cities far bigger than they are, joined by highways, driven round in a car.
//   ?at=City: the car starts there (Paris by default)
import * as THREE from 'three';
import { loadEarth } from './earth.js';
import { CITIES, SPAN, buildCities, entries, near } from './cities.js';
import { buildRoads } from './roads.js';
import { makeCar } from './car.js';
import { loadModel } from './model.js';
import { landmarks } from './landmarks.js';

const R = 600;           // the globe's radius, in the world's units (a car 2.2 long)

// ── renderer, scene, camera, light ───────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e1a);
const camera = new THREE.PerspectiveCamera(45, 1, 0.3, R * 6);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x30384a, 1.1));
// a sun over the camera's shoulder, so that the side seen is always lit
const sun = new THREE.DirectionalLight(0xfff0dc, 2.2);
sun.position.set(-3, 5, 2);
camera.add(sun);
scene.add(sun.target);

// ── the world ────────────────────────────────────────────────
const earth = await loadEarth(Object.values(CITIES).map(([[lon, lat]]) => [lon, lat, SPAN]));
scene.add(earth.mesh(R));
const roads = buildRoads(earth, R);
scene.add(roads.group);
const models = new Map(landmarks().map((m) => [m.name, m]));
models.set('veh_car1', await loadModel('veh_car1', 'assets/mmmm/veh_car1.vox'));
scene.add(buildCities(earth, models, R, roads.ways));
const car = makeCar(earth, roads, R, models.get('veh_car1'));
scene.add(car.group);
// the car coming into the link's city by its first way in, facing its square
const asked = new URLSearchParams(location.search).get('at'), city = CITIES[asked] ? asked : 'Paris';
const middle = roads.start(city), from = near(middle, entries(roads.ways, city)[0], 12, R);
car.put(from, middle.clone().sub(from));

// ── the keys, the frame ──────────────────────────────────────
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const held = {};
addEventListener('keydown', (e) => { if (KEYS[e.code]) { held[KEYS[e.code]] = true; e.preventDefault(); } });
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
chase(1);
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  car.update(dt, held);
  chase(1 - Math.exp(-dt * 5));
  renderer.render(scene, camera);
});
window.tinyEarth = { THREE, scene, camera, earth, roads, car, models, R, held };
