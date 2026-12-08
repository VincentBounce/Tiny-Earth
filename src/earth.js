// The Earth: a smooth globe, its land drawn from Natural Earth's outlines (1:110m, public domain: assets/earth) into a
// map of longitude and latitude, the cities' grounds added to it as discs of land; that map blurred, the ground's
// height. The sea a sphere of radius R; the land rises over it, gently, from its coasts.
// The globe's y is the north; longitude 0 on its z, growing toward its x (east to the right, north up).
import * as THREE from 'three';

const W = 2048, H = 1024;      // the map, in pixels (a pixel about 20 km)
const BLUR = 5;                // the coasts' slope, in the map's pixels
const LOW = -0.8, HIGH = 0.9;  // the ground's height over the sea, all sea and all land (the coast at the map's middle)

// a point of the unit sphere: its longitude and latitude, in degrees; and back
export const lonLat = (v) => [(Math.atan2(v.x, v.z) * 180) / Math.PI, (Math.asin(THREE.MathUtils.clamp(v.y, -1, 1)) * 180) / Math.PI];
export function fromLonLat(lon, lat) {
  const [a, b] = [lon, lat].map((d) => (d * Math.PI) / 180);
  return new THREE.Vector3(Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a));
}
// a smooth 3D value noise in [0, 1], and its sum over three octaves
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), s = (t) => t * t * (3 - 2 * t);
  const fx = s(x - ix), fy = s(y - iy), fz = s(z - iz), L = THREE.MathUtils.lerp, at = (a, b, c) => hash(ix + a, iy + b, iz + c);
  return L(L(L(at(0, 0, 0), at(1, 0, 0), fx), L(at(0, 1, 0), at(1, 1, 0), fx), fy), L(L(at(0, 0, 1), at(1, 0, 1), fx), L(at(0, 1, 1), at(1, 1, 1), fx), fy), fz);
}
const fbm = (v, f) => (noise(v.x * f, v.y * f, v.z * f) * 4 + noise(v.x * f * 2.3, v.y * f * 2.3, v.z * f * 2.3) * 2 + noise(v.x * f * 5, v.y * f * 5, v.z * f * 5)) / 7;
const toMap = ([lon, lat]) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];

// discs: [lon, lat, radius in degrees], the cities' grounds. Returns { height(v) (over R), land(v), mesh(R) }
export async function loadEarth(discs) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  for (const { geometry: { coordinates: rings } } of (await (await fetch('assets/earth/ne_110m_land.geojson')).json()).features) {
    g.beginPath();
    for (const ring of rings) ring.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...toMap(p)));
    g.fill('evenodd');
  }
  for (const [lon, lat, r] of discs) {
    const [x, y] = toMap([lon, lat]);
    g.beginPath(); g.ellipse(x, y, (r / 360) * W / Math.cos((lat * Math.PI) / 180), (r / 180) * H, 0, 0, 2 * Math.PI); g.fill();
  }
  const blurred = document.createElement('canvas'); blurred.width = W; blurred.height = H;
  const b = blurred.getContext('2d', { willReadFrequently: true });
  b.fillStyle = '#000'; b.fillRect(0, 0, W, H); b.filter = `blur(${BLUR}px)`; b.drawImage(cv, 0, 0);
  const sharp = g.getImageData(0, 0, W, H).data, soft = b.getImageData(0, 0, W, H).data;
  // a map's value at a point, between its pixels
  const sample = (data, v) => {
    const [x, y] = toMap(lonLat(v)), x0 = Math.floor(x - 0.5), y0 = THREE.MathUtils.clamp(Math.floor(y - 0.5), 0, H - 2), fx = x - 0.5 - x0, fy = y - 0.5 - y0;
    const at = (i, j) => data[(((i % W) + W) % W + j * W) * 4] / 255;
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(x0, y0), at(x0 + 1, y0), fx), THREE.MathUtils.lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
  };
  const height = (v) => LOW + (HIGH - LOW) * THREE.MathUtils.smoothstep(sample(soft, v), 0, 1);
  return {
    height,
    land: (v) => sample(sharp, v) > 0.5 || height(v) > 0,
    // the ground and the sea, on a globe of radius R: the ground's colour by its height (sand by the sea), its latitude
    // (snow toward the poles) and a little noise
    mesh(R) {
      const ground = new THREE.IcosahedronGeometry(1, 150), pos = ground.attributes.position, col = [], v = new THREE.Vector3(), c = new THREE.Color();
      const sand = new THREE.Color(0xe3cf98), grass = new THREE.Color(0x8cc063), forest = new THREE.Color(0x4f8a45), dry = new THREE.Color(0xc9b27a), snow = new THREE.Color(0xf2f5f8);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).normalize();
        const h = height(v), lat = Math.abs(lonLat(v)[1]);
        // grass, woods in patches, dry toward the tropics' deserts (latitudes 15 to 32), sand by the sea, snow by the poles
        c.copy(grass).lerp(forest, THREE.MathUtils.smoothstep(fbm(v, 9), 0.45, 0.6));
        c.lerp(dry, Math.max(0, 1 - Math.abs(lat - 24) / 10) * THREE.MathUtils.smoothstep(fbm(v, 4), 0.35, 0.5));
        c.lerp(sand, 1 - THREE.MathUtils.smoothstep(h, 0.1, 0.3));
        c.lerp(snow, THREE.MathUtils.smoothstep(lat, 60, 70));
        col.push(c.r, c.g, c.b);
        v.multiplyScalar(R + h); pos.setXYZ(i, v.x, v.y, v.z);
      }
      ground.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      ground.computeVertexNormals();
      const group = new THREE.Group();
      const land = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
      land.receiveShadow = true;
      group.add(land);
      // (the sea on the ground's own grid: their facets alike, the coast where the ground's height crosses 0)
      group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(R, 150), new THREE.MeshStandardMaterial({ color: 0x2f74b0, roughness: 0.45 })));
      return group;
    },
  };
}
