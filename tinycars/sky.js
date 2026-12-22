// The sky: in Drive a dome round the camera, deep violet overhead to a warm glow at the horizon, brighter toward the sun,
// stars coming out up high; from space, stars all round. And clouds: low-poly puffs over the land, round the cities.
import * as THREE from 'three';
import { PALETTE, SOLID, paint, mesh } from './style.js';
import { R, rand, spot } from './world.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const DOME = 2500;            // the dome's radius round the camera, in Drive

// returns { dome, stars, space, moon, update(camera, up, sun) }: up the car's up, sun the sun's direction (unit vectors)
export function makeSky() {
  const uniforms = {
    up: { value: new THREE.Vector3(0, 1, 0) }, sun: { value: new THREE.Vector3(1, 0, 0) },
    zenith: { value: new THREE.Color(PALETTE.zenith) }, sky: { value: new THREE.Color(PALETTE.sky) },
    horizon: { value: new THREE.Color(PALETTE.horizon) }, glowC: { value: new THREE.Color(PALETTE.sun) },
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME, 48, 24), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 up, sun, zenith, sky, horizon, glowC; varying vec3 d;
      void main() {
        float e = dot(normalize(d), up), s = max(dot(normalize(d), sun), 0.0);
        vec3 c = mix(horizon, sky, smoothstep(0.0, 0.25, e));
        c = mix(c, zenith, smoothstep(0.25, 0.8, e));
        c += glowC * (pow(s, 12.0) * 0.9 + pow(s, 400.0) * 4.0) * smoothstep(-0.1, 0.2, e + 0.1);
        if (e < 0.0) c = horizon;
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  dome.renderOrder = -1;
  // the stars: points on a sphere, bright enough to glow; in Drive only those high up show (the dome's alpha below)
  const starsOn = (radius, n) => {
    const r = rand(7), pos = [], col = [];
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
      if (v.lengthSq() > 1 || v.lengthSq() < 0.01) { i--; continue; }
      v.normalize().multiplyScalar(radius); pos.push(v.x, v.y, v.z);
      const k = 0.6 + r() * r() * 2.4; col.push(k, k * (0.85 + r() * 0.15), k);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  };
  const stars = new THREE.Points(starsOn(DOME * 0.95, 1500), new THREE.ShaderMaterial({
    uniforms: { up: uniforms.up }, transparent: true, depthWrite: false, fog: false, vertexColors: true,
    vertexShader: 'uniform vec3 up; varying vec3 c; varying float a; void main() { c = color; a = smoothstep(0.2, 0.6, dot(normalize(position), up)); gl_PointSize = 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 c; varying float a; void main() { gl_FragColor = vec4(c, a); }',
  }));
  const space = new THREE.Points(starsOn(R * 12, 6000), new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, fog: false }));
  // (the moon: high up, across the sky from the sun)
  const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(45, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4eeff).multiplyScalar(1.6), fog: false }));
  return {
    dome, stars, space, moon,
    update(camera, up, sun) {
      dome.position.copy(camera.position); stars.position.copy(camera.position);
      moon.position.copy(camera.position).addScaledVector(up.clone().multiplyScalar(0.75).addScaledVector(sun, -0.6).normalize(), DOME * 0.9);
      uniforms.up.value.copy(up); uniforms.sun.value.copy(sun);
    },
  };
}

// clouds over the land near the cities (places: unit vectors), each a few puffs merged, lit by the sun
export function makeClouds(places, earth) {
  const r = rand(11), gs = [], white = new THREE.Color(0xf4eaff);
  for (const up of places) {
    const s = spot(up);
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = 140 + r() * 700, x = Math.cos(a) * d, z = Math.sin(a) * d, p = s.dir(x, z);
      const size = 6 + r() * 10, puffs = [];
      for (let j = 0; j < 4 + Math.floor(r() * 4); j++) {
        const k = size * (0.5 + r() * 0.6);
        puffs.push(paint(new THREE.IcosahedronGeometry(k, 1).scale(1, 0.7, 1).translate((r() - 0.5) * size * 2.2, (r() - 0.3) * k * 0.5, (r() - 0.5) * size), white));
      }
      const cloud = mergeGeometries(puffs);
      cloud.applyMatrix4(s.matrix(x, z, Math.max(earth.height(p), 0) + 45 + r() * 50, r() * 6));
      gs.push(cloud);
    }
  }
  const m = mesh(gs, SOLID);
  m.castShadow = false;
  return m;
}
