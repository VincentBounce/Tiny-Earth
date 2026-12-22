// The world, all of it from its seed: each cell's terrain, the towns and the industries. Nothing here changes in play.
import { hexSphere } from './hexsphere.js';

// the numbers drawn from a seed (mulberry32)
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// terrain: its ground's height, its price (times a plain's), its colour. A cell is 0.6 wide, on every size of planet
export const LAND = {
  sea: { name: 'Sea', h: 0, cost: 4, color: 0x3f9fc4 },
  sand: { name: 'Shore', h: 0.06, cost: 1, color: 0xecd9a0 },
  plain: { name: 'Plain', h: 0.08, cost: 1, color: 0xa3c871 },
  forest: { name: 'Forest', h: 0.08, cost: 1.3, color: 0x7fae5e },
  hill: { name: 'Hills', h: 0.16, cost: 2, color: 0xb9b26b },
  mountain: { name: 'Mountain', h: 0.3, cost: 6, color: 0x9a938c },
  snow: { name: 'Snow', h: 0.08, cost: 1.2, color: 0xf3f6f8 },
};

export const CARGO = {
  Passengers: { icon: '🧍', rate: 3, color: 0xf4efe2 },
  Wood: { icon: '🪵', rate: 2.6, color: 0x9b6a3c },
  Planks: { icon: '🪚', rate: 4, color: 0xe0b574 },
  Grain: { icon: '🌾', rate: 2.6, color: 0xe8c544 },
  Food: { icon: '🥖', rate: 4.2, color: 0xd9774a },
  Ore: { icon: '🪨', rate: 2.6, color: 0xa85b48 },
  Coal: { icon: '⚫', rate: 2.6, color: 0x35363c },
  Steel: { icon: '🔩', rate: 4.6, color: 0x8fa5b5 },
  Oil: { icon: '🛢️', rate: 2.8, color: 0x3d4a3f },
  Fuel: { icon: '⛽', rate: 4.4, color: 0xd9484f },
};
export const TOWN_TAKES = ['Passengers', 'Planks', 'Food', 'Steel', 'Fuel'];

// an industry: what it takes, what it makes, the terrain it stands on
export const INDUSTRY = {
  'Logging camp': { takes: [], makes: 'Wood', on: ['forest'] },
  Sawmill: { takes: ['Wood'], makes: 'Planks', on: ['plain', 'sand'] },
  Farm: { takes: [], makes: 'Grain', on: ['plain'] },
  Mill: { takes: ['Grain'], makes: 'Food', on: ['plain', 'sand'] },
  'Ore mine': { takes: [], makes: 'Ore', on: ['hill'] },
  'Coal mine': { takes: [], makes: 'Coal', on: ['hill'] },
  Steelworks: { takes: ['Ore', 'Coal'], makes: 'Steel', on: ['plain', 'sand'] },
  'Oil rig': { takes: [], makes: 'Oil', on: ['sea'] },
  Refinery: { takes: ['Oil'], makes: 'Fuel', on: ['sand'] },
};

// a smooth noise in space: a lattice's values, blended
function noise(seed) {
  const at = (x, y, z) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const mix = (a, b, t) => a + (b - a) * t * t * (3 - 2 * t);
  return ({ x, y, z }, s) => {
    const X = Math.floor(x * s), Y = Math.floor(y * s), Z = Math.floor(z * s), u = x * s - X, v = y * s - Y, w = z * s - Z;
    const row = (j, k) => mix(at(X, Y + j, Z + k), at(X + 1, Y + j, Z + k), u);
    return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
  };
}

const HEADS = ['Alder', 'Bram', 'Cinder', 'Dove', 'Elm', 'Fern', 'Gull', 'Hazel', 'Iris', 'Juniper', 'Kestrel', 'Lark', 'Maple',
  'Nettle', 'Otter', 'Pebble', 'Quill', 'Rowan', 'Sorrel', 'Thistle', 'Umber', 'Violet', 'Willow', 'Yarrow'];
const TAILS = ['ford', 'wick', 'mouth', 'field', 'stead', 'haven', 'combe', 'bridge', 'moor', 'gate'];

// the cells at most r steps from a cell, itself first
export function around(cells, id, r) {
  const seen = new Set([id]);
  let edge = [id];
  for (; r > 0; r--) {
    edge = edge.flatMap((c) => cells[c].nb).filter((c) => !seen.has(c) && seen.add(c));
  }
  return [...seen];
}

export function makeWorld(seed, size) {
  const cells = hexSphere(size), rnd = random(seed), n = cells.length;
  const high = noise(seed), wet = noise(seed + 99);
  const up = cells.map(({ center: c }) => high(c, 2.1) + high(c, 4.3) * 0.5 + high(c, 9) * 0.22);
  // the levels are shares of the cells, not heights: every planet has as much sea, hills and mountains
  const sorted = [...up].sort((a, b) => a - b), level = (share) => sorted[Math.floor(share * n)];
  const SEA = level(0.5), HILL = level(0.87), PEAK = level(0.95);
  const land = cells.map(({ center: c, nb }, i) => {
    if (up[i] < SEA) return 'sea';
    if (up[i] >= PEAK) return 'mountain';
    if (up[i] >= HILL) return 'hill';
    if (Math.abs(c.y) > 0.9) return 'snow';
    if (nb.some((j) => up[j] < SEA)) return 'sand';
    return wet(c, 5) > 0.55 ? 'forest' : 'plain';
  });

  // sites drawn one after another, each far enough from those before it
  const order = cells.map((_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const taken = [];
  const site = (ok, gap) => {
    const far = Math.cos((gap * 1.2) / size);   // (a cell seen from the centre: 0.6 over the radius, size / 2)
    const id = order.find((i) => ok(i) && taken.every((t) => cells[t].center.dot(cells[i].center) < far));
    if (id !== undefined) taken.push(id);
    return id;
  };
  const towns = [], industries = [];
  for (let k = 0; k < Math.round(size * 0.7); k++) {
    const cell = site((i) => ['plain', 'sand'].includes(land[i]) && cells[i].nb.filter((j) => land[j] !== 'sea').length > 3, 5);
    if (cell === undefined) break;
    const name = HEADS[(k * 7 + seed) % HEADS.length] + TAILS[Math.floor(rnd() * TAILS.length)];
    towns.push({ name, cell, pop: Math.round(300 + rnd() * 900) });
  }
  for (let k = 0; k < Math.max(1, Math.round(size / 8)); k++) {
    for (const [kind, { on }] of Object.entries(INDUSTRY)) {
      // (a rig near a coast, though never on it: a ship goes round it)
      const near = (i) => kind !== 'Oil rig' || (cells[i].nb.every((j) => land[j] === 'sea') && around(cells, i, 4).some((j) => land[j] !== 'sea'));
      const cell = site((i) => on.includes(land[i]) && near(i), 3);
      if (cell !== undefined) industries.push({ kind, cell, rate: Math.round(80 + rnd() * 60) });
    }
  }
  return { cells, land, towns, industries };
}
