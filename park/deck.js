import * as THREE from 'three';
import { EffectComposer } from './lib/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from './lib/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from './lib/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from './lib/jsm/geometries/RoundedBoxGeometry.js';

/* =========================================================
   One record unlocks per day. Change the dates here.
   Real audio: put teasers in /park/t/1.mp3 ... t/6.mp3
               and voice chops in /park/c/1.mp3 ... c/4.mp3
   Until then the page makes placeholder beats and chops itself.
   ?all opens every record    ?day=2027-01-02 pretends it's that day
   ========================================================= */
const SCHEDULE = ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

const Q = new URLSearchParams(location.search);
const MOB = matchMedia('(pointer:coarse)').matches;
const $ = s => document.querySelector(s);
const TAU = Math.PI * 2, OMEGA = TAU * (33.333 / 60);
const sm = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
function today() { if (Q.get('day')) { const [y, m, d] = Q.get('day').split('-').map(Number); return new Date(y, m - 1, d); } const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
const daysUntil = s => { const [y, m, d] = s.split('-').map(Number); return Math.round((new Date(y, m - 1, d) - today()) / 864e5); };
const isOpen = i => Q.has('all') || daysUntil(SCHEDULE[i]) <= 0;
let heard = new Set(); try { heard = new Set(JSON.parse(localStorage.getItem('agp_heard') || '[]')); } catch (e) {}
const saveHeard = () => { try { localStorage.setItem('agp_heard', JSON.stringify([...heard])); } catch (e) {} };

/* ---------------- renderer ---------------- */
const renderer = new THREE.WebGLRenderer({ antialias: !MOB, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, MOB ? 1.6 : 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x020102);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 200);
scene.add(new THREE.AmbientLight(0x2a1418, 0.6));
const key = new THREE.DirectionalLight(0xfff2f0, 0.9); key.position.set(-4, 10, 5); scene.add(key);
const spots = [[0xff1530, 0], [0xff3fa0, 2.1], [0xc8d0ff, 4.2]].map(([c, ph]) => { const s = new THREE.SpotLight(c, 60, 40, 0.55, 0.7, 1.4); s.position.set(0, 9, 0); s.userData.ph = ph; scene.add(s, s.target); return s; });

/* ---------------- textures ---------------- */
const TL = new THREE.TextureLoader();
const tex = (u, srgb = true) => { const t = TL.load(u); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
function canvasTex(w, h, draw, srgb = true) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
// grooves: roughness rings with gaps between tracks
const grooveRough = canvasTex(1024, 1024, (g, w) => { g.fillStyle = '#777'; g.fillRect(0, 0, w, w); for (let r = 512; r > 170; r -= 1.3) { const gap = [470, 410, 330, 260].some(x => Math.abs(r - x) < 5); g.strokeStyle = gap ? '#d8d8d8' : `rgb(${80 + Math.random() * 60 | 0},0,0)`.replace(',0,0)', `,${80 + Math.random() * 60 | 0},${80 + Math.random() * 60 | 0})`); g.lineWidth = 1.2; g.beginPath(); g.arc(512, 512, r, 0, TAU); g.stroke(); } }, false);
// circular brushed sheen: anisotropy direction = tangent around the centre
const anisoMap = canvasTex(256, 256, (g, w) => { const d = g.createImageData(w, w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const dx = x - w / 2, dy = y - w / 2, l = Math.hypot(dx, dy) || 1, i = (y * w + x) * 4; d.data[i] = (-dy / l * 0.5 + 0.5) * 255; d.data[i + 1] = (dx / l * 0.5 + 0.5) * 255; d.data[i + 2] = 255; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }, false);
const shadowTex = canvasTex(256, 256, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(.6, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });

/* ---------------- materials ---------------- */
const M = {
  body: new THREE.MeshStandardMaterial({ color: 0x141417, metalness: 0.7, roughness: 0.38 }),
  silver: new THREE.MeshStandardMaterial({ color: 0xc4c7cf, metalness: 1, roughness: 0.22 }),
  brushed: new THREE.MeshPhysicalMaterial({ color: 0xa7aab2, metalness: 1, roughness: 0.32, anisotropy: 0.9, anisotropyMap: anisoMap }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.95 }),
  red: new THREE.MeshStandardMaterial({ color: 0x8a0a18, emissive: 0xff1a30, emissiveIntensity: 0.6, roughness: 0.4 }),
  vinyl: new THREE.MeshPhysicalMaterial({ color: 0x060606, roughness: 0.28, roughnessMap: grooveRough, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.18, anisotropy: 1, anisotropyMap: anisoMap, sheen: 0.3, sheenColor: 0x552233 }),
  vinylEdge: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.4 }),
  label: new THREE.MeshStandardMaterial({ map: tex('label.webp'), roughness: 0.55 }),
  shadow: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.9 }),
};

/* ---------------- psychedelic table: liquid light show ---------------- */
const floorU = { t: { value: 0 }, lvl: { value: 0 }, kick: { value: 0 } };
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShaderMaterial({ uniforms: floorU,
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform float t,lvl,kick;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p*=2.03;a*=.5;}return v;}
  void main(){vec2 p=(vUv-.5)*14.;
    vec2 q=vec2(fbm(p+vec2(t*.06,-t*.04)),fbm(p+vec2(5.2,1.3)-t*.05));
    float m=fbm(p+2.6*q+vec2(0.,t*.03));
    vec3 a=vec3(.22,.0,.03),b=vec3(.42,.01,.2),c=vec3(.75,.74,.82);
    vec3 col=mix(a,b,smoothstep(.35,.65,m));col=mix(col,c,smoothstep(.68,.86,m)*.45);
    col*=smoothstep(.1,.9,fract(m*3.+t*.05))*.35+.65;
    float b0=.16+.5*lvl+.55*kick;col*=b0;
    float r=length(vUv-.5)*2.;col*=smoothstep(1.,.15,r);
    float l=0.;for(int i=0;i<3;i++){float an=t*(.25+.13*float(i))+float(i)*2.1;vec2 d=vec2(cos(an),sin(an));float ds=abs(dot(vUv-.5,d));l+=exp(-ds*ds*400000.);}
    col+=vec3(1.,.12,.2)*l*(.08+lvl*1.1)*smoothstep(.9,.2,r);
    gl_FragColor=vec4(col,1.);}` }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);

/* ---------------- turntable ---------------- */
const TT = new THREE.Group(); scene.add(TT);
const plinth = new THREE.Mesh(new RoundedBoxGeometry(4.6, 0.45, 3.6, 4, 0.14), M.body); plinth.position.y = 0.225; TT.add(plinth);
const shadowTT = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 5.4), M.shadow); shadowTT.rotation.x = -Math.PI / 2; shadowTT.position.y = 0.01; TT.add(shadowTT);
const PC = new THREE.Vector3(-0.45, 0.45, 0); // platter centre
const platter = new THREE.Group(); platter.position.copy(PC); TT.add(platter);
const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.64, 1.64, 0.13, 96), [M.brushed, M.silver, M.silver]); plat.position.y = 0.065; platter.add(plat);
{ // strobe dots around the platter edge
  const n = 120, rows = 4, dm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.018, 0.018), M.silver, n * rows), o = new THREE.Object3D(); let k = 0;
  for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const a = i / n * TAU + r * 0.013; o.position.set(Math.cos(a) * 1.645, 0.02 + r * 0.028, Math.sin(a) * 1.645); o.rotation.set(0, -a, 0); o.updateMatrix(); dm.setMatrixAt(k++, o.matrix); }
  platter.add(dm);
}
const mat = new THREE.Mesh(new THREE.CylinderGeometry(1.58, 1.58, 0.02, 96), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.95 })); mat.position.y = 0.14; platter.add(mat);
const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 12), M.silver); spindle.position.set(PC.x, PC.y + 0.2, PC.z); TT.add(spindle);
// strobe light, start button, pitch fader, tonearm
const strobeL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.08, 16), M.red); strobeL.position.set(-1.95, 0.47, 1.45); TT.add(strobeL);
const startBtn = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.1, 0.42, 2, 0.04), M.silver); startBtn.position.set(-1.75, 0.47, 1.0); startBtn.userData.start = true; TT.add(startBtn);
const fader = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 1.4), M.rubber); fader.position.set(1.95, 0.455, 0.65); TT.add(fader);
const faderK = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.14, 0.2, 2, 0.04), M.silver); faderK.position.set(1.95, 0.5, 0.65); TT.add(faderK);
for (const [x, z] of [[-1.05, 1.5], [-0.55, 1.5]]) { const b = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.07, 0.22, 2, 0.03), M.silver); b.position.set(x, 0.465, z); TT.add(b); }
const PIV = new THREE.Vector3(1.62, 0.45, -1.2), ARM = 2.5;
const armBase = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.16, 32), M.silver); armBase.position.set(PIV.x, 0.53, PIV.z); TT.add(armBase);
const arm = new THREE.Group(); arm.position.set(PIV.x, 0.78, PIV.z); TT.add(arm);
{ const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.36, 16), M.silver); post.position.y = -0.12; arm.add(post);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, ARM - 0.25, 12), M.silver); tube.rotation.x = Math.PI / 2; tube.position.z = (ARM - 0.25) / 2; arm.add(tube);
  const cw = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.32, 24), M.body); cw.rotation.x = Math.PI / 2; cw.position.z = -0.4; arm.add(cw);
  const head = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.06, 0.42, 2, 0.02), M.silver); head.position.set(0, -0.02, ARM - 0.12); head.rotation.y = 0.35; arm.add(head);
  const cart = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.22), M.red); cart.position.set(0, -0.09, ARM - 0.1); cart.rotation.y = 0.35; arm.add(cart);
  arm.traverse(o => o.userData.arm = true); }
const rest = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), M.silver); rest.position.set(PIV.x + 0.05, 0.6, PIV.z + 2.3); TT.add(rest);
let ARM_PLAY = 0; { let best = 9; for (let a = 0; a > -1.4; a -= 0.002) { const hx = PIV.x + Math.sin(a) * ARM, hz = PIV.z + Math.cos(a) * ARM, d = Math.abs(Math.hypot(hx - PC.x, hz - PC.z) - 1.42); if (d < best) { best = d; ARM_PLAY = a; } } }

/* the record */
const record = new THREE.Group(); scene.add(record);
const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.03, 128), [M.vinylEdge, M.vinyl, M.vinylEdge]); record.add(disc);
const lab = new THREE.Mesh(new THREE.CircleGeometry(0.54, 64), M.label); lab.rotation.x = -Math.PI / 2; lab.position.y = 0.0155; record.add(lab);
disc.userData.vinyl = lab.userData.vinyl = true;
record.visible = false;

/* ---------------- pads ---------------- */
const PD = new THREE.Group(); scene.add(PD);
const padMats = [], pads = [];
const padBody = new THREE.Mesh(new RoundedBoxGeometry(1, 0.32, 1, 4, 0.1), M.body); padBody.position.y = 0.16; PD.add(padBody);
const shadowPD = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), M.shadow); shadowPD.rotation.x = -Math.PI / 2; shadowPD.position.y = 0.01; PD.add(shadowPD);
for (let i = 0; i < 4; i++) { const m = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.9, emissive: 0xff1430, emissiveIntensity: 0 }); padMats.push(m);
  const p = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.12, 0.92, 3, 0.08), m); p.userData.pad = i; PD.add(p); pads.push(p); }

/* ---------------- record sleeves ---------------- */
const RC = new THREE.Group(); scene.add(RC);
const sleeves = [];
function sleeveTex(i) {
  const img = new Image(); img.src = 'sleeve' + (i + 1) + '.webp';
  const c = document.createElement('canvas'); c.width = c.height = 512; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const draw = () => { const g = c.getContext('2d'); const open = isOpen(i);
    if (img.complete && img.naturalWidth) g.drawImage(img, 0, 0, 512, 512); else { g.fillStyle = '#120408'; g.fillRect(0, 0, 512, 512); }
    if (!open) { g.fillStyle = 'rgba(0,0,0,.62)'; g.fillRect(0, 0, 512, 512); }
    const vg = g.createRadialGradient(256, 256, 120, 256, 256, 380); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = vg; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(200,202,210,.55)'; g.lineWidth = 4; g.strokeRect(10, 10, 492, 492);
    const chrome = (y0, y1) => { const tg = g.createLinearGradient(0, y0, 0, y1); tg.addColorStop(0, '#f6f6f8'); tg.addColorStop(.45, '#bfc0c6'); tg.addColorStop(.52, '#4a4b50'); tg.addColorStop(.66, '#c4c5cb'); tg.addColorStop(1, '#f0f1f5'); return tg; };
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(170,0,30,.9)'; g.shadowBlur = 18;
    if (open) { g.font = '150px P'; g.fillStyle = chrome(180, 330); g.fillText(ROMAN[i], 256, 262); }
    else { const [, m, d] = SCHEDULE[i].split('-').map(Number); g.font = '110px P'; g.fillStyle = chrome(200, 310); g.fillText(d + ' · ' + m, 256, 256); }
    g.shadowBlur = 0; t.needsUpdate = true; };
  img.onload = draw; document.fonts.load('100px P').then(draw); draw(); return t;
}
const sleeveEdge = new THREE.MeshStandardMaterial({ color: 0x1a0a0e, roughness: 0.7 });
for (let i = 0; i < 6; i++) {
  const g = new THREE.Group(); RC.add(g);
  const top = new THREE.MeshStandardMaterial({ map: sleeveTex(i), roughness: 0.6, emissive: 0xff1a30, emissiveIntensity: 0 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.06, 3.2), [sleeveEdge, sleeveEdge, top, sleeveEdge, sleeveEdge, sleeveEdge]); box.position.y = 0.03; box.userData.sleeve = i; g.add(box);
  const peek = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.03, 64), M.vinylEdge); peek.position.set(0.9, 0.02, 0); g.add(peek); peek.visible = isOpen(i);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), M.shadow); sh.rotation.x = -Math.PI / 2; sh.position.y = -0.02; sh.material = M.shadow; g.add(sh);
  sleeves.push({ g, top, box, peek, i, lift: 0 });
}

/* ---------------- layout: phone portrait vs wide screen ---------------- */
let portrait = false;
function layout() {
  camera.aspect = innerWidth / innerHeight; portrait = camera.aspect < 0.9;
  if (portrait) {
    TT.position.set(0, 0, -2.4); TT.rotation.y = 0;
    PD.position.set(0, 0, 0.85); padBody.scale.set(4.5, 1, 1.15); shadowPD.scale.set(5.6, 2, 1);
    pads.forEach((p, i) => p.position.set(-1.65 + i * 1.1, 0.38, 0));
    sleeves.forEach((s, i) => { s.home = new THREE.Vector3(-1.95 + i * 0.78, 0.02 + (5 - i) * 0.07, 2.85 + Math.abs(i - 2.5) * 0.12); s.rot = (i - 2.5) * 0.06; s.scale = 0.62; });
    camera.fov = 40; const d = 17.5 / Math.max(0.42, camera.aspect / 0.47);
    camera.position.set(0, d * 0.96, d * 0.28); camera.lookAt(0, 0, 0.95);
  } else {
    TT.position.set(0.2, 0, 0); TT.rotation.y = 0;
    PD.position.set(4.6, 0, 0.35); padBody.scale.set(2.35, 1, 2.35); shadowPD.scale.set(3.4, 3.4, 1);
    pads.forEach((p, i) => p.position.set(-0.52 + (i % 2) * 1.04, 0.38, -0.52 + (i >> 1) * 1.04));
    sleeves.forEach((s, i) => { const k = i - 2.5; s.home = new THREE.Vector3(-4.55 + Math.abs(k) * 0.08, 0.02 + (5 - i) * 0.07, -k * 0.62 + 0.3); s.rot = 0.12 - k * 0.05; s.scale = 0.72; });
    camera.fov = 36; const w = 13.4, d = w / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect) * 1.0;
    camera.position.set(0, d * 0.86, d * 0.5); camera.lookAt(0, 0, 0.45);
  }
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer && composer.setSize(innerWidth, innerHeight);
}

/* ---------------- post ---------------- */
let composer;
composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.7, 0.5, 0.78); composer.addPass(bloom);
composer.addPass(new OutputPass());
const fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: { value: 0 }, kick: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float time,kick;varying vec2 vUv;
  void main(){vec2 d=(vUv-.5);float ab=.0015+kick*.004;vec4 c;c.r=texture2D(tDiffuse,vUv+d*ab).r;c.g=texture2D(tDiffuse,vUv).g;c.b=texture2D(tDiffuse,vUv-d*ab).b;c.a=1.;
   float n=fract(sin(dot(vUv*vec2(12.9898,78.233)+fract(time)*7.,vec2(1.)))*43758.5453);c.rgb+=(n-.5)*.04;
   c.rgb*=mix(.35,1.,smoothstep(.85,.25,length(d*vec2(1.1,1.))));gl_FragColor=c;}` });
composer.addPass(fin);
layout(); addEventListener('resize', layout);

/* ---------------- audio ---------------- */
let AC = null, master, analyser, recDest, deck = null, deckRate = 0, deckReady = false;
const fbuf = new Uint8Array(256);
async function audioInit() {
  AC = new (window.AudioContext || window.webkitAudioContext)();
  master = AC.createGain(); master.gain.value = 0.9;
  const comp = AC.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4;
  master.connect(comp); comp.connect(AC.destination);
  analyser = AC.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.6; comp.connect(analyser);
  try { recDest = AC.createMediaStreamDestination(); comp.connect(recDest); } catch (e) {}
  try { await AC.audioWorklet.addModule('scratch.js'); deck = new AudioWorkletNode(AC, 'scratch', { numberOfInputs: 0, outputChannelCount: [2] }); deck.connect(master);
    deck.port.onmessage = e => { deckRate = e.data.rate; }; deckReady = true; } catch (e) { console.warn('no worklet', e); }
  chops = await Promise.all([0, 1, 2, 3].map(i => fetchBuf('c/' + (i + 1) + '.mp3').then(b => b || synthChop(i))));
}
async function fetchBuf(u) { try { const r = await fetch(u); if (!r.ok) return null; return await AC.decodeAudioData(await r.arrayBuffer()); } catch (e) { return null; } }

/* placeholder sounds, made right here: a 90s house loop with chopped "voice" */
function voice(ctx, out, t, f0, F, dur, F2, vol = 0.5) {
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 0.97, t + dur);
  const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.5; vg.gain.value = f0 * 0.012; vib.connect(vg).connect(o.frequency);
  const env = ctx.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(vol, t + 0.02); env.gain.setValueAtTime(vol, t + dur * 0.7); env.gain.linearRampToValueAtTime(0, t + dur);
  F.forEach(([f, g], k) => { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 9; bp.frequency.setValueAtTime(f, t); if (F2) bp.frequency.linearRampToValueAtTime(F2[k][0], t + dur * 0.8);
    const gg = ctx.createGain(); gg.gain.value = g; o.connect(bp).connect(gg).connect(env); });
  env.connect(out); o.start(t); o.stop(t + dur + 0.05); vib.start(t); vib.stop(t + dur + 0.05);
}
const AH = [[800, 1], [1150, 0.6], [2900, 0.25]], OH = [[450, 1], [800, 0.5], [2830, 0.15]], YE = [[300, 1], [2200, 0.5], [3000, 0.2]], YE2 = [[720, 1], [1150, 0.6], [2900, 0.25]];
function stab(ctx, out, t, notes, dur, cut) {
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(cut * 3, t); f.frequency.exponentialRampToValueAtTime(cut, t + dur * 0.6);
  const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(0.16, t + 0.008); env.gain.exponentialRampToValueAtTime(0.001, t + dur);
  f.connect(env).connect(out);
  notes.forEach(m => [-6, 6].forEach(dt => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12); o.detune.value = dt; o.connect(f); o.start(t); o.stop(t + dur + 0.02); }));
}
function synthChop(i) {
  const sr = AC.sampleRate, ctx = new OfflineAudioContext(2, sr * 1.2, sr), out = ctx.createGain(); out.connect(ctx.destination);
  if (i === 0) voice(ctx, out, 0, 196, AH, 0.55);
  if (i === 1) voice(ctx, out, 0, 220, YE, 0.5, YE2);
  if (i === 2) voice(ctx, out, 0, 174, OH, 0.7);
  if (i === 3) { stab(ctx, out, 0, [53, 56, 60, 63], 0.6, 900); out.gain.value = 2.2; }
  return ctx.startRendering();
}
function synthLoop(n) {
  const bpm = [122, 124, 120, 126, 118, 123][n], beat = 60 / bpm, bars = 8, dur = bars * 4 * beat, sr = AC.sampleRate;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr), out = ctx.createGain(); out.gain.value = 0.85; out.connect(ctx.destination);
  const nb = ctx.createBuffer(1, sr, sr), nd = nb.getChannelData(0); for (let i = 0; i < sr; i++) nd[i] = Math.random() * 2 - 1;
  const roots = [[53, 49], [57, 53], [55, 51], [52, 48], [50, 46], [56, 52]][n];
  // chords through a slowly opening filter
  const bus = ctx.createBiquadFilter(); bus.type = 'lowpass'; bus.Q.value = 4; bus.frequency.setValueAtTime(350, 0); bus.frequency.exponentialRampToValueAtTime(4200, dur * 0.75); bus.frequency.exponentialRampToValueAtTime(900, dur); bus.connect(out);
  for (let b = 0; b < bars * 4; b++) {
    const t = b * beat;
    { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38); o.connect(g).connect(out); o.start(t); o.stop(t + 0.4); }
    { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = nb; f.type = 'highpass'; f.frequency.value = 7500; g.gain.setValueAtTime(0.28, t + beat / 2); g.gain.exponentialRampToValueAtTime(0.001, t + beat / 2 + 0.07); s.connect(f).connect(g).connect(out); s.start(t + beat / 2, Math.random() * 0.5, 0.1); }
    if (b % 2 === 1) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = nb; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.8; g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5, 0.2); }
    const bar = Math.floor(b / 4), root = roots[Math.floor(bar / 2) % 2], ch = bar % 4 < 2 ? [0, 3, 7, 10] : [0, 4, 7, 11];
    if (b % 4 !== 0) stab(ctx, bus, t + beat * 0.5, ch.map(x => root + x), beat * 0.45, 1400);
    if (b % 4 === 0) { const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o.type = 'square'; o.frequency.value = 440 * Math.pow(2, (root - 24 - 69) / 12); f.type = 'lowpass'; f.frequency.value = 300; g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + beat * 3.5); o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + beat * 3.6); }
    if (b % 8 === 3) voice(ctx, out, t + beat * 0.5, [196, 220, 174][bar % 3], [AH, YE, OH][bar % 3], beat * 0.9, bar % 3 === 1 ? YE2 : null, 0.6);
  }
  return ctx.startRendering();
}
let chops = [];
function playChop(i) { if (!AC || !chops[i]) return; const s = AC.createBufferSource(); s.buffer = chops[i]; s.connect(master); s.start(); }

/* ---------------- state ---------------- */
let loaded = -1, motor = false, armA = 0, armTarget = 0, platA = 0, recA = 0;
let flight = null; // record moving from sleeve to platter
const hint = $('#hint'); let hintTimer = 0;
function say(t, ms = 0) { hint.textContent = t; hint.classList.toggle('on', !!t); clearTimeout(hintTimer); if (ms) hintTimer = setTimeout(() => say(defaultHint()), ms); }
function defaultHint() { if (flight) return ''; if (loaded < 0) { return SCHEDULE.some((s, i) => isOpen(i)) ? "pick today's record" : ''; } if (!scratchedOnce) return 'scratch it'; return ''; }
let scratchedOnce = false;
const bufCache = {};
async function loadRecord(i) {
  if (flight) return;
  if (!isOpen(i)) { const d = daysUntil(SCHEDULE[i]); say(d === 1 ? 'opens tomorrow' : 'opens in ' + d + ' days', 2200); bumpSleeve(i); return; }
  if (i === loaded) { setMotor(!motor); return; }
  heard.add(i); saveHeard();
  setMotor(false); armTarget = 0;
  const s = sleeves[i]; s.lift = 1;
  const from = new THREE.Vector3(); s.peek.getWorldPosition(from);
  const to = TT.localToWorld(PC.clone().add(new THREE.Vector3(0, 0.16, 0)));
  flight = { i, t: 0, from, to };
  record.visible = true; say('');
  const bp = bufCache[i] || (bufCache[i] = fetchBuf('t/' + (i + 1) + '.mp3').then(b => b || synthLoop(i)));
  const buf = await bp;
  if (deckReady) { const L = buf.getChannelData(0).slice(), R = (buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0)).slice(); deck.port.postMessage({ L, R }, [L.buffer, R.buffer]); }
  loaded = i;
}
function bumpSleeve(i) { sleeves[i].shake = 0.5; }
function setMotor(on) { motor = on && loaded >= 0; if (deckReady) deck.port.postMessage({ target: motor ? 1 : 0, k: motor ? 0.00009 : 0.00006 }); armTarget = motor ? ARM_PLAY : (loaded >= 0 ? ARM_PLAY * 0.0 : 0); startBtn.position.y = 0.44; setTimeout(() => startBtn.position.y = 0.47, 120); }

/* ---------------- input ---------------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), platPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.62), hitP = new THREE.Vector3();
let scratching = false, lastAng = 0, lastT = 0, handRate = 0, lastMove = 0;
function pick(e) { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); return ray.intersectObjects([disc, lab, ...pads, ...sleeves.map(s => s.box), startBtn, ...arm.children], false)[0]; }
function handAngle(e) { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); ray.ray.intersectPlane(platPlane, hitP); const c = TT.localToWorld(PC.clone()); return Math.atan2(-(hitP.z - c.z), hitP.x - c.x); }
addEventListener('pointerdown', e => {
  if (!started || e.target.closest('a,#rec')) return;
  const h = pick(e); if (!h) return; const u = h.object.userData;
  if (u.pad !== undefined) { playChop(u.pad); padMats[u.pad].emissiveIntensity = 2.2; pads[u.pad].position.y = 0.33; padHit = Math.max(padHit, 1); return; }
  if (u.vinyl && loaded >= 0 && !flight) { scratching = true; scratchedOnce = true; say(''); lastAng = handAngle(e); lastT = performance.now(); lastMove = lastT; handRate = 0;
    if (deckReady) deck.port.postMessage({ target: 0, k: 0.01 }); try { renderer.domElement.setPointerCapture(e.pointerId); } catch (x) {} return; }
  if (u.sleeve !== undefined) { loadRecord(u.sleeve); return; }
  if (u.start || u.arm) { if (loaded >= 0) setMotor(!motor); return; }
});
addEventListener('pointermove', e => { if (!scratching) return; const a = handAngle(e), now = performance.now(); let d = a - lastAng; d = Math.atan2(Math.sin(d), Math.cos(d)); const dt = Math.max(0.004, (now - lastT) / 1000);
  // turning the record clockwise = playing forwards
  const r = -d / dt / OMEGA; handRate = handRate * 0.35 + r * 0.65; recA += d; lastAng = a; lastT = now; lastMove = now;
  if (deckReady) deck.port.postMessage({ target: Math.max(-6, Math.min(6, handRate)), k: 0.006 }); });
const endScratch = () => { if (!scratching) return; scratching = false; if (deckReady) deck.port.postMessage({ target: motor ? 1 : 0, k: motor ? 0.0004 : 0.0002 }); setTimeout(() => say(defaultHint()), 400); };
addEventListener('pointerup', endScratch); addEventListener('pointercancel', endScratch);
['dblclick', 'contextmenu', 'dragstart'].forEach(v => addEventListener(v, e => e.preventDefault()));
addEventListener('keydown', e => { if (!started) return; if (e.key === ' ') { if (loaded >= 0) setMotor(!motor); } const k = '1234'.indexOf(e.key); if (k >= 0) { playChop(k); padMats[k].emissiveIntensity = 2.2; } });

/* ---------------- record your scratch ---------------- */
let rec = null, recBlob = null, recLeft = 0;
const recEl = $('#rec'), recTxt = recEl.querySelector('span');
recEl.addEventListener('click', async () => {
  if (recBlob) { const type = recBlob.type.includes('mp4') ? 'mp4' : 'webm', file = new File([recBlob], 'agamipark-scratch.' + type, { type: recBlob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) {} }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(recBlob); a.download = file.name; a.click(); }
    recBlob = null; recTxt.textContent = 'rec'; return; }
  if (rec) return;
  try {
    const st = renderer.domElement.captureStream(30); if (recDest) recDest.stream.getAudioTracks().forEach(t => st.addTrack(t));
    const type = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
    rec = new MediaRecorder(st, type ? { mimeType: type, videoBitsPerSecond: 6e6 } : {}); const parts = [];
    rec.ondataavailable = e => e.data.size && parts.push(e.data);
    rec.onstop = () => { recBlob = new Blob(parts, { type: rec.mimeType || 'video/webm' }); rec = null; recEl.classList.remove('live'); recTxt.textContent = 'save'; say('your scratch is ready', 2500); };
    rec.start(); recEl.classList.add('live'); recLeft = 10; recTxt.textContent = 'rec 10';
    const iv = setInterval(() => { recLeft--; recTxt.textContent = 'rec ' + recLeft; if (recLeft <= 0) { clearInterval(iv); rec.stop(); } }, 1000);
    say(loaded >= 0 ? 'scratch it' : "pick today's record", 2500);
  } catch (e) { say('recording not supported here', 2500); }
});

/* ---------------- enter ---------------- */
let started = false;
$('#gate').addEventListener('click', async () => {
  if (started) return; started = true; $('#gate').classList.add('off');
  ['#top', '#out', '#rec'].forEach(s => $(s).classList.add('on'));
  await audioInit();
  say(defaultHint());
});

/* ---------------- loop ---------------- */
let last = performance.now(), T = 0, lvl = 0, kick = 0, prevBass = 0, padHit = 0;
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt;
  // music → light
  let bass = 0; if (analyser) { analyser.getByteFrequencyData(fbuf); for (let i = 1; i < 7; i++) bass += fbuf[i]; bass /= 6 * 255; }
  lvl += (bass - lvl) * Math.min(1, dt * 8); if (bass - prevBass > 0.08 && bass > 0.45) kick = 1; prevBass = bass; kick *= Math.pow(0.004, dt);
  floorU.t.value = T; floorU.lvl.value = lvl; floorU.kick.value = kick; fin.uniforms.time.value = T; fin.uniforms.kick.value = kick;
  bloom.strength = 0.6 + kick * 0.5;
  spots.forEach((s, i) => { const a = T * (0.35 + i * 0.12) + s.userData.ph; s.target.position.set(Math.cos(a) * 3.5, 0, Math.sin(a * 1.3) * 2.5); s.position.set(Math.cos(a + 1) * 4, 9, Math.sin(a + 1) * 4); s.intensity = 10 + lvl * 45 + kick * 40; });

  // platter + record motion
  if (scratching && now - lastMove > 45 && deckReady) { deck.port.postMessage({ target: 0, k: 0.01 }); handRate = 0; }
  const rate = deckReady ? deckRate : (motor ? 1 : 0);
  if (!scratching) recA -= rate * OMEGA * dt;
  const motorRate = motor ? 1 : 0; platA -= (scratching ? rate : rate) * OMEGA * dt * (loaded >= 0 ? 1 : 0) + (loaded < 0 && motor ? OMEGA * dt : 0);
  platter.rotation.y = platA;
  armA += (armTarget - armA) * Math.min(1, dt * 3); arm.rotation.y = armA; arm.position.y = 0.78 - (Math.abs(armA - ARM_PLAY) < 0.03 && motor ? 0.05 : 0);
  strobeL.material.emissiveIntensity = motor ? 1.6 + Math.sin(T * 20) * 0.2 : 0.4;

  if (flight) { flight.t += dt / 1.1; const k = sm(0, 1, flight.t);
    _v.lerpVectors(flight.from, flight.to, k); _v.y += Math.sin(k * Math.PI) * 1.4; record.position.copy(_v);
    record.rotation.set(Math.sin(k * Math.PI) * 0.5, 0, 0); record.scale.setScalar(sleeves[flight.i].scale + (1 - sleeves[flight.i].scale) * k);
    if (flight.t >= 1) { const i = flight.i; flight = null; record.rotation.set(0, 0, 0); record.scale.setScalar(1); sleeves[i].lift = 0; setTimeout(() => { setMotor(true); say(defaultHint()); }, 250); } }
  else if (record.visible) { record.position.copy(TT.localToWorld(PC.clone().add(new THREE.Vector3(0, 0.16, 0)))); }
  disc.rotation.y = lab.rotation.z = 0; record.rotation.y = flight ? record.rotation.y : recA;

  // sleeves: today's glows, the chosen one lifts
  sleeves.forEach(s => { const open = isOpen(s.i), fresh = open && !heard.has(s.i);
    s.top.emissiveIntensity = fresh ? 0.18 + 0.14 * Math.sin(T * 3.2) : 0; s.top.emissive.setHex(0xff1a30);
    s.peek.visible = open && !(loaded === s.i);
    s.shake = Math.max(0, (s.shake || 0) - dt); const sh = s.shake ? Math.sin(T * 60) * 0.04 * s.shake : 0;
    s.g.position.copy(s.home).add(new THREE.Vector3(sh, s.lift * 0.25 + (fresh ? 0.05 + 0.03 * Math.sin(T * 3.2) : 0), 0)); s.g.rotation.y = s.rot; s.g.scale.setScalar(s.scale); });
  // pads light back down
  padMats.forEach((m, i) => { m.emissiveIntensity = Math.max(0.05 + lvl * 0.25, m.emissiveIntensity - dt * 5); pads[i].position.y += (0.38 - pads[i].position.y) * Math.min(1, dt * 18); });
  padHit *= 0.9;
  composer.render();
}
requestAnimationFrame(frame);
window.__deck = { get rate() { return deckRate; }, loadRecord, setMotor, get loaded() { return loaded; }, scratchTest(r) { if (deckReady) deck.port.postMessage({ target: r, k: 0.01 }); } };
