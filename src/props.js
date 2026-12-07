// The props: sprite stacks from the catalogue (Mini Mike's Metro Minis, by Mike Judge, CC BY 4.0: assets/mmmm) set on
// tiles, one per tile, turned by sixths of a turn; never on the sea nor on a rock; kept in localStorage.
import * as THREE from 'three';
import { tangentFrame } from './hexsphere.js';
import { loadStack, stackView } from './stack.js';

const KEY = 'hexworld.props';
// the catalogue, by group: its files' names in assets/mmmm
export const CATALOGUE = {
  Trees: ['obj_tree1', 'obj_tree1a', 'obj_tree1b', 'obj_tree1c', 'obj_tree2', 'obj_tree2a', 'obj_tree2b', 'obj_tree2c', 'obj_tree3', 'obj_tree4'],
  Houses: ['obj_house1', 'obj_house2', 'obj_house3', 'obj_house4', 'obj_house5', 'obj_house6', 'obj_house8'],
  Stores: ['obj_store01', 'obj_store02', 'obj_store03', 'obj_store04', 'obj_store05', 'obj_store06'],
  Street: ['obj_stlight1', 'obj_trlight1', 'obj_busstop', 'obj_bench1', 'obj_fence1', 'obj_fountain', 'obj_statue1',
    'obj_hydrant', 'obj_mailbox', 'obj_trashcan1', 'obj_cone1', 'obj_celltower'],
  Vehicles: ['veh_car1', 'veh_car2', 'veh_car3', 'veh_car4', 'veh_car5', 'veh_cab1', 'veh_police1', 'veh_bus'],
  Animals: ['mob_dog1', 'mob_cat1'],
};

// every stack of the catalogue, by name
export async function loadCatalogue() {
  const names = Object.values(CATALOGUE).flat();
  const stacks = await Promise.all(names.map((n) => loadStack(n, `assets/mmmm/${n}.vox`)));
  return new Map(stacks.map((s) => [s.name, s]));
}

export function makeProps(cells, R, stacks) {
  const group = new THREE.Group(), placed = new Map();   // cell id → { name, turn, view }
  // a view set on a cell's middle, its front turned by sixths of a turn from east
  function setOn(view, cell, turn) {
    const { east, north } = tangentFrame(cell.center), a = (turn * Math.PI) / 3;
    view.pose(cell.center.clone().multiplyScalar(R + Math.max(cell.height, 0)), east.multiplyScalar(Math.cos(a)).addScaledVector(north, Math.sin(a)), cell.center);
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify([...placed].map(([id, p]) => [id, p.name, p.turn])));
  const allowed = (cell) => !cell.pent && cell.kind !== 'sea';
  function put(id, name, turn) {
    remove(id, false);
    const view = stackView(stacks.get(name));
    setOn(view, cells[id], turn);
    group.add(view.sprite);
    placed.set(id, { name, turn, view });
  }
  function remove(id, keep = true) {
    const p = placed.get(id);
    if (!p) return false;
    group.remove(p.view.sprite); p.view.sprite.material.map.dispose(); placed.delete(id);
    if (keep) save();
    return true;
  }
  // the object about to be set, seen through on the tile under the pointer: one view a stack, made when first shown
  const ghosts = new Map();
  let ghost = null;
  const ghostOf = (name) => {
    if (!ghosts.has(name)) {
      const v = stackView(stacks.get(name));
      Object.assign(v.sprite.material, { transparent: true, opacity: 0.55 });
      group.add(v.sprite); ghosts.set(name, v);
    }
    return ghosts.get(name);
  };
  return {
    group, allowed,
    place(cell, name, turn) { if (allowed(cell)) { put(cell.id, name, turn); save(); } },
    remove,
    clear() { for (const id of [...placed.keys()]) remove(id, false); save(); },
    load() { for (const [id, name, turn] of JSON.parse(localStorage.getItem(KEY) || '[]')) if (stacks.has(name)) put(id, name, turn); },
    // the ghost on a cell (null: hidden)
    showGhost(cell, name, turn) {
      ghost = cell && allowed(cell) ? ghostOf(name) : null;
      for (const v of ghosts.values()) v.sprite.visible = v === ghost;
      if (ghost) setOn(ghost, cell, turn);
    },
    // every view redrawn as the camera sees it
    update(camera) {
      for (const p of placed.values()) p.view.update(camera);
      ghost?.update(camera);
    },
  };
}
