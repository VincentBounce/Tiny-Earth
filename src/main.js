// The page: the hands (mouse, fingers, keys), the panels, the clock. The rules are game.js's, the drawing view.js's.
import { Game, MODE, TRACK, GOALS, LOAN } from './game.js';
import { LAND, CARGO, INDUSTRY, TOWN_TAKES } from './world.js';
import { View } from './view.js';
import { el, tabs, button } from './ui.js';

const $ = (q) => document.querySelector(q);
const canvas = $('canvas'), view = new View(canvas), asked = new URLSearchParams(location.search);
const cash = (n) => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const SAVE = 'tiny-lines';
let game, speed = 1, tool = 'Look', tab = 'Map', chosen = null, stops = [], from = -1, hover = -1, follow = null;

// ============================================================================
// PART 1 — A GAME OPENED, KEPT
// ============================================================================
// (a link's own planet, ?seed= or ?demo, is never kept: it opens the same each time)
const linked = asked.has('seed') || asked.has('demo');
const keep = () => { if (!linked) localStorage.setItem(SAVE, JSON.stringify(game.save())); };

function open(seed, size, saved) {
  game = new Game(seed, size, saved);
  if (asked.has('demo')) game.demo();
  game.onPay = (s, sum) => { fare(s.cell, sum); sound(880, 0.05); };
  game.onGoal = (goal, bonus) => { news(`🏅 ${goal.name}: ${cash(bonus)}`); sound(660, 0.3); };
  chosen = null; stops = []; from = hover = -1; follow = null;
  body.replaceChildren();   // (another game's buttons, even if they read the same)
  view.open(game);
  names();
}
const newSeed = () => Math.floor(Math.random() * 99999) + 1;

/* ---- 1.1 Sounds ------------------------------------------------------------------------------------------------- */
let audio, loud = localStorage.getItem(`${SAVE}-sound`) !== 'Off';
addEventListener('pointerdown', () => { audio ??= new AudioContext(); });   // (a page may sound only once touched)
function sound(pitch, long) {
  if (!audio || !loud) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = 'triangle'; o.frequency.setValueAtTime(pitch, t); o.frequency.exponentialRampToValueAtTime(pitch * 1.5, t + long);
  g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long + 0.15);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + long + 0.2);
}

// ============================================================================
// PART 2 — TOOLS AND HANDS
// ============================================================================
const STOP_TOOLS = Object.fromEntries(Object.entries(MODE).map(([m, d]) => [d.stop, m]));
const TOOLS = [
  ['Look', '🔎', 'Drag to turn the planet, click a town, an industry or a stop'],
  ['Rail', '🛤️', 'Drag from cell to cell: the cheapest way, bridges and tunnels included'],
  ['Road', '🛣️', 'Drag from cell to cell: towns have their own streets to join'],
  ['Station', '🚉', 'For trains, 2 cells at most from what it serves'],
  ['Truck stop', '🚚', 'For trucks, 2 cells at most from what it serves'],
  ['Dock', '⚓', 'For ships, on the sea beside a shore or a rig'],
  ['Airport', '🛬', 'For planes, passengers and mail'],
  ['Line', '🔁', 'Click the stops in turn, then create the line'],
  ['Remove', '🧨', 'Click a stop or a track: nothing is paid back'],
  ['Raise', '🔼', 'Click: the ground one level up, the sea made land', 'R'],
  ['Lower', '🔽', 'Click: the ground one level down, a shore made sea', 'L'],
  ['Level', '🟰', 'Drag out from a cell: all around it brought to its height', 'E'],
];
const toolTabs = tabs($('#tools'), TOOLS.map(([value, icon, title, key], k) => ({ value, label: `${icon}\n${value}`, title: `${title} (${key ?? k + 1})` })), tool, setTool);
function setTool(t) {
  tool = t; toolTabs.set(t); from = -1; stops = [];
  canvas.classList.toggle('build', t !== 'Look');
  if (t === 'Line') setTab('Map');
  point();
}
const DIGS = { Raise: 1, Lower: -1 };
// what Raise, Lower or Level would do with the hand on this cell
const digAt = (cell) => (tool === 'Level' ? game.flatten(from < 0 ? cell : from, cell) : game.dig([cell], game.level[cell] + DIGS[tool]));
const track = () => (TRACK[tool.toLowerCase()] ? tool.toLowerCase() : null);

// what the cell under the hand would do: the cells lit, the words beside the hand
let plan = null;
function point(x, y) {
  const lit = [], tip = $('#tip');
  let text = '';
  plan = null;
  if (hover >= 0) {
    const mode = STOP_TOOLS[tool], t = track(), s = game.stationAt.get(hover);
    if (t && from >= 0) {
      plan = game.plan(t, from, hover);
      const ok = plan && plan.price <= game.money;
      for (const c of plan?.path ?? [from]) lit.push([c, ok ? 0xffffff : 0xe4572e]);
      text = !plan ? 'No way through' : ok ? cash(plan.price) : `${cash(plan.price)}: not enough money`;
    } else if (t) {
      const ok = game.open(t, hover);
      lit.push([hover, ok ? 0xffffff : 0xe4572e]);
      if (!ok) text = `No ${tool} on this cell`;
    } else if (mode) {
      const why = game.noStop(mode, hover) || (MODE[mode].stopPrice > game.money ? 'Not enough money' : ''), { towns, industries } = game.sites(hover);
      lit.push([hover, why ? 0xe4572e : 0xffffff]);
      if (!why) for (const c of [...towns.flatMap((w) => w.cells), ...industries.map((d) => d.cell)]) lit.push([c, 0xffe08a]);
      const only = MODE[mode].only, serves = [...towns.map((w) => w.name), ...(only ? [] : industries.map((d) => d.kind))];
      text = why || `${cash(MODE[mode].stopPrice)}\n${serves.length ? `Serves ${serves.join(', ')}` : 'Serves nothing here'}`;
    } else if (DIGS[tool] || tool === 'Level') {
      const { to, price, why } = plan = digAt(hover), no = why || (price > game.money ? `${cash(price)}: not enough money` : '');
      for (const c of to.keys()) lit.push([c, no ? 0xe4572e : 0xffffff]);
      if (tool === 'Level') lit.push([from < 0 ? hover : from, 0xffe08a]);
      text = no || (to.size ? cash(price) : from >= 0 && from !== hover ? 'Already level' : '');
    } else if (tool === 'Line') {
      if (s) { lit.push([hover, 0xffffff]); text = s.name; }
    } else if (tool === 'Remove') {
      const own = s || game.rail[hover] || game.road[hover];
      lit.push([hover, own ? 0xe4572e : 0xffffff]);
      if (s) text = `${s.name} and its lines`;
    }
  }
  for (const id of stops) lit.push([game.station(id).cell, 0xffe08a]);
  if (chosen) lit.push(...(chosen.cells ?? [chosen.cell]).map((c) => [c, 0xffe08a]));
  view.mark(lit);
  tip.hidden = !text; tip.textContent = text;
  if (x !== undefined) tip.style.transform = `translate(${Math.min(x + 16, innerWidth - 270)}px, ${Math.min(y + 16, innerHeight - 60)}px)`;
}

// a click on a cell
function act(cell) {
  const s = game.stationAt.get(cell), mode = STOP_TOOLS[tool];
  if (mode) {
    if (game.addStop(mode, cell)) sound(330, 0.08);
  } else if (tool === 'Line') {
    if (!s) return;
    if (stops.length && game.station(stops[0]).mode !== s.mode) return news(`This line is for ${MODE[game.station(stops[0]).mode].name}s`);
    if (stops.at(-1) !== s.id) stops.push(s.id);
    chosen = null;
  } else if (tool === 'Remove') {
    if (chosen && (chosen === s || chosen.stops)) chosen = null;
    game.clear(cell); sound(160, 0.1);
  } else if (DIGS[tool]) {
    if (game.shape(digAt(cell))) sound(tool === 'Raise' ? 300 : 200, 0.08);
  } else if (tool === 'Look') {
    chosen = s ?? game.townAt.get(cell) ?? game.industryAt.get(cell) ?? null;
    setTab('Map');
  }
}

/* ---- 2.1 Mouse and fingers -------------------------------------------------------------------------------------- */
// one finger or the left button: the tool; two fingers, the right button or Look: the planet turned
const hands = new Map();
let moved = 0;
const spread = () => { const [a, b] = [...hands.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  hands.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
  if (hands.size > 1) { from = -1; moved = 99; return point(); }
  moved = 0;
  hover = view.pick(e.clientX, e.clientY);
  if (e.button === 0 && hover >= 0 && (tool === 'Level' || (track() && game.open(track(), hover)))) from = hover;
  point(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', (e) => {
  const h = hands.get(e.pointerId);
  if (h) {
    const dx = e.clientX - h.x, dy = e.clientY - h.y, wide = hands.size === 2 && spread();
    h.x = e.clientX; h.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (wide) view.zoom(wide / spread());
    if (from < 0 && moved > 5) { follow = null; view.drag(dx / hands.size, dy / hands.size); }
  }
  const cell = view.pick(e.clientX, e.clientY);
  if (cell !== hover) hover = cell; else if (from >= 0) return;   // (the same cell: the same way)
  point(e.clientX, e.clientY);
});
const drop = (e) => {
  const h = hands.get(e.pointerId);
  hands.delete(e.pointerId);
  if (!h || e.type === 'pointercancel') { from = -1; return point(); }
  if (from >= 0) {
    if (plan && (tool === 'Level' ? game.shape(plan) : plan.path.length > 1 && game.lay(track(), plan))) sound(260, 0.08);
    from = -1;
  } else if (moved <= 5 && h.button === 0 && hover >= 0) act(hover);
  if (e.pointerType === 'touch') hover = -1;
  point(e.clientX, e.clientY);
};
canvas.addEventListener('pointerup', drop);
canvas.addEventListener('pointercancel', drop);
canvas.addEventListener('pointerleave', () => { if (!hands.size) { hover = -1; point(); } });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { e.preventDefault(); view.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });

/* ---- 2.2 Keys --------------------------------------------------------------------------------------------------- */
const down = new Set();
addEventListener('keydown', (e) => {
  if ($('dialog').open || e.metaKey || e.ctrlKey) return;
  down.add(e.key);
  // (a digit by its place on the keyboard: the same with or without shift, on every layout)
  const picked = TOOLS.find(([, , , key], k) => (key ? e.key.toUpperCase() === key : e.code === `Digit${k + 1}`));
  if (picked) setTool(picked[0]);
  if (e.key === 'Escape') setTool('Look');
  if (e.key === ' ') setSpeed(speed ? 0 : 1);
});
addEventListener('keyup', (e) => down.delete(e.key));
addEventListener('blur', () => down.clear());

// ============================================================================
// PART 3 — PANELS
// ============================================================================
/* ---- 3.1 The bar ------------------------------------------------------------------------------------------------ */
button($('#top'), '☰', 'New game, options and how to play', menu);
const money = el($('#top'), 'b'), date = el($('#top'), 'span');
const speeds = tabs($('#top'), [[0, '⏸', 'Pause'], [1, '×1', 'Normal speed'], [3, '×3', 'Fast'], [8, '×8', 'Very fast']].map(([value, label, title]) => ({ value, label, title })), speed, setSpeed);
function setSpeed(s) { speed = s; speeds.set(s); }

/* ---- 3.2 The side panel ----------------------------------------------------------------------------------------- */
const sideTabs = tabs($('#side'), [['Map', 'What you clicked on the planet'], ['Lines', 'Your lines, their vehicles and what they earned'], ['Money', 'The accounts and the loan'], ['Goals', 'What to try, each with a bonus']].map(([value, title]) => ({ value, label: value, title })), tab, setTab);
let body = el($('#side'), 'div');
body.id = 'body';
function setTab(t) { tab = t; sideTabs.set(t); panel(); }

const row = (p, a, b) => { const r = el(p, 'div', 'row'); el(r, 'span', '', a); el(r, 'span', '', b); };
const named = (c) => `${CARGO[c].icon} ${c}`;
const go = (cell) => { follow = null; view.goTo(cell, Math.min(view.look.far, 11)); };

function lineCard(p, l) {
  const { name, price, cap } = MODE[l.mode], fleet = game.fleet(l), lost = fleet.some((v) => v.lost);
  el(p, 'h2', 'dot', `${MODE[l.mode].icon} ${l.name}`).style.borderColor = hex(l.color);
  el(p, 'p', '', l.stops.map((id) => game.station(id).name).join(' → '));
  if (lost) el(p, 'p', '', '⚠️ The way is cut: join its stops again');
  row(p, `${name}s, ${cap} units each`, fleet.length);
  row(p, 'Earned', cash(l.earned));
  tabs(p, [{ value: false, label: 'Leave at once', title: 'A vehicle takes what waits and goes' }, { value: true, label: 'Full load', title: 'A vehicle waits to be full, 40 days at most' }], l.full, (v) => { l.full = v; });
  const b = el(p, 'div', 'btns');
  button(b, `Buy ${cash(price)}`, `One more ${name}`, () => { game.buy(l); panel(); }, price > game.money ? 'Not enough money' : '');
  button(b, `Sell ${cash(price / 2)}`, `One ${name} fewer`, () => { game.sell(fleet.at(-1)); panel(); }, fleet.length ? '' : 'No vehicle to sell');
  button(b, 'Follow', 'The camera goes with its first vehicle', () => { follow = fleet[0].id; view.look.far = Math.min(view.look.far, 7); }, fleet.length ? '' : 'No vehicle to follow');
  button(b, 'End line', 'Its vehicles are sold, its stops and tracks stay', () => { game.endLine(l); panel(); });
}

const PANELS = {
  Map(p) {
    if (tool === 'Line') {
      el(p, 'h2', '', 'New line');
      el(p, 'p', '', stops.length ? stops.map((id) => game.station(id).name).join(' → ') : 'Click your stops on the planet, in turn');
      const mode = stops.length && MODE[game.station(stops[0]).mode], why = game.noLine(stops) || (mode.price > game.money ? 'Not enough money' : '');
      if (stops.length > 1 && why) el(p, 'p', '', `⚠️ ${why}`);
      const b = el(p, 'div', 'btns');
      button(b, mode ? `Create with a ${mode.name}, ${cash(mode.price)}` : 'Create', 'The line starts at once', () => { const l = game.addLine(stops); game.buy(l); setTool('Look'); setTab('Lines'); sound(520, 0.15); }, why);
      button(b, 'Clear', 'Pick the stops again', () => { stops = []; point(); panel(); }, stops.length ? '' : 'Nothing picked yet');
      return;
    }
    if (!chosen) {
      el(p, 'h2', '', 'Your first line');
      for (const t of ['1. Station: one near each of two towns', '2. Rail: drag from one to the other', '3. Line: click both, then create it', 'Then carry wood, grain, ore, coal and oil to those who work them, and what they make to the towns']) el(p, 'p', '', t);
      return;
    }
    if (chosen.wait) {   // a stop
      el(p, 'h2', '', `${MODE[chosen.mode].icon} ${chosen.name}`);
      row(p, 'Serves', [...chosen.towns.map((t) => t.name), ...chosen.industries.map((d) => d.kind)].join(', ') || 'Nothing');
      row(p, 'Takes', [...chosen.takes].map(named).join('\n') || 'Nothing');
      for (const [c, n] of Object.entries(chosen.wait)) row(p, `${named(c)} waiting`, Math.floor(n));
      for (const l of game.lines.filter((l) => l.stops.includes(chosen.id))) lineCard(p, l);
    } else if (chosen.kind) {
      const { takes, makes } = INDUSTRY[chosen.kind];
      el(p, 'h2', '', chosen.kind);
      for (const c of takes) row(p, `Takes ${named(c)}`, `${Math.floor(chosen.stock[c] ?? 0)} in stock`);
      if (makes) row(p, `Makes ${named(makes)}`, takes.length ? `${Math.floor(chosen.out)} ready` : `${chosen.rate} a month`);
      el(p, 'p', 'note', !makes ? 'Burns all it is brought, and pays well for it' : takes.length ? 'Makes as much as it is brought' : 'Makes more while its output is carried away');
    } else {
      el(p, 'h2', '', chosen.name);
      row(p, 'People', chosen.pop.toLocaleString('en-US'));
      row(p, 'Passengers', `${Math.round(chosen.pop / 9)} a month`);
      for (const c of TOWN_TAKES) row(p, named(c), chosen.got?.[c] ? 'Came this month' : 'Wanted');
      el(p, 'p', 'note', 'Grows with each kind of cargo that comes in the month');
    }
    button(el(p, 'div', 'btns'), 'Go there', 'The camera over it', () => go(chosen.cell));
  },
  Lines(p) {
    if (!game.lines.length) el(p, 'p', '', 'No line yet: the Line tool makes one from your stops');
    for (const l of game.lines) lineCard(p, l);
  },
  Money(p) {
    for (const [title, book] of [['This month', game.month], ['Last month', game.last]]) {
      el(p, 'h2', '', title);
      for (const [what, n] of Object.entries(book)) row(p, what, cash(n));
      row(p, 'Balance', cash(Object.values(book).reduce((a, b) => a + b, 0)));
    }
    el(p, 'h2', '', 'Loan');
    row(p, 'Owed', cash(game.loan));
    const b = el(p, 'div', 'btns');
    button(b, `Borrow ${cash(LOAN.step)}`, `Interest: ${LOAN.interest * 100}% a month`, () => { game.borrow(); panel(); }, game.loan >= LOAN.max ? 'The bank lends no more' : '');
    button(b, `Repay ${cash(LOAN.step)}`, 'Less interest to pay', () => { game.repay(); panel(); }, !game.loan ? 'Nothing owed' : game.money < LOAN.step ? 'Not enough money' : '');
  },
  Goals(p) {
    GOALS.forEach(({ name, what }, k) => row(p, `${name}\n${what}`, game.goals.includes(k) ? '🏅' : '·'));
    row(p, 'Done', `${game.goals.length} of ${GOALS.length}`);
  },
};
// written anew when something it says changed, never under a button being pressed
let pressed = false;
addEventListener('pointerdown', () => { pressed = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => { pressed = false; }, true);
function panel() {
  const p = el(null, 'div');
  p.id = 'body';
  PANELS[tab](p);
  if (p.outerHTML === body.outerHTML) return;
  body.replaceWith(p); body = p;
}

/* ---- 3.3 The menu ----------------------------------------------------------------------------------------------- */
function menu() {
  const d = $('dialog');
  d.replaceChildren();
  el(d, 'h2', '', 'Tiny Lines');
  el(d, 'p', '', 'Join the towns and industries of a small round planet by rail, road, sea and air');
  const size = tabs(d, [[20, 'Small'], [32, 'Medium'], [44, 'Large']].map(([value, label]) => ({ value, label, title: `${(10 * value * value + 2).toLocaleString('en-US')} cells` })), game.size < 26 ? 20 : game.size < 38 ? 32 : 44, () => {});   // (another size, a link's or an older game's: the nearest)
  tabs(d, [{ value: true, label: 'Day and night', title: 'The sun goes round in two minutes' }, { value: false, label: 'Always day', title: 'The side you see is always lit' }], view.turning, (v) => { view.turning = v; });
  tabs(d, [{ value: true, label: 'Sound on', title: 'A note for each fare and each work' }, { value: false, label: 'Sound off', title: 'No sound' }], loud, (v) => { loud = v; localStorage.setItem(`${SAVE}-sound`, v ? 'On' : 'Off'); });
  tabs(d, [{ value: true, label: 'Rich picture', title: 'Lights glow, every point drawn' }, { value: false, label: 'Light picture', title: 'For a slower machine: no glow, fewer points' }], view.rich, (v) => { view.rich = v; localStorage.setItem(`${SAVE}-picture`, v ? 'Rich' : 'Light'); view.resize(); });
  el(d, 'p', 'note', 'Turn: a drag with Look, the right button, two fingers or the arrows. Zoom: the wheel or a pinch. Tools: 1 to 9, R, L and E. Space: pause. The game is kept in this browser.');
  const b = el(d, 'div', 'btns');
  button(b, 'Back to the game', 'Close this menu', () => d.close());
  button(b, 'New planet', 'The game under way is lost', () => {
    d.close();
    if (linked) location.href = location.pathname; else { open(newSeed(), size.value); keep(); panel(); }
  });
  d.showModal();
}

/* ---- 3.4 Names, fares, news ------------------------------------------------------------------------------------- */
let labels = [];
const place = (e, cell, lift) => {
  const at = view.onScreen(cell, lift);
  e.hidden = !at;
  if (at) e.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -100%)`;
};
function names() {
  $('#names').replaceChildren();
  labels = [...game.towns.map((t) => ({ of: t, e: el($('#names'), 'div', 'town') })), ...game.industries.map((d) => ({ of: d, e: el($('#names'), 'div', 'site', d.kind) }))];
}
function fare(cell, sum) {
  if (document.hidden || labels.length > 120) return;
  const e = el($('#names'), 'div', 'fare', `+${cash(sum)}`), label = { cell, e, age: 0 };
  labels.push(label);
}
function drawNames(dt) {
  labels = labels.filter((l) => {
    if (l.age === undefined) {
      if (l.of.pop) l.e.textContent = `${l.of.name} ${l.of.pop.toLocaleString('en-US')}`;
      if (l.of.kind && view.now.far > 15) l.e.hidden = true; else place(l.e, l.of.cell, 0.45);
      return true;
    }
    l.age += dt;
    place(l.e, l.cell, 0.3 + l.age * 0.4);
    l.e.style.opacity = 1.6 - l.age;
    if (l.age > 1.6) l.e.remove();
    return l.age <= 1.6;
  });
}
let newsEnd = 0;
function news(text) { $('#news').textContent = text; $('#news').hidden = false; newsEnd = performance.now() + 4000; }

// ============================================================================
// PART 4 — THE CLOCK
// ============================================================================
let shown = 0, before = performance.now(), said = 0, kept = before;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (t - before) / 1000);
  before = t;
  if (!$('dialog').open) for (let left = dt * speed; left > 0; left -= 0.05) game.tick(Math.min(0.05, left));
  const key = (a, b) => (down.has(b) ? 1 : 0) - (down.has(a) ? 1 : 0), dx = key('ArrowLeft', 'ArrowRight'), dy = key('ArrowUp', 'ArrowDown');
  if (dx || dy) { follow = null; view.drag(-dx * dt * 700, -dy * dt * 700); }
  if (follow) {
    const p = view.places?.get(follow)?.clone().normalize();
    if (p) view.aim(Math.atan2(p.x, p.z), Math.asin(p.y), view.look.far); else follow = null;
  }
  view.frame(dt, $('dialog').open ? 0 : dt * Math.min(speed, 3));
  drawNames(dt);
  // the money runs to its new figure
  shown = Math.abs(game.money - shown) < 1 ? game.money : shown + (game.money - shown) * Math.min(1, dt * 8);
  money.textContent = cash(shown);
  if (t - said > 400) {
    said = t;
    date.textContent = `Year ${Math.floor(game.day / 360) + 1}, month ${Math.floor(game.day / 30) % 12 + 1}`;
    if (!pressed) panel();
  }
  if (t > newsEnd) $('#news').hidden = true;
  if (t - kept > 10000) { kept = t; keep(); }
}

addEventListener('resize', () => view.resize());
addEventListener('pagehide', keep);
view.rich = localStorage.getItem(`${SAVE}-picture`) !== 'Light';
view.resize();
const saved = !linked && JSON.parse(localStorage.getItem(SAVE) ?? 'null');
if (saved) open(saved.seed, saved.size, saved);
else open(Number(asked.get('seed')) || (linked ? 7 : newSeed()), Math.min(48, Math.max(10, Number(asked.get('size')) || 32)));
if (asked.has('far')) view.look.far = Number(asked.get('far'));
if (asked.has('sun')) view.sunAngle = view.look.lon + Number(asked.get('sun'));
if (asked.has('tab') && PANELS[asked.get('tab')]) setTab(asked.get('tab')); else panel();
window.tiny = { get game() { return game; }, view };   // (for the checks from a console)
requestAnimationFrame(frame);
