// The world, all of it from its seed: each cell's terrain, the towns and the industries. Only the relief changes in play (Raise, Lower).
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

// terrain: its price (times a plain's), its colour. A cell is 0.6 wide, on every size of planet
export const LAND = {
  sea: { name: 'Sea', cost: 4, color: 0x3fb8d4 },
  sand: { name: 'Shore', cost: 1, color: 0xffe0a0 },
  plain: { name: 'Plain', cost: 1, color: 0x8ed34a },
  forest: { name: 'Forest', cost: 1.3, color: 0x62bd48 },
  hill: { name: 'Hills', cost: 2, color: 0xb5cf52 },
  mountain: { name: 'Mountain', cost: 6, color: 0xb9a894 },
  snow: { name: 'Snow', cost: 1.2, color: 0xffffff },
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
  Mail: { icon: '✉️', rate: 3.6, color: 0xff5c5c },
  Fish: { icon: '🐟', rate: 3, color: 0x6fc3df },
  Stone: { icon: '🧱', rate: 2.4, color: 0xc9c2b4 },
  Bricks: { icon: '🏠', rate: 3.8, color: 0xe0764a },
  Goods: { icon: '🎁', rate: 5.2, color: 0xb067e0 },
};
export const TOWN_TAKES = ['Passengers', 'Mail', 'Food', 'Goods', 'Bricks', 'Planks', 'Steel', 'Fuel'];

// an industry: what it takes, what it makes, the terrain it stands on. late: laid after all the others, so that a planet
// saved before they were there keeps its own places (`old`)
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
  'Power station': { takes: ['Coal'], makes: null, on: ['plain', 'sand'], late: true },
  Factory: { takes: ['Planks', 'Steel'], makes: 'Goods', on: ['plain', 'sand'], late: true },
  'Fishing ground': { takes: [], makes: 'Fish', on: ['sea'], late: true },
  Cannery: { takes: ['Fish'], makes: 'Food', on: ['sand'], late: true },
  Quarry: { takes: [], makes: 'Stone', on: ['hill'], late: true },
  Brickworks: { takes: ['Stone'], makes: 'Bricks', on: ['plain', 'sand'], late: true },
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

export function makeWorld(seed, size, old = false) {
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
  for (const now of old ? [undefined] : [undefined, true]) for (let k = 0; k < Math.max(1, Math.round(size / 8)); k++) {
    for (const [kind, { on }] of Object.entries(INDUSTRY).filter(([, d]) => d.late === now)) {
      // (a rig near a coast, though never on it: a ship goes round it)
      const near = (i) => !on.includes('sea') || (cells[i].nb.every((j) => land[j] === 'sea') && around(cells, i, 4).some((j) => land[j] !== 'sea'));
      const cell = site((i) => on.includes(land[i]) && near(i), 3);
      if (cell !== undefined) industries.push({ kind, cell, rate: Math.round(80 + rnd() * 60) });
    }
  }
  return { cells, land, towns, industries, level: levels(cells, land, up, sorted, noise(seed + 7)), flat: new Set(taken) };
}

// the relief: each cell a level (the sea −1), from its height's rank, a step from a cell to the next (two in the
// mountains, or from the sea): never more than STEEP
export const STEEP = 2;
const COAST = 0.05, STEP = 0.16;
function levels(cells, land, up, sorted, rough) {
  const n = cells.length, rank = new Map(sorted.map((h, i) => [h, (i / n - 0.5) * 2]));
  const level = land.map((l, i) => {
    if (l === 'sea' || l === 'sand') return 0;
    const s = rank.get(up[i]);   // (0 at the sea, hills from 0.74, mountains from 0.9)
    // (the high ground broken into peaks, passes and valleys)
    const broken = s < 0.74 ? 0 : (rough(cells[i].center, cells.length ** 0.5 / 7) - 0.5) * (s < 0.9 ? 4 : 9);
    return Math.max(1, Math.round((s < 0.74 ? s * 4 : s < 0.9 ? 3 + (s - 0.74) * 13 : 6 + (s - 0.9) * 45) + broken));
  });
  for (let moved = true; moved;) {
    moved = false;
    cells.forEach(({ nb }, i) => { for (const j of nb) { const top = level[j] + (land[j] === 'mountain' ? 2 : 1); if (level[i] > top) { level[i] = top; moved = true; } } });
  }
  return level.map((l, i) => (land[i] === 'sea' ? -1 : l));
}

// the heights the levels give. A corner's is the mean of the three cells it joins: the ground is one surface, its slopes
// known by construction. A town's or an industry's first cell is flat (they stand 3 cells apart at least: never two at
// one corner)
export function relief({ cells, land, level, flat }) {
  const height = (l) => COAST + Math.max(0, l) * STEP;
  const tops = cells.map(({ nb }, i) => nb.map((b, k) => {
    const three = [i, nb[(k + nb.length - 1) % nb.length], b], on = three.find((c) => flat.has(c) && land[c] !== 'sea');
    return height(on === undefined ? three.reduce((a, c) => a + Math.max(0, level[c]), 0) / 3 : level[on]);
  }));
  const ground = tops.map((t, i) => (land[i] === 'sea' ? 0 : t.reduce((a, h) => a + h, 0) / t.length));
  return { tops, ground };
}
