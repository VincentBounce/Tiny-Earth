// Landmarks: models drawn by code, voxel by voxel, in the catalogue's style (a voxel PX; a tile about 70 across), and
// two cities' caricatures set on the globe where they are: New York (the Empire State Building, the Statue of Liberty,
// blocks of towers) and Paris (the Eiffel Tower, the Arc de Triomphe, Haussmann's blocks).
import { modelOf } from './model.js';
import { fromLonLat } from './earth.js';

// a model being drawn, of size X × Y × Z: boxes and voxels of colours (hex); then { size, voxels, palette } as a .vox's
function canvas(X, Y, Z) {
  const cell = new Uint8Array(X * Y * Z), colours = [];
  const index = (hex) => { let i = colours.indexOf(hex); if (i < 0) i = colours.push(hex) - 1; return i + 1; };
  const set = (x, y, z, hex) => {
    x = Math.round(x); y = Math.round(y); z = Math.round(z);
    if (x >= 0 && y >= 0 && z >= 0 && x < X && y < Y && z < Z) cell[x + X * (y + Y * z)] = hex === null ? 0 : index(hex);
  };
  // a box [x0, x1) × [y0, y1) × [z0, z1); paint(x, y, z) its colour there (on its outside: inside is never seen)
  const box = (x0, y0, z0, x1, y1, z1, paint) => {
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, z, typeof paint === 'function' ? paint(x, y, z) : paint);
  };
  const done = () => {
    const voxels = [];
    cell.forEach((c, i) => { if (c) voxels.push(i % X, ((i / X) | 0) % Y, (i / (X * Y)) | 0, c); });
    const palette = new Uint8Array(1024);
    colours.forEach((h, i) => palette.set([h >> 16, (h >> 8) & 255, h & 255, 255], i * 4));
    return { size: [X, Y, Z], voxels: new Uint8Array(voxels), palette };
  };
  return { set, box, done };
}

// a box's facade: windows (glass) where the wall's run u along it and the height z fall on the pattern
const facade = (x0, y0, x1, y1, wall, glass, every = 3, floor = 4) => (x, y, z) => {
  const u = x === x0 || x === x1 - 1 ? y : x;
  return (x === x0 || x === x1 - 1 || y === y0 || y === y1 - 1) && u % every !== 0 && z % floor !== 0 ? glass : wall;
};
// a repeatable draw from a seed, in [0, 1)
const rand = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const DRAW = {
  // the Empire State Building: setbacks, then a spire
  ny_empire() {
    const c = canvas(48, 40, 196), stone = 0xcfc6b0, glass = 0x5b6673;
    for (const [w, d, z0, z1] of [[48, 40, 0, 22], [36, 28, 22, 96], [28, 22, 96, 124], [18, 14, 124, 146], [10, 8, 146, 160], [6, 6, 160, 168]]) {
      const x0 = (48 - w) / 2, y0 = (40 - d) / 2;
      c.box(x0, y0, z0, x0 + w, y0 + d, z1, facade(x0, y0, x0 + w, y0 + d, stone, glass, 3, 3));
    }
    c.box(23, 19, 168, 25, 21, 196, 0xd8dde3);
    return c.done();
  },
  // the Statue of Liberty: a pedestal, a robe, the torch raised
  ny_liberty() {
    const c = canvas(32, 32, 96), green = 0x6fae9c, stone = 0xbfb4a0;
    c.box(4, 4, 0, 28, 28, 14, stone); c.box(9, 9, 14, 23, 23, 32, (x, y, z) => (z % 6 === 0 ? 0xa99f8c : stone));
    for (let z = 32; z < 72; z++) { const r = 6.5 - (z - 32) * 0.08; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.hypot(x - 15.5, y - 15.5) < r) c.set(x, y, z, green); }
    for (let z = 72; z < 79; z++) for (let y = 13; y < 19; y++) for (let x = 13; x < 19; x++) if (Math.hypot(x - 15.5, y - 15.5, (z - 75) * 0.9) < 3.4) c.set(x, y, z, green);
    for (const [dx, dy] of [[0, 4], [3, 3], [-3, 3], [4, 0], [-4, 0]]) c.box(15 + dx, 15 + dy, 77, 17 + dx, 17 + dy, 81, green);
    c.box(20, 14, 64, 23, 17, 88, green);            // the arm
    c.box(19, 13, 88, 24, 18, 90, 0xb08d3c); c.box(20, 14, 90, 23, 17, 95, 0xf2c14e);   // the torch, its flame
    c.box(8, 13, 54, 11, 19, 64, 0x5e9a88);          // the tablet
    return c.done();
  },
  // the Eiffel Tower: four legs bending in to one mast, braced in a lattice, its floors
  paris_eiffel() {
    const H = 184, S = 60, m = (S - 1) / 2, c = canvas(S, S, H), iron = 0x7a6650, deck = 0x55483a;
    const half = (z) => 2 + 27 * (1 - z / 150) ** 2.1;
    for (let z = 0; z < 150; z++) {
      const w = half(z), t = Math.max(1.6, w * 0.26);
      for (let a = -w; a <= w; a += 0.5) {
        for (const s of [-1, 1]) {
          const leg = Math.abs(a) > w - t, low = z < 42 - 18 * (Math.abs(a) / w) ** 2;   // (the arch under the first floor)
          const brace = (Math.round(a + z) % 5 === 0 || Math.round(a - z) % 5 === 0) && !low;
          if (leg || brace) { c.set(m + a, m + s * w, z, iron); c.set(m + s * w, m + a, z, iron); }
        }
      }
    }
    for (const [z, thick] of [[44, 4], [96, 3], [146, 3]]) {
      const w = half(z) + 2;
      c.box(m - w, m - w, z, m + w + 1, m + w + 1, z + thick, (x, y) => (Math.abs(x - m) > w - 3 || Math.abs(y - m) > w - 3 ? deck : iron));
    }
    c.box(m - 2, m - 2, 149, m + 3, m + 3, 166, iron); c.box(m - 1, m - 1, 166, m + 2, m + 2, H, 0x9a8a70);
    return c.done();
  },
  // the Arc de Triomphe: a block, its great arch, the small one across
  paris_arc() {
    const c = canvas(46, 24, 52), stone = 0xd8cfb8;
    c.box(0, 0, 0, 46, 24, 52, (x, y, z) => (z >= 40 && z < 42 ? 0xbfb399 : stone));
    for (let z = 0; z < 32; z++) for (let x = 0; x < 46; x++) if (Math.abs(x - 22.5) < 8.5 && (z < 22 || Math.hypot(x - 22.5, (z - 22) * 0.85) < 8.5)) c.box(x, 0, z, x + 1, 24, z + 1, null);
    for (let z = 0; z < 20; z++) for (let y = 0; y < 24; y++) if (Math.abs(y - 11.5) < 4.5 && (z < 14 || Math.hypot(y - 11.5, z - 14) < 4.5)) c.box(0, y, z, 46, y + 1, z + 1, null);
    return c.done();
  },
};
// Haussmann's blocks: buildings round a courtyard, cream stone, shops under, a zinc roof
const haussmann = (h, seed) => () => {
  const r = rand(seed), S = 60, c = canvas(S, S, h + 10), stone = 0xe4d8bc, glass = 0x4a5560, zinc = 0x6d7a88;
  const d = 15 + Math.floor(r() * 4), walls = facade(0, 0, S, S, stone, glass, 4, 6), inner = facade(d - 1, d - 1, S - d + 1, S - d + 1, stone, glass, 4, 6);
  c.box(0, 0, 0, S, S, h, (x, y, z) => (z < 6 ? (x % 4 === 1 || y % 4 === 1 ? 0x3f3a36 : 0xb8a888) : walls(x, y, z) === glass || inner(x, y, z) === glass ? glass : stone));
  c.box(d, d, 0, S - d, S - d, h, null);               // the courtyard
  // the roof: each layer the building's depth less one on both sides, up to its ridge
  for (let k = 0; k < d / 2; k++) { c.box(k, k, h + k, S - k, S - k, h + k + 1, zinc); c.box(d - k, d - k, h + k, S - d + k, S - d + k, h + k + 1, null); }
  return c.done();
};
// New York's blocks: four towers of a seed's heights, glass, steel or brick
const towers = (seed) => () => {
  const r = rand(seed), c = canvas(64, 64, 170);
  const kinds = [[0x5d86a8, 0x9fc3dd, 2, 3], [0x8a8f96, 0xc9d3dc, 3, 3], [0x8b5a45, 0x2f3a45, 3, 4], [0x3e4a56, 0x7aa0bf, 2, 2]];
  for (const [x0, y0] of [[2, 2], [34, 2], [2, 34], [34, 34]]) {
    const h = 50 + Math.floor(r() * 115), [wall, glass, every, floor] = kinds[Math.floor(r() * kinds.length)], w = 24 + Math.floor(r() * 5);
    c.box(x0, y0, 0, x0 + w, y0 + w, Math.round(h * 0.7), facade(x0, y0, x0 + w, y0 + w, wall, glass, every, floor));
    c.box(x0 + 3, y0 + 3, Math.round(h * 0.7), x0 + w - 3, y0 + w - 3, h, facade(x0 + 3, y0 + 3, x0 + w - 3, y0 + w - 3, wall, glass, every, floor));
  }
  return c.done();
};
Object.assign(DRAW, { ny_towers1: towers(7), ny_towers2: towers(31), ny_towers3: towers(53), paris_block1: haussmann(30, 11), paris_block2: haussmann(34, 23) });

// every landmark, as models
export const landmarks = () => Object.entries(DRAW).map(([name, draw]) => modelOf(name, draw()));

// the cities: where (longitude, latitude), then their tiles from the middle out: the first by the sea (when `coast`)
const CITIES = [
  { at: [-74.0, 40.7], coast: 'ny_liberty', middle: 'ny_empire', rest: ['ny_towers1', 'ny_towers2', 'ny_towers3'], count: 7 },
  { at: [2.35, 48.86], middle: 'paris_eiffel', rest: ['paris_arc', 'paris_block1', 'paris_block2', 'paris_block1', 'paris_block2'], count: 8 },
];
// the cities set on the globe: on the land tile nearest each, and its land neighbours nearest it
export function placeCities(cells, props) {
  for (const { at, coast, middle, rest, count } of CITIES) {
    const p = fromLonLat(...at), near = (a, b) => b.center.dot(p) - a.center.dot(p);
    const land = cells.filter(props.allowed).sort(near), first = land[0];
    const ring = [...new Set(first.nb.flatMap((n) => [n, ...cells[n].nb]))].map((n) => cells[n])
      .filter((c) => c !== first && props.allowed(c)).sort(near).slice(0, count - 1);
    props.place(first, middle, 0);
    let todo = [...ring], k = 0;
    if (coast) {
      const shore = todo.find((c) => c.nb.some((n) => cells[n].kind === 'sea')) ?? todo[0];
      props.place(shore, coast, 3); todo = todo.filter((c) => c !== shore);
    }
    for (const c of todo) props.place(c, rest[k++ % rest.length], k % 6);
  }
}
