// Hex world: a globe of hex tiles where roads are laid like a race track's, by dragging from tile to tile.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { hexSphere } from './hexsphere.js';
import { buildTiles } from './tiles.js';
import { makeRoads } from './roads.js';
import { button, tabs } from './ui.js';

const R = 100;           // the globe's radius
const F = 16;            // the icosahedron's faces cut into F × F: 10 F² + 2 tiles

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
scene.add(buildTiles(cells, R));
const roads = makeRoads(cells, R);
scene.add(roads.mesh);
roads.load();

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

// ── the editor: Draw lays a road from tile to tile, Erase takes it off ──
let mode = 'draw', last = null, down = false;
const bar = document.getElementById('bar');
tabs(bar, [
  { value: 'draw', label: 'Draw', title: 'Drag from tile to tile to lay a road' },
  { value: 'erase', label: 'Erase', title: 'Drag over roads to take them off; a click clears a tile' },
], mode, (v) => { mode = v; });
button(bar, 'Clear', 'Every road taken off', () => roads.clear());

const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  down = true; last = cellAt(e);
  if (last && mode === 'erase') roads.clearCell(last.id);
});
canvas.addEventListener('pointermove', (e) => {
  const cell = cellAt(e);
  showOutline(cell);
  if (!down || !cell || !last) return;
  // a fast drag skips tiles: walked through, each step to the neighbour nearest the pointer's tile
  while (last !== cell) {
    const next = cells[last.nb.reduce((a, b) => (cells[b].center.dot(cell.center) > cells[a].center.dot(cell.center) ? b : a))];
    roads.stroke(last.id, next.id, mode === 'draw');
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
renderer.setAnimationLoop(() => {
  controls.rotateSpeed = 0.25 + 0.75 * Math.min(1, (camera.position.length() - R) / (R * 2));
  controls.update();
  renderer.render(scene, camera);
});
window.hexWorld = { THREE, scene, camera, cells, roads, R };
