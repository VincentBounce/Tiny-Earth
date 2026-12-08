// A city's piece: a ready-made model of it (glTF), set where that city stands on the globe, its up the globe's up, its
// ground on our ground, its width fitted to a radius.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fromLonLat } from './earth.js';

// the pieces: their model, the radius their width is fitted to (the world's units)
export const PIECES = {
  Paris: ['assets/paris/scene.gltf', 14], // "Paris 3ds modele lowpoly" by Kaibustu, CC BY 4.0
};

// a city's piece on the globe of radius R, at [lon, lat], or null when it has none
export async function loadPiece(name, at, earth, R) {
  if (!PIECES[name]) return null;
  const [url, radius] = PIECES[name], model = (await new GLTFLoader().loadAsync(url)).scene;
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    // (leaves, railings: cut where their texture is clear)
    if (o.material.map) o.material.alphaTest = 0.5;
  });
  // its middle on its ground at the origin, its width 2 radius; glTF's x east, y up, z south
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3());
  const k = (2 * radius) / Math.max(size.x, size.z);
  model.scale.setScalar(k);
  model.position.set(-middle.x * k, -box.min.y * k, -middle.z * k);
  const up = fromLonLat(...at), east = new THREE.Vector3(0, 1, 0).cross(up).normalize(), south = east.clone().cross(up);
  const piece = new THREE.Group().add(model);
  piece.matrixAutoUpdate = false;
  piece.matrix.makeBasis(east, up, south).setPosition(up.clone().multiplyScalar(R + earth.height(up)));
  return piece;
}
