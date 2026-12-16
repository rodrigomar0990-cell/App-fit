// Escena 3D de fiestas: "2027" en oro pulido, adornos colgantes y confeti dorado.
// render(t) es determinista (misma imagen para el mismo t), así se puede exportar cuadro a cuadro.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import digits from './digits.json';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const outC = x => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, k) => a + (b - a) * k;

let renderer, scene, camera, numbers, sweep, ornaments = [], confetti, conf = [];
const H = 1920, Wd = 1080;
let YEAR = '2027';

function rand(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function gold(rough = .16) {
  return new THREE.MeshPhysicalMaterial({ color: 0xe0b264, metalness: 1, roughness: rough, clearcoat: .2, clearcoatRoughness: .12, envMapIntensity: 1.0 });
}

// estudio oscuro con paneles de luz cálida: da al oro reflejos contrastados, como en fotos de joyería
function studio() {
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0x050403);
  const panel = (w, h, c, x, y, z, ry = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.lookAt(0, 0, 0); sc.add(m); };
  panel(6, 3, new THREE.Color(3.2, 2.7, 2.0), -6, 5, 6);       // ventana principal arriba a la izquierda
  panel(2, 8, new THREE.Color(1.8, 1.4, .9), 8, 0, 3);         // tira lateral derecha
  panel(10, 2, new THREE.Color(.55, .4, .22), 0, -7, 4);       // rebote cálido desde abajo
  panel(3, 3, new THREE.Color(1.2, 1.0, .7), 0, 6, -6);        // contraluz
  panel(9, 4, new THREE.Color(1.25, 1.0, .62), 0, 3.2, 8);     // softbox frontal cálido (da el dorado a las caras)
  panel(9, 3, new THREE.Color(.45, .34, .2), 0, -3.5, 8);      // parte baja más tenue: degradé en las caras
  return sc;
}

function makeNumbers() {
  const font = new FontLoader().parse(digits);
  const g = new TextGeometry(YEAR, { font, size: 236, depth: 62, curveSegments: 28, bevelEnabled: true, bevelThickness: 8, bevelSize: 4.5, bevelSegments: 8 });
  g.computeBoundingBox(); const b = g.boundingBox;
  g.translate(-(b.max.x + b.min.x) / 2, -(b.max.y + b.min.y) / 2, -(b.max.z + b.min.z) / 2);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, gold(.14));
  const grp = new THREE.Group(); grp.add(m);
  return grp;
}

function makeOrnament(r, finish, x, len, phase) {
  const pivot = new THREE.Group();
  pivot.position.set(x, H / 2 + 20, -40 - r);
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, len, 6), new THREE.MeshStandardMaterial({ color: 0xc9a45c, metalness: 1, roughness: .35 }));
  thread.position.y = -len / 2; pivot.add(thread);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * .2, r * .22, r * .26, 24), gold(.3));
  cap.position.y = -len - r * .1; pivot.add(cap);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * .08, 1.6, 8, 20), gold(.3));
  ring.position.y = -len + r * .05; pivot.add(ring);
  const mat = finish === 'gold'
    ? new THREE.MeshPhysicalMaterial({ color: 0xe0b264, metalness: 1, roughness: .32, clearcoat: .6, clearcoatRoughness: .18, envMapIntensity: 1.6 })
    : new THREE.MeshPhysicalMaterial({ color: 0x0b0a09, metalness: .2, roughness: .3, clearcoat: 1, clearcoatRoughness: .2, envMapIntensity: 1.4 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), mat);
  ball.position.y = -len - r * .2 - r; pivot.add(ball);
  if (finish !== 'gold') {   // filete dorado en las esferas negras
    const band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.003, r * .035, 12, 96), gold(.2));
    band.rotation.x = Math.PI / 2; band.position.copy(ball.position); pivot.add(band);
  }
  return { pivot, phase };
}

function makeConfetti(n) {
  const geo = new THREE.PlaneGeometry(7, 12);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: .25, side: THREE.DoubleSide, envMapIntensity: 1.2 });
  const im = new THREE.InstancedMesh(geo, mat, n);
  const r = rand(12345);
  const tints = [0xe6c07a, 0xd4a752, 0xf3dfb0, 0xb8893f];
  for (let i = 0; i < n; i++) {
    conf.push({ x: (r() - .5) * 1200, off: r() * 2300, sp: 55 + r() * 90, z: -350 + r() * 500, ph: r() * 6.28, sw: 15 + r() * 30, rs: 1 + r() * 3, ax: new THREE.Vector3(r() - .5, r() - .5, r() - .5).normalize(), s: .6 + r() * .8 });
    im.setColorAt(i, new THREE.Color(tints[i % 4]));
  }
  return im;
}

export function init(canvas, year) {
  if (year) YEAR = year;
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(Wd, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(studio(), .02).texture;
  const fov = 28;
  camera = new THREE.PerspectiveCamera(fov, Wd / H, 10, 20000);
  camera.position.set(0, 0, (H / 2) / Math.tan(fov * Math.PI / 360));
  const key = new THREE.DirectionalLight(0xfff0d0, 2.2); key.position.set(-500, 700, 900); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffd9a0, .8); fill.position.set(600, -300, 500); scene.add(fill);
  sweep = new THREE.PointLight(0xfff4dc, 0, 900, 1.4); scene.add(sweep);

  numbers = makeNumbers(); numbers.position.y = 120; scene.add(numbers);
  [[72, 'gold', -390, 300, 0], [48, 'black', -250, 470, 1.7], [66, 'black', 385, 400, .9], [44, 'gold', 255, 230, 2.6]]
    .forEach(a => { const o = makeOrnament(...a); ornaments.push(o); scene.add(o.pivot); });
  confetti = makeConfetti(95); scene.add(confetti);
  render(0);
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();

export function render(t) {
  // los números entran suavemente y quedan respirando
  const kIn = outC(seg(t, .4, 2.6));
  numbers.position.y = 120 - (1 - kIn) * 70;
  numbers.rotation.y = (1 - kIn) * .55 + .07 * Math.sin(t * .55);
  numbers.rotation.x = -.06 + .025 * Math.sin(t * .4 + 1);
  numbers.scale.setScalar(lerp(.9, 1, kIn));
  numbers.children[0].material.opacity = 1;
  // un reflejo de luz cruza los números cada 6 s
  const ph = ((t - 2.6) % 6 + 6) % 6, k = seg(ph, 0, 1.8);
  sweep.position.set(lerp(-750, 750, k), 260, 380);
  sweep.intensity = t > 2.6 ? Math.sin(Math.PI * k) * 2.2e5 : 0;
  // adornos: péndulo suave
  ornaments.forEach(o => { o.pivot.rotation.z = .045 * Math.sin(t * 1.05 + o.phase); o.pivot.rotation.x = .02 * Math.sin(t * .8 + o.phase * 2); });
  // confeti cayendo
  for (let i = 0; i < conf.length; i++) {
    const c = conf[i];
    const y = H / 2 + 120 - ((t * c.sp + c.off) % (H + 300));
    P.set(c.x + c.sw * Math.sin(t * 1.3 + c.ph), y, c.z);
    Q.setFromAxisAngle(c.ax, t * c.rs + c.ph);
    S.setScalar(c.s);
    confetti.setMatrixAt(i, M.compose(P, Q, S));
  }
  confetti.instanceMatrix.needsUpdate = true;
  renderer.render(scene, camera);
}
