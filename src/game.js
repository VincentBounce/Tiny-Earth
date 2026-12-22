// The rules: tracks, stops, lines, vehicles, cargo, money, towns that grow. No drawing here.
import { makeWorld, around, relief, STEEP, LAND, CARGO, INDUSTRY, TOWN_TAKES } from './world.js';

// ============================================================================
// PART 1 — TABLES
// ============================================================================

// a way of travelling: its vehicle, its stop, the track it needs, what it carries, its speed in cells a second
export const MODE = {
  train: { name: 'Train', stop: 'Station', icon: '🚆', track: 'rail', price: 22000, stopPrice: 9000, cap: 60, speed: 1.7, upkeep: 450, cars: 4 },
  truck: { name: 'Truck', stop: 'Truck stop', icon: '🚚', track: 'road', price: 6000, stopPrice: 3000, cap: 18, speed: 1.3, upkeep: 120, cars: 1 },
  ship: { name: 'Ship', stop: 'Dock', icon: '🚢', price: 30000, stopPrice: 12000, cap: 140, speed: 0.85, upkeep: 500, cars: 1 },
  plane: { name: 'Plane', stop: 'Airport', icon: '✈️', price: 70000, stopPrice: 60000, cap: 30, speed: 4, upkeep: 2600, cars: 1, only: ['Passengers', 'Mail'] },
};
export const TRACK = { rail: { name: 'Rail', price: 1200 }, road: { name: 'Road', price: 600 } };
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
  { name: 'Every way', what: 'Run a train, a truck, a ship and a plane', done: (g) => Object.keys(MODE).every((m) => g.vehicles.some((v) => g.modeOf(v) === m)) },
  { name: 'Full chain', what: 'Deliver 500 Steel', done: (g) => g.delivered.Steel >= 500 },
  { name: 'Far side', what: 'Run a line a quarter of the planet long', done: (g) => g.lines.some((l) => g.vehicles.some((v) => v.line === l.id) && g.span(l) > Math.PI / 2) },
  { name: 'Big city', what: 'Grow a town to 3,000', done: (g) => g.towns.some((t) => t.pop >= 3000) },
  { name: 'Everyone aboard', what: 'Carry passengers from every town', done: (g) => g.towns.every((t) => t.served) },
  { name: 'Free and clear', what: 'Hold $1,000,000 with no loan', done: (g) => g.money >= 1e6 && !g.loan },
];

// ============================================================================
// PART 2 — THE GAME
// ============================================================================

export class Game {
  constructor(seed, size, saved) {
    Object.assign(this, makeWorld(seed, size, saved && !saved.late), { late: !saved || !!saved.late, seed, size, radius: size / 2 });
    const n = this.cells.length;
    // a track: each cell's arms, a bit for each neighbour it is joined to
    this.rail = new Uint8Array(n); this.road = new Uint8Array(n);
    this.stationAt = new Map();
    this.industryAt = new Map(this.industries.map((d) => [d.cell, d]));
    this.shaped = new Set();   // (the cells raised or lowered: what a save keeps of the relief)
    this.landVersion = 0;
    this.version = 0;   // (one more each time the map changes: the drawing follows it)
    this.onPay = this.onGoal = () => {};
    Object.assign(this, { money: 250000, loan: 100000, day: 0, clock: 0, stations: [], lines: [], vehicles: [], next: 1,
      delivered: {}, total: 0, goals: [], month: {}, last: {} });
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
    return { late: this.late, seed, size, money, loan, day, lines, next, delivered, total, goals, month, last, rail: arms(this.rail), road: arms(this.road),
      shaped: [...this.shaped].map((c) => [c, this.level[c], this.land[c]]),
      stations: stations.map(({ id, mode, cell, name, wait }) => ({ id, mode, cell, name, wait })),
      vehicles: vehicles.map(({ id, line, at, load }) => ({ id, line, at, load })),   // (a vehicle on its way starts again from its last stop)
      towns: this.towns.map(({ pop, cells, served }) => ({ pop, cells, served })),
      industries: this.industries.map(({ rate, stock, out }) => ({ rate, stock, out })) };
  }
  restore({ shaped = [], rail, road, towns, industries, vehicles, ...rest }) {
    Object.assign(this, rest);
    for (const [c, level, land] of shaped) { this.shaped.add(c); this.level[c] = level; this.land[c] = land; }
    for (const [i, m] of rail) this.rail[i] = m;
    for (const [i, m] of road) this.road[i] = m;
    towns.forEach((t, k) => Object.assign(this.towns[k], t));
    industries.forEach((d, k) => Object.assign(this.industries[k], d));
    this.vehicles = vehicles.map((v) => ({ ...v, path: null, s: 0, rest: 1 }));
    for (const s of this.stations) this.stationAt.set(s.cell, s);
  }

  /* ---- 2.2 Money ------------------------------------------------------------------------------------------------ */
  book(what, amount) { this.money += amount; this.month[what] = (this.month[what] ?? 0) + amount; }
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
    if (mode === 'plane') return [a, b];
    const arms = this[MODE[mode].track];
    return this.search(a, b, arms ? (x, k) => (arms[x] >> k & 1 ? 1 : Infinity)
      : (x, k, y) => (this.land[y] === 'sea' && !this.industryAt.has(y) ? 1 : Infinity));
  }
  angle(a, b) { return this.cells[a].center.angleTo(this.cells[b].center); }
  span(line) { return Math.max(...line.stops.map((s) => this.angle(this.station(line.stops[0]).cell, this.station(s).cell))); }

  /* ---- 2.4 Tracks ----------------------------------------------------------------------------------------------- */
  // a track may cross this cell
  open(track, cell) {
    const s = this.stationAt.get(cell);
    return !this.industryAt.has(cell) && (!s || MODE[s.mode].track === track) && (track === 'road' || !this.townAt.has(cell));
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
    if (price > this.money) return false;
    for (let i = 1; i < path.length; i++) this.join(track, path[i - 1], path[i]);
    this.book('Building', -price);
    this.version++;
    return true;
  }

  /* ---- 2.4b The ground raised and lowered ----------------------------------------------------------------------- */
  // what stands on a cell and holds its ground
  holder(c) { return this.stationAt.get(c)?.name ?? this.industryAt.get(c)?.kind ?? this.townAt.get(c)?.name; }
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
    if (why || !to.size || price > this.money) return false;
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
    if (this.stationAt.has(cell)) return 'A stop is already here';
    if (this.industryAt.has(cell) || this.townAt.has(cell)) return 'This cell is built on';
    if ((this.rail[cell] && track !== 'rail') || (this.road[cell] && track !== 'road')) return 'Another track crosses this cell';
    if (mode === 'ship') return sea && this.cells[cell].nb.some((j) => this.land[j] !== 'sea' || this.industryAt.has(j)) ? '' : 'A dock stands on the sea, beside a shore or a rig';
    if (sea) return 'Not on the sea';
    return this.land[cell] === 'mountain' ? 'Not on a mountain' : '';
  }
  // what a stop on this cell would serve
  sites(cell) {
    const near = around(this.cells, cell, REACH);
    return { towns: [...new Set(near.map((c) => this.townAt.get(c)).filter(Boolean))], industries: near.map((c) => this.industryAt.get(c)).filter(Boolean) };
  }
  look(s) {
    Object.assign(s, this.sites(s.cell));
    s.takes = new Set([...(s.towns.length ? TOWN_TAKES : []), ...s.industries.flatMap((d) => INDUSTRY[d.kind].takes)]);
  }
  addStop(mode, cell) {
    const { stopPrice, stop } = MODE[mode];
    if (this.noStop(mode, cell) || stopPrice > this.money) return null;
    const town = this.towns.reduce((a, b) => (this.angle(a.cell, cell) < this.angle(b.cell, cell) ? a : b));
    const base = `${town.name} ${stop}`;
    let name = base;
    for (let k = 2; this.stations.some((s) => s.name === name); k++) name = `${base} ${k}`;
    const s = { id: this.next++, mode, cell, name, wait: {} };
    this.look(s);
    this.stations.push(s); this.stationAt.set(cell, s);
    this.book('Building', -stopPrice);
    this.version++;
    return s;
  }
  // everything of yours on a cell removed: its stop (and the lines through it), else its tracks (never a town's streets)
  clear(cell) {
    const s = this.stationAt.get(cell);
    if (s) {
      for (const l of this.lines.filter((l) => l.stops.includes(s.id))) this.endLine(l);
      this.stations = this.stations.filter((o) => o !== s); this.stationAt.delete(cell);
    } else {
      const town = this.townAt.get(cell);
      for (const track of Object.keys(TRACK)) {
        this.cells[cell].nb.forEach((b, k) => { if (this[track][cell] >> k & 1 && !(town && this.townAt.get(b) === town)) this.join(track, cell, b, false); });
      }
      for (const v of this.vehicles) if (v.path?.includes(cell) && MODE[this.modeOf(v)].track) Object.assign(v, { path: null, rest: 1 });
    }
    this.version++;
  }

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
    const id = this.next++, l = { id, mode: this.station(stops[0]).mode, stops, full: false, earned: 0, color: LINE_COLORS[this.lines.length % LINE_COLORS.length] };
    l.name = `Line ${id}`;
    this.lines.push(l);
    return l;
  }
  endLine(line) {
    for (const v of this.fleet(line)) this.sell(v);
    this.lines = this.lines.filter((l) => l !== line);
  }
  buy(line) {
    const { price } = MODE[line.mode];
    if (price > this.money) return null;
    this.book('Vehicles', -price);
    const v = { id: this.next++, line: line.id, at: this.fleet(line).length % line.stops.length, load: {}, path: null, s: 0, rest: 0.5 };
    this.vehicles.push(v);
    return v;
  }
  sell(v) {
    this.book('Vehicles', MODE[this.modeOf(v)].price / 2);
    this.vehicles = this.vehicles.filter((o) => o !== v);
  }

  // some line with a vehicle takes this cargo from this stop to one that wants it
  carries(line, s, cargo) {
    const { only } = MODE[line.mode];
    return (!only || only.includes(cargo)) && line.stops.some((id) => id !== s.id && this.station(id).takes.has(cargo));
  }
  served(s, cargo) { return this.lines.some((l) => l.stops.includes(s.id) && this.fleet(l).length && this.carries(l, s, cargo)); }

  unload(v, line, s) {
    let sum = 0;
    for (const [cargo, { n, from, day }] of Object.entries(v.load)) {
      if (from === s.id || !s.takes.has(cargo)) continue;
      const cells = this.angle(this.station(from)?.cell ?? s.cell, s.cell) * this.radius / 0.6, days = this.day + this.clock - day;
      const quick = Math.min(1.1, Math.max(0.4, 1.25 - days / (cells * 4 + 20)));
      sum += Math.round(n * cells * CARGO[cargo].rate * quick);
      this.delivered[cargo] = (this.delivered[cargo] ?? 0) + n; this.total += n;
      if (TOWN_TAKES.includes(cargo) && s.towns.length) s.towns[0].got = { ...s.towns[0].got, [cargo]: true };
      for (const d of s.industries) if (INDUSTRY[d.kind].takes.includes(cargo)) { d.stock[cargo] = (d.stock[cargo] ?? 0) + n; break; }
      delete v.load[cargo];
    }
    if (sum) { this.book('Fares', sum); line.earned += sum; this.onPay(s, sum); }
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
      if (cargo === 'Passengers') for (const t of s.towns) t.served = true;
    }
    return !line.full || !room || !some;
  }

  // each vehicle one step on. A stretch of track holds one vehicle each way: the next one waits behind it (after 6
  // seconds it squeezes by: a crowded track slows, it never locks)
  move(dt) {
    const busy = new Map();
    const key = (v, i) => `${this.line(v.line).mode} ${v.path[i]} ${v.path[i + 1]}`;
    for (const v of this.vehicles) if (v.path && v.s < v.path.length - 1) busy.set(key(v, Math.floor(v.s)), v);
    for (const v of this.vehicles) {
      const line = this.line(v.line), { speed, cars, track } = MODE[line.mode], s = this.station(line.stops[v.at]);
      if (!v.path) {   // at its stop
        v.rest -= dt;
        if (v.rest > 0) continue;
        if (!this.fill(v, line, s) && v.rest > -40) continue;
        const next = this.station(line.stops[(v.at + 1) % line.stops.length]), path = this.way(line.mode, s.cell, next.cell);
        v.lost = !path;
        if (!path) { v.rest = 3; continue; }
        if (track && busy.has(`${line.mode} ${path[0]} ${path[1]}`)) continue;
        Object.assign(v, { path, s: 0, held: 0 });
        busy.set(key(v, 0), v);
        continue;
      }
      const long = line.mode === 'plane' ? this.angle(...v.path) * this.radius / 0.6 : v.path.length - 1;   // (a plane's way: one stretch, as many cells long)
      const to = v.s + dt * speed / (line.mode === 'plane' ? long : 1), i = Math.floor(to), last = v.path.length - 1;
      if (track && i > Math.floor(v.s) && i < last) {
        const other = busy.get(key(v, i));
        if (other && other !== v && (v.held += dt) < 6) continue;
        busy.set(key(v, i), v);
      }
      v.s = to; v.held = 0;
      if (v.s < last + (cars - 1) * CAR) continue;   // (its last car in too)
      Object.assign(v, { path: null, s: 0, rest: 1.5, at: (v.at + 1) % line.stops.length });
      this.unload(v, line, this.station(line.stops[v.at]));
    }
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
    GOALS.forEach((goal, k) => {
      if (this.goals.includes(k) || !goal.done(this)) return;
      this.goals.push(k); this.book('Goals', BONUS); this.onGoal(goal, BONUS);
    });
  }
  newMonth() {
    this.book('Running', -this.vehicles.reduce((a, v) => a + MODE[this.modeOf(v)].upkeep, 0) - this.stations.length * 60);
    if (this.loan) this.book('Interest', -Math.round(this.loan * LOAN.interest));
    // a town grows with each kind of cargo it got; a mine or a farm, when its output is carried away
    for (const t of this.towns) {
      t.pop = Math.min(9000, Math.round(t.pop * (1.002 + 0.014 * Object.keys(t.got ?? {}).length)));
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
      const free = (c) => !this.townAt.has(c) && !this.industryAt.has(c) && !this.stationAt.has(c) && !this.rail[c] && !this.road[c] && !['sea', 'mountain'].includes(this.land[c]);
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
    this.money = 500000; this.month = {};
  }
}
export const CAR = 0.25;   // (from a car to the next, in cells)
