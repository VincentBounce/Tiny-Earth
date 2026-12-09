// The Earth's land: Natural Earth's outlines (1:110m, public domain: assets/earth), polygons of longitude and latitude.
// A point of the globe is land when it falls in one: a cell asks for its middle, so the coasts follow at any count of
// cells. The globe's y is the north; longitude 0 on its z, growing toward its x (east to the right, north up).
import * as THREE from 'three';

// a point of the unit sphere: its longitude and latitude, in degrees
const lonLat = (v) => [(Math.atan2(v.x, v.z) * 180) / Math.PI, (Math.asin(Math.max(-1, Math.min(1, v.y))) * 180) / Math.PI];

// a point of the unit sphere from its longitude and latitude, in degrees
export function fromLonLat(lon, lat) {
  const [a, b] = [lon, lat].map((d) => (d * Math.PI) / 180);
  return new THREE.Vector3(Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a));
}

// in a ring of [lon, lat]: a ray toward the east crosses it an odd number of times
function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < xi + ((y - yi) * (xj - xi)) / (yj - yi)) inside = !inside;
  }
  return inside;
}

// isLand(v): v a point of the unit sphere
export async function loadLand(url = 'assets/earth/ne_110m_land.geojson') {
  const polys = (await (await fetch(url)).json()).features.map(({ geometry: { coordinates: rings } }) => {
    const xs = rings[0].map((p) => p[0]), ys = rings[0].map((p) => p[1]);
    return { rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  return (v) => {
    const p = lonLat(v);
    return polys.some(({ rings, box: [x0, y0, x1, y1] }) =>
      p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1 && inRing(p, rings[0]) && !rings.slice(1).some((h) => inRing(p, h)));
  };
}
