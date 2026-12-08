// The cities' monuments, low-poly, standing on y = 0 at the origin, each { solid, glow, r }: its shapes, those that glow
// (lights, clock faces), the radius the car keeps out of.
import * as THREE from 'three';
import { PALETTE, glow, box, frustum, prism, lathe, beam, quad } from './style.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// the Eiffel Tower: four legs to a first floor, four to a second, a tapering top and its spire; gold lights up its edges
function eiffel() {
  const bronze = 0x9a6b4f, solid = [], lights = [], gold = glow(0xffc46b, 2.6);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    solid.push(beam(V(sx * 5.6, 0, sz * 5.6), V(sx * 2.7, 7, sz * 2.7), 1.3, bronze));
    solid.push(beam(V(sx * 2.6, 7.6, sz * 2.6), V(sx * 1.25, 15, sz * 1.25), 0.8, bronze));
    for (let t = 0; t <= 1; t += 0.125) {
      lights.push(box(0.22, 0.22, 0.22, gold, sx * (5.6 - 2.9 * t) * 1.08, 7 * t, sz * (5.6 - 2.9 * t) * 1.08));
      lights.push(box(0.18, 0.18, 0.18, gold, sx * (2.6 - 1.35 * t) * 1.15, 7.6 + 7.4 * t, sz * (2.6 - 1.35 * t) * 1.15));
    }
  }
  // (its arches: a beam across each side under the first floor)
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const c = Math.cos(a), s = Math.sin(a);
    solid.push(beam(V(c * 4 - s * 4, 3.6, s * 4 + c * 4), V(c * 4 + s * 4, 3.6, s * 4 - c * 4), 0.5, bronze));
  }
  solid.push(box(7.4, 0.7, 7.4, bronze, 0, 7), box(3.6, 0.5, 3.6, bronze, 0, 15));
  solid.push(frustum(2.6, 10.5, 2.6, 0.25, bronze, 0, 15.5), box(0.9, 1, 0.9, bronze, 0, 26), prism(0.12, 3.5, 6, 0.3, bronze, 0, 27));
  for (let y = 16; y < 26; y += 1.3) {
    const w = (2.6 - ((y - 15.5) / 10.5) * 1.95) / 2 + 0.05;
    for (const [x, z] of [[w, w], [w, -w], [-w, w], [-w, -w]]) lights.push(box(0.16, 0.16, 0.16, gold, x, y, z));
  }
  lights.push(box(0.6, 0.6, 0.6, glow(0xfff2c0, 4), 0, 30.4));
  return { solid, glow: lights, r: 6.4 };
}

// Big Ben: a tall tower, its four clock faces lit, its belfry and spire; Parliament's long front beside it
function bigben() {
  const stone = 0xd8bf86, roof = 0x4b5a6a, solid = [], lights = [];
  solid.push(box(3.4, 15, 3.4, stone), box(3.9, 4.2, 3.9, stone, 0, 15), box(3.4, 2.2, 3.4, stone, 0, 19.2));
  solid.push(frustum(3.4, 5.2, 3.4, 0.05, roof, 0, 21.4), prism(0.1, 1.6, 6, 0.2, 0xe7c25a, 0, 26.6));
  for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const face = quad(2.4, 2.4, glow(0xfff1c8, 2.4), 0, 17.1, 1.97).rotateY(a), hand = quad(0.18, 1, PALETTE.dark, 0, 17.4, 1.99).rotateY(a);
    lights.push(face); solid.push(hand);
    for (let y = 1.5; y < 14; y += 1.6) lights.push(quad(0.5, 0.9, glow(PALETTE.window, 2), 0, y, 1.72).rotateY(a));
  }
  // (Parliament: a long front with small towers)
  solid.push(box(13, 4.5, 3.6, stone, -2, 0, 5), frustum(13, 1.4, 3.6, 0.6, roof, -2, 4.5, 5));
  for (let x = -8; x <= 4; x += 3) {
    solid.push(box(0.9, 6.5, 0.9, stone, x, 0, 6.9), frustum(0.9, 1.2, 0.9, 0.05, roof, x, 6.5, 6.9));
    for (let y = 0.8; y < 4; y += 1.3) lights.push(quad(0.5, 0.7, glow(PALETTE.window, 2), x + 1.4, y, 6.82));
  }
  return { solid, glow: lights, r: 3.2 };
}

// the Colosseum: an oval of three storeys of arches, lit from within; its arena inside
function colosseum() {
  const stone = 0xe6d2a8, solid = [], lights = [], n = 28, A = 7.2, B = 5.6;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    const p = (a, k) => V(Math.cos(a) * A * k, 0, Math.sin(a) * B * k);
    // (a piece of its wall: the outer face, one storey lower on its broken side)
    const h = i > n * 0.55 && i < n * 0.8 ? 5.2 : 7.4;
    const a = p(a0, 1), b = p(a1, 1), mid = a.clone().add(b).multiplyScalar(0.5), len = a.distanceTo(b), turn = -Math.atan2(b.z - a.z, b.x - a.x);
    solid.push(box(len + 0.05, h, 1.1, stone).rotateY(turn).translate(mid.x, 0, mid.z));
    // (its arches, lit from within: on the wall's outer face, along its normal)
    const nx = Math.cos(am) / A, nz = Math.sin(am) / B, k = Math.hypot(nx, nz), c = p(am, 1).add(V(nx / k, 0, nz / k).multiplyScalar(0.57));
    for (let s = 0; s < (h > 6 ? 3 : 2); s++)
      lights.push(quad(len * 0.5, 1.4, glow(0xffb45e, 2.2), 0, 1.2 + s * 2.3, 0).rotateY(Math.atan2(nx, nz)).translate(c.x, 0, c.z));
    solid.push(box(len + 0.05, 0.3, 1.3, 0xd2bd94).rotateY(turn).translate(mid.x, h, mid.z));
  }
  solid.push(prism(1, 0.3, 28, 1, 0xd9b37a).scale(A * 0.62, 1, B * 0.62));
  solid.push(prism(1, 3, 28, 1, 0xc9b28d).scale(A * 0.86, 1, B * 0.86));
  return { solid, glow: lights, r: 7.8 };
}

// Saint Basil's: a tall tent-roofed tower among smaller ones, each crowned with a striped onion dome
function basil() {
  const brick = 0xc4513f, cream = 0xf1e2c8, solid = [], lights = [];
  const onion = (r, y, x, z, color) => lathe([[0.01, 0], [r * 0.8, 0.2 * r], [r * 1.25, 0.8 * r], [r, 1.5 * r], [r * 0.35, 2.2 * r], [0.05, 2.9 * r]], 8, color, x, y, z);
  solid.push(prism(1.6, 9, 8, 1, brick), prism(1.4, 1, 8, 1, cream, 0, 9), prism(1.4, 6, 8, 0.12, 0x3f8a5a, 0, 10), onion(0.5, 16, 0, 0, 0xe8b84a));
  const colors = [0x2f7fc8, 0x3fa35a, 0xe8b84a, 0xd9473c, 0x7a4fb0, 0x2fa8a0, 0xe86a3c, 0x3f8a5a];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, d = i % 2 ? 3.2 : 4.3, h = i % 2 ? 6 : 4.5, x = Math.cos(a) * d, z = Math.sin(a) * d, r = i % 2 ? 0.95 : 1.15;
    solid.push(prism(r, h, 8, 1, i % 2 ? cream : brick, x, 0, z), onion(r * 1.05, h, x, z, colors[i]));
    for (let y = 1; y < h - 1; y += 1.6) lights.push(quad(0.35, 0.7, glow(PALETTE.window, 2), 0, y, r + 0.03).rotateY(Math.PI / 2 - a).translate(x, 0, z));
  }
  return { solid, glow: lights, r: 5.6 };
}

// the Empire State Building: its setbacks, its windows lit, its top in coloured light and its mast
function empire() {
  const stone = 0xc9c1b4, solid = [], lights = [];
  const sections = [[12, 6], [9, 24], [7, 6], [5.4, 4], [3.6, 3]];
  let y = 0;
  for (const [w, h] of sections) {
    solid.push(box(w, h, w, stone, 0, y));
    for (let a = 0; a < 4; a++) for (let f = 0.6; f < h - 0.3; f += 1.1) for (let x = -w / 2 + 0.7; x < w / 2 - 0.4; x += 1.1)
      if (Math.sin(x * 12.9 + f * 78.2 + y * 3.1 + a) > -0.2) lights.push(quad(0.45, 0.6, glow(PALETTE.window, 2.2), x, y + f, w / 2 + 0.02).rotateY((a * Math.PI) / 2));
    y += h;
  }
  lights.push(prism(1.5, 3, 8, 0.6, glow(0xb38cff, 2.4), 0, y), prism(0.9, 2, 8, 0.5, glow(0xff8ad8, 2.4), 0, y + 3));
  solid.push(prism(0.15, 7, 6, 0.3, 0xdedede, 0, y + 5));
  lights.push(box(0.35, 0.35, 0.35, glow(PALETTE.red, 5), 0, y + 12));
  return { solid, glow: lights, r: 7 };
}

export const LANDMARKS = { eiffel, bigben, colosseum, basil, empire };
