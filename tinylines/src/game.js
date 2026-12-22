// The rules: tracks, stops, lines, vehicles, cargo, money, towns that grow. No drawing here.
import { makeWorld, around, relief, STEEP, LAND, CARGO, INDUSTRY, TOWN_TAKES } from './world.js';

// ============================================================================
// PART 1 — TABLES
// ============================================================================

// a way of travelling: its vehicle, its stop, the track it needs, what it carries, its speed in cells a second
export const MODE = {
  train: { name: 'Train', stop: 'Station', icon: '🚆', track: 'rail', price: 22000, stopPrice: 9000, cap: 60, speed: 1.7, upkeep: 450, cars: 4 },
  tram: { name: 'Tram', stop: 'Tram stop', icon: '🚋', track: 'tramway', price: 12000, stopPrice: 4000, cap: 40, speed: 1.2, upkeep: 220, cars: 2, only: ['Passengers', 'Mail'] },
  truck: { name: 'Truck', stop: 'Truck stop', icon: '🚚', track: 'road', price: 6000, stopPrice: 3000, cap: 18, speed: 1.3, upkeep: 120, cars: 1 },
  ship: { name: 'Ship', stop: 'Dock', icon: '🚢', price: 30000, stopPrice: 12000, cap: 140, speed: 0.85, upkeep: 500, cars: 1 },
  plane: { name: 'Plane', stop: 'Airport', icon: '✈️', price: 70000, stopPrice: 60000, cap: 22, speed: 4, upkeep: 3000, cars: 1, air: true, only: ['Passengers', 'Mail'] },
  heli: { name: 'Helicopter', stop: 'Heliport', icon: '🚁', price: 35000, stopPrice: 20000, cap: 10, speed: 2.8, upkeep: 900, cars: 1, air: true, only: ['Passengers', 'Mail', 'Goods'] },
};
export const TRACK = { rail: { name: 'Rail', price: 1200 }, road: { name: 'Road', price: 600 }, tramway: { name: 'Tramway', price: 800 } };
export const SIGNAL = 1500, DEPOT = 15000, WEAR = 150;   // (their prices; the cells a vehicle runs before it may break down)
// the towers you raise beside a town: floor after floor, higher the more kinds of cargo the town gets. people: come with each
// floor; rent: a floor's, a month; charm: how much faster the town grows
export const BUILDS = {
  'Sky homes': { icon: '🏢', short: 'Homes', price: 60000, max: 24, people: 22, rent: 60, what: 'Brings many people' },
  'Office tower': { icon: '🏙️', short: 'Offices', price: 110000, max: 34, people: 10, rent: 110, what: 'A good rent' },
  'Grand hotel': { icon: '🏨', short: 'Hotel', price: 90000, max: 18, people: 8, rent: 140, what: 'The best rent for its height' },
  'Garden tower': { icon: '🌳', short: 'Garden', price: 140000, max: 26, people: 24, rent: 75, charm: 0.002, what: 'People, and a town that grows faster' },
  'Twin spires': { icon: '🗼', short: 'Spires', price: 240000, max: 40, people: 14, rent: 190, what: 'The highest, the richest' },
  'Sky needle': { icon: '📍', short: 'Needle', price: 200000, max: 30, people: 0, rent: 90, charm: 0.008, what: 'A sight: the town grows much faster' },
};
// the other companies, each at work on the same planet
export const RIVALS = [{ id: 1, name: 'Marigold Freight', color: 0xffb300 }, { id: 2, name: 'Bluefin Lines', color: 0x1e88e5 }, { id: 3, name: 'Cobblestone & Co', color: 0x8e5ad6 }];
export const LINE_COLORS = [0xe4572e, 0x2e86ab, 0xf3a712, 0x7a5195, 0x3a9d5d, 0xd1478c, 0x2a9d8f, 0x5c6bc0];
// a town's great places, by the rank of their cell in it: no street goes through them
export const PLACES = { 4: 'park', 8: 'stadium', 13: 'funfair' };
export const REACH = 2;   // (a stop serves what stands this many cells around it)
export const LOAN = { step: 50000, max: 400000, interest: 0.004 };
export const DIG = { price: 2500, sea: 4, top: 12, wide: 8 };   // (a cell one level up or down; times so much from or to the sea; the highest; Level's reach)
const MONTH = 30, BONUS = 20000;   // (a day is a second)

export const GOALS = [
  { name: 'First fare', what: 'Make a first delivery', done: (g) => g.total > 0 },
  { name: 'Mixed freight', what: 'Deliver 5 kinds of cargo', done: (g) => Object.keys(g.delivered).length >= 5 },
  { name: 'Every way', what: 'Run a vehicle of every kind', done: (g) => Object.keys(MODE).every((m) => g.lines.some((l) => !l.owner && l.mode === m && g.fleet(l).length)) },
  { name: 'Full chain', what: 'Deliver 500 Steel', done: (g) => g.delivered.Steel >= 500 },
  { name: 'Far side', what: 'Run a line a quarter of the planet long', done: (g) => g.lines.some((l) => !l.owner && g.fleet(l).length && g.span(l) > Math.PI / 2) },
  { name: 'Big city', what: 'Grow a town to 3,000', done: (g) => g.towns.some((t) => t.pop >= 3000) },
  { name: 'Everyone aboard', what: 'Carry passengers from every town', done: (g) => g.towns.every((t) => t.served) },
  { name: 'Free and clear', what: 'Hold $1,000,000 with no loan', done: (g) => g.money >= 1e6 && !g.loan },
  { name: 'Skyline', what: 'Raise a building to 30 floors', done: (g) => [...g.buildAt.values()].some((b) => b.floors >= 30) },
  { name: 'In the lead', what: 'After a year, be worth more than every rival', done: (g) => g.rivalry && g.day > 360 && g.rivals.every((r) => g.worth(r) < g.worth(null)) },
];

// ============================================================================
// PART 2 — THE GAME
// ============================================================================

export class Game {
  constructor(seed, size, saved) {
    Object.assign(this, makeWorld(seed, size, saved && !saved.late), { late: !saved || !!saved.late, seed, size, radius: size / 2 });
    const n = this.cells.length;
    // a track: each cell's arms, a bit for each neighbour it is joined to
    for (const track of Object.keys(TRACK)) this[track] = new Uint8Array(n);
    this.signals = new Set(); this.depotAt = new Map(); this.buildAt = new Map();   // (by cell; a depot: its owner)
    this.laid = new Map();   // (the cells of the rivals' tracks: whose)
    this.who = null;         // (the company at work now: null, you)
    this.busy = new Map(); this.tallVersion = 0;
    this.stationAt = new Map();
    this.industryAt = new Map(this.industries.map((d) => [d.cell, d]));
    this.shaped = new Set();   // (the cells raised or lowered: what a save keeps of the relief)
    this.landVersion = 0;
    this.version = 0;   // (one more each time the map changes: the drawing follows it)
    this.onPay = this.onGoal = this.onNews = () => {};
    Object.assign(this, { money: 250000, loan: 100000, day: 0, clock: 0, stations: [], lines: [], vehicles: [], next: 1,
      delivered: {}, total: 0, goals: [], month: {}, last: {},
      rivalry: !saved, rivals: RIVALS.map((r) => ({ ...r, money: 300000 })) });
    for (const t of this.towns) t.cells = [t.cell];
    for (const d of this.industries) Object.assign(d, { stock: {}, out: 0, moved: 0 });
    if (saved) this.restore(saved);
    Object.assign(this, relief(this));
    this.townAt = new Map(this.towns.flatMap((t) => t.cells.map((c) => [c, t])));
    if (!saved) for (const t of this.towns) this.growTown(t);
    for (const s of this.stations) this.look(s);
  }

  /* ---- 2.1 Save and restore ------------------------------------------------------------------------------------- */
  save() {
    const arms = (a) => [...a].flatMap((m, i) => (m ? [[i, m]] : []));
    const { seed, size, money, loan, day, stations, lines, vehicles, next, delivered, total, goals, month, last } = this;
    return { late: this.late, seed, size, money, loan, day, lines, next, delivered, total, goals, month, last, rivalry: this.rivalry, rivals: this.rivals,
      ...Object.fromEntries(Object.keys(TRACK).map((t) => [t, arms(this[t])])),
      signals: [...this.signals], depots: [...this.depotAt], builds: [...this.buildAt.values()], laid: [...this.laid],
      shaped: [...this.shaped].map((c) => [c, this.level[c], this.land[c]]),
      stations: stations.map(({ id, mode, cell, name, wait, owner }) => ({ id, mode, cell, name, wait, owner })),
      vehicles: vehicles.map(({ id, line, at, load, wear }) => ({ id, line, at, load, wear })),   // (a vehicle on its way starts again from its last stop)
      towns: this.towns.map(({ pop, cells, served, fed }) => ({ pop, cells, served, fed })),
      industries: this.industries.map(({ rate, stock, out }) => ({ rate, stock, out })) };
  }
  restore({ shaped = [], rail, road, tramway = [], signals = [], depots = [], builds = [], laid = [], towns, industries, vehicles, ...rest }) {
    Object.assign(this, rest);
    for (const [c, level, land] of shaped) { this.shaped.add(c); this.level[c] = level; this.land[c] = land; }
    for (const [track, arms] of Object.entries({ rail, road, tramway })) for (const [i, m] of arms) this[track][i] = m;
    Object.assign(this, { signals: new Set(signals), depotAt: new Map(depots), buildAt: new Map(builds.map((b) => [b.cell, b])), laid: new Map(laid) });
    towns.forEach((t, k) => Object.assign(this.towns[k], t));
    industries.forEach((d, k) => Object.assign(this.industries[k], d));
    this.vehicles = vehicles.map((v) => ({ ...v, path: null, s: 0, rest: 1 }));
    for (const s of this.stations) this.stationAt.set(s.cell, s);
  }

  /* ---- 2.2 Money ------------------------------------------------------------------------------------------------ */
  // (a rival's purse is its own; yours is kept by heading)
  book(what, amount, who = this.who) {
    if (who) who.money += amount; else { this.money += amount; this.month[what] = (this.month[what] ?? 0) + amount; }
  }
  get funds() { return this.who ? this.who.money : this.money; }
  company(owner) { return this.rivals.find((r) => r.id === owner) ?? null; }
  // what a company is worth: its money, and what its vehicles would sell for
  worth(who) {
    return this.vehicles.reduce((a, v) => { const l = this.line(v.line); return a + ((l.owner ?? 0) === (who?.id ?? 0) ? MODE[l.mode].price / 2 : 0); }, who ? who.money : this.money - this.loan);
  }
  borrow() { this.loan += LOAN.step; this.money += LOAN.step; }
  repay() { this.loan -= LOAN.step; this.money -= LOAN.step; }

  /* ---- 2.3 The way from a cell to another ----------------------------------------------------------------------- */
  // the cheapest way (Dijkstra, a binary heap); step(a, k, b): the cost from cell a to its neighbour b, its arm k
  search(from, to, step) {
    const dist = new Float64Array(this.cells.length).fill(Infinity), prev = new Int32Array(this.cells.length), heap = [[0, from]];
    dist[from] = 0;
    while (heap.length) {
      const [d, a] = heap[0], end = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= end[0]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = end;
      }
      if (a === to) {
        const path = [to];
        while (path[0] !== from) path.unshift(prev[path[0]]);
        return path;
      }
      if (d > dist[a]) continue;
      this.cells[a].nb.forEach((b, k) => {
        const e = d + step(a, k, b);
        if (e >= dist[b]) return;
        dist[b] = e; prev[b] = a;
        let i = heap.length;
        for (let p; i > 0 && heap[p = (i - 1) >> 1][0] > e; i = p) heap[i] = heap[p];
        heap[i] = [e, b];
      });
    }
    return null;
  }
  // a vehicle's way between two stops: along its track, over the sea, or straight through the air (its two ends)
  way(mode, a, b) {
    if (MODE[mode].air) return [a, b];
    const arms = this[MODE[mode].track];
    return this.search(a, b, arms ? (x, k) => (arms[x] >> k & 1 ? 1 : Infinity)
      : (x, k, y) => (this.land[y] === 'sea' && !this.industryAt.has(y) ? 1 : Infinity));
  }
  angle(a, b) { return this.cells[a].center.angleTo(this.cells[b].center); }
  span(line) { return Math.max(...line.stops.map((s) => this.angle(this.station(line.stops[0]).cell, this.station(s).cell))); }

  /* ---- 2.4 Tracks ----------------------------------------------------------------------------------------------- */
  // why nothing more can be built on this cell ('' when it is free); its tracks apart
  taken(cell) { return this.stationAt.has(cell) ? 'A stop is already here' : this.industryAt.has(cell) || this.townAt.has(cell) || this.buildAt.has(cell) || this.depotAt.has(cell) ? 'This cell is built on' : ''; }
  tracked(cell) { return Object.keys(TRACK).filter((t) => this[t][cell]); }
  // a track may cross this cell
  open(track, cell) {
    const s = this.stationAt.get(cell);
    return !this.industryAt.has(cell) && !this.buildAt.has(cell) && !this.depotAt.has(cell) && (!s || MODE[s.mode].track === track) && (track !== 'rail' || !this.townAt.has(cell));
  }
  // the track drawn from a to b: its cells and its price (what is already laid is free)
  plan(track, a, b) {
    if (!this.open(track, a) || !this.open(track, b)) return null;
    const cost = (c) => LAND[this.land[c]].cost * TRACK[track].price / 2;
    const step = (x, k, y) => (this[track][x] >> k & 1 ? 0.01 : this.open(track, y) ? cost(x) + cost(y) : Infinity);
    const path = this.search(a, b, step);
    if (!path) return null;
    let price = 0;
    for (let i = 1; i < path.length; i++) price += Math.floor(step(path[i - 1], this.cells[path[i - 1]].nb.indexOf(path[i]), path[i]));
    return { path, price };
  }
  join(track, a, b, on = true) {
    for (const [x, y] of [[a, b], [b, a]]) {
      const bit = 1 << this.cells[x].nb.indexOf(y);
      if (on) this[track][x] |= bit; else this[track][x] &= ~bit;
    }
  }
  lay(track, { path, price }) {
    if (price > this.funds) return false;
    if (this.who) for (const c of path) if (!this.tracked(c).length) this.laid.set(c, this.who.id);
    for (let i = 1; i < path.length; i++) this.join(track, path[i - 1], path[i]);
    this.book('Building', -price);
    this.version++;
    return true;
  }

  /* ---- 2.4b The ground raised and lowered ----------------------------------------------------------------------- */
  // what stands on a cell and holds its ground
  holder(c) { return this.stationAt.get(c)?.name ?? this.industryAt.get(c)?.kind ?? this.buildAt.get(c)?.kind ?? (this.depotAt.has(c) ? 'A depot' : undefined) ?? this.townAt.get(c)?.name; }
  // some cells brought to one level, and those around them that must follow, no slope steeper than STEEP: their new levels,
  // the price, why it can not be ('' when it can). Tracks follow the ground, what is built holds it
  dig(cells, level) {
    const to = new Map(cells.map((c) => [c, level])), queue = [...cells];
    let price = 0, why = '';
    // (outward, ring after ring: each cell is reached first from the nearest one that moves it)
    for (const c of queue) {
      for (const j of this.cells[c].nb) {
        if (to.has(j)) continue;
        const l = Math.min(to.get(c) + STEEP, Math.max(to.get(c) - STEEP, this.level[j]));
        if (l !== this.level[j]) { to.set(j, l); queue.push(j); }
      }
    }
    for (const [c, l] of to) if (l === this.level[c]) to.delete(c);
    for (const [c, l] of to) {
      const old = this.level[c], held = this.holder(c);
      price += Math.abs(l - old) * DIG.price * (l < 0 || old < 0 ? DIG.sea : 1);
      if (held) why = `${held} holds the ground here`;
      else if (l < -1) why = 'Already the sea';
      else if (l > DIG.top) why = 'No higher';
    }
    return { to, price, why };
  }
  // the ground round a cell brought to its level, as far as another (DIG.wide cells at most); what is built there stays
  flatten(from, far) {
    let r = 0;
    while (r < DIG.wide && !around(this.cells, from, r).includes(far)) r++;
    return this.dig(around(this.cells, from, r).filter((c) => c === from || !this.holder(c)), this.level[from]);
  }
  shape({ to, price, why }) {
    if (why || !to.size || price > this.funds) return false;
    const wet = new Set();   // (the cells gone from sea to land or back)
    for (const [c, l] of to) {
      const was = this.land[c];
      this.level[c] = l; this.shaped.add(c);
      // its terrain follows its level (a mountain is never made: a track on a hill stays in the open)
      this.land[c] = l < 0 ? 'sea' : was === 'sea' ? 'sand' : was === 'mountain' && l < 4 ? 'hill' : was === 'hill' && l < 2 ? 'plain' : was === 'sand' && l > 0 ? 'plain' : ['plain', 'forest'].includes(was) && l > 4 ? 'hill' : was;
      if ((was === 'sea') !== (l < 0)) wet.add(c);
    }
    // (a ship whose way changed starts again from its last dock)
    for (const v of this.vehicles) if (this.modeOf(v) === 'ship' && v.path?.some((c) => wet.has(c))) Object.assign(v, { path: null, rest: 1 });
    Object.assign(this, relief(this));
    this.book('Groundwork', -price);
    this.landVersion++; this.version++;
    return true;
  }

  /* ---- 2.5 Stops ------------------------------------------------------------------------------------------------ */
  station(id) { return this.stations.find((s) => s.id === id); }
  // why no stop can stand on this cell ('' when it can)
  noStop(mode, cell) {
    const sea = this.land[cell] === 'sea', { track } = MODE[mode];
    if (this.taken(cell)) return this.taken(cell);
    if (this.tracked(cell).some((t) => t !== track && !(mode === 'tram' && t === 'road'))) return 'Another track crosses this cell';
    if (mode === 'ship') return sea && this.cells[cell].nb.some((j) => this.land[j] !== 'sea' || this.industryAt.has(j)) ? '' : 'A dock stands on the sea, beside a shore or a rig';
    if (sea) return 'Not on the sea';
    return this.land[cell] === 'mountain' && mode !== 'heli' ? 'Not on a mountain' : '';
  }
  // what a stop on this cell would serve
  sites(cell) {
    const near = around(this.cells, cell, REACH);
    return { towns: [...new Set(near.map((c) => this.townAt.get(c) ?? this.towns[this.buildAt.get(c)?.town]).filter(Boolean))], industries: near.map((c) => this.industryAt.get(c)).filter(Boolean) };
  }
  look(s) {
    Object.assign(s, this.sites(s.cell));
    s.takes = new Set([...(s.towns.length ? TOWN_TAKES : []), ...s.industries.flatMap((d) => INDUSTRY[d.kind].takes)]);
  }
  addStop(mode, cell) {
    const { stopPrice, stop } = MODE[mode];
    if (this.noStop(mode, cell) || stopPrice > this.funds) return null;
    const town = this.towns.reduce((a, b) => (this.angle(a.cell, cell) < this.angle(b.cell, cell) ? a : b));
    const base = `${town.name} ${stop}`;
    let name = base;
    for (let k = 2; this.stations.some((s) => s.name === name); k++) name = `${base} ${k}`;
    const s = { id: this.next++, mode, cell, name, wait: {}, owner: this.who?.id };
    this.look(s);
    this.stations.push(s); this.stationAt.set(cell, s);
    this.book('Building', -stopPrice);
    this.version++;
    return s;
  }
  // what Remove would take from a cell: its name ('' for nothing), or why it can not
  spoil(cell) {
    const s = this.stationAt.get(cell), whose = this.company(s?.owner ?? this.depotAt.get(cell) ?? this.laid.get(cell)), town = this.townAt.get(cell);
    if (whose) return { why: `${whose.name} owns this` };
    const streets = this.tracked(cell).filter((t) => !(t === 'road' && town && this.cells[cell].nb.every((b, k) => !(this.road[cell] >> k & 1) || this.townAt.get(b) === town)));
    return { what: s ? `${s.name} and its lines` : this.buildAt.get(cell)?.kind ?? (this.depotAt.has(cell) ? 'Depot' : this.signals.has(cell) ? 'Signal' : streets.map((t) => TRACK[t].name).join(', ')) };
  }
  // removed: a stop (and the lines through it), a tower, a depot or a signal, else the tracks (never a town's streets)
  clear(cell) {
    if (!this.spoil(cell).what) return false;
    const s = this.stationAt.get(cell);
    if (s) {
      for (const l of this.lines.filter((l) => l.stops.includes(s.id))) this.endLine(l);
      this.stations = this.stations.filter((o) => o !== s); this.stationAt.delete(cell);
    } else if (this.buildAt.delete(cell)) {
      for (const o of this.stations) this.look(o);
      this.tallVersion++;
    } else if (!this.depotAt.delete(cell) && !this.signals.delete(cell)) {
      const town = this.townAt.get(cell);
      for (const track of this.tracked(cell)) {
        this.cells[cell].nb.forEach((b, k) => { if (this[track][cell] >> k & 1 && !(track === 'road' && town && this.townAt.get(b) === town)) this.join(track, cell, b, false); });
      }
      for (const v of this.vehicles) if (v.path?.includes(cell) && MODE[this.modeOf(v)].track) Object.assign(v, { path: null, rest: 1 });
    }
    this.version++;
    return true;
  }

  /* ---- 2.5b Signals, depots, towers ----------------------------------------------------------------------------- */
  noSignal(cell) {
    return !this.rail[cell] ? 'A signal stands beside a Rail' : this.stationAt.has(cell) ? 'A Station is a signal already' : this.signals.has(cell) ? 'A signal is already here'
      : ['sea', 'mountain'].includes(this.land[cell]) ? 'Not on a bridge nor in a tunnel' : '';
  }
  noDepot(cell) {
    return this.taken(cell) || (this.tracked(cell).length ? 'A track crosses this cell' : ['sea', 'mountain'].includes(this.land[cell]) ? 'On firm, open ground'
      : this.cells[cell].nb.some((c) => this.tracked(c).length) ? '' : 'Beside a track');
  }
  // the town a tower on this cell would belong to: the nearest at most REACH cells away
  townBy(cell) { return around(this.cells, cell, REACH).map((c) => this.townAt.get(c)).find(Boolean); }
  noBuild(cell) {
    return this.taken(cell) || (this.tracked(cell).length ? 'A track crosses this cell' : ['sea', 'mountain'].includes(this.land[cell]) ? 'On firm, open ground' : this.townBy(cell) ? '' : `At most ${REACH} cells from a town`);
  }
  addSignal(cell) {
    if (this.noSignal(cell) || SIGNAL > this.funds) return false;
    this.signals.add(cell); this.book('Building', -SIGNAL); this.version++;
    return true;
  }
  addDepot(cell) {
    if (this.noDepot(cell) || DEPOT > this.funds) return false;
    this.depotAt.set(cell, this.who?.id ?? 0); this.book('Building', -DEPOT); this.version++;
    return true;
  }
  addBuild(kind, cell) {
    if (this.noBuild(cell) || BUILDS[kind].price > this.funds) return null;
    const b = { kind, cell, floors: 1, town: this.towns.indexOf(this.townBy(cell)) };
    this.buildAt.set(cell, b); this.book('Towers', -BUILDS[kind].price);
    for (const s of this.stations) this.look(s);
    this.version++; this.tallVersion++;
    return b;
  }
  // the floors a tower climbs to: a third of its height, the rest with the kinds of cargo its town got last month
  height(b) { return Math.min(BUILDS[b.kind].max, Math.ceil(BUILDS[b.kind].max * (0.3 + 0.14 * (this.towns[b.town].fed ?? 0)))); }
  rent(b) { return Math.round(b.floors * BUILDS[b.kind].rent * (1 + 0.25 * (this.towns[b.town].fed ?? 0))); }

  /* ---- 2.6 Lines and vehicles ----------------------------------------------------------------------------------- */
  line(id) { return this.lines.find((l) => l.id === id); }
  modeOf(v) { return this.line(v.line).mode; }
  fleet(line) { return this.vehicles.filter((v) => v.line === line.id); }
  // why these stops make no line ('' when they do)
  noLine(stops) {
    if (stops.length < 2) return 'Pick at least two stops';
    for (let i = 0; i < stops.length; i++) {
      const a = this.station(stops[i]), b = this.station(stops[(i + 1) % stops.length]);
      if (!this.way(a.mode, a.cell, b.cell)) return `No way from ${a.name} to ${b.name}`;
    }
    return '';
  }
  addLine(stops) {
    const id = this.next++, l = { id, mode: this.station(stops[0]).mode, stops, full: false, earned: 0, owner: this.who?.id, color: this.who?.color ?? LINE_COLORS[this.lines.length % LINE_COLORS.length] };
    l.name = this.who?.name ?? `Line ${id}`;
    this.lines.push(l);
    return l;
  }
  endLine(line) {
    for (const v of this.fleet(line)) this.sell(v);
    this.lines = this.lines.filter((l) => l !== line);
  }
  buy(line) {
    const { price } = MODE[line.mode];
    if (price > this.funds) return null;
    this.book('Vehicles', -price);
    const v = { id: this.next++, line: line.id, at: this.fleet(line).length % line.stops.length, load: {}, path: null, s: 0, rest: 0.5 };
    this.vehicles.push(v);
    return v;
  }
  sell(v) {
    this.book('Vehicles', MODE[this.modeOf(v)].price / 2, this.company(this.line(v.line).owner));
    this.vehicles = this.vehicles.filter((o) => o !== v);
  }

  // some line with a vehicle takes this cargo from this stop to one that wants it
  carries(line, s, cargo) {
    const { only } = MODE[line.mode];
    return (!only || only.includes(cargo)) && line.stops.some((id) => id !== s.id && this.station(id).takes.has(cargo));
  }
  served(s, cargo) { return this.lines.some((l) => l.stops.includes(s.id) && this.fleet(l).length && this.carries(l, s, cargo)); }

  unload(v, line, s) {
    const whose = this.company(line.owner);
    let sum = 0;
    for (const [cargo, { n, from, day }] of Object.entries(v.load)) {
      if (from === s.id || !s.takes.has(cargo)) continue;
      const cells = this.angle(this.station(from)?.cell ?? s.cell, s.cell) * this.radius / 0.6, days = this.day + this.clock - day;
      const quick = Math.min(1.1, Math.max(0.4, 1.25 - days / (cells * 4 + 20)));
      sum += Math.round(n * cells * CARGO[cargo].rate * quick);
      if (!whose) { this.delivered[cargo] = (this.delivered[cargo] ?? 0) + n; this.total += n; }
      if (TOWN_TAKES.includes(cargo) && s.towns.length) s.towns[0].got = { ...s.towns[0].got, [cargo]: true };
      for (const d of s.industries) if (INDUSTRY[d.kind].takes.includes(cargo)) { d.stock[cargo] = (d.stock[cargo] ?? 0) + n; break; }
      delete v.load[cargo];
    }
    if (sum) { this.book('Fares', sum, whose); line.earned += sum; if (!whose) this.onPay(s, sum); }
  }
  // the cargo waiting taken aboard; true once there is no reason to wait any more
  fill(v, line, s) {
    const { cap } = MODE[line.mode];
    let room = cap - Object.values(v.load).reduce((a, l) => a + l.n, 0), some = false;
    for (const cargo of Object.keys(CARGO)) {
      if (!this.carries(line, s, cargo)) continue;
      const n = Math.min(room, Math.floor(s.wait[cargo] ?? 0)), had = v.load[cargo];
      some ||= s.wait[cargo] !== undefined;
      if (!n || (had && had.from !== s.id)) continue;
      v.load[cargo] = { n: n + (had?.n ?? 0), from: s.id, day: this.day + this.clock };
      s.wait[cargo] -= n; room -= n;
      if (cargo === 'Passengers' && !line.owner) for (const t of s.towns) t.served = true;
    }
    return !line.full || !room || !some;
  }

  // each vehicle one step on. On a street, a stretch from a cell to the next holds one vehicle each way. On a rail, a train
  // holds all the way to the next signal or stop: signals cut a long line into blocks, more trains run on it. One kept
  // waiting squeezes by in the end: a crowded track slows, it never locks
  move(dt) {
    const busy = this.busy = new Map();
    // (the stretches a vehicle needs to go on from its path's point i)
    const block = (path, i, rail) => {
      const keys = [];
      do keys.push(this.stretch(path[i], path[i + 1], rail)); while (rail && ++i < path.length - 1 && !this.signals.has(path[i]) && !this.stationAt.has(path[i]));
      return keys;
    };
    const free = (v, keys) => keys.every((k) => (busy.get(k) ?? v) === v), hold = (v, keys) => { for (const k of keys) busy.set(k, v); };
    for (const v of this.vehicles) {
      const mode = this.modeOf(v);
      if (MODE[mode].track && v.path && v.s < v.path.length - 1) hold(v, block(v.path, Math.floor(v.s), mode === 'train'));
    }
    for (const v of this.vehicles) {
      const line = this.line(v.line), { speed, cars, track, air } = MODE[line.mode], s = this.station(line.stops[v.at]), rail = line.mode === 'train';
      if (!v.path) {   // at its stop
        v.rest -= dt;
        if (v.rest > 0) continue;
        if (!this.fill(v, line, s) && v.rest > -40) continue;
        const next = this.station(line.stops[(v.at + 1) % line.stops.length]), path = this.way(line.mode, s.cell, next.cell);
        v.lost = !path;
        if (!path) { v.rest = 3; continue; }
        const keys = track ? block(path, 0, rail) : [];
        if (!free(v, keys) && (v.held = (v.held ?? 0) + dt) < 20) continue;
        Object.assign(v, { path, s: 0, held: 0 });
        hold(v, keys);
        continue;
      }
      if (v.broken > 0) { v.broken -= dt; continue; }
      const long = air ? this.angle(...v.path) * this.radius / 0.6 : 1;   // (in the air: one stretch, so many cells long)
      const to = v.s + dt * speed / long, i = Math.floor(to), last = v.path.length - 1;
      if (track && i > Math.floor(v.s) && i < last) {
        if (!rail || this.signals.has(v.path[i]) || this.stationAt.has(v.path[i])) {
          const keys = block(v.path, i, rail);
          if (!free(v, keys) && (v.held += dt) < (rail ? 10 : 6)) continue;
          hold(v, keys);
        }
        this.wear(v, line, v.path[i]);
      }
      v.s = to; v.held = 0;
      if (v.s < last + (cars - 1) * CAR) continue;   // (its last car in too)
      Object.assign(v, { path: null, s: 0, rest: 1.5, at: (v.at + 1) % line.stops.length });
      this.unload(v, line, this.station(line.stops[v.at]));
    }
  }
  // the number of a stretch from a cell to the next, on the rails or in the street
  stretch(a, b, rail) { return (a * this.cells.length + b) * 2 + (rail ? 1 : 0); }
  // a vehicle of yours wears as it runs; past a depot, it is as new; worn, it may break down a moment
  wear(v, line, cell) {
    if (line.owner) return;
    v.wear = (v.wear ?? 0) + 1;
    if (this.depotAt.size && this.cells[cell].nb.some((c) => this.depotAt.get(c) === 0)) v.wear = 0;
    else if (v.wear > WEAR && Math.random() < 0.03) v.broken = 4;
  }

  /* ---- 2.7 Days and months -------------------------------------------------------------------------------------- */
  tick(dt) {
    this.move(dt);
    this.clock += dt;
    while (this.clock >= 1) { this.clock--; this.day++; this.newDay(); if (this.day % MONTH === 0) this.newMonth(); }
  }
  // cargo brought to the stops around, shared between those a line takes it from
  bring(cargo, n, at) {
    const stops = this.stations.filter((s) => at(s) && this.served(s, cargo));
    for (const s of stops) s.wait[cargo] = Math.min(400, (s.wait[cargo] ?? 0) + n / stops.length);
    return stops.length > 0;
  }
  newDay() {
    for (const t of this.towns) for (const [cargo, share] of [['Passengers', 9], ['Mail', 22]]) this.bring(cargo, t.pop / share / MONTH, (s) => s.towns.includes(t));
    for (const d of this.industries) {
      const { takes, makes } = INDUSTRY[d.kind], here = (s) => s.industries.includes(d);
      if (!takes.length) { if (this.bring(makes, d.rate / MONTH, here)) d.moved++; continue; }
      const n = Math.min(12, ...takes.map((c) => d.stock[c] ?? 0));   // (as much of each thing it takes)
      for (const c of takes) d.stock[c] = (d.stock[c] ?? 0) - n;
      if (!makes) continue;   // (a power station: its power goes to all)
      d.out = Math.min(600, d.out + n * takes.length);
      const go = Math.min(20, d.out);
      if (go && this.bring(makes, go, here)) d.out -= go;
    }
    // the towers climb a floor every 4 days, or come down one when their town is no longer served
    if (this.day % 4 === 0) for (const b of this.buildAt.values()) {
      const up = Math.sign(this.height(b) - b.floors);
      if (!up) continue;
      b.floors += up; this.tallVersion++;
      if (up > 0) this.towns[b.town].pop += BUILDS[b.kind].people;
    }
    if (this.rivalry) for (const r of this.rivals) if (this.day % 9 === r.id * 3 - 1) this.as(r, () => this.scheme(r));
    GOALS.forEach((goal, k) => {
      if (this.goals.includes(k) || !goal.done(this)) return;
      this.goals.push(k); this.book('Goals', BONUS); this.onGoal(goal, BONUS);
    });
  }
  newMonth() {
    for (const who of [null, ...this.rivals]) {
      const own = (x) => (x.owner ?? 0) === (who?.id ?? 0);
      this.book('Running', -this.lines.filter(own).reduce((a, l) => a + MODE[l.mode].upkeep * this.fleet(l).length, 0) - this.stations.filter(own).length * 60, who);
    }
    if (this.buildAt.size) this.book('Rent', [...this.buildAt.values()].reduce((a, b) => a + this.rent(b), 0));
    if (this.loan) this.book('Interest', -Math.round(this.loan * LOAN.interest));
    // a town grows with each kind of cargo it got; a mine or a farm, when its output is carried away
    for (const t of this.towns) {
      t.fed = Object.keys(t.got ?? {}).length;
      const charm = [...this.buildAt.values()].reduce((a, b) => a + (this.towns[b.town] === t ? BUILDS[b.kind].charm ?? 0 : 0), 0);
      t.pop = Math.max(t.pop, Math.min(12000, Math.round(t.pop * (1.002 + 0.014 * t.fed + charm))));
      t.got = {};
      this.growTown(t);
    }
    for (const d of this.industries) { if (d.moved > MONTH / 2) d.rate = Math.min(320, Math.round(d.rate * 1.03)); d.moved = 0; }
    this.last = this.month; this.month = {};
  }
  // a town takes a cell more for each 280 people, beside those it has, its street joined to them
  growTown(t) {
    const want = Math.min(19, 1 + Math.floor(t.pop / 280)), before = t.cells.length;
    while (t.cells.length < want) {
      const free = (c) => !this.taken(c) && !this.tracked(c).length && !['sea', 'mountain'].includes(this.land[c]);
      const from = t.cells.find((c, k) => !PLACES[k] && this.cells[c].nb.some(free));
      if (from === undefined) break;
      const cell = this.cells[from].nb.find(free);
      t.cells.push(cell); this.townAt.set(cell, t);
      this.join('road', from, cell);
    }
    if (t.cells.length === before) return;
    for (const s of this.stations) this.look(s);
    this.version++;
  }

  /* ---- 2.7b The rivals ------------------------------------------------------------------------------------------ */
  as(who, work) { this.who = who; try { return work(); } finally { this.who = null; } }
  // a rival's turn: one more vehicle where cargo piles up, else a new line it can pay for
  scheme(r) {
    const pick = (list) => list[Math.floor(Math.random() * list.length)], own = this.lines.filter((l) => l.owner === r.id);
    const full = own.find((l) => this.fleet(l).length < 5 && l.earned > MODE[l.mode].price && l.stops.some((id) => Object.values(this.station(id).wait).some((n) => n > 150)));
    if (full && this.buy(full)) return;
    if (own.length > 13 || r.money < 60000) return;
    // from an industry to one that takes what it makes, or to a town; or from town to town
    const a = Math.random() < 0.6 ? pick(this.industries.filter((d) => INDUSTRY[d.kind].makes)) : pick(this.towns), makes = a.kind && INDUSTRY[a.kind].makes;
    const cells = (b) => this.angle(a.cell, b.cell) * this.radius / 0.6;
    const ends = [...this.industries.filter((d) => makes && INDUSTRY[d.kind].takes.includes(makes)), ...(!makes || TOWN_TAKES.includes(makes) ? this.towns : [])].filter((b) => b !== a && cells(b) > 4 && cells(b) < 26);
    if (!ends.length) return;
    const b = pick(ends), far = cells(b), sea = this.land[a.cell] === 'sea';
    const mode = sea ? 'ship' : !makes && far > 14 ? pick(['plane', 'heli', 'train']) : far > 8 ? 'train' : makes ? 'truck' : pick(['truck', 'tram']);
    const line = this.connect(mode, a, b, far > 12 ? 2 : 1);
    if (line) this.onNews(`${r.name}: ${this.station(line.stops[0]).name} → ${this.station(line.stops[1]).name}`);
  }

  /* ---- 2.8 A network to look at (?demo) ------------------------------------------------------------------------- */
  // a line between two sites, its stops and its track laid at the cheapest
  connect(mode, a, b, count) {
    const { track } = MODE[mode];
    const spot = (site, other) => around(this.cells, site.cell, REACH).filter((c) => !this.noStop(mode, c))
      .sort((x, y) => this.angle(x, other.cell) - this.angle(y, other.cell))[0];
    const from = spot(a, b), to = spot(b, a);
    if (from === undefined || to === undefined || from === to) return null;
    const plan = track && this.plan(track, from, to);
    if (track ? !plan : !this.way(mode, from, to)) return null;
    if ((plan?.price ?? 0) + 2 * MODE[mode].stopPrice + count * MODE[mode].price > this.funds) return null;
    const stops = [this.addStop(mode, from).id, this.addStop(mode, to).id];
    if (plan) this.lay(track, plan);
    const line = this.addLine(stops);
    for (let k = 0; k < count; k++) this.buy(line);
    return line;
  }
  demo() {
    this.money = 5e6;
    const near = (a, list) => list.filter((b) => b !== a).sort((x, y) => this.angle(a.cell, x.cell) - this.angle(a.cell, y.cell));
    const kind = (k) => this.industries.filter((d) => d.kind === k), [home] = this.towns;
    const others = near(home, this.towns);
    this.connect('train', home, others[0], 2);
    this.connect('train', others[0], others[1], 2);
    this.connect('truck', home, others[1], 4);
    for (const [from, to] of [['Logging camp', 'Sawmill'], ['Farm', 'Mill'], ['Ore mine', 'Steelworks'], ['Coal mine', 'Steelworks'], ['Quarry', 'Brickworks']]) {
      const b = near(home, kind(to))[0], a = b && near(b, kind(from))[0];
      if (!a) continue;
      this.connect('train', a, b, 2);
      if (from !== 'Coal mine') this.connect('truck', b, near(b, this.towns)[0], 3);
    }
    const rig = near(home, kind('Oil rig'))[0];
    if (rig) near(rig, kind('Refinery')).some((r) => this.connect('ship', rig, r, 2));
    const fish = near(home, kind('Fishing ground'))[0];
    if (fish) near(fish, kind('Cannery')).some((c) => this.connect('ship', fish, c, 2));
    this.connect('plane', home, others.at(-1), 2);
    this.connect('heli', home, others[4], 2);
    for (const t of others) if (this.connect('tram', home, t, 2)) break;
    // signals every 2 cells of the first line, a depot beside it, the towers round the town
    const [a, b] = this.lines[0].stops.map((id) => this.station(id).cell);
    this.way('train', a, b).forEach((c, k) => { if (k % 2) this.addSignal(c); });
    const beside = this.way('train', a, b).flatMap((c) => this.cells[c].nb).find((c) => !this.noDepot(c));
    if (beside !== undefined) this.addDepot(beside);
    const sites = around(this.cells, home.cell, 5);
    for (const [kind, { max }] of Object.entries(BUILDS)) {
      const cell = sites.find((c) => !this.noBuild(c) && this.townBy(c) === home);
      if (cell !== undefined) this.addBuild(kind, cell).floors = Math.ceil(max * 0.8);
    }
    home.fed = 5;
    for (let k = 0; k < 24; k++) { const r = this.rivals[k % 3]; this.as(r, () => this.scheme(r)); }
    this.money = 500000; this.month = {};
  }
}
export const CAR = 0.25;   // (from a car to the next, in cells)
