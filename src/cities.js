// The cities: each far bigger than it is, on a disc of land of its own, its monument and a few blocks set in a ring round
// a square in its middle, where its highways meet; no block across a highway's way out.
import * as THREE from 'three';
import { fromLonLat } from './earth.js';
import { modelMesh, pose } from './model.js';

export const SPAN = 2.5;    // a city's disc of land, its radius in degrees
const RING = 7;             // its blocks' distance from its middle, in the world's units
const CLEAR = 0.5;          // the room left round a highway's way out, in radians

// name: [longitude, latitude], its monument, its blocks (taken in turn), how many blocks
export const CITIES = {
  Paris: [[2.35, 48.86], 'paris_eiffel', ['paris_block1', 'paris_arc', 'paris_block2', 'paris_block1', 'paris_block2'], 5],
  London: [[-0.13, 51.51], 'london_bigben', ['london_block1', 'london_city', 'london_block2', 'london_block1'], 5],
  Rome: [[12.5, 41.9], 'rome_colosseum', ['rome_block1', 'rome_block2', 'rome_block1', 'rome_block2'], 5],
  Moscow: [[37.62, 55.75], 'moscow_basil', ['moscow_block1', 'moscow_block2', 'moscow_block1', 'moscow_block2'], 5],
  'New York': [[-74.0, 40.7], 'ny_empire', ['ny_towers1', 'ny_liberty', 'ny_towers2', 'ny_towers3', 'ny_towers1'], 5],
};

// a city's ways in: its highways', or (none) one from the east, where the car may come in
export const entries = (ways, name) => (ways(name).length ? ways(name) : [0]);

// a point near a place, as a tangent frame there sees it: at an angle from east, a distance away (world units, R the globe's)
export function near(up, angle, d, R) {
  const east = new THREE.Vector3(0, 1, 0).cross(up).normalize(), north = up.clone().cross(east);
  return up.clone().addScaledVector(east, (Math.cos(angle) * d) / R).addScaledVector(north, (Math.sin(angle) * d) / R).normalize();
}

// the cities' buildings, on the ground (earth.height); ways(name): the angles (from east) of its highways' ways out
// each city a group of its name
export function buildCities(earth, models, R, ways) {
  const group = new THREE.Group();
  for (const [name, [at, monument, blocks, count]] of Object.entries(CITIES)) {
    const up = fromLonLat(...at), out = entries(ways, name), city = new THREE.Group();
    city.name = name;
    group.add(city);
    // the free angles round the square: count + 1 of them, evenly, the farthest from the highways
    const free = [];
    for (let k = 0; k < 72 && free.length < count + 1; k++) {
      const a = (k * Math.PI * 2) / 72, gap = Math.min(...out.map((w) => Math.abs(Math.atan2(Math.sin(a - w), Math.cos(a - w)))), Infinity);
      if (gap > CLEAR && free.every((f) => Math.abs(Math.atan2(Math.sin(a - f), Math.cos(a - f))) > (Math.PI * 2) / (count + 2))) free.push(a);
    }
    free.forEach((a, k) => {
      const p = near(up, a, RING, R), mesh = modelMesh(models.get(k ? blocks[(k - 1) % blocks.length] : monument));
      // each faces the square
      const front = up.clone().sub(p).addScaledVector(p, -up.clone().sub(p).dot(p)).normalize();
      pose(mesh, p.clone().multiplyScalar(R + earth.height(p)), front, p);
      mesh.castShadow = mesh.receiveShadow = true;
      city.add(mesh);
    });
  }
  return group;
}
