// A city's piece: a ready-made model of it (glTF), at the car's scale, set where that city stands on the globe, its up
// the globe's up, its ground on our ground. Its streets are the car's ground there; its walls stop it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fromLonLat } from './earth.js';

// the pieces: their model, its scale (the world's units a model unit: its streets as wide as the car's roads)
export const PIECES = {
  Paris: ['assets/paris/scene.gltf', 0.55], // "Paris 3ds modele lowpoly" by Kaibustu, CC BY 4.0
};

// a city's piece on the globe of radius R, at [lon, lat], or null when it has none. Returns { group, inside(p),
// ground(p) }: whether a point (on the unit sphere) is over it; the height over R of what is under a point (null: nothing)
export async function loadPiece(name, at, earth, R) {
  if (!PIECES[name]) return null;
  const [url, k] = PIECES[name], model = (await new GLTFLoader().loadAsync(url)).scene;
  // (leaves, railings: cut where their texture is clear)
  model.traverse((o) => { if (o.material?.map) o.material.alphaTest = 0.5; });
  // its middle at the origin, its own ground (its y 0) on ours; glTF's x east, y up, z south
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()).multiplyScalar(k), middle = box.getCenter(new THREE.Vector3());
  model.scale.setScalar(k);
  model.position.set(-middle.x * k, 0, -middle.z * k);
  const up = fromLonLat(...at), east = new THREE.Vector3(0, 1, 0).cross(up).normalize(), south = east.clone().cross(up), base = R + earth.height(up);
  // bent onto the globe once: each of its points on the sphere of radius base + its height, under the same spot (else a
  // flat piece's edges stand over the ground)
  const group = new THREE.Group(), w = new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      w.fromBufferAttribute(pos, i);
      const y = w.y;
      w.y = base; w.normalize().multiplyScalar(base + y); w.y -= base;
      pos.setXYZ(i, w.x, w.y, w.z);
    }
    g.computeBoundingSphere(); g.computeBoundingBox();
    group.add(Object.assign(new THREE.Mesh(g, o.material), { castShadow: true, receiveShadow: true }));
  });
  group.matrixAutoUpdate = false;
  group.matrix.makeBasis(east, up, south).setPosition(up.clone().multiplyScalar(base));
  group.updateMatrixWorld(true);
  const local = new THREE.Matrix4().copy(group.matrix).invert(), v = new THREE.Vector3(), ray = new THREE.Raycaster();
  return {
    group,
    inside(p) { v.copy(p).multiplyScalar(base).applyMatrix4(local); return Math.abs(v.x) < size.x / 2 && Math.abs(v.z) < size.z / 2; },
    // (a ray down from over its highest roof)
    ground(p) {
      ray.set(v.copy(p).multiplyScalar(base + size.y + 1), p.clone().negate());
      const hit = ray.intersectObject(group, true)[0];
      return hit ? base + size.y + 1 - hit.distance - R : null;
    },
  };
}
