// Google's Photorealistic 3D Tiles (the Map Tiles API; the key in key.local.json, out of git): a round piece of a city as
// it really is, shrunk and set where that city stands on the globe, its up the globe's up there. Its tiles are loaded only
// inside that piece; past its edge nothing is drawn. At most DAILY pieces opened a day (each opening one charged
// request, Google's free ones about 1,000 a month).
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin, GLTFExtensionsPlugin, LoadRegionPlugin, SphereRegion } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { fromLonLat } from './earth.js';

const DAILY = 30;
const DETAIL = 3;           // the tiles' geometric error loaded, in metres
// the pieces: their middle [lon, lat], its ground's height over the ellipsoid (metres), the piece's radius (metres), its
// radius on the globe (the world's units)
const PIECES = {
  Paris: [[2.2945, 48.8584], 68, 350, 12], // the Eiffel Tower, the Champ de Mars
};

// the key, or null (none, or the day's pieces all opened)
async function key() {
  const google = await fetch('key.local.json').then((r) => (r.ok ? r.json() : {}), () => ({})).then((k) => k.google);
  const day = new Date().toISOString().slice(0, 10), used = JSON.parse(localStorage.getItem('tinyEarth.google') || '{}');
  const n = used.day === day ? used.n : 0;
  if (!google || n >= DAILY) return null;
  localStorage.setItem('tinyEarth.google', JSON.stringify({ day, n: n + 1 }));
  return google;
}

// a city's piece on the globe of radius R, its ground at earth's height; null when it has none or no key.
// Returns { group, update(camera, renderer), credit() }
export async function googlePiece(name, at, earth, R) {
  const piece = PIECES[name], apiToken = piece && (await key());
  if (!apiToken) return null;
  const [[lon, lat], height, metres, radius] = piece, D = Math.PI / 180;
  const tiles = new TilesRenderer();
  tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken, autoRefreshToken: false }));
  tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/') }));
  const regions = new LoadRegionPlugin();
  tiles.registerPlugin(regions);
  const middle = tiles.ellipsoid.getCartographicToPosition(lat * D, lon * D, height, new THREE.Vector3());
  regions.addRegion(new SphereRegion({ sphere: new THREE.Sphere(middle, metres), errorTarget: DETAIL, mask: true }));
  // Google's frame (the Earth's middle, metres) to ours: its east, north and up at the middle onto ours where the city is
  const up = fromLonLat(...at), east = new THREE.Vector3(0, 1, 0).cross(up).normalize(), north = up.clone().cross(east);
  const ground = up.clone().multiplyScalar(R + earth.height(up));
  const enu = tiles.ellipsoid.getEastNorthUpFrame(lat * D, lon * D, height, new THREE.Matrix4());
  const ours = new THREE.Matrix4().makeBasis(east, north, up).setPosition(ground);
  tiles.group.matrixAutoUpdate = false;
  tiles.group.matrix.copy(ours).multiply(new THREE.Matrix4().makeScale(...Array(3).fill(radius / metres))).multiply(enu.invert());
  // past the piece's edge (a cylinder round its up), nothing drawn
  const clip = { clipC: { value: ground }, clipUp: { value: up }, clipR: { value: radius } };
  tiles.addEventListener('load-model', ({ scene }) => scene.traverse((o) => {
    if (!o.material) return;
    o.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, clip);
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vClipW;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvClipW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec3 clipC, clipUp; uniform float clipR; varying vec3 vClipW;
void main() { vec3 d = vClipW - clipC; d -= clipUp * dot(d, clipUp); if (dot(d, d) > clipR * clipR) discard;`);
    };
  }));
  return {
    group: tiles.group,
    update(camera, renderer) { tiles.setCamera(camera); tiles.setResolutionFromRenderer(camera, renderer); tiles.update(); },
    // Google's credits for what is shown
    credit: () => tiles.getAttributions().filter((a) => a.type === 'string').map((a) => a.value).join(' '),
  };
}
