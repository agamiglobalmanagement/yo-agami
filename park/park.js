import * as THREE from 'three';
import { EffectComposer } from './lib/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from './lib/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from './lib/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from './lib/jsm/utils/BufferGeometryUtils.js';

/* =========================================================
   THE SCHEDULE: one ride opens per day. Change dates here.
   ?all  -> opens everything (preview)   ?day=2027-01-02 -> pretend it's that day
   ========================================================= */
const SCHEDULE = [
  { id: 'wheel',    open: '2026-12-29' },
  { id: 'carousel', open: '2026-12-30' },
  { id: 'swing',    open: '2026-12-31' },
  { id: 'drop',     open: '2027-01-01' },
  { id: 'coaster',  open: '2027-01-02' },
  { id: 'castle',   open: '2027-01-03' },
];

const Q = new URLSearchParams(location.search);
const MOB = matchMedia('(pointer:coarse)').matches;
const $ = s => document.querySelector(s);
const TAU = Math.PI * 2;
let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const rr = (a, b) => a + (b - a) * rnd();
const sm = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

function today() {
  if (Q.get('day')) { const [y, m, d] = Q.get('day').split('-').map(Number); return new Date(y, m - 1, d); }
  const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}
function daysUntil(s) { const [y, m, d] = s.split('-').map(Number); return Math.round((new Date(y, m - 1, d) - today()) / 864e5); }
let fixedSet = new Set(); try { fixedSet = new Set(JSON.parse(localStorage.getItem('agp_fixed') || '[]')); } catch (e) {}
const saveFixed = () => { try { localStorage.setItem('agp_fixed', JSON.stringify([...fixedSet])); } catch (e) {} };

/* ---------------- renderer ---------------- */
const renderer = new THREE.WebGLRenderer({ antialias: !MOB, powerPreference: 'high-performance' });
const PR = Math.min(devicePixelRatio || 1, MOB ? 1.35 : 1.5);
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050204);
scene.fog = new THREE.FogExp2(0x0b0306, 0.019);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.32;

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 600);
camera.position.set(0, 3, 92);

const hemi = new THREE.HemisphereLight(0x8a90b0, 0x1a0306, 0.3); scene.add(hemi);
const moon = new THREE.DirectionalLight(0x9aa6cc, 0.85); moon.position.set(-40, 60, -30); scene.add(moon);

/* ---------------- materials ---------------- */
const M = {
  silver: new THREE.MeshStandardMaterial({ color: 0xbfc2cc, metalness: 1, roughness: 0.3 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x24242a, metalness: 0.85, roughness: 0.5 }),
  red: new THREE.MeshStandardMaterial({ color: 0x5c0611, metalness: 0.35, roughness: 0.42 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x17131a, metalness: 0.05, roughness: 0.92 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x0c0a0d, metalness: 0.2, roughness: 0.8 }),
  vine: new THREE.MeshStandardMaterial({ color: 0x141a10, roughness: 0.85 }),
  thorn: new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.6 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x183014, roughness: 0.6, side: THREE.DoubleSide }),
  bush: new THREE.MeshStandardMaterial({ color: 0x0d170b, roughness: 0.95, flatShading: true }),
  rose: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }),
  window: new THREE.MeshBasicMaterial({ color: 0x150306, toneMapped: false }),
};

/* ---------------- a real 3D rose ---------------- */
function roseGeometry() {
  const parts = [], N = 24, rows = 9;
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1);
    const w = 0.28 + 0.8 * f, h = 0.5 + 0.55 * f;
    const open = 0.08 + 1.25 * f * f, curl = 0.25 + 0.9 * f;
    const cup = (1.9 - 1.3 * f);
    const g = new THREE.PlaneGeometry(1, 1, 6, rows - 1);
    const p = g.attributes.position;
    // integrate the bend along the petal
    const Yc = [0], Zc = [0];
    for (let r = 1; r < rows; r++) {
      const v = r / (rows - 1), a = open * Math.pow(v, 1.2) + curl * Math.pow(v, 3.2);
      Yc[r] = Yc[r - 1] + Math.cos(a) * h / (rows - 1); Zc[r] = Zc[r - 1] + Math.sin(a) * h / (rows - 1);
    }
    const col = [];
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k), v = p.getY(k) + 0.5, r = Math.round(v * (rows - 1));
      const width = Math.sin(Math.PI * Math.pow(Math.max(v, 0.02), 0.7)) * w * (1 - 0.12 * v);
      const X = u * width, Y = Yc[r], Z = Zc[r] - u * u * cup * w * (1 - v * 0.4) + 0.04 + 0.34 * f;
      p.setXYZ(k, X, Y, Z);
      const edge = Math.abs(u) * 2, bright = 0.18 + 0.5 * Math.pow(v, 0.8) + 0.12 * edge * v;
      col.push(bright * 0.95, bright * 0.05, bright * 0.09);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.rotateY(i * 2.39996);
    g.computeVertexNormals();
    parts.push(g);
  }
  // sepals
  for (let i = 0; i < 5; i++) {
    const g = new THREE.PlaneGeometry(0.22, 0.6, 1, 3); g.translate(0, -0.3, 0); g.rotateX(-2.2); g.rotateY(i * TAU / 5);
    const c = []; for (let k = 0; k < g.attributes.position.count; k++) c.push(0.05, 0.14, 0.04);
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); parts.push(g);
  }
  const geo = mergeGeometries(parts); geo.translate(0, -0.25, 0); return geo;
}
const ROSE = roseGeometry();
function leafGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 4, 6), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) { const u = p.getX(k), v = p.getY(k) + 0.5; const w = Math.sin(Math.PI * Math.pow(v, 0.8)) * 0.42;
    p.setXYZ(k, u * w, v * 1.1, Math.abs(u) * w * 0.7 - v * v * 0.25); }
  g.computeVertexNormals(); return g;
}
const LEAF = leafGeometry();
const BUSH = new THREE.IcosahedronGeometry(1, 1);

/* instance collectors */
const roseM = [], leafM = [], bushM = [], thornM = [], vineGeos = [];
const _o = new THREE.Object3D();
function pushM(arr, pos, rot, s) { _o.position.copy(pos); _o.rotation.set(rot.x, rot.y, rot.z); _o.scale.setScalar(s); _o.updateMatrix(); arr.push(_o.matrix.clone()); }
function roseBush(c, radius, n, height = 1) {
  for (let i = 0; i < Math.ceil(n / 3); i++) {
    const a = rnd() * TAU, d = rnd() * radius;
    _o.position.set(c.x + Math.cos(a) * d, rr(0.1, 0.5) * height, c.z + Math.sin(a) * d);
    _o.rotation.set(rnd(), rnd() * 6, rnd()); _o.scale.set(rr(0.7, 1.4), rr(0.5, 0.9) * height, rr(0.7, 1.4)); _o.updateMatrix(); bushM.push(_o.matrix.clone());
  }
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * radius;
    const pos = new THREE.Vector3(c.x + Math.cos(a) * d, rr(0.5, 1.3) * height, c.z + Math.sin(a) * d);
    pushM(roseM, pos, new THREE.Euler(rr(-0.7, 0.7), rnd() * TAU, rr(-0.7, 0.7)), rr(0.28, 0.5));
    for (let j = 0; j < 2; j++) pushM(leafM, pos.clone().add(new THREE.Vector3(rr(-.3, .3), -0.25, rr(-.3, .3))), new THREE.Euler(rr(-1.8, -0.6), rnd() * TAU, 0), rr(0.35, 0.55));
  }
}
/* thorny vines climbing along a curve */
function vine(points, rad = 0.05, roses = 0) {
  const curve = new THREE.CatmullRomCurve3(points);
  const L = curve.getLength(), seg = Math.max(12, Math.floor(L * 5));
  vineGeos.push(new THREE.TubeGeometry(curve, seg, rad, 5, false));
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < L * 4; i++) {
    const t = rnd(), p = curve.getPointAt(t), tg = curve.getTangentAt(t);
    const side = new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).cross(tg).normalize();
    _o.position.copy(p).addScaledVector(side, rad); _o.quaternion.setFromUnitVectors(up, side.add(tg.multiplyScalar(-0.35)).normalize());
    _o.scale.setScalar(rr(0.7, 1.4)); _o.updateMatrix(); thornM.push(_o.matrix.clone());
    if (rnd() < 0.35) pushM(leafM, p, new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6), rr(0.25, 0.4));
  }
  for (let i = 0; i < roses; i++) { const p = curve.getPointAt(rnd()); pushM(roseM, p, new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6), rr(0.22, 0.36)); }
}
function climb(x, z, r, y0, y1, turns, roses = 2) {
  const pts = [], n = Math.max(6, Math.floor(turns * 10)), ph = rnd() * TAU;
  for (let i = 0; i <= n; i++) { const t = i / n, a = ph + t * turns * TAU; pts.push(new THREE.Vector3(x + Math.cos(a) * r, y0 + (y1 - y0) * t, z + Math.sin(a) * r)); }
  vine(pts, 0.05, roses);
}

/* ---------------- sky, moon, ground, mist ---------------- */
const skyU = { flash: { value: 0 } };
scene.add(new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 vP;uniform float flash;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  void main(){vec3 d=normalize(vP);float y=d.y;
   vec3 c=mix(vec3(.045,.006,.012),vec3(.004,.002,.005),smoothstep(-.02,.35,y));
   c+=vec3(.05,.004,.01)*exp(-abs(y)*14.);
   vec2 g=floor(vec2(atan(d.z,d.x)*260.,y*260.));float s=step(.9972,h(g))*smoothstep(.06,.35,y)*(.5+.5*h(g+3.));
   c+=s*vec3(.75,.78,.9);c+=flash*vec3(.35,.36,.45)*smoothstep(-.1,.6,y);
   gl_FragColor=vec4(c,1.);}`
})));
function glowTex(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.25, inner); gr.addColorStop(0.3, outer); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const moonS = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('rgba(235,236,245,1)', 'rgba(160,165,190,.25)'), fog: false, depthWrite: false, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.7) }));
moonS.position.set(-120, 150, -260); moonS.scale.setScalar(60); scene.add(moonS);

const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.MeshStandardMaterial({ color: 0x040303, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.15 }));
ground.rotation.x = -Math.PI / 2; scene.add(ground);
const pathMat = new THREE.MeshStandardMaterial({ color: 0x070506, roughness: 0.4, metalness: 0.0, envMapIntensity: 0.1 });
const ring = new THREE.Mesh(new THREE.RingGeometry(9, 15, 96), pathMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
const walk = new THREE.Mesh(new THREE.PlaneGeometry(7, 40), pathMat); walk.rotation.x = -Math.PI / 2; walk.position.set(0, 0.012, 32); scene.add(walk);

function mistTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  for (let i = 0; i < 40; i++) { const x = rr(40, 216), y = rr(70, 186), r = rr(30, 80), gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
  return new THREE.CanvasTexture(c);
}
const mists = []; { const mt = mistTex();
  for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 18), new THREE.MeshBasicMaterial({ map: mt, transparent: true, depthWrite: false, color: 0x5a3238, opacity: 0.5 }));
    const a = rnd() * TAU, d = rr(5, 60); m.position.set(Math.cos(a) * d, rr(0.6, 2.2), Math.sin(a) * d); m.rotation.x = -Math.PI / 2 + rr(-.25, .25); m.rotation.z = rnd() * 6; m.userData.v = rr(-.02, .02); scene.add(m); mists.push(m); } }

/* floating embers */
const EMB = 260, embG = new THREE.BufferGeometry(), embP = new Float32Array(EMB * 3), embV = [];
for (let i = 0; i < EMB; i++) { embP[i * 3] = rr(-60, 60); embP[i * 3 + 1] = rr(0, 18); embP[i * 3 + 2] = rr(-60, 70); embV.push(rr(.05, .3)); }
embG.setAttribute('position', new THREE.BufferAttribute(embP, 3));
const embers = new THREE.Points(embG, new THREE.PointsMaterial({ size: 0.13, color: new THREE.Color(2.2, 0.35, 0.35), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
scene.add(embers);

/* dead trees on the edge of the park */
function tree(x, z, s) {
  const geos = [];
  function branch(m, len, rad, depth) {
    const g = new THREE.CylinderGeometry(rad * 0.65, rad, len, 5); g.translate(0, len / 2, 0); g.applyMatrix4(m); geos.push(g);
    if (depth === 0) return;
    const n = depth > 2 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const c = m.clone().multiply(new THREE.Matrix4().makeTranslation(0, len * rr(0.6, 1), 0))
        .multiply(new THREE.Matrix4().makeRotationY(rnd() * TAU)).multiply(new THREE.Matrix4().makeRotationZ(rr(0.35, 0.9)));
      branch(c, len * rr(0.55, 0.8), rad * 0.6, depth - 1);
    }
  }
  branch(new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeScale(s, s, s)), 4, 0.35, 4);
  const t = new THREE.Mesh(mergeGeometries(geos), M.dark); scene.add(t);
}
for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + rr(-.1, .1), d = rr(58, 78); const tx = Math.sin(a) * d, tz = -Math.cos(a) * d; if (tz > 20 && Math.abs(tx) < 26) continue; tree(tx, tz, rr(1, 1.8)); }

/* ---------------- shared pieces ---------------- */
const BULB = new THREE.SphereGeometry(0.11, 8, 6);
const DARK = new THREE.Color(0.09, 0.04, 0.04);
function bulbs(parent, pts) {
  const m = new THREE.InstancedMesh(BULB, new THREE.MeshBasicMaterial({ toneMapped: false }), pts.length);
  pts.forEach((p, i) => { _o.position.copy(p); _o.rotation.set(0, 0, 0); _o.scale.setScalar(1); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); m.setColorAt(i, DARK); });
  m.instanceColor.needsUpdate = true; parent.add(m); return m;
}
const cyl = (r1, r2, h, mat, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
function rod(a, b, r, mat) { const d = b.clone().sub(a), m = cyl(r, r, d.length(), mat, 6); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m; }

/* ---------------- rides ---------------- */
const RR = 36, rides = [];
const angles = { castle: 0, wheel: -50, carousel: 50, swing: -100, drop: 100, coaster: -150 };
function place(r) {
  const a = angles[r.id] * Math.PI / 180; r.theta = a;
  r.group.position.set(Math.sin(a) * RR, 0, -Math.cos(a) * RR); r.group.lookAt(0, 0, 0); scene.add(r.group);
  const sch = SCHEDULE.find(s => s.id === r.id); r.open = sch.open; r.n = SCHEDULE.indexOf(sch);
  r.light = new THREE.PointLight(0xff3a48, 0, 55, 1.6); r.light.position.set(0, Math.min(8, r.h * 0.4), r.depth / 2 + 3); r.group.add(r.light);
  r.power = 0; r.lit = 0; r.flick = 0;
  r.bulbN = r.bulbs.reduce((a, b) => a + b.count, 0);
  r.bulbCol = []; for (let i = 0; i < r.bulbN; i++) r.bulbCol.push(i % 3 === 0 ? new THREE.Color(3.2, 0.25, 0.3) : new THREE.Color(3.0, 1.75, 1.15));
  rides.push(r);
}

/* 1 — ferris wheel */
{ const g = new THREE.Group(), wheel = new THREE.Group(); wheel.position.y = 12.5; g.add(wheel);
  const R = 10, bp = [], gond = [];
  for (const z of [-0.9, 0.9]) { const t = new THREE.Mesh(new THREE.TorusGeometry(R, 0.14, 8, 120), M.silver); t.position.z = z; wheel.add(t);
    const t2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.62, 0.09, 6, 90), M.silver); t2.position.z = z; wheel.add(t2);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; wheel.add(rod(new THREE.Vector3(0, 0, z), new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, z), 0.06, M.silver)); }
    for (let i = 0; i < 64; i++) { const a = i / 64 * TAU; bp.push(new THREE.Vector3(Math.cos(a) * (R + 0.02), Math.sin(a) * (R + 0.02), z * 1.18)); } }
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; for (let k = 1; k <= 4; k++) bp.push(new THREE.Vector3(Math.cos(a) * R * k / 5, Math.sin(a) * R * k / 5, 1.05)); }
  const hub = cyl(0.7, 0.7, 2.4, M.iron, 16); hub.rotation.x = Math.PI / 2; wheel.add(hub);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, p = new THREE.Group(); p.position.set(Math.cos(a) * R, Math.sin(a) * R, 0); wheel.add(p);
    const cab = new THREE.Group(); p.add(cab); cab.add(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -1.2, 0), 0.04, M.silver));
    const cup = cyl(0.85, 0.65, 1.1, M.red, 14); cup.position.y = -1.7; cab.add(cup);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.6, 14), M.silver); roof.position.y = -0.95; cab.add(roof); gond.push(p); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(rod(new THREE.Vector3(sx * 5.5, 0, sz * 2.6), new THREE.Vector3(0, 12.5, sz * 1.1), 0.22, M.iron));
  const base = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 7), M.stone); base.position.y = 0.25; g.add(base);
  const r = { id: 'wheel', group: g, w: 22, h: 24, depth: 7, lookY: 11, bulbs: [bulbs(wheel, bp)], hit: [g],
    update(dt) { wheel.rotation.z += dt * 0.16 * this.power; gond.forEach(p => p.rotation.z = -wheel.rotation.z); } };
  place(r);
  const wp = g.position; for (const sx of [-1, 1]) climb(wp.x + sx * 4, wp.z, 0.45, 0, 7, 3, 4);
  roseBush(wp.clone().add(new THREE.Vector3(-6, 0, 3).applyQuaternion(g.quaternion)), 3, 30); roseBush(wp.clone().add(new THREE.Vector3(7, 0, 2).applyQuaternion(g.quaternion)), 2.5, 22);
}

/* 2 — carousel of roses */
{ const g = new THREE.Group(), spin = new THREE.Group(); g.add(spin); const bp = [], bob = [];
  const plat = cyl(7, 7.2, 0.6, M.red, 48); plat.position.y = 0.6; spin.add(plat);
  const step = cyl(7.6, 7.8, 0.35, M.stone, 48); step.position.y = 0.17; g.add(step);
  const col = cyl(0.7, 0.7, 6.2, M.silver, 20); col.position.y = 3.6; spin.add(col);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.8, 3, 48, 1), M.red); roof.position.y = 8.1; spin.add(roof);
  const val = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 7.8, 0.7, 48, 1, true), M.silver); val.position.y = 6.3; spin.add(val);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.6, 8), M.silver); fin.position.y = 10.3; spin.add(fin);
  for (const [n, rad, sc] of [[12, 5.5, 1.5], [6, 3.2, 1.15]]) for (let i = 0; i < n; i++) { const a = i / n * TAU + (rad < 4 ? 0.26 : 0);
    const pole = cyl(0.07, 0.07, 5.6, M.silver, 6); pole.position.set(Math.cos(a) * rad, 3.6, Math.sin(a) * rad); spin.add(pole);
    const rose = new THREE.Mesh(ROSE, M.rose); rose.scale.setScalar(sc); rose.position.set(Math.cos(a) * rad, 2.6, Math.sin(a) * rad); rose.rotation.set(0.25, -a, 0.2); spin.add(rose);
    const lf = new THREE.Mesh(LEAF, M.leaf); lf.scale.setScalar(sc * 0.7); lf.position.copy(rose.position).add(new THREE.Vector3(0, -0.6, 0)); lf.rotation.set(-1.2, a, 0); spin.add(lf);
    bob.push([rose, lf, i * 1.3 + rad]); }
  for (let i = 0; i < 72; i++) { const a = i / 72 * TAU; bp.push(new THREE.Vector3(Math.cos(a) * 7.85, 6.0, Math.sin(a) * 7.85)); }
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; for (let k = 1; k <= 5; k++) { const t = k / 6; bp.push(new THREE.Vector3(Math.cos(a) * 7.8 * (1 - t), 6.62 + 3 * t, Math.sin(a) * 7.8 * (1 - t))); } }
  const r = { id: 'carousel', group: g, w: 17, h: 11, depth: 16, lookY: 5, bulbs: [bulbs(spin, bp)], hit: [g],
    update(dt, t) { spin.rotation.y += dt * 0.45 * this.power; bob.forEach(([ro, lf, ph]) => { const y = 2.6 + Math.sin(t * 2 + ph) * 0.45 * this.power; ro.position.y = y; lf.position.y = y - 0.6; }); } };
  place(r); const p = g.position; roseBush(p.clone().add(new THREE.Vector3(-9, 0, 2).applyQuaternion(g.quaternion)), 2.6, 26); roseBush(p.clone().add(new THREE.Vector3(9, 0, 3).applyQuaternion(g.quaternion)), 2.6, 26);
}

/* 3 — swing tower */
{ const g = new THREE.Group(); const bp = [], bp2 = [], sw = [];
  const tower = cyl(0.6, 0.85, 16, M.iron, 16); tower.position.y = 8; g.add(tower);
  for (let i = 0; i < 6; i++) { const b = cyl(0.9, 0.9, 0.18, M.silver, 16); b.position.y = 2 + i * 2.6; g.add(b); }
  const crown = new THREE.Group(); crown.position.y = 13; g.add(crown);
  const disc = cyl(4.6, 4.6, 0.5, M.red, 40); crown.add(disc); const cap = new THREE.Mesh(new THREE.ConeGeometry(4.8, 2.4, 40), M.silver); cap.position.y = 1.45; crown.add(cap);
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, pv = new THREE.Group(); pv.position.set(Math.cos(a) * 4.2, -0.25, Math.sin(a) * 4.2); pv.rotation.y = -a; crown.add(pv);
    const s = new THREE.Group(); pv.add(s); s.add(rod(new THREE.Vector3(0, 0, -0.3), new THREE.Vector3(0, -6, -0.3), 0.025, M.silver)); s.add(rod(new THREE.Vector3(0, 0, 0.3), new THREE.Vector3(0, -6, 0.3), 0.025, M.silver));
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.75), M.red); seat.position.y = -6; s.add(seat); const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.75), M.red); back.position.set(-0.28, -5.65, 0); s.add(back); sw.push(s); }
  for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; bp.push(new THREE.Vector3(Math.cos(a) * 4.68, 0, Math.sin(a) * 4.68)); }
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; for (let k = 1; k <= 3; k++) bp.push(new THREE.Vector3(Math.cos(a) * 4.7 * (1 - k / 4), 0.35 + 2.3 * k / 4, Math.sin(a) * 4.7 * (1 - k / 4))); }
  for (const a of [0, 2.1, 4.2]) for (let y = 1; y < 15; y += 0.55) bp2.push(new THREE.Vector3(Math.cos(a) * 0.78, y, Math.sin(a) * 0.78));
  const r = { id: 'swing', group: g, w: 18, h: 21, depth: 16, lookY: 9, bulbs: [bulbs(crown, bp), bulbs(g, bp2)], hit: [g],
    update(dt, t) { crown.rotation.y += dt * 1.05 * this.power; crown.position.y = 13 + this.power * 1.6; const tilt = this.power * (0.72 + Math.sin(t * 1.3) * 0.05); sw.forEach(s => s.rotation.z = tilt); } };
  place(r); const p = g.position; climb(p.x, p.z, 0.95, 0, 9, 4, 5); roseBush(p, 5.5, 34);
}

/* 4 — drop tower */
{ const g = new THREE.Group(); const bp = [];
  const py = new THREE.Mesh(new THREE.BoxGeometry(1.8, 28, 1.8), M.iron); py.position.y = 14; g.add(py);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const c = cyl(0.08, 0.08, 28, M.silver, 6); c.position.set(x * 0.95, 14, z * 0.95); g.add(c); }
  const top = new THREE.Mesh(new THREE.ConeGeometry(1.8, 3, 4), M.red); top.position.y = 29.5; top.rotation.y = Math.PI / 4; g.add(top);
  const car = new THREE.Group(); g.add(car); car.add(new THREE.Mesh(new THREE.TorusGeometry(2, 0.22, 8, 32), M.silver).rotateX(Math.PI / 2));
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, s = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.1, 0.8), M.red); s.position.set(Math.cos(a) * 2.2, -0.3, Math.sin(a) * 2.2); s.rotation.y = -a; car.add(s); }
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) for (let y = 0.8; y < 28; y += 0.75) bp.push(new THREE.Vector3(x * 0.95 + z * 0, y, z * 0.95 + x * 0).add(new THREE.Vector3(x * 0.04, 0, z * 0.04)));
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; bp.push(new THREE.Vector3(Math.cos(a) * 1.8, 28.1, Math.sin(a) * 1.8)); }
  let cyc = 0;
  const r = { id: 'drop', group: g, w: 9, h: 32, depth: 6, lookY: 14, bulbs: [bulbs(g, bp)], hit: [g], chase: true,
    update(dt) { cyc = (cyc + dt * this.power) % 7.5; let y;
      if (cyc < 3.8) y = 2.2 + 23.5 * sm(0, 3.8, cyc); else if (cyc < 5) y = 25.7 + Math.sin((cyc - 3.8) * 20) * 0.04; else if (cyc < 5.55) { const k = (cyc - 5) / 0.55; y = 25.7 - 23.5 * k * k; } else y = 2.2 + Math.sin((cyc - 5.55) * 9) * 0.25 * Math.exp(-(cyc - 5.55) * 3);
      car.position.y = this.power > 0.01 ? y : 2.2; } };
  place(r); const p = g.position; climb(p.x, p.z, 1.35, 0, 12, 5, 6); roseBush(p, 4.5, 30);
}

/* 5 — roller coaster with a loop */
{ const g = new THREE.Group(); const bp = [];
  const P = [[-12, 1.2, 3], [-8, 4, 3], [-5, 11, 2.6], [-2, 12.2, 2.2], [1, 9, 2], [3, 2.4, 1.8], [6.5, 1.6, 1.5], [10, 2, 1.2], [12.6, 5.5, 0.9], [10, 9.2, 0.6], [6.5, 6.5, 0.3], [7.5, 2.2, 0], [11.5, 1.6, -0.8], [14, 3.2, -3], [12, 5.2, -6], [4, 6, -7], [-6, 4.8, -7], [-12, 3, -5], [-14, 1.6, -1]].map(a => new THREE.Vector3(...a));
  const curve = new THREE.CatmullRomCurve3(P, true, 'catmullrom', 0.5);
  const NF = 400, fr = curve.computeFrenetFrames(NF, true);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, NF, 0.2, 8, true), M.red));
  class Off extends THREE.Curve { constructor(o) { super(); this.o = o; } getPoint(t, tgt = new THREE.Vector3()) { const i = Math.min(NF, Math.round(t * NF)); return tgt.copy(curve.getPointAt(t)).addScaledVector(fr.binormals[i], this.o).addScaledVector(fr.normals[i], 0.22); } }
  for (const o of [-0.5, 0.5]) g.add(new THREE.Mesh(new THREE.TubeGeometry(new Off(o), NF, 0.07, 6, true), M.silver));
  for (let i = 0; i < 60; i++) { const t = i / 60, p = curve.getPointAt(t); if (p.y > 1.8 && !(p.x > 6 && p.x < 13.5 && p.y > 5)) g.add(rod(new THREE.Vector3(p.x, 0, p.z), p.clone().add(new THREE.Vector3(0, -0.2, 0)), 0.1, M.iron)); }
  for (let i = 0; i < 180; i++) { const t = i / 180, k = Math.round(t * NF); for (const o of [-0.62, 0.62]) bp.push(curve.getPointAt(t).addScaledVector(fr.binormals[k], o)); }
  const cars = []; for (let i = 0; i < 3; i++) { const c = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 1.6), M.red); b.position.y = 0.55; c.add(b);
    const f = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.12, 1.65), M.silver); f.position.y = 0.92; c.add(f); g.add(c); cars.push(c); }
  let u = 0.02; const m4 = new THREE.Matrix4(), tmp = new THREE.Vector3();
  const r = { id: 'coaster', group: g, w: 30, h: 14, depth: 16, lookY: 6, bulbs: [bulbs(g, bp)], hit: [g],
    update(dt) { const p = curve.getPointAt(u); u = (u + dt * this.power * (0.018 + 0.05 * (1 - Math.min(1, p.y / 12)))) % 1;
      cars.forEach((c, i) => { const t = (u - i * 0.014 + 1) % 1, k = Math.round(t * NF); c.position.copy(curve.getPointAt(t));
        const tg = curve.getTangentAt(t), n = fr.normals[k], b = fr.binormals[k]; m4.makeBasis(b, n, tmp.copy(tg).negate()); c.quaternion.setFromRotationMatrix(m4); }); } };
  r.update.call({ power: 0 }, 0);
  place(r); const p = g.position; roseBush(p.clone().add(new THREE.Vector3(-3, 0, 6).applyQuaternion(g.quaternion)), 3, 26); roseBush(p.clone().add(new THREE.Vector3(5, 0, -3).applyQuaternion(g.quaternion)), 3, 20);
}

/* 6 — the castle */
{ const g = new THREE.Group(); const bp = [], wins = [], castleClimb = [];
  const wall = new THREE.Mesh(new THREE.BoxGeometry(22, 8, 3), M.stone); wall.position.y = 4; g.add(wall);
  for (let i = -10; i <= 10; i += 1.4) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 3.1), M.stone); c.position.set(i, 8.4, 0); g.add(c); }
  const keep = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 6), M.stone); keep.position.set(0, 8, -3); g.add(keep);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(4.6, 10, 4), M.red); spire.position.set(0, 21, -3); spire.rotation.y = Math.PI / 4; g.add(spire);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.25, 3, 6), M.silver); tip.position.set(0, 27.4, -3); g.add(tip);
  for (const x of [-11, 11, -6.5, 6.5]) { const tall = Math.abs(x) > 8 ? 14 : 11; const t = cyl(2, 2.2, tall, M.stone, 16); t.position.set(x, tall / 2, Math.abs(x) > 8 ? 0 : -1.5); g.add(t);
    const rf = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6, 16), M.red); rf.position.set(x, tall + 3, t.position.z); g.add(rf);
    for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; bp.push(new THREE.Vector3(x + Math.cos(a) * 2.6, tall + 0.05, t.position.z + Math.sin(a) * 2.6)); }
    for (let k = 1; k < 9; k++) bp.push(new THREE.Vector3(x, tall + 6 * k / 9, t.position.z + 2.6 * (1 - k / 9)));
    castleClimb.push([x, t.position.z, tall]); }
  for (let k = 0; k < 18; k++) { const t = k / 17; bp.push(new THREE.Vector3(-4.6 * (1 - t), 16 + 10 * t, -3 + 0 * t)); bp.push(new THREE.Vector3(4.6 * (1 - t), 16 + 10 * t, -3)); }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(4, 5.5, 3.2), new THREE.MeshBasicMaterial({ color: 0x020102 })); arch.position.set(0, 2.75, 0.02); g.add(arch);
  const archTop = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 3.2, 20, 1, false, 0, Math.PI), arch.material); archTop.rotation.z = Math.PI / 2; archTop.rotation.y = Math.PI / 2; archTop.position.set(0, 5.5, 0.02); g.add(archTop);
  for (const [x, y, z] of [[-6, 5, 1.52], [6, 5, 1.52], [-2, 11, 0.02], [2, 11, 0.02], [0, 14, 0.02], [-11, 9, 2.15], [11, 9, 2.15]]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.6), M.window); w.position.set(x, y, z); g.add(w); wins.push(w); }
  for (let i = 0; i < 30; i++) bp.push(new THREE.Vector3(-10.5 + i * 0.72, 8.95, 1.6));
  const r = { id: 'castle', group: g, w: 28, h: 28, depth: 10, lookY: 12, bulbs: [bulbs(g, bp)], hit: [g],
    update(dt, t) { M.window.color.setRGB(0.06 + this.power * (1.7 + Math.sin(t * 7) * 0.12 * this.power), 0.012 + this.power * 0.03, 0.02 + this.power * 0.06); } };
  place(r); g.updateMatrixWorld(); castleClimb.forEach(([x, z, tall]) => { const w = g.localToWorld(new THREE.Vector3(x, 0, z)); climb(w.x, w.z, 2.15, 0, tall * 0.7, 3, 6); }); const p = g.position; roseBush(p.clone().add(new THREE.Vector3(-14, 0, 4).applyQuaternion(g.quaternion)), 4, 34); roseBush(p.clone().add(new THREE.Vector3(14, 0, 4).applyQuaternion(g.quaternion)), 4, 34);
}

/* ---------------- entrance gate + fence ---------------- */
{ const z = 48, title = new THREE.TextureLoader().load('title.webp'); title.colorSpace = THREE.SRGBColorSpace;
  for (const x of [-5.4, 5.4]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 10, 1.6), M.stone); p.position.set(x, 5, z); scene.add(p);
    const c = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.6, 4), M.silver); c.position.set(x, 11.3, z); c.rotation.y = Math.PI / 4; scene.add(c);
    climb(x, z, 1.15, 0, 9.5, 3.5, 8); }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(5.4, 0.22, 8, 48, Math.PI), M.silver); arch.position.set(0, 10, z); scene.add(arch);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 10.4 * 418 / 1400), new THREE.MeshBasicMaterial({ map: title, transparent: true, toneMapped: false, color: new THREE.Color(1.15, 1.15, 1.2), depthWrite: false }));
  sign.position.set(0, 12.6, z + 0.06); scene.add(sign);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 3.2), M.iron); back.position.set(0, 12.6, z - 0.06); back.rotation.y = Math.PI; scene.add(back);
  const bars = [], tips = [];
  for (let x = -40; x <= 40; x += 0.55) { if (Math.abs(x) < 6.4) continue; const zz = z + Math.pow(Math.abs(x) / 40, 2) * -14; bars.push([x, zz]); }
  const bm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.045, 3.4, 5), M.iron, bars.length), tm = new THREE.InstancedMesh(new THREE.ConeGeometry(0.1, 0.4, 4), M.iron, bars.length);
  bars.forEach(([x, zz], i) => { _o.position.set(x, 1.7, zz); _o.rotation.set(0, 0, 0); _o.scale.setScalar(1); _o.updateMatrix(); bm.setMatrixAt(i, _o.matrix); _o.position.y = 3.55; _o.updateMatrix(); tm.setMatrixAt(i, _o.matrix); });
  scene.add(bm, tm);
  for (let s = -1; s <= 1; s += 2) for (const y of [0.6, 2.9]) { const pts = []; for (let x = 6.4; x <= 40; x += 2) pts.push(new THREE.Vector3(s * x, y, z + Math.pow(x / 40, 2) * -14)); const c = new THREE.CatmullRomCurve3(pts); scene.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.05, 5), M.iron)); }
  for (let s = -1; s <= 1; s += 2) { const pts = []; for (let x = 6.4; x <= 38; x += 1.5) pts.push(new THREE.Vector3(s * x, rr(0.3, 3), z + Math.pow(x / 40, 2) * -14 + rr(-.2, .2))); vine(pts, 0.05, 18);
    roseBush(new THREE.Vector3(s * 9, 0, z - 1.5), 2.5, 22); }
}

/* build the collected instances */
function inst(geo, mat, arr) { if (!arr.length) return; const m = new THREE.InstancedMesh(geo, mat, arr.length); arr.forEach((mx, i) => m.setMatrixAt(i, mx)); scene.add(m); }
inst(ROSE, M.rose, roseM); inst(LEAF, M.leaf, leafM); inst(BUSH, M.bush, bushM); inst(new THREE.ConeGeometry(0.035, 0.18, 4), M.thorn, thornM);
scene.add(new THREE.Mesh(mergeGeometries(vineGeos), M.vine));

/* ---------------- levers and locks ---------------- */
let FONT_OK = false;
function plaqueTex(text) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#2a272c'); gr.addColorStop(1, '#0d0b0e'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#a9abb3'; g.lineWidth = 8; g.strokeRect(14, 14, 484, 228);
  g.font = '86px P'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const tg = g.createLinearGradient(0, 70, 0, 190); tg.addColorStop(0, '#f6f6f8'); tg.addColorStop(.5, '#6a6b70'); tg.addColorStop(.6, '#c4c5cb'); tg.addColorStop(1, '#f0f1f5'); g.fillStyle = tg;
  g.fillText(text, 256, 132); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function fmt(s) { const [y, m, d] = s.split('-').map(Number); return d + ' · ' + m; }
const knobMat = new THREE.MeshStandardMaterial({ color: 0x8a0a16, emissive: 0xff1a2a, emissiveIntensity: 1, roughness: 0.3 });
function rideState(r) { if (Q.has('all')) return fixedSet.has(r.id) ? 'fixed' : 'broken'; const d = daysUntil(r.open); return d > 0 ? 'locked' : (fixedSet.has(r.id) ? 'fixed' : 'broken'); }
function viewDist(r) {
  const vf = camera.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
  return Math.min(RR + 2, Math.max(r.h / (2 * Math.tan(vf / 2)), r.w / (2 * Math.tan(hf / 2))) * 1.12 + r.depth / 2);
}
function setFov() { camera.fov = camera.aspect < 0.8 ? 68 : camera.aspect < 1.2 ? 60 : 52; camera.updateProjectionMatrix(); }
setFov();
function addProps(r) {
  const D = viewDist(r); r.D = D;
  const front = r.depth / 2 + 2.2, s = Math.max(1, D / 24);
  if (r.state === 'locked') {
    const b = new THREE.Group(); b.position.z = front; r.group.add(b); r.barrier = b;
    const span = Math.min(r.w * 0.42, 9);
    for (const x of [-span, span]) { const p = cyl(0.14 * s, 0.16 * s, 2.4 * s, M.silver, 8); p.position.set(x, 1.2 * s, 0); b.add(p); }
    const links = 34, lm = new THREE.InstancedMesh(new THREE.TorusGeometry(0.16 * s, 0.045 * s, 5, 10), M.iron, links);
    for (let i = 0; i < links; i++) { const t = i / (links - 1), x = -span + 2 * span * t, y = 2.2 * s - Math.sin(t * Math.PI) * 0.9 * s; _o.position.set(x, y, 0); _o.rotation.set(0, i % 2 ? Math.PI / 2 : 0, 0); _o.scale.setScalar(1); _o.updateMatrix(); lm.setMatrixAt(i, _o.matrix); }
    b.add(lm);
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.7 * s, 0.6 * s, 0.25 * s), M.silver); lock.position.set(0, 1.0 * s, 0.1); b.add(lock);
    const sh = new THREE.Mesh(new THREE.TorusGeometry(0.25 * s, 0.06 * s, 6, 16, Math.PI), M.silver); sh.position.set(0, 1.3 * s, 0.1); b.add(sh);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.4 * s, 1.2 * s), new THREE.MeshStandardMaterial({ map: plaqueTex(fmt(r.open)), roughness: 0.4, metalness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.12, emissiveMap: null }));
    pl.material.emissiveMap = pl.material.map; pl.position.set(0, 0.05 * s + 0.0, 0.14); pl.position.y = 0.05 + 0.0; pl.position.y = -0.05 * s + 0.0; b.add(pl); pl.position.y = 1.0 * s - 0.95 * s;
    // keep it lifeless: a couple of dead bulbs sputter
  } else if (r.state === 'broken') {
    const L = new THREE.Group(); L.position.set(Math.min(D * 0.16, r.w * 0.38 + 1.5), 0, Math.min(D * 0.45, front + 4)); L.scale.setScalar(s * 1.2); r.group.add(L); r.lever = L;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.6), M.iron); box.position.y = 0.55; L.add(box);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.66), M.silver); plate.position.y = 1.12; L.add(plate);
    const arm = new THREE.Group(); arm.position.y = 1.15; arm.rotation.x = -0.6; L.add(arm); r.arm = arm;
    const st = cyl(0.05, 0.05, 1.3, M.silver, 8); st.position.y = 0.65; arm.add(st);
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), knobMat); k.position.y = 1.32; arm.add(k);
    r.lever.traverse(o => o.userData.lever = true);
  }
}

/* ---------------- post ---------------- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.85, 0.55, 0.82); composer.addPass(bloom);
composer.addPass(new OutputPass());
const fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: { value: 0 }, flash: { value: 0 }, black: { value: 1 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float time,flash,black;varying vec2 vUv;
  void main(){vec4 c=texture2D(tDiffuse,vUv);float n=fract(sin(dot(vUv*vec2(12.9898,78.233)+fract(time)*7.,vec2(1.,1.)))*43758.5453);
   c.rgb+=(n-.5)*.05;float v=smoothstep(1.05,.3,length((vUv-.5)*vec2(1.15,1.))*1.25);c.rgb*=mix(.28,1.,v);
   c.rgb+=flash*vec3(.55,.56,.62);c.rgb*=1.-black;gl_FragColor=c;}` });
composer.addPass(fin);

/* ---------------- sound ---------------- */
let AC = null;
function noiseBuf(sec) { const b = AC.createBuffer(1, AC.sampleRate * sec, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
function thunder(delay = 0, vol = 0.7) { if (!AC) return; const t = AC.currentTime + delay, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf(4); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(90, t + 3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 3.8);
  s.connect(f).connect(g).connect(AC.destination); s.start(t); }
function clunk() { if (!AC) return; const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + 0.4);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g2 = AC.createGain(); s.buffer = noiseBuf(0.2); f.type = 'bandpass'; f.frequency.value = 2400; g2.gain.setValueAtTime(0.5, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.15); s.connect(f).connect(g2).connect(AC.destination); s.start(t); }
function powerUp() { if (!AC) return; const t = AC.currentTime, o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(38, t); o.frequency.exponentialRampToValueAtTime(110, t + 2.6);
  f.type = 'lowpass'; f.frequency.setValueAtTime(120, t); f.frequency.exponentialRampToValueAtTime(1600, t + 2.6); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.6); g.gain.linearRampToValueAtTime(0.0, t + 3.4);
  o.connect(f).connect(g).connect(AC.destination); o.start(t); o.stop(t + 3.5);
  for (let i = 0; i < 14; i++) { const tt = t + Math.random() * 1.4, s = AC.createBufferSource(), hp = AC.createBiquadFilter(), gg = AC.createGain(); s.buffer = noiseBuf(0.05); hp.type = 'highpass'; hp.frequency.value = 3000; gg.gain.setValueAtTime(0.25 * Math.random(), tt); gg.gain.exponentialRampToValueAtTime(0.001, tt + 0.04); s.connect(hp).connect(gg).connect(AC.destination); s.start(tt); } }

const TEASE = SCHEDULE.map((s, i) => { const a = new Audio(); a.preload = 'none'; a.src = 't/' + (i + 1) + '.mp3'; return a; });
let playing = -1;
TEASE.forEach((a, i) => { a.onended = a.onpause = a.onerror = () => { if (playing === i) playing = -1; }; });
function playTeaser(r) { TEASE.forEach((a, i) => { if (i !== r.n) a.pause(); }); const a = TEASE[r.n]; if (playing === r.n) { a.pause(); return; } a.currentTime = 0; a.play().catch(() => {}); playing = r.n; }

/* sparks */
const SP = 160, spG = new THREE.BufferGeometry(), spP = new Float32Array(SP * 3), spV = new Float32Array(SP * 3), spL = new Float32Array(SP);
spG.setAttribute('position', new THREE.BufferAttribute(spP, 3));
const sparks = new THREE.Points(spG, new THREE.PointsMaterial({ size: 0.14, color: new THREE.Color(4, 2.2, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); scene.add(sparks);
function burst(p, n = 80) { let k = 0; for (let i = 0; i < SP && k < n; i++) if (spL[i] <= 0) { spL[i] = rr(0.5, 1.3); spP.set([p.x, p.y, p.z], i * 3); spV.set([rr(-3, 3), rr(1, 6), rr(-3, 3)], i * 3); k++; } }

/* ---------------- camera & browsing ---------------- */
const order = rides.slice().sort((a, b) => a.theta - b.theta);
let focus = null, camA = 0, camAT = 0, camD = 30, camY = 6, lookY = 8, mode = 'intro', introT = -1, dragX = null, dragMoved = 0;
function focusOn(r) { focus = r; let d = r.theta - camAT; d = Math.atan2(Math.sin(d), Math.cos(d)); camAT += d; updHint(); }
function step(k) { const i = order.indexOf(focus); focusOn(order[(i + k + order.length) % order.length]); }
const hint = $('#hint');
function updHint() {
  if (!focus || mode !== 'browse') { hint.classList.remove('on'); return; }
  let t = '';
  if (focus.state === 'locked') { const d = daysUntil(focus.open); t = d === 1 ? 'opens tomorrow' : 'opens in ' + d + ' days'; }
  else if (focus.state === 'broken') t = 'pull the lever';
  else if (focus.fixing) t = '';
  else t = playing === focus.n ? '' : 'touch the ride';
  hint.textContent = t; hint.classList.toggle('on', !!t);
}
function viewFor(r) { const D = viewDist(r); return { D, y: Math.max(2.2, r.lookY * 0.45), ly: r.lookY }; }

/* fixing a ride */
function fix(r) {
  if (r.state !== 'broken' || r.fixing) return; r.fixing = true; r.fixT = 0; clunk(); updHint();
  const wp = new THREE.Vector3(); r.arm.getWorldPosition(wp); burst(wp.add(new THREE.Vector3(0, 1.2, 0)), 90);
  setTimeout(powerUp, 250);
}
function finishFix(r) { r.fixing = false; r.state = 'fixed'; fixedSet.add(r.id); saveFixed(); playTeaser(r); updHint(); }

/* input */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
addEventListener('pointerdown', e => { if (mode !== 'browse') return; dragX = e.clientX; dragMoved = 0; });
addEventListener('pointermove', e => { if (dragX === null) return; const dx = e.clientX - dragX; dragMoved += Math.abs(dx); dragX = e.clientX; camAT -= dx * 0.0042; });
addEventListener('pointerup', e => { if (dragX === null) return; dragX = null;
  if (e.target.closest && (e.target.closest('a') || e.target.closest('.ar'))) return;
  if (dragMoved > 12) { let best = null, bd = 9; for (const r of rides) { const d = Math.abs(Math.atan2(Math.sin(r.theta - camAT), Math.cos(r.theta - camAT))); if (d < bd) { bd = d; best = r; } } focusOn(best); return; }
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(rides.map(r => r.group), true);
  if (hits.length) { let o = hits[0].object; while (o && !rides.find(r => r.group === o)) o = o.parent; const r = rides.find(q => q.group === o);
    if (r && r !== focus) { focusOn(r); return; }
    if (r) { if (r.state === 'broken') fix(r); else if (r.state === 'fixed' && !r.fixing) { playTeaser(r); setTimeout(updHint, 50); } } }
});
addEventListener('keydown', e => { if (mode !== 'browse') return; if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); if ((e.key === 'Enter' || e.key === ' ') && focus) { if (focus.state === 'broken') fix(focus); else if (focus.state === 'fixed') playTeaser(focus); } });
$('#l').addEventListener('pointerup', e => { e.stopPropagation(); step(-1); });
$('#r').addEventListener('pointerup', e => { e.stopPropagation(); step(1); });
['dblclick', 'contextmenu', 'dragstart'].forEach(v => addEventListener(v, e => e.preventDefault()));

/* ---------------- start ---------------- */
document.fonts.load('80px P').catch(() => 0).then(() => {
  rides.forEach(r => { r.state = rideState(r); if (r.state === 'fixed') { r.power = 1; r.lit = 1; } addProps(r); });
});
$('#gate').addEventListener('click', () => {
  if (mode !== 'intro' || introT >= 0) return;
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
  $('#gate').classList.add('off'); introT = 0; thunder(0.25, 0.8); thunder(2.2, 0.45);
});
const first = () => rides.find(r => r.state === 'broken') || rides.find(r => r.state === 'fixed') || rides.find(r => r.id === 'castle');

let flash = 0, nextBolt = 14;
function bolt() { flash = 1; setTimeout(() => flash = 0.7, 90); setTimeout(() => flash = 1, 180); }
const introPos = [new THREE.Vector3(0, 3, 92), new THREE.Vector3(0, 3.4, 62), new THREE.Vector3(0, 4.4, 46), new THREE.Vector3(0, 5.5, 30)];
const introLook = [new THREE.Vector3(0, 9, 48), new THREE.Vector3(0, 10, 40), new THREE.Vector3(0, 9, 20), new THREE.Vector3(0, 9, 0)];
const _v = new THREE.Vector3(), _l = new THREE.Vector3();
let last = performance.now(), T = 0, perf = [], perfDone = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt;
  fin.uniforms.time.value = T;
  if (mode === 'browse' && !perfDone) { perf.push(dt); if (perf.length > 90) { perfDone = true; const avg = perf.reduce((a, b) => a + b) / perf.length; if (avg > 0.03) { renderer.setPixelRatio(1); composer.setPixelRatio(1); bloom.strength = 0.7; } } }

  if (mode === 'intro') {
    if (introT < 0) { fin.uniforms.black.value = 1; camera.position.copy(introPos[0]); camera.lookAt(introLook[0]); }
    else {
      introT += dt; fin.uniforms.black.value = 1 - sm(0.2, 0.35, introT) * 0.0 - (introT > 0.25 ? 1 : 0) * 1;
      if (introT > 0.25 && introT < 0.3) bolt();
      if (introT > 2.15 && introT < 2.2) bolt();
      fin.uniforms.black.value = introT < 0.25 ? 1 : Math.max(0, 0.85 - sm(0.3, 3.5, introT) * 0.85);
      const k = sm(0.8, 7.5, introT) * 3, i = Math.min(2, Math.floor(k)), f = k - i;
      const target = first(), v = viewFor(target);
      const endP = new THREE.Vector3(Math.sin(target.theta) * (RR - v.D), v.y, -Math.cos(target.theta) * (RR - v.D));
      const endL = new THREE.Vector3(Math.sin(target.theta) * RR, v.ly, -Math.cos(target.theta) * RR);
      _v.lerpVectors(introPos[i], introPos[i + 1], f); _l.lerpVectors(introLook[i], introLook[i + 1], f);
      const e = sm(6.2, 9.5, introT); _v.lerp(endP, e); _l.lerp(endL, e);
      camera.position.copy(_v); camera.lookAt(_l);
      if (introT > 9.5) { mode = 'browse'; camA = camAT = target.theta; camD = v.D; camY = v.y; lookY = v.ly; focusOn(target);
        $('#top').classList.add('on'); $('#out').classList.add('on'); $('#l').classList.add('on'); $('#r').classList.add('on'); }
    }
  } else {
    if (dragX === null) { let d = camAT - camA; camA += d * Math.min(1, dt * 2.6); } else camA += (camAT - camA) * Math.min(1, dt * 10);
    if (focus) { const v = viewFor(focus); camD += (v.D - camD) * Math.min(1, dt * 2); camY += (v.y - camY) * Math.min(1, dt * 2); lookY += (v.ly - lookY) * Math.min(1, dt * 2); }
    const sway = Math.sin(T * 0.3) * 0.012, a = camA + sway, cr = RR - camD;
    camera.position.set(Math.sin(a) * cr, camY + Math.sin(T * 0.5) * 0.08, -Math.cos(a) * cr);
    camera.lookAt(Math.sin(camA) * RR, lookY, -Math.cos(camA) * RR);
  }

  /* lightning now and then */
  if (mode === 'browse' && T > nextBolt) { bolt(); thunder(rr(0.4, 1.4), 0.35); nextBolt = T + rr(14, 30); }
  flash *= Math.pow(0.02, dt); skyU.flash.value = flash; fin.uniforms.flash.value = flash * 0.12; hemi.intensity = 0.3 + flash * 2.5;

  /* rides */
  for (const r of rides) {
    if (r.fixing) { r.fixT += dt; if (r.arm) r.arm.rotation.x = -0.6 + 1.25 * sm(0, 0.25, r.fixT);
      r.flick = r.fixT < 1.4 ? 1 : 0; r.lit = sm(1.3, 3.3, r.fixT); r.power = sm(2.4, 5, r.fixT); if (r.fixT > 3.4) finishFix(r);
      if (r.fixT > 1.3 && r.fixT < 3.3 && Math.random() < 0.25) { const p = new THREE.Vector3(rr(-r.w / 3, r.w / 3), rr(1, r.h * 0.8), 0); r.group.localToWorld(p); burst(p, 6); } }
    r.update(dt, T);
    r.light.intensity = (r.lit * 60 + (r.flick ? Math.random() * 30 : 0)) * (r.id === 'castle' ? 1.5 : 1);
    let idx = 0; const playingMe = playing === r.n;
    for (const m of r.bulbs) { for (let i = 0; i < m.count; i++, idx++) {
      const c = r.bulbCol[idx]; let k;
      if (r.state === 'locked') k = 0;
      else if (r.lit <= 0 && !r.flick) k = (idx % 23 === 0 && Math.random() < 0.04) ? 0.25 : 0;
      else { const on = idx / r.bulbN < r.lit; k = on ? 1 : 0; if (r.flick && Math.random() < 0.15) k = Math.random();
        if (on && r.lit >= 1) k = r.chase ? 0.55 + 0.45 * Math.sin(T * 6 - idx * 0.35) : (playingMe ? 0.75 + 0.25 * Math.sin(T * 9 - idx * 0.5) : 0.9 + 0.1 * Math.sin(T * 2 + idx)); }
      if (k <= 0.001) m.setColorAt(i, DARK); else { _col.copy(c).multiplyScalar(k); _col.r = Math.max(_col.r, DARK.r); m.setColorAt(i, _col); } }
      m.instanceColor.needsUpdate = true; }
    if (r.lever && r.state === 'broken') knobMat.emissiveIntensity = 0.6 + 0.6 * Math.sin(T * 4);
  }
  /* sparks */
  for (let i = 0; i < SP; i++) { if (spL[i] > 0) { spL[i] -= dt; spV[i * 3 + 1] -= 9.8 * dt; spP[i * 3] += spV[i * 3] * dt; spP[i * 3 + 1] += spV[i * 3 + 1] * dt; spP[i * 3 + 2] += spV[i * 3 + 2] * dt; if (spP[i * 3 + 1] < 0.05) { spP[i * 3 + 1] = 0.05; spV[i * 3 + 1] *= -0.3; } } else spP[i * 3 + 1] = -50; }
  spG.attributes.position.needsUpdate = true;
  /* embers + mist */
  for (let i = 0; i < EMB; i++) { embP[i * 3 + 1] += embV[i] * dt; embP[i * 3] += Math.sin(T * 0.5 + i) * 0.01; if (embP[i * 3 + 1] > 18) embP[i * 3 + 1] = 0; }
  embG.attributes.position.needsUpdate = true;
  mists.forEach(m => m.rotation.z += m.userData.v * dt);

  composer.render();
}
const _col = new THREE.Color();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; setFov(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });
requestAnimationFrame(frame);
window.__park = { skip() { introT = 9.4; }, rides, fix: id => fix(rides.find(r => r.id === id)), focusOn: id => focusOn(rides.find(r => r.id === id)), get mode() { return mode; }, camera };
