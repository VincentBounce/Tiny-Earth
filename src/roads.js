// The roads: links between neighbouring cells. In each cell a road runs from the middle of each linked edge: two edges,
// one curve between them through the cell's middle (straight, gentle or sharp, from where they are); one edge, a dead end
// at the middle; more, each edge to the middle (a crossing). A link is kept in both cells, as the edge's index.
import * as THREE from 'three';

const LIFT = 0.18;       // the road over the ground (land at R; over the sea, a bridge)
const STEPS = 14;        // a curve's points
const KEY = 'hexworld.roads';   // (and the count of cells: another count, other ids)

export function makeRoads(cells, R) {
  const links = cells.map(() => new Set());
  const paths = cells.map(() => []);     // each cell's road curves, as drawn (points on the unit sphere)
  const edgeLength = cells.find((c) => !c.pent).corners[0].distanceTo(cells.find((c) => !c.pent).corners[1]) * R;
  const WIDTH = edgeLength * 0.6;
  const road = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x3b3e46, roughness: 0.85 }));
  const paint = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xf1ead2, roughness: 0.6 }));
  road.add(paint);

  const edgeMiddle = (cell, k) => cell.corners[k].clone().add(cell.corners[(k + 1) % cell.corners.length]).multiplyScalar(0.5);
  // an edge's way, from its first corner to its second: the same line in both its cells
  const edgeWay = (cell, k) => cell.corners[(k + 1) % cell.corners.length].clone().sub(cell.corners[k]).normalize();
  // a quadratic curve from a through c to b, on the sphere
  const curve = (a, c, b) => Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    return a.clone().multiplyScalar((1 - t) ** 2).addScaledVector(c, 2 * t * (1 - t)).addScaledVector(b, t * t).normalize();
  });
  // a ribbon of a width along points on the unit sphere, at radius r; dashes: every other piece only. ends: at each end
  // on an edge, the edge's way: the ribbon's end lies along the edge, the same in both cells, so that they meet edge to edge
  function ribbon(out, pts, ends, width, r, dashes) {
    const last = pts.length - 1;
    for (let i = 0; i < last; i++) {
      if (dashes && i % 2) continue;
      const quad = [i, i + 1].map((n) => {
        const p = pts[n], t = pts[Math.min(n + 1, last)].clone().sub(pts[Math.max(n - 1, 0)]);
        const s = p.clone().cross(t).normalize(), edge = n === 0 ? ends[0] : n === last ? ends[1] : null;
        if (edge) s.copy(edge.clone().multiplyScalar(Math.sign(edge.dot(s))));
        s.multiplyScalar(width / 2 / R);
        return [p.clone().add(s).normalize().multiplyScalar(r), p.clone().sub(s).normalize().multiplyScalar(r)];
      });
      const [[a, b], [c, d]] = quad;
      for (const v of [a, b, c, c, b, d]) out.push(v.x, v.y, v.z);
    }
  }
  function rebuild() {
    const asphalt = [], lines = [];
    cells.forEach((cell, id) => {
      const edges = [...links[id]].sort((a, b) => a - b);
      const ends = edges.length === 2 ? [[edgeWay(cell, edges[0]), edgeWay(cell, edges[1])]] : edges.map((k) => [edgeWay(cell, k), null]);
      paths[id] = edges.length === 2
        ? [curve(edgeMiddle(cell, edges[0]), cell.center, edgeMiddle(cell, edges[1]))]
        : edges.map((k) => curve(edgeMiddle(cell, k), cell.center, cell.center));
      paths[id].forEach((p, n) => {
        ribbon(asphalt, p, ends[n], WIDTH, R + LIFT, false);
        ribbon(lines, p, ends[n], WIDTH * 0.07, R + LIFT + 0.02, true);
      });
    });
    for (const [mesh, pos] of [[road, asphalt], [paint, lines]]) {
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BufferGeometry();
      mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      mesh.geometry.computeVertexNormals();
    }
  }
  const save = () => localStorage.setItem(`${KEY}.${cells.length}`, JSON.stringify(cells.flatMap((c) => [...links[c.id]].filter((k) => c.id < c.nb[k]).map((k) => [c.id, c.nb[k]]))));

  // a link between two neighbours (no road on a rock); true when it changed
  function link(a, b, on) {
    const k = cells[a].nb.indexOf(b);
    if (k < 0 || (on && (cells[a].pent || cells[b].pent)) || links[a].has(k) === on) return false;
    const j = cells[b].nb.indexOf(a);
    if (on) { links[a].add(k); links[b].add(j); } else { links[a].delete(k); links[b].delete(j); }
    return true;
  }
  return {
    mesh: road,
    LIFT,
    // whether a point (on the unit sphere) of a cell is on its road: within half the road's width of a curve's point
    onRoad(id, p) {
      const reach = (WIDTH / 2 / R) ** 2;
      return paths[id].some((curve) => curve.some((q) => q.distanceToSquared(p) < reach));
    },
    // a place on the first road: its cell, a point on its curve and the curve's way there (null without any road)
    start() {
      const id = links.findIndex((s) => s.size > 0);
      if (id < 0) return null;
      const c = paths[id][0], i = STEPS >> 1;
      return { cell: cells[id], at: c[i], way: c[i + 1].clone().sub(c[i - 1]) };
    },
    // a stroke from cell a to its neighbour b: laid (on) or taken off
    stroke(a, b, on) { if (link(a, b, on)) { rebuild(); save(); } },
    // every road of a cell taken off
    clearCell(a) { if ([...links[a]].map((k) => link(a, cells[a].nb[k], false)).some(Boolean)) { rebuild(); save(); } },
    clear() { links.forEach((s) => s.clear()); rebuild(); save(); },
    load() {
      for (const [a, b] of JSON.parse(localStorage.getItem(`${KEY}.${cells.length}`) || '[]')) link(a, b, true);
      rebuild();
    },
  };
}
