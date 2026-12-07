// The ground: each cell a tile, a prism standing on the globe, its kind (sea, sand, grass, forest) drawn from a noise;
// the 12 pentagons are rocks, where no road goes.
import * as THREE from 'three';

const INSET = 0.95;     // a tile's top, toward its middle: a thin crack between tiles
const BASE = -3;        // the tiles' feet, under the sea
const KIND = {
  sea: { color: 0x2f6fa3, height: -0.7 },
  sand: { color: 0xd9c38a, height: 0 },
  grass: { color: 0x7fb05a, height: 0 },
  forest: { color: 0x4e8a46, height: 0 },
  rock: { color: 0x8a8580, height: 1.6 },
};

// a smooth 3D value noise in [0, 1], and its sum over three octaves
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t), fx = s(x - ix), fy = s(y - iy), fz = s(z - iz);
  const L = THREE.MathUtils.lerp;
  const at = (a, b, c) => hash(ix + a, iy + b, iz + c);
  return L(L(L(at(0, 0, 0), at(1, 0, 0), fx), L(at(0, 1, 0), at(1, 1, 0), fx), fy),
    L(L(at(0, 0, 1), at(1, 0, 1), fx), L(at(0, 1, 1), at(1, 1, 1), fx), fy), fz);
}
const fbm = (v) => (noise(v.x * 2.2, v.y * 2.2, v.z * 2.2) * 4 + noise(v.x * 5, v.y * 5, v.z * 5) * 2 + noise(v.x * 11, v.y * 11, v.z * 11)) / 7;

function kindOf(cell) {
  if (cell.pent) return 'rock';
  const n = fbm(cell.center);
  return n < 0.4 ? 'sea' : n < 0.44 ? 'sand' : noise(cell.center.x * 9 + 7, cell.center.y * 9, cell.center.z * 9) > 0.62 ? 'forest' : 'grass';
}

// the tiles' mesh on a globe of radius R; each cell gets its kind and its top's height (over R)
export function buildTiles(cells, R) {
  const pos = [], col = [], c = new THREE.Color(), side = new THREE.Color();
  const put = (v, r, color) => { pos.push(v.x * r, v.y * r, v.z * r); col.push(color.r, color.g, color.b); };
  for (const cell of cells) {
    cell.kind = kindOf(cell);
    cell.height = KIND[cell.kind].height;
    c.setHex(KIND[cell.kind].color).offsetHSL(0, 0, (hash(cell.id, 1, 2) - 0.5) * 0.04);
    side.copy(c).multiplyScalar(0.62);
    const top = R + cell.height, rim = cell.corners.map((v) => cell.center.clone().lerp(v, INSET).normalize());
    rim.forEach((v, k) => {
      const w = rim[(k + 1) % rim.length];
      put(cell.center, top, c); put(v, top, c); put(w, top, c);
      put(v, top, side); put(v, R + BASE, side); put(w, top, side);
      put(w, top, side); put(v, R + BASE, side); put(w, R + BASE, side);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
  // the globe under the tiles, seen through their cracks
  mesh.add(new THREE.Mesh(new THREE.IcosahedronGeometry(R + BASE + 0.5, 12), new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 1 })));
  return mesh;
}
