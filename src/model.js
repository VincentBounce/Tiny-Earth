// Models: a MagicaVoxel model (.vox) made a mesh once, its voxels' faces that touch the air (none between two voxels),
// each its voxel's colour; every copy of it shares that mesh. A model's own frame: its right (the model's x), its front
// (its y), its up (its z); its ground's middle at its origin.
import * as THREE from 'three';

export const PX = 0.07;    // a model's voxel, in the world's units (the catalogue's cars 2.2 long)

// a .vox file's first model: its size (x, y, z), its voxels (x, y, z, colour index each) and its palette (RGBA)
function readVox(buf) {
  const d = new DataView(buf), tag = (i) => String.fromCharCode(d.getUint8(i), d.getUint8(i + 1), d.getUint8(i + 2), d.getUint8(i + 3));
  let size = null, voxels = null, palette = null;
  // chunks after MAIN's head (at 8): an id, its content's length, its children's (none but MAIN's: the rest)
  for (let i = 20; i < buf.byteLength;) {
    const id = tag(i), n = d.getInt32(i + 4, true), at = i + 12;
    if (id === 'SIZE' && !size) size = [0, 4, 8].map((k) => d.getInt32(at + k, true));
    if (id === 'XYZI' && !voxels) voxels = new Uint8Array(buf, at + 4, d.getInt32(at, true) * 4);
    if (id === 'RGBA') palette = new Uint8Array(buf, at, 1024);
    i = at + n;
  }
  return { size, voxels, palette };
}

// a voxel's six faces: the way out, then its four corners in turn (seen from outside, counter-clockwise)
const FACES = [
  [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
  [[-1, 0, 0], [[0, 1, 0], [0, 0, 0], [0, 0, 1], [0, 1, 1]]],
  [[0, 1, 0], [[1, 1, 0], [0, 1, 0], [0, 1, 1], [1, 1, 1]]],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
  [[0, 0, -1], [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]]],
];

// a model's mesh, in voxels, its ground's middle at the origin; each face's corners darker as the voxels round them
// close in (ambient occlusion: a corner between two walls, in their shade), so that every edge and recess reads
function geometryOf({ size: [X, Y, Z], voxels, palette }) {
  const cell = new Uint8Array(X * Y * Z), at = (x, y, z) => x + X * (y + Y * z);
  for (let i = 0; i < voxels.length; i += 4) cell[at(voxels[i], voxels[i + 1], voxels[i + 2])] = voxels[i + 3];
  const air = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= X || y >= Y || z >= Z || !cell[at(x, y, z)];
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (let i = 0; i < voxels.length; i += 4) {
    const [x, y, z, k] = voxels.subarray(i, i + 4), p = (k - 1) * 4;
    c.setRGB(palette[p] / 255, palette[p + 1] / 255, palette[p + 2] / 255, THREE.SRGBColorSpace);
    for (const [n, q] of FACES) {
      if (!air(x + n[0], y + n[1], z + n[2])) continue;
      const [t1, t2] = [0, 1, 2].filter((a) => !n[a]), o = [x + n[0], y + n[1], z + n[2]];
      const full = (a, b) => { const v = [...o]; v[t1] += a; v[t2] += b; return air(...v) ? 0 : 1; };
      const shade = q.map((corner) => {
        const a = corner[t1] * 2 - 1, b = corner[t2] * 2 - 1, s1 = full(a, 0), s2 = full(0, b);
        return 0.62 + 0.38 * ((s1 && s2 ? 0 : 3 - s1 - s2 - full(a, b)) / 3);
      });
      for (const j of [0, 1, 2, 0, 2, 3]) {
        pos.push(x + q[j][0] - X / 2, y + q[j][1] - Y / 2, z + q[j][2]);
        nor.push(...n); col.push(c.r * shade[j], c.g * shade[j], c.b * shade[j]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g.scale(PX, PX, PX);
}

export const MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });

// a model loaded from its file: { name, size (in voxels), geometry }
export async function loadModel(name, url) {
  return modelOf(name, readVox(await (await fetch(url)).arrayBuffer()));
}
// a model from a .vox's content: { size, voxels, palette }
export const modelOf = (name, vox) => ({ name, size: vox.size, geometry: geometryOf(vox) });

// a copy of a model in the world: a mesh, posed at a ground point with a front and an up
export function modelMesh(model, material = MATERIAL) {
  const mesh = new THREE.Mesh(model.geometry, material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}
export function pose(mesh, p, front, up) {
  mesh.matrix.makeBasis(front.clone().cross(up), front, up).setPosition(p);
  mesh.matrixWorldNeedsUpdate = true;
}
