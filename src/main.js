// Hex world: a globe of hex tiles where roads are laid like a race track's, by dragging from tile to tile.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { hexSphere } from './hexsphere.js';
import { buildTiles } from './tiles.js';
import { fromLonLat, loadLand } from './earth.js';
import { landmarks, placeCities } from './landmarks.js';
import { makeRoads } from './roads.js';
import { makeCar } from './car.js';
import { CATALOGUE, loadCatalogue, makeProps } from './props.js';
import { thumbnail } from './model.js';
import { button, tabs } from './ui.js';

const R = 100;           // the globe's radius
const F = 23;            // the icosahedron's faces cut into F × F: 10 F² + 2 tiles

// ── renderer, scene, camera ──────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e1a);
const camera = new THREE.PerspectiveCamera(40, 1, 1, R * 10);
camera.position.set(0, R * 0.9, R * 2.6);
// ?at=lon,lat: Drive from the free land tile nearest that place, facing it
const at = new URLSearchParams(location.search).get('at'), spot = at && fromLonLat(...at.split(',').map(Number));
scene.add(camera);
// the left button lays roads: the right one turns the globe, the wheel zooms
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: R * 1.25, maxDistance: R * 4 });
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };

// light: a sun over the camera's shoulder, so that the side seen is always lit
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x30384a, 1.1));
const sun = new THREE.DirectionalLight(0xfff0dc, 2.2);
sun.position.set(-R, R * 1.5, R * 0.5);
camera.add(sun);
scene.add(sun.target);

// ── the world ────────────────────────────────────────────────
const cells = hexSphere(F);
scene.add(buildTiles(cells, R, await loadLand()));
const roads = makeRoads(cells, R);
scene.add(roads.mesh);
roads.load();
const models = await loadCatalogue();
for (const m of landmarks()) models.set(m.name, m);
const props = makeProps(cells, R, models);
scene.add(props.group);
props.load();
placeCities(cells, props);
const car = makeCar(cells, roads, R, models.get('veh_car1'));
scene.add(car.group);
// the car set near the place of the link (?at), else on the first road, else on the free land tile nearest the camera's view
function placeCar() {
  const s = !spot && roads.start();
  if (s) return car.place(s.cell, s.at, s.way);
  const to = spot || camera.position, from = cells.filter((c) => props.allowed(c) && !props.has(c.id)).reduce((a, b) => (b.center.dot(to) > a.center.dot(to) ? b : a));
  car.place(from, from.center, spot ? spot.clone().sub(from.center) : cells[from.nb[0]].center);
}
placeCar();

// the tile under the pointer: where the ray meets the globe, then the tile whose middle is nearest
const raycaster = new THREE.Raycaster(), globe = new THREE.Sphere(new THREE.Vector3(), R), hit = new THREE.Vector3();
function cellAt(e) {
  const r = renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, camera);
  if (!raycaster.ray.intersectSphere(globe, hit)) return null;
  hit.normalize();
  let best = null, dot = -2;
  for (const c of cells) { const d = c.center.dot(hit); if (d > dot) { dot = d; best = c; } }
  return best;
}
// the hovered tile's outline
const outline = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff }));
scene.add(outline);
function showOutline(cell) {
  outline.visible = !!cell;
  if (!cell) return;
  const r = R + Math.max(cell.height, 0) + 0.3;
  outline.geometry.setFromPoints(cell.corners.map((v) => v.clone().multiplyScalar(r)));
  outline.material.color.set(cell.pent ? 0xff6a5a : 0xffffff);
}

// ── the modes: Draw lays a road from tile to tile, Erase takes roads and objects off, Place sets objects, Drive takes
// the wheel ──
let mode = 'draw', last = null, down = false, hovered = null;
const bar = document.getElementById('bar'), hint = document.getElementById('hint'), palette = document.getElementById('palette');
const HINTS = {
  draw: 'Drag on the globe to lay a road · right-drag to turn the globe · wheel to zoom',
  erase: 'Drag over a road to take it off · click a tile to clear it · right-drag to turn the globe',
  place: 'Click a tile to set the object · R to turn it · right-drag to turn the globe',
  drive: 'Arrows or WASD to drive · fast on the road, slow off it',
};
function setMode(v) {
  if (v === 'drive') placeCar();
  else if (mode === 'drive') { camera.up.set(0, 1, 0); camera.position.setLength(R * 2.2); }
  mode = v;
  controls.enabled = mode !== 'drive';
  outline.visible = false;
  props.showGhost(null);
  palette.hidden = mode !== 'place';
  hint.textContent = HINTS[mode];
}
const modes = tabs(bar, [
  { value: 'draw', label: 'Draw', title: 'Drag from tile to tile to lay a road' },
  { value: 'erase', label: 'Erase', title: 'Drag over roads to take them off; a click clears a tile, its object too' },
  { value: 'place', label: 'Place', title: 'Set objects on tiles, one a tile' },
  { value: 'drive', label: 'Drive', title: 'Drive the car, from the first road' },
], mode, setMode);
button(bar, 'Clear', 'Every road and object taken off', () => { roads.clear(); props.clear(); });
hint.textContent = HINTS[mode];

// the palette: the catalogue's groups, then the chosen group's objects, each its picture
let chosen = CATALOGUE.Trees[0], turn = 0;
const groups = Object.keys(CATALOGUE), rows = {};
tabs(palette, groups.map((g) => ({ value: g, label: g, title: CATALOGUE[g].length + ' objects' })), groups[0],
  (g) => { for (const k of groups) rows[k].el.hidden = k !== g; });
for (const g of groups) {
  rows[g] = tabs(palette, CATALOGUE[g].map((n) => ({ value: n, label: thumbnail(models.get(n)), title: n.replace(/^[a-z]+_/, '') })), chosen,
    (n) => { chosen = n; for (const k of groups) rows[k].set(n); });
  rows[g].el.hidden = g !== groups[0];
}

// the keys held, for the car
const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const held = {};
addEventListener('keydown', (e) => {
  if (KEYS[e.code]) { held[KEYS[e.code]] = true; e.preventDefault(); }
  if (e.code === 'KeyR' && mode === 'place') { turn = (turn + 1) % 6; props.showGhost(hovered, chosen, turn); }
});
addEventListener('keyup', (e) => { if (KEYS[e.code]) held[KEYS[e.code]] = false; });

const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || mode === 'drive') return;
  down = true; last = cellAt(e);
  if (last && mode === 'erase') { roads.clearCell(last.id); props.remove(last.id); }
  if (last && mode === 'place') props.place(last, chosen, turn);
});
canvas.addEventListener('pointermove', (e) => {
  if (mode === 'drive') return;
  const cell = (hovered = cellAt(e));
  showOutline(cell);
  if (mode === 'place') return props.showGhost(cell, chosen, turn);
  if (!down || !cell || !last) return;
  // a fast drag skips tiles: walked through, each step to the neighbour nearest the pointer's tile
  while (last !== cell) {
    const next = cells[last.nb.reduce((a, b) => (cells[b].center.dot(cell.center) > cells[a].center.dot(cell.center) ? b : a))];
    roads.stroke(last.id, next.id, mode === 'draw');
    if (mode === 'erase') props.remove(next.id);
    last = next;
  }
});
window.addEventListener('pointerup', () => { down = false; last = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ── the frame ────────────────────────────────────────────────
function layout() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
layout();
addEventListener('resize', layout);
// the chase camera: behind the car and over it, looking a little ahead
const BEHIND = 9, OVER = 6, AHEAD = 3;
function chase(dt) {
  const k = 1 - Math.exp(-dt * 5), at = car.p.clone().multiplyScalar(R);
  camera.position.lerp(at.clone().addScaledVector(car.p, OVER).addScaledVector(car.h, -BEHIND), k);
  camera.up.lerp(car.p, k).normalize();
  camera.lookAt(at.addScaledVector(car.h, AHEAD));
}
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (mode === 'drive') { car.update(dt, held); chase(dt); }
  else {
    controls.rotateSpeed = 0.25 + 0.75 * Math.min(1, (camera.position.length() - R) / (R * 2));
    controls.update();
  }
  renderer.render(scene, camera);
});
if (spot) { modes.set('drive'); setMode('drive'); }
window.hexWorld = { THREE, scene, camera, cells, roads, props, models, car, R, setMode, held };
