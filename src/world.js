// The world's measures and frames: the globe's radius, a point's longitude and latitude, the flat frame round a spot
// (east, up, south) and a smooth noise, shared by every part.
// The globe's y is the north; longitude 0 on its z, growing toward its x (east to the right, north up).
import * as THREE from 'three';

export const R = 3600;          // the globe's radius, in the world's units (a car 2.2 long, a floor 1.1 high)

// a point of the unit sphere: its longitude and latitude, in degrees; and back
export const lonLat = (v) => [(Math.atan2(v.x, v.z) * 180) / Math.PI, (Math.asin(THREE.MathUtils.clamp(v.y, -1, 1)) * 180) / Math.PI];
export function fromLonLat(lon, lat) {
  const [a, b] = [lon, lat].map((d) => (d * Math.PI) / 180);
  return new THREE.Vector3(Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a));
}

// the flat frame round a spot (up, on the unit sphere): x its east, z its south, y up. dir(x, z): the unit sphere's
// point under (x, z) (world units); xz(p): back; matrix(x, z, h, turn): a thing's frame there, h over R, turned about up
export function spot(up) {
  const east = new THREE.Vector3(0, 1, 0).cross(up).normalize(), south = east.clone().cross(up);
  const dir = (x, z) => up.clone().addScaledVector(east, x / R).addScaledVector(south, z / R).normalize();
  return {
    up, east, south, dir,
    xz: (p) => { const d = p.dot(up); return [(R * p.dot(east)) / d, (R * p.dot(south)) / d]; },
    matrix(x, z, h, turn = 0) {
      const p = dir(x, z), e = east.clone().addScaledVector(p, -east.dot(p)).normalize(), s = e.clone().cross(p);
      return new THREE.Matrix4().makeBasis(e, p, s).multiply(new THREE.Matrix4().makeRotationY(turn)).setPosition(p.multiplyScalar(R + h));
    },
  };
}

// a smooth 3D value noise in [0, 1], and its sum over three octaves; rand(seed): numbers in [0, 1) drawn from a seed
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), s = (t) => t * t * (3 - 2 * t);
  const fx = s(x - ix), fy = s(y - iy), fz = s(z - iz), L = THREE.MathUtils.lerp, at = (a, b, c) => hash(ix + a, iy + b, iz + c);
  return L(L(L(at(0, 0, 0), at(1, 0, 0), fx), L(at(0, 1, 0), at(1, 1, 0), fx), fy), L(L(at(0, 0, 1), at(1, 0, 1), fx), L(at(0, 1, 1), at(1, 1, 1), fx), fy), fz);
}
export const fbm = (v, f) => (noise(v.x * f, v.y * f, v.z * f) * 4 + noise(v.x * f * 2.3, v.y * f * 2.3, v.z * f * 2.3) * 2 + noise(v.x * f * 5.1, v.y * f * 5.1, v.z * f * 5.1)) / 7;
export function rand(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}
