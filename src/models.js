// The models, made of a few plain solids each: a part is [shape, colour, width, height, depth, x, y, z], its foot at y.
// White takes the colour given to each copy (a line's, a cargo's). A model looks along z, stands along y.
import * as THREE from 'three';

const foot = (g) => g.translate(0, 0.5, 0).toNonIndexed();
const SHAPE = {
  box: foot(new THREE.BoxGeometry(1, 1, 1)),
  tube: foot(new THREE.CylinderGeometry(0.5, 0.5, 1, 12)),
  cone: foot(new THREE.ConeGeometry(0.5, 1, 7)),
  roof: foot(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)),
  hall: new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).toNonIndexed(),
};
export function solid(parts) {
  const pos = [], col = [], c = new THREE.Color();
  for (const [shape, color, w, h, d, x = 0, y = 0, z = 0] of parts) {
    const p = SHAPE[shape].attributes.position;
    c.set(color);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) * w + x, p.getY(i) * h + y, p.getZ(i) * d + z); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const W = 0xffffff, DARK = 0x33363f, GLASS = 0x27455c, CREAM = 0xf6ecd6, BRICK = 0xc4694a, STONE = 0xb8b2a6, TIMBER = 0xa87444, STEEL = 0x8d99a6;
export const MODELS = {
  tree: [['tube', 0x7b5a3a, 0.02, 0.04, 0.02], ['cone', W, 0.1, 0.15, 0.1, 0, 0.03]],
  peak: [['cone', 0x8d867f, 0.6, 0.34, 0.6], ['cone', 0xfafcff, 0.25, 0.145, 0.25, 0, 0.2]],
  house: [['box', CREAM, 1, 0.7, 1], ['roof', W, 1.12, 0.3, 1.12, 0, 0.7]],
  tower: [['box', W, 1, 0.96, 1], ['box', DARK, 0.6, 0.04, 0.6, 0, 0.96]],
  lamp: [['box', W, 1, 1, 1]],

  loco: [['box', DARK, 0.07, 0.02, 0.13], ['box', W, 0.075, 0.06, 0.125, 0, 0.02], ['box', GLASS, 0.077, 0.025, 0.03, 0, 0.05, 0.04], ['box', CREAM, 0.06, 0.012, 0.1, 0, 0.08]],
  wagon: [['box', DARK, 0.07, 0.02, 0.12], ['box', STEEL, 0.074, 0.02, 0.12, 0, 0.02], ['box', W, 0.06, 0.035, 0.105, 0, 0.04]],
  truck: [['box', DARK, 0.055, 0.018, 0.15], ['box', W, 0.06, 0.055, 0.045, 0, 0.018, 0.052], ['box', GLASS, 0.062, 0.02, 0.02, 0, 0.045, 0.066], ['box', CREAM, 0.06, 0.06, 0.09, 0, 0.018, -0.025]],
  ship: [['box', W, 0.1, 0.045, 0.24], ['box', W, 0.06, 0.045, 0.07, 0, 0, 0.14], ['box', CREAM, 0.08, 0.05, 0.06, 0, 0.045, -0.08], ['tube', DARK, 0.03, 0.05, 0.03, 0, 0.09, -0.08], ['box', TIMBER, 0.075, 0.025, 0.12, 0, 0.045, 0.03]],
  plane: [['box', CREAM, 0.05, 0.05, 0.3], ['box', W, 0.34, 0.012, 0.07, 0, 0.02, 0.02], ['box', W, 0.12, 0.012, 0.04, 0, 0.04, -0.13], ['box', W, 0.012, 0.07, 0.05, 0, 0.05, -0.13], ['box', GLASS, 0.052, 0.018, 0.03, 0, 0.03, 0.12]],

  train_stop: [['box', STONE, 0.32, 0.025, 0.44], ['hall', BRICK, 0.3, 0.42, 0.42, 0, 0.02], ['hall', CREAM, 0.24, 0.36, 0.43, 0, 0.02], ['box', DARK, 0.17, 0.11, 0.44, 0, 0.02]],
  truck_stop: [['box', STONE, 0.3, 0.02, 0.36], ['box', CREAM, 0.26, 0.12, 0.3, 0, 0.02], ['box', DARK, 0.18, 0.09, 0.31, 0, 0.02], ['box', 0xf3a712, 0.32, 0.025, 0.36, 0, 0.14]],
  ship_stop: [['box', TIMBER, 0.42, 0.05, 0.3], ['box', CREAM, 0.14, 0.1, 0.2, -0.11, 0.05], ['roof', BRICK, 0.17, 0.05, 0.23, -0.11, 0.15], ['box', 0xf3a712, 0.03, 0.24, 0.03, 0.1, 0.05], ['box', 0xf3a712, 0.03, 0.02, 0.26, 0.1, 0.28, 0.08]],
  plane_stop: [['box', 0x6d717b, 0.14, 0.012, 0.54, 0.08], ['box', CREAM, 0.012, 0.014, 0.44, 0.08], ['box', CREAM, 0.13, 0.08, 0.26, -0.12], ['tube', CREAM, 0.05, 0.18, 0.05, -0.12, 0, 0.18], ['tube', GLASS, 0.085, 0.04, 0.085, -0.12, 0.18, 0.18]],

  'Logging camp': [['box', TIMBER, 0.16, 0.09, 0.14, -0.08], ['roof', 0x5c7f4c, 0.19, 0.07, 0.17, -0.08, 0.09], ['box', 0x8a5a33, 0.07, 0.05, 0.22, 0.12], ['box', 0xb98350, 0.04, 0.035, 0.22, 0.12, 0.05]],
  Sawmill: [['box', TIMBER, 0.34, 0.1, 0.2, 0, 0, -0.06], ['roof', BRICK, 0.38, 0.07, 0.24, 0, 0.1, -0.06], ['box', 0xe0b574, 0.12, 0.06, 0.1, 0.08, 0, 0.13], ['tube', STEEL, 0.05, 0.22, 0.05, -0.13, 0, 0.1]],
  Farm: [['box', BRICK, 0.15, 0.1, 0.18, -0.12, 0, -0.08], ['roof', CREAM, 0.18, 0.08, 0.21, -0.12, 0.1, -0.08], ['tube', STEEL, 0.08, 0.19, 0.08, 0.04, 0, -0.13], ['box', 0xe8c544, 0.12, 0.02, 0.3, 0.17, 0, 0.02], ['box', 0xc9d467, 0.18, 0.015, 0.12, -0.08, 0, 0.13]],
  Mill: [['tube', CREAM, 0.17, 0.22, 0.17, -0.08], ['cone', BRICK, 0.21, 0.1, 0.21, -0.08, 0.22], ['box', TIMBER, 0.16, 0.1, 0.2, 0.11], ['tube', STEEL, 0.08, 0.17, 0.08, 0.1, 0, -0.15]],
  'Ore mine': [['box', 0xa85b48, 0.16, 0.08, 0.16, 0.12], ['box', TIMBER, 0.03, 0.26, 0.03, -0.12, 0, -0.06], ['box', TIMBER, 0.03, 0.26, 0.03, -0.12, 0, 0.06], ['tube', DARK, 0.09, 0.03, 0.15, -0.12, 0.25], ['cone', 0xa85b48, 0.18, 0.09, 0.18, 0.02, 0, 0.17]],
  'Coal mine': [['box', STONE, 0.16, 0.12, 0.14, 0.11], ['box', STEEL, 0.03, 0.28, 0.03, -0.1, 0, -0.06], ['box', STEEL, 0.03, 0.28, 0.03, -0.1, 0, 0.06], ['tube', BRICK, 0.1, 0.03, 0.16, -0.1, 0.27], ['cone', 0x26272c, 0.2, 0.1, 0.2, 0.02, 0, 0.17]],
  Steelworks: [['box', 0x6f7c8a, 0.34, 0.13, 0.18, 0, 0, -0.06], ['tube', BRICK, 0.07, 0.36, 0.07, -0.12, 0, 0.1], ['tube', BRICK, 0.07, 0.3, 0.07, -0.02, 0, 0.1], ['tube', STEEL, 0.13, 0.16, 0.13, 0.12, 0, 0.12]],
  'Oil rig': [['tube', STEEL, 0.03, 0.12, 0.03, 0.12, 0, 0.12], ['tube', STEEL, 0.03, 0.12, 0.03, -0.12, 0, 0.12], ['tube', STEEL, 0.03, 0.12, 0.03, 0.12, 0, -0.12], ['tube', STEEL, 0.03, 0.12, 0.03, -0.12, 0, -0.12], ['box', 0xf3a712, 0.34, 0.035, 0.34, 0, 0.12], ['cone', DARK, 0.12, 0.28, 0.12, 0.05, 0.155], ['box', CREAM, 0.1, 0.08, 0.14, -0.1, 0.155]],
  Refinery: [['tube', CREAM, 0.15, 0.12, 0.15, -0.11, 0, -0.1], ['tube', CREAM, 0.15, 0.12, 0.15, -0.11, 0, 0.1], ['tube', STEEL, 0.06, 0.32, 0.06, 0.08, 0, -0.08], ['tube', 0xd9484f, 0.05, 0.25, 0.05, 0.16, 0, -0.02], ['box', 0x6f7c8a, 0.16, 0.08, 0.14, 0.1, 0, 0.12]],
};
