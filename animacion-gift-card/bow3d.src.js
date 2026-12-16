// Moño de cinta de satén dorado en 3D que se desata tirando de la cola derecha.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const sstep = x => x * x * (3 - 2 * x);
const ease = x => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, k) => a + (b - a) * k;

const W = 46;          // ancho de la cinta (px)
const N = 90;          // muestras por tramo

let renderer, scene, camera, group, mat, meshes = {};

// Construye una cinta a lo largo de una curva.
// widthDir(t, T) -> vector unitario del ancho; width(t) -> ancho; notch: profundidad del corte en V en el final
function strip(curve, widthDir, width, { notchEnd = 0, n = N, closed = false, pleat = () => 0, cup = 3 } = {}) {
  const K = 9;                                   // vértices por sección (permite curvatura y pliegues)
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const P = curve.getPointAt(t), T = curve.getTangentAt(t);
    let B = widthDir(t, T).clone();
    B.sub(T.clone().multiplyScalar(B.dot(T))).normalize();
    const Nn = T.clone().cross(B).normalize();
    const w = width(t) / 2, pl = pleat(t);
    for (let k = 0; k < K; k++) {
      const x = k / (K - 1) * 2 - 1;
      const Q = P.clone().addScaledVector(B, x * w * (1 - .35 * pl))
        .addScaledVector(Nn, cup * x * x + pl * 5 * Math.sin(x * Math.PI * 2.5));
      if (i === n && notchEnd) Q.addScaledVector(T, -notchEnd * (1 - Math.abs(x)));
      pos.push(Q.x, Q.y, Q.z); uv.push(k / (K - 1), t * curve.getLength() / 40);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < K - 1; k++) {
    const a = i * K + k, b = (i + 1) * K + k;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// textura de satén: hilos finos a lo largo de la cinta
function satinBump() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  for (let i = 0; i < 256; i++) { const v = 124 + Math.random() * 14; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, 0, 1, 64); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

function setGeom(name, geom) {
  if (!meshes[name]) { meshes[name] = new THREE.Mesh(geom, mat); group.add(meshes[name]); }
  else { meshes[name].geometry.dispose(); meshes[name].geometry = geom; }
  meshes[name].visible = true;
}
function hide(name) { if (meshes[name]) meshes[name].visible = false; }

const Z = V(0, 0, 1);

// Lazo: sale del nudo por delante, se dobla en la punta y vuelve por detrás.
function loopCurve(side, s) {
  // side: 1 derecha, -1 izquierda; s: tamaño (1 = completo, 0 = desaparecido)
  const d = V(side * 1, .32, 0).normalize();               // eje del lazo (hacia arriba y afuera)
  const p = V(-d.y, d.x, 0).multiplyScalar(side);          // perpendicular "hacia arriba"
  if (p.y < 0) p.negate();
  const L = 122 * s + 6, h = 26 * Math.max(s, .15), up = 50 * s, low = 1 * s;
  const at = (a, off, z) => V(side * 6, 2, 0).addScaledVector(d, L * a).addScaledVector(p, off).add(V(0, 0, z));
  const pts = [
    at(0, 0, 4), at(.25, up * .75, h * .7), at(.55, up, h), at(.85, up * .7, h * .8),
    V(0, 0, 0).add(at(1, up * .25, 0)).addScaledVector(d, h * .55),
    at(.85, -low * .2, -h * .8), at(.55, -low, -h), at(.25, -low * .6, -h * .6), at(0, -2, -4)
  ];
  return { curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), d, p };
}

// Cola: del nudo hacia abajo, con ondulación y una leve torsión.
function tailCurve(side, len, pull, wave) {
  // pull: 0..1 cuánto se endereza y gira hacia abajo al tirar
  const dir = V(side * lerp(.62, .3, pull), -1, 0).normalize();
  const perp = V(-dir.y, dir.x, 0);
  const pts = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const a = i / n;
    const off = Math.sin(a * Math.PI * 1.3) * 10 * wave * side;
    pts.push(V(side * 9, -8, side > 0 ? 3 : -3).addScaledVector(dir, len * a).addScaledVector(perp, off).add(V(0, 0, 6 * Math.sin(a * Math.PI) * wave)));
  }
  return { curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), perp };
}

function knotCurve(r) {
  const pts = [];
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; pts.push(V(0, Math.cos(a) * r, Math.sin(a) * r * 1.25 + 6)); }
  return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
}

// u: 0 = moño armado, 1 = cinta ya retirada
function pose(u) {
  const tug   = seg(u, 0, .12);            // tirón inicial de la cola derecha
  const pullR = ease(seg(u, .08, .52));    // el lazo derecho se achica y pasa por el nudo
  const pullL = ease(seg(u, .5, .74));     // se suelta el nudo y el lazo izquierdo se deshace
  const slide = ease(seg(u, .72, 1));      // la cinta suelta se desliza hacia abajo y sale

  const rLoop = 1 - pullR, lLoop = 1 - pullL;
  const loopLen = 2 * 120;                 // material de cada lazo

  // lazos
  if (rLoop > .02) {
    const { curve, d, p } = loopCurve(1, rLoop);
    setGeom('loopR', strip(curve, (t) => p.clone().add(Z.clone().multiplyScalar(.35 * Math.sin(Math.PI * t))), t => W * (.5 + .5 * sstep(clamp(Math.min(t, 1 - t) * 3.2))), { pleat: t => 1 - sstep(clamp(Math.min(t, 1 - t) * 5)) }));
  } else hide('loopR');
  if (lLoop > .02) {
    const { curve, d, p } = loopCurve(-1, lLoop);
    setGeom('loopL', strip(curve, (t) => p.clone().add(Z.clone().multiplyScalar(.35 * Math.sin(Math.PI * t))), t => W * (.5 + .5 * sstep(clamp(Math.min(t, 1 - t) * 3.2))), { pleat: t => 1 - sstep(clamp(Math.min(t, 1 - t) * 5)) }));
  } else hide('loopL');

  // nudo: se afloja cuando el lazo derecho ya pasó, desaparece al soltarse
  const kr = lerp(20, 12, pullR) * (1 - pullL);
  if (kr > 1) {
    setGeom('knot', strip(knotCurve(kr), () => V(1, 0, 0), () => lerp(36, 26, pullR) * (1 - pullL * .6), { closed: true, n: 64, pleat: () => .45, cup: 1 }));
  } else hide('knot');

  // colas: la derecha se alarga con el material que sale de los lazos y gira hacia abajo
  const baseLen = 150;
  const lenR = baseLen + 10 * tug + loopLen * .55 * pullR + loopLen * .55 * pullL + 260 * slide;
  const lenL = Math.max(0, baseLen * (1 - slide * 1.05));
  const wave = 1 - .65 * Math.max(tug * .6, pullR);
  const tr = tailCurve(1, lenR, Math.max(tug * .4, pullR), wave);
  setGeom('tailR', strip(tr.curve, (t, T) => tr.perp.clone().add(Z.clone().multiplyScalar(.3 * Math.sin(t * 2.4) + .45 * pullR * Math.sin(t * 7))), () => W, { notchEnd: 24, n: 140, pleat: t => 1 - sstep(clamp(t * 6)) }));
  if (lenL > 6) {
    const tl = tailCurve(-1, lenL, pullL * .6, 1 - pullL * .8);
    setGeom('tailL', strip(tl.curve, (t, T) => tl.perp.clone().add(Z.clone().multiplyScalar(-.3 * Math.sin(t * 2.4))), () => W, { notchEnd: slide > 0 ? 0 : 24, pleat: t => 1 - sstep(clamp(t * 6)) }));
  } else hide('tailL');

  // al final toda la cinta baja (arrastrada por la cola) y se desvanece
  group.position.y = -slide * 420;
  group.position.x = slide * 60;
  mat.opacity = 1 - seg(u, .86, 1);
}

export function init(canvas) {
  const w = canvas.width, h = canvas.height;
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .82;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .02).texture;
  const fov = 18;
  camera = new THREE.PerspectiveCamera(fov, w / h, 10, 10000);
  camera.position.set(0, 60, (h / 2) / Math.tan(fov * Math.PI / 360));
  camera.lookAt(0, 0, 0);
  const key = new THREE.DirectionalLight(0xfff1d6, 1.9); key.position.set(-300, 500, 600); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffe2a8, 1.2); rim.position.set(400, -200, 300); scene.add(rim);
  scene.add(new THREE.AmbientLight(0x1a1208, .4));
  mat = new THREE.MeshPhysicalMaterial({
    bumpMap: satinBump(), bumpScale: .35,
    color: 0xc99a45, metalness: .95, roughness: .3, clearcoat: .35, clearcoatRoughness: .2,
    sheen: .25, sheenColor: new THREE.Color(0xffe3a0), sheenRoughness: .4,
    side: THREE.DoubleSide, transparent: true, envMapIntensity: .9
  });
  group = new THREE.Group();
  group.rotation.x = -.18;                  // el moño apoyado sobre el sobre, levemente inclinado
  scene.add(group);
  group.position.y = 0;
  pose(0);
  renderer.render(scene, camera);
}

export function render(u) {
  pose(clamp(u));
  renderer.render(scene, camera);
}
