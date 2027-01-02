import * as THREE from 'three';
import { FontLoader } from './lib/jsm/loaders/FontLoader.js';
import { TextGeometry } from './lib/jsm/geometries/TextGeometry.js';
import { EffectComposer } from './lib/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/jsm/postprocessing/OutputPass.js';

const MOB = matchMedia('(pointer:coarse)').matches || innerWidth < 760;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sm = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const lerp = (a, b, t) => a + (b - a) * t;
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

const canvas = document.getElementById('gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { document.documentElement.classList.add('nogl'); document.getElementById('tb').classList.add('on'); throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, MOB ? 1.6 : 1.75));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(MOB ? 42 : 34, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 0, 14);

/* ---- a dark studio for the chrome to reflect: soft white strips and one deep red wall ---- */
{
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(30, 30, 30), new THREE.MeshBasicMaterial({ color: 0x050405, side: THREE.BackSide })));
  const strip = (w, h, c, x, y, z, ry = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m); };
  strip(24, 3, new THREE.Color(7, 7, 7.3), 0, 9, -2, 0, Math.PI / 2);           // big top softbox
  strip(2, 18, new THREE.Color(6, 6, 6.3), -11, 0, 2, Math.PI / 2);              // left strip
  strip(2, 18, new THREE.Color(4.5, 4.5, 4.8), 11, 1, -3, -Math.PI / 2);         // right strip
  strip(26, 12, new THREE.Color(0.9, 0.9, 0.95), 0, 2, 14, Math.PI);             // soft fill behind camera
  strip(5, 6, new THREE.Color(2.2, 0.05, 0.12), 9, -5, 12, Math.PI);             // small red accent
  strip(30, 1.2, new THREE.Color(1.1, 0.03, 0.08), 0, -9, 0, 0, -Math.PI / 2);   // thin red floor glow
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.02).texture;
}
scene.environmentIntensity = 1.0;
const ENV = scene.environment;
const keyL = new THREE.PointLight(0xff2a3a, 4, 30, 2); keyL.position.set(-4, -2, 6); scene.add(keyL);

/* ---- chrome ---- */
const chrome = new THREE.MeshPhysicalMaterial({ envMap: ENV, color: 0xf2f2f5, metalness: 1, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.06 });

/* ---- studio columns: finished songs glow white, the one in progress fills red ---- */
const cols = new THREE.Group(); scene.add(cols);
const S = window.STUDIO || { finished: 3, inProgress: 1, open: 2 };
const colMeshes = [];
{
  const n = S.finished + S.inProgress + S.open, geo = new THREE.BoxGeometry(0.34, 1, 0.34);
  for (let i = 0; i < n; i++) {
    const kind = i < S.finished ? 'done' : i < S.finished + S.inProgress ? 'wip' : 'open';
    const g = new THREE.Group(); g.position.x = (i - (n - 1) / 2) * 0.62; cols.add(g);
    const shell = new THREE.Mesh(geo, kind === 'done' ? new THREE.MeshPhysicalMaterial({ envMap: ENV, color: 0x0a0a0c, metalness: 0.7, roughness: 0.3, envMapIntensity: 0.18, emissive: new THREE.Color(0.07, 0.07, 0.08), transparent: true, opacity: 0.8 })
      : new THREE.MeshPhysicalMaterial({ color: 0x0a0a0c, metalness: 0.2, roughness: 0.08, transmission: 0, transparent: true, opacity: kind === 'open' ? 0.28 : 0.45 }));
    g.add(shell);
    let fill = null;
    if (kind === 'wip') { fill = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x220004, emissive: new THREE.Color(0.55, 0.012, 0.035) })); fill.scale.set(0.8, 1, 0.8); g.add(fill); }
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: kind === 'open' ? 0x2a2b30 : kind === 'wip' ? 0x6a1018 : 0x5a5b62, transparent: true, opacity: 0.5 })); g.add(edge);
    colMeshes.push({ g, shell, fill, edge, kind, h: 3.2, ph: rnd() * 6 });
  }
}

/* ---- the name, as real 3D letters ---- */
const letters = [];
let nameW = 1, wordStart = 0, wideW = 1, stackW = 1, stacked = false;
const name = new THREE.Group(); scene.add(name);
fetch('name3d.json').then(r => r.json()).then(data => {
  const font = new FontLoader().parse(data);
  const size = 1, scale = size / data.resolution;
  const text = 'yo agami'; let x = 0, word = 0;
  const opts = { font, size, depth: 0.28, curveSegments: MOB ? 7 : 10, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.028, bevelSegments: MOB ? 3 : 5 };
  for (const ch of text) {
    const gl = data.glyphs[ch];
    if (ch === ' ') { x += (data.glyphs['o'].ha * scale) * 0.55; word = 1; wordStart = x; continue; }
    const geo = new TextGeometry(ch, opts); geo.computeBoundingBox();
    const bb = geo.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2, cz = (bb.min.z + bb.max.z) / 2;
    geo.translate(-cx, -cy, -cz);
    const m = new THREE.Mesh(geo, chrome); name.add(m);
    letters.push({ m, word, wx: x + cx - (word ? wordStart : 0), cy, home: new THREE.Vector3(x + cx, cy, 0), spin: new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(5),
      flyIn: new THREE.Vector3((rnd() - .5) * 18, (rnd() - .5) * 12, -10 - rnd() * 18),
      scatter: new THREE.Vector3(), r1: rnd(), r2: rnd(), r3: rnd(),
      cloud: new THREE.Vector3((rnd() < .5 ? -1 : 1) * (4 + rnd() * 9), (rnd() - .5) * 10, -12 - rnd() * 12), delay: 0 });
    x += gl.ha * scale - 0.02;
  }
  wideW = x; stackW = x - wordStart;
  letters.forEach((L, i) => { L.delay = i * 0.09; });
  layoutName();
  fontReady = true;
});

/* ---- stage lights: soft volumetric beams in haze, fixtures glowing at the top ---- */
const beamMat = (c) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { col: { value: new THREE.Color(c) }, op: { value: 0 }, t: { value: 0 } },
  vertexShader: 'varying vec2 vUv;varying vec3 vN;varying vec3 vV;varying vec3 vW;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mv=viewMatrix*w;vN=normalize(normalMatrix*normal);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
  fragmentShader: `uniform vec3 col;uniform float op,t;varying vec2 vUv;varying vec3 vN;varying vec3 vV;varying vec3 vW;
  float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
  float n(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
  void main(){
    float along=vUv.y;                                   // 1 at the fixture, 0 at the far end
    float fall=pow(along,2.4)*smoothstep(0.,.35,along);  // bright near the light, gone before the end
    float edge=pow(abs(dot(vN,vV)),3.2);                 // soft sides, no hard outline
    vec3 q=vW*.32+vec3(0.,-t*.12,t*.05);
    float haze=.45+.55*(n(q)*.6+n(q*2.3+7.)*.4);          // light catching drifting smoke
    gl_FragColor=vec4(col*fall*edge*haze*op,1.);}` });
function flareTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.12, 'rgba(255,255,255,.75)'); gr.addColorStop(.35, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); }
const beams = [];
{
  const geo = new THREE.ConeGeometry(3.4, 26, 48, 1, true); geo.translate(0, -13, 0); // apex at the fixture
  const ft = flareTex();
  const rig = [[-8.5, 0xfff4ec, 0.0], [-3, 0xd0101f, 1.7], [3, 0xfff4ec, 3.1], [8.5, 0xd0101f, 4.6]];
  rig.forEach(([x, c, ph], i) => {
    const m = new THREE.Mesh(geo, beamMat(c)); m.position.set(x, 9.5, -10); scene.add(m);
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: ft, color: new THREE.Color(c).multiplyScalar(1.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    f.position.set(x, 9.5, -10); f.scale.setScalar(1.1); scene.add(f);
    m.userData = { ph, c: new THREE.Color(c), x, f, on: 0.35 + i * 0.45 };
    beams.push(m);
  });
}
/* haze: fine dust floating in the beams */
const DUST = MOB ? 260 : 520, dustG = new THREE.BufferGeometry(), dustP = new Float32Array(DUST * 3);
for (let i = 0; i < DUST; i++) { dustP[i * 3] = (rnd() - .5) * 26; dustP[i * 3 + 1] = (rnd() - .5) * 16; dustP[i * 3 + 2] = -12 + rnd() * 16; }
dustG.setAttribute('position', new THREE.BufferAttribute(dustP, 3));
const dust = new THREE.Points(dustG, new THREE.PointsMaterial({ size: 0.035, color: 0xcfd0d6, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
scene.add(dust);

/* ---- post ---- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.3, 0.5, 0.93); composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ---- scroll → where we are in the story ---- */
const scenes = [...document.querySelectorAll('[data-scene]')];
let stage = 0, stageT = 0;
function readStage() {
  const mid = scrollY + innerHeight * 0.5; let s = 0;
  for (let i = 0; i < scenes.length; i++) {
    const top = scenes[i].offsetTop + scenes[i].offsetHeight * 0.5, next = scenes[i + 1] ? scenes[i + 1].offsetTop + scenes[i + 1].offsetHeight * 0.5 : Infinity;
    if (i === 0 && mid < top) { s = 0; break; }
    if (mid >= top && mid < next) { s = i + (next === Infinity ? 0 : (mid - top) / (next - top)); break; }
  }
  stageT = s;
  document.getElementById('tb').classList.toggle('on', s > 1.35);
}
addEventListener('scroll', readStage, { passive: true }); readStage();

/* pointer / tilt */
let px = 0, py = 0, tx = 0, ty = 0;
// the scene stays still: it does not follow the mouse

function layoutName() {
  stacked = camera.aspect < 0.8;
  const cen = w => { const xs = letters.filter(L => L.word === w).map(L => L.wx); return (Math.min(...xs) + Math.max(...xs)) / 2; }, c0 = cen(0), c1 = cen(1);
  letters.forEach((L, i) => {
    if (stacked) { L.home.set(L.wx - (L.word ? c1 : c0), L.cy - 0.36 + (L.word ? -0.62 : 0.62), 0); }
    else { L.home.set((L.word ? wordStart : 0) + L.wx - wideW / 2, L.cy - 0.36, 0); }
    const side = L.home.x < 0 ? -1 : 1; L.scatter.set(side * (9 + L.r1 * 5) + L.home.x * 2, L.home.y * 3 + (i % 2 ? 3 : -3) * (0.6 + L.r2), 3 + L.r3 * 3);
  });
  nameW = stacked ? stackW : wideW;
}
function fitScale() { // make the name fill the width of the screen
  const dist = camera.position.z, vh = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), vw = vh * camera.aspect;
  return Math.min((vw * (stacked ? 0.86 : 0.84)) / nameW, vh * (stacked ? 0.2 : 0.42));
}
const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100vh;height:100lvh;pointer-events:none;visibility:hidden'; document.body.appendChild(probe);
let VW = 0, VH = 0;
function resize(force) {
  const w = innerWidth, h = Math.max(probe.offsetHeight, innerHeight);
  if (!force && w === VW && (MOB || Math.abs(h - VH) < 2)) { readStage(); return; } // address bar moved: nothing to redo
  VW = w; VH = h;
  canvas.style.height = h + 'px';
  camera.aspect = w / h; camera.fov = camera.aspect < 0.8 ? 44 : 34; camera.updateProjectionMatrix();
  renderer.setSize(w, h, false); composer.setSize(w, h); if (letters.length) layoutName(); readStage();
}
addEventListener('resize', () => resize(false)); addEventListener('orientationchange', () => setTimeout(() => resize(true), 250)); resize(true);

let t0 = 0, fontReady = false, last = performance.now(), T = 0, perf = [], perfDone = false;
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // wait for the logo intro to finish before the name and lights start
  if (window.__go) { T += dt; if (fontReady && !t0) t0 = now; }
  // slower phones: drop sharpness a little so it stays smooth
  if (!perfDone && T > 3) { perf.push(dt); if (perf.length > 90) { perfDone = true; const avg = perf.reduce((a, b) => a + b) / perf.length;
    if (avg > 1 / 42) { renderer.setPixelRatio(1); composer.setPixelRatio(1); composer.setSize(VW, VH); } } }
  stage += (stageT - stage) * Math.min(1, dt * (REDUCED ? 20 : 2.4));
  px += (tx - px) * Math.min(1, dt * 3); py += (ty - py) * Math.min(1, dt * 3);
  const s = stage;

  // light moves across the chrome slowly; scrolling turns it faster
  scene.environmentRotation.set(0.15, T * 0.12 + s * 0.6, 0); chrome.envMapRotation.copy(scene.environmentRotation);
  keyL.position.set(Math.sin(T * 0.6) * 6, -2 + Math.cos(T * 0.4) * 1.5, 6);

  // the name: arrive, hold, break apart into the camera, drift as a cloud, come back together at the end
  if (letters.length) {
    const sc = fitScale(), intro = t0 ? (now - t0) / 1000 : 0;
    const scat = sm(0.08, 0.6, s), cloudK = sm(0.5, 1.3, s), back = sm(4.35, 5.0, s);
    letters.forEach((L, i) => {
      const a = REDUCED ? 1 : sm(L.delay, L.delay + 1.6, intro);
      // home (with a slow breathing float)
      _v.copy(L.home).multiplyScalar(sc); _v.y += Math.sin(T * 0.9 + i) * 0.04 * sc;
      // fly in from the dark
      _v2.copy(L.flyIn); _v.lerpVectors(_v2, _v, a);
      // scatter past the camera
      _v.lerp(_v2.copy(L.home).multiplyScalar(sc).add(L.scatter), scat * (1 - cloudK));
      // cloud
      const cl = _v2.copy(L.cloud); cl.x += Math.sin(T * 0.2 + i * 1.7) * 1.2; cl.y += Math.cos(T * 0.17 + i) * 0.8;
      _v.lerp(cl, cloudK * (1 - back));
      // back together, a bit smaller, higher up
      if (back > 0) { const vh = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); _v2.copy(L.home).multiplyScalar(sc * 0.62); _v2.y += vh * 0.3; _v.lerp(_v2, back); }
      L.m.position.copy(_v);
      const spinK = (1 - a) * 1.6 + scat * (1 - back) * 1.2 + cloudK * (1 - back) * (0.4 + T * 0.05);
      L.m.rotation.set(L.spin.x * spinK + py * 0.12, L.spin.y * spinK + px * 0.22, L.spin.z * spinK * 0.5);
      L.m.scale.setScalar(sc * lerp(1, 0.75, cloudK * (1 - back)) * lerp(1, 0.62, back));
    });
    name.rotation.y = 0; name.rotation.x = 0;
    chrome.envMapIntensity = 1 - 0.7 * cloudK * (1 - back) - 0.15 * back;
  }

  // studio columns rise for the AgamiPark part
  const up = sm(1.45, 2.0, s) * (1 - sm(2.45, 2.95, s));
  cols.visible = up > 0.001;
  if (cols.visible) {
    const wide = camera.aspect > 1;
    const vhc = 2 * (camera.position.z - 1) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), vwc = vhc * camera.aspect;
    if (wide) { cols.position.set(3.6, -1.6, 1); cols.scale.setScalar(1); }
    else { const k = Math.min(1, (vwc * 0.72) / 3.4); cols.scale.setScalar(k); cols.position.set(0, -vhc * 0.44, 1); }
    cols.rotation.y = (wide ? -0.35 : -0.2) + Math.sin(T * 0.3) * 0.05; cols.rotation.x = 0.12;
    colMeshes.forEach((c, i) => {
      const k = sm(i * 0.08, 0.6 + i * 0.08, up), h = c.h * (wide ? 1 : 0.62) * Math.max(0.001, k);
      c.g.scale.set(1, h, 1); c.g.position.y = h / 2 + Math.sin(T * 0.7 + c.ph) * 0.12 * k; c.g.rotation.y = Math.sin(T * 0.25 + c.ph) * 0.25;
      if (c.fill) { const f = 0.35 + 0.25 * Math.sin(T * 1.2); c.fill.scale.y = f; c.fill.position.y = -0.5 + f / 2; }
    });
  }

  // beams: switch on one by one at the start (with a short flicker), then sweep slowly; redder in the studio
  const red = sm(1.5, 2.0, s) * (1 - sm(2.6, 3.1, s));
  beams.forEach((b, i) => { const u = b.userData;
    let on = REDUCED ? 1 : sm(u.on, u.on + 0.25, T); if (!REDUCED && T > u.on && T < u.on + 0.35) on *= 0.35 + 0.65 * (Math.sin(T * 90 + i) > 0 ? 1 : 0.2);
    b.rotation.z = Math.sin(T * 0.17 + u.ph) * 0.38 + px * 0.06; b.rotation.x = 0.22 + Math.cos(T * 0.13 + u.ph) * 0.1;
    b.material.uniforms.t.value = T;
    b.material.uniforms.col.value.copy(u.c).lerp(new THREE.Color(0xd0101f), red * 0.65);
    b.material.uniforms.op.value = on * (0.16 + 0.035 * Math.sin(T * 0.6 + u.ph)) * (s < 1.2 ? 1 : 0.7);
    u.f.material.opacity = on * 0.6; u.f.material.color.copy(b.material.uniforms.col.value).multiplyScalar(1.6); });
  dust.rotation.y = T * 0.01; dust.position.y = Math.sin(T * 0.1) * 0.3;

  bloom.strength = 0.28;
  composer.render();
}
requestAnimationFrame(frame);
