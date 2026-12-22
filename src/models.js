// The models, made of a few plain solids each: a part is [shape, colour, width, height, depth, x, y, z], its foot at y.
// White takes the colour given to each copy (a line's, a cargo's). A model looks along z, stands along y.
import * as THREE from 'three';

const foot = (g) => g.translate(0, 0.5, 0).toNonIndexed();
const SHAPE = {
  box: foot(new THREE.BoxGeometry(1, 1, 1)),
  tube: foot(new THREE.CylinderGeometry(0.5, 0.5, 1, 12)),
  cone: foot(new THREE.ConeGeometry(0.5, 1, 7)),
  roof: foot(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)),
  ball: new THREE.IcosahedronGeometry(0.5, 1).translate(0, 0.5, 0),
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

// a light laid on the ground, bright at its first point, gone at its rim: a lamp's pool, a headlight's beam
function fade(rim) {
  const pos = [], col = [];
  for (let i = 1; i < rim.length; i++) for (const [p, c] of [[[0, 0, 0], 1], [rim[i - 1], 0], [rim[i], 0]]) { pos.push(...p); col.push(c, c, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
export const LIGHTS = {
  pool: fade(Array.from({ length: 19 }, (_, i) => [Math.cos(i * Math.PI / 9) * 0.5, 0, Math.sin(i * Math.PI / 9) * 0.5])),
  beam: fade([[-0.05, 0, 0.02], [-0.13, 0, 0.42], [0, 0, 0.5], [0.13, 0, 0.42], [0.05, 0, 0.02]]),
};

const W = 0xffffff, DARK = 0x33363f, GLASS = 0x27455c, CREAM = 0xf6ecd6, BRICK = 0xc4694a, STONE = 0xb8b2a6, TIMBER = 0xa87444, STEEL = 0x8d99a6;
export const MODELS = {
  tree: [['tube', 0x7b5a3a, 0.02, 0.04, 0.02], ['cone', W, 0.1, 0.15, 0.1, 0, 0.03]],
  leaf: [['tube', 0x7b5a3a, 0.02, 0.06, 0.02], ['ball', W, 0.11, 0.11, 0.11, 0, 0.04], ['ball', W, 0.075, 0.07, 0.075, 0.035, 0.035, 0.02]],
  bush: [['ball', W, 0.06, 0.04, 0.055, 0, -0.008], ['ball', W, 0.04, 0.03, 0.04, 0.035, -0.006, 0.01]],
  rock: [['ball', W, 0.07, 0.045, 0.055, 0, -0.012], ['ball', W, 0.035, 0.03, 0.035, 0.04, -0.008, 0.015]],
  mouth: [['box', 0x9c948a, 0.3, 0.26, 0.1, 0, -0.08], ['box', 0xb8b0a4, 0.34, 0.03, 0.13, 0, 0.18], ['box', 0x17151b, 0.2, 0.2, 0.11, 0, -0.06]],
  cloud: [['ball', W, 1, 0.42, 0.7], ['ball', W, 0.7, 0.5, 0.6, 0.35, 0.04, 0.1], ['ball', W, 0.62, 0.36, 0.55, -0.42, 0.02, -0.05], ['ball', W, 0.5, 0.4, 0.5, -0.05, 0.12, 0.12]],
  puff: [['ball', W, 1, 1, 1]],
  house: [['box', 0x9c948a, 1.04, 0.8, 1.04, 0, -0.78], ['box', CREAM, 1, 0.65, 1], ['roof', W, 1.2, 0.4, 1.2, 0, 0.62], ['box', 0x8a5b45, 0.15, 0.3, 0.15, 0.25, 0.7, 0.2], ['box', 0x7a4c36, 0.22, 0.34, 0.04, 0, 0, 0.5]],
  tower: [['box', 0x9c948a, 1.04, 0.3, 1.04, 0, -0.29], ['box', W, 1, 0.94, 1], ...[0.12, 0.34, 0.56, 0.78].map((y) => ['box', GLASS, 1.03, 0.1, 1.03, 0, y]), ['box', CREAM, 1.08, 0.03, 1.08, 0, 0.94], ['box', DARK, 0.4, 0.06, 0.4, 0.1, 0.97]],
  spire: [['box', 0x9c948a, 0.1, 0.07, 0.2, 0, -0.068, 0.03], ['box', CREAM, 0.09, 0.09, 0.13], ['roof', W, 0.11, 0.06, 0.15, 0, 0.09], ['box', CREAM, 0.06, 0.2, 0.06, 0, 0, 0.07], ['box', 0xf3c14b, 0.064, 0.03, 0.03, 0, 0.15, 0.07], ['roof', W, 0.075, 0.12, 0.075, 0, 0.2, 0.07]],
  lamp: [['box', W, 1, 1, 1]],

  loco: [['box', DARK, 0.066, 0.02, 0.125], ['box', W, 0.074, 0.045, 0.13, 0, 0.018], ['box', CREAM, 0.077, 0.008, 0.132, 0, 0.034], ['tube', W, 0.05, 0.03, 0.05, 0, 0.055, 0.03], ['tube', DARK, 0.018, 0.045, 0.018, 0, 0.06, 0.045],
    ['box', W, 0.07, 0.045, 0.05, 0, 0.055, -0.035], ['box', GLASS, 0.073, 0.02, 0.035, 0, 0.07, -0.035], ['box', DARK, 0.08, 0.008, 0.062, 0, 0.098, -0.035], ['box', 0xf3c14b, 0.06, 0.012, 0.01, 0, 0.012, 0.068]],
  coach: [['box', DARK, 0.066, 0.02, 0.115], ['box', W, 0.07, 0.055, 0.125, 0, 0.018], ['box', GLASS, 0.073, 0.02, 0.11, 0, 0.042], ['box', CREAM, 0.06, 0.01, 0.12, 0, 0.073]],
  wagon: [['box', DARK, 0.07, 0.02, 0.12], ['box', STEEL, 0.074, 0.02, 0.12, 0, 0.02], ['ball', W, 0.062, 0.05, 0.06, 0, 0.022, 0.025], ['ball', W, 0.06, 0.045, 0.06, 0, 0.022, -0.025]],
  truck: [['box', DARK, 0.055, 0.018, 0.15], ['box', W, 0.06, 0.055, 0.045, 0, 0.018, 0.052], ['box', GLASS, 0.062, 0.02, 0.02, 0, 0.045, 0.066], ['box', CREAM, 0.06, 0.06, 0.09, 0, 0.018, -0.025], ['box', W, 0.062, 0.012, 0.092, 0, 0.035, -0.025]],
  ship: [['box', W, 0.1, 0.045, 0.24], ['box', W, 0.06, 0.045, 0.07, 0, 0, 0.14], ['box', CREAM, 0.08, 0.05, 0.06, 0, 0.045, -0.08], ['tube', DARK, 0.03, 0.05, 0.03, 0, 0.09, -0.08], ['tube', W, 0.032, 0.02, 0.032, 0, 0.125, -0.08], ['box', GLASS, 0.082, 0.015, 0.062, 0, 0.072, -0.08], ['box', 0xe4572e, 0.034, 0.03, 0.05, -0.019, 0.045, 0.06], ['box', 0x2e86ab, 0.034, 0.03, 0.05, 0.019, 0.045, 0.06], ['box', 0xf3a712, 0.034, 0.03, 0.05, -0.019, 0.045, 0.005], ['box', 0x3a9d5d, 0.034, 0.03, 0.05, 0.019, 0.045, 0.005]],
  plane: [['box', CREAM, 0.05, 0.05, 0.27], ['ball', CREAM, 0.05, 0.05, 0.08, 0, 0, 0.135], ['tube', DARK, 0.03, 0.03, 0.05, 0.09, -0.008, 0.035], ['tube', DARK, 0.03, 0.03, 0.05, -0.09, -0.008, 0.035], ['box', W, 0.34, 0.012, 0.07, 0, 0.02, 0.02], ['box', W, 0.12, 0.012, 0.04, 0, 0.04, -0.13], ['box', W, 0.012, 0.07, 0.05, 0, 0.05, -0.13], ['box', GLASS, 0.052, 0.018, 0.03, 0, 0.03, 0.12]],

  train_stop: [['box', 0x9c948a, 0.36, 0.13, 0.48, 0, -0.128], ['box', STONE, 0.32, 0.025, 0.44], ['hall', BRICK, 0.3, 0.42, 0.42, 0, 0.02], ['hall', CREAM, 0.24, 0.36, 0.43, 0, 0.02], ['box', DARK, 0.17, 0.11, 0.44, 0, 0.02]],
  truck_stop: [['box', 0x9c948a, 0.34, 0.13, 0.4, 0, -0.128], ['box', STONE, 0.3, 0.02, 0.36], ['box', CREAM, 0.26, 0.12, 0.3, 0, 0.02], ['box', DARK, 0.18, 0.09, 0.31, 0, 0.02], ['box', 0xf3a712, 0.32, 0.025, 0.36, 0, 0.14]],
  ship_stop: [['box', TIMBER, 0.42, 0.05, 0.3], ['box', CREAM, 0.14, 0.1, 0.2, -0.11, 0.05], ['roof', BRICK, 0.17, 0.05, 0.23, -0.11, 0.15], ['box', 0xf3a712, 0.03, 0.24, 0.03, 0.1, 0.05], ['box', 0xf3a712, 0.03, 0.02, 0.26, 0.1, 0.28, 0.08]],
  plane_stop: [['box', 0x9c948a, 0.42, 0.13, 0.56, 0, -0.128], ['box', 0x6d717b, 0.14, 0.012, 0.54, 0.08], ['box', CREAM, 0.012, 0.014, 0.44, 0.08], ['box', CREAM, 0.13, 0.08, 0.26, -0.12], ['tube', CREAM, 0.05, 0.18, 0.05, -0.12, 0, 0.18], ['tube', GLASS, 0.085, 0.04, 0.085, -0.12, 0.18, 0.18]],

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
