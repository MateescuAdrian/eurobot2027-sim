import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';

// ============================================================
// Eurobot Junior 2027 v2.0 — The Legend of Camelot
// Competition Hall Realism + 100s Match Timer + Score/Hi-Score + Web Audio SFX
// ============================================================

const SERVOS = {
  mg996r:   { name:'MG996R',   stall:9.4,  work:5.5,  mass:55,  w:0.0407, d:0.0197, h:0.0429, off:0.01025 },
  ds3218:   { name:'DS3218',   stall:20.5, work:12.0, mass:60,  w:0.0400, d:0.0200, h:0.0405, off:0.0100  },
  mg92b:    { name:'MG92B',    stall:3.5,  work:2.0,  mass:13.8,w:0.0228, d:0.0120, h:0.0310, off:0.0057  },
  ad002:    { name:'AD002',    stall:2.0,  work:0.9,  mass:13.0,w:0.0228, d:0.0122, h:0.0285, off:0.0057  },
  generic6: { name:'6kg Servo',stall:6.0,  work:3.0,  mass:42.0,w:0.0380, d:0.0185, h:0.0380, off:0.0095  }
};

// Exact 10 Quarry stacks on official playmat_2027.jpg
const QUARRIES = [
  { x: -0.75, z: -0.925, yaw: 0 },
  { x: -0.25, z: -0.925, yaw: 0 },
  { x:  0.25, z: -0.925, yaw: 0 },
  { x:  0.75, z: -0.925, yaw: 0 },
  { x: -0.75, z:  0.925, yaw: 0 },
  { x: -0.25, z:  0.925, yaw: 0 },
  { x:  0.25, z:  0.925, yaw: 0 },
  { x:  0.75, z:  0.925, yaw: 0 },
  { x:  0.00, z: -0.50,  yaw: Math.PI / 2 },
  { x:  0.00, z:  0.50,  yaw: Math.PI / 2 }
];

// Official Rampart Scoring Zones (matched to playmat_2027.jpg)
// Blue = Right (X > 0), Yellow = Left (X < 0)
const RAMPART_ZONES = {
  blue: {
    throne: { x: 1.25, z: 0.0, hx: 0.25, hz: 0.25 },
    towers: [
      { x: 0.65, z: -0.24, r: 0.12 }, { x: 0.65, z: 0.24, r: 0.12 },
      { x: 0.98, z: -0.60, r: 0.12 }, { x: 0.98, z: 0.60, r: 0.12 }
    ],
    walls: [
      { x: 0.65, z: 0.0, hx: 0.12, hz: 0.22 },
      { x: 1.25, z: -0.60, hx: 0.22, hz: 0.12 },
      { x: 1.25, z:  0.60, hx: 0.22, hz: 0.12 }
    ]
  },
  yellow: {
    throne: { x: -1.25, z: 0.0, hx: 0.25, hz: 0.25 },
    towers: [
      { x: -0.65, z: -0.24, r: 0.12 }, { x: -0.65, z: 0.24, r: 0.12 },
      { x: -0.98, z: -0.60, r: 0.12 }, { x: -0.98, z: 0.60, r: 0.12 }
    ],
    walls: [
      { x: -0.65, z: 0.0, hx: 0.12, hz: 0.22 },
      { x: -1.25, z: -0.60, hx: 0.22, hz: 0.12 },
      { x: -1.25, z:  0.60, hx: 0.22, hz: 0.12 }
    ]
  }
};

const HI_KEY = 'eurobot2027_camelot_hi_score';

const state = {
  // Game State: 'menu' | 'playing' | 'paused' | 'ended'
  phase: 'menu',
  team: 'blue',        // 'blue' | 'yellow'
  mode: 'match',       // 'match' (100s) | 'free'
  timeLeft: 100.0,
  lastBeepSec: 11,
  score: 0,
  hiScore: parseInt(localStorage.getItem(HI_KEY) || '0', 10) || 0,
  sfxOn: true,

  // Robot pose
  rx: 1.20, rz: 0.0, yaw: Math.PI,
  vx: 0, vz: 0, omega: 0,
  wheelAng: [0, 0, 0, 0],

  liftMm: 140,
  flipDeg: 0,
  explode: 0,
  vacuumOn: false,

  servoKey: 'mg996r',
  cupDMm: 25,
  cupHMm: 18,
  vacKpa: 55,
  plateTMm: 4.0,
  massG: 90,

  keyLayout: 'AZERTY',
  keys: {}, pad: {},
  camMode: 'follow',   // 'follow' | 'chase' | 'free'
  demo: false, demoPhase: 0, demoT: 0, demoStone: null,

  carried: null,
  sealCandidate: null
};

// ============================================================
// Lightweight Synthesized Web Audio Engine (Zero Storage!)
// ============================================================
let audioCtx = null, vacOsc = null, vacGain = null;
function ensureAudio() {
  if (!state.sfxOn) return null;
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function playTone(freq, dur, type = 'sine', vol = 0.12, endFreq = null) {
  const ctx = ensureAudio(); if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + dur);
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(); o.stop(ctx.currentTime + dur);
}
function setVacuumHum(on) {
  if (!on || !state.sfxOn) {
    if (vacGain && audioCtx) vacGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.05);
    return;
  }
  const ctx = ensureAudio(); if (!ctx) return;
  if (!vacOsc) {
    vacOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    vacGain = ctx.createGain();
    vacOsc.type = 'sawtooth';
    vacOsc.frequency.value = 118;
    filter.type = 'lowpass';
    filter.frequency.value = 280;
    vacGain.gain.value = 0.0001;
    vacOsc.connect(filter); filter.connect(vacGain); vacGain.connect(ctx.destination);
    vacOsc.start();
  }
  vacGain.gain.setTargetAtTime(0.045, ctx.currentTime, 0.06);
}
function playSealPop()  { playTone(260, 0.08, 'triangle', 0.14, 620); }
function playRelease()  { playTone(480, 0.09, 'sine', 0.09, 140); }
function playBeep(hi)   { playTone(hi ? 980 : 660, 0.11, 'square', 0.08); }
function playBuzzer()   { playTone(220, 0.75, 'sawtooth', 0.16, 185); }

// ============================================================
// Procedural PBR Textures (Bump-Mapped Cardboard, Breadboard, Hall Floor, Live TFT LCD)
// ============================================================
function makeCardboardTextures(withAruco) {
  const S = 512;
  const colC = document.createElement('canvas'); colC.width = S; colC.height = S;
  const ctx = colC.getContext('2d');
  const bmpC = document.createElement('canvas'); bmpC.width = S; bmpC.height = S;
  const bctx = bmpC.getContext('2d');

  ctx.fillStyle = '#c69d6e'; ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, S, S);

  // Corrugated flutes (both albedo & bump!)
  for (let y = 0; y < S; y += 3) {
    ctx.fillStyle = (y % 6 === 0) ? 'rgba(85,55,25,0.09)' : 'rgba(255,235,205,0.05)';
    ctx.fillRect(0, y, S, 1.5);
    bctx.fillStyle = (y % 6 === 0) ? '#686868' : '#969696';
    bctx.fillRect(0, y, S, 1.5);
  }
  for (let i = 0; i < 3600; i++) {
    const x = Math.random()*S, y = Math.random()*S;
    ctx.fillStyle = (i % 2) ? 'rgba(68,42,18,0.11)' : 'rgba(252,232,200,0.08)';
    ctx.fillRect(x, y, 2 + Math.random()*4, 1 + Math.random()*2);
  }
  // Box flap seam & tape
  ctx.strokeStyle = 'rgba(65,42,20,0.50)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, S/2); ctx.lineTo(S, S/2); ctx.stroke();
  bctx.strokeStyle = '#303030'; bctx.lineWidth = 4;
  bctx.beginPath(); bctx.moveTo(0, S/2); bctx.lineTo(S, S/2); bctx.stroke();

  ctx.fillStyle = 'rgba(218,180,132,0.38)'; ctx.fillRect(0, S/2 - 20, S, 40);
  bctx.fillStyle = '#b4b4b4'; bctx.fillRect(0, S/2 - 20, S, 40);
  ctx.strokeStyle = 'rgba(60,38,16,0.45)'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, S - 14, S - 14);

  if (withAruco) {
    const boxW = 145, boxH = 260, x0 = (S - boxW)/2, y0 = (S - boxH)/2;
    ctx.fillStyle = '#f6f7f8'; ctx.fillRect(x0 - 12, y0 - 18, boxW + 24, boxH + 36);
    bctx.fillStyle = '#9c9c9c'; bctx.fillRect(x0 - 12, y0 - 18, boxW + 24, boxH + 36);
    ctx.fillStyle = '#101216'; ctx.fillRect(x0, y0, boxW, boxH);
    const cw = boxW/6, ch = boxH/6;
    const bits = [[1,0,1,1],[0,1,1,0],[1,1,0,1],[0,0,1,0]];
    ctx.fillStyle = '#f6f7f8';
    for (let r = 0; r < 4; r++) for (let col = 0; col < 4; col++)
      if (bits[r][col]) ctx.fillRect(x0 + (col+1)*cw, y0 + (r+1)*ch, cw+0.6, ch+0.6);
  }

  const map = new THREE.CanvasTexture(colC); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bmpC); bump.anisotropy = 4;
  return { map, bump };
}

function makeHallFloorTexture() {
  const S = 512;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#252b36'; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = '#1c212a'; ctx.lineWidth = 3;
  for (let i = 0; i <= S; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(S, i); ctx.stroke();
  }
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = (i % 2) ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(Math.random()*S, Math.random()*S, 5, 5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBreadboardTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f0f2f5'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e03e3e'; ctx.fillRect(14, 14, W-28, 4); ctx.fillRect(14, H-34, W-28, 4);
  ctx.fillStyle = '#2b72d6'; ctx.fillRect(14, 34, W-28, 4); ctx.fillRect(14, H-16, W-28, 4);
  ctx.fillStyle = '#d5dbe2'; ctx.fillRect(10, H/2-8, W-20, 16);
  ctx.fillStyle = '#252b34';
  for (let x = 20; x < W - 20; x += 10)
    for (const y of [24,48,62,76,90,104,152,166,180,194,208,232]) ctx.fillRect(x, y, 4, 4);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Live-updating Physical TFT LCD screen on the robot!
const lcdCanvas = document.createElement('canvas');
lcdCanvas.width = 256; lcdCanvas.height = 160;
const lcdCtx = lcdCanvas.getContext('2d');
const lcdTex = new THREE.CanvasTexture(lcdCanvas);
lcdTex.colorSpace = THREE.SRGBColorSpace;
let lastLcdDraw = 0;

function updateRobotLCD(now) {
  if (now - lastLcdDraw < 140) return;
  lastLcdDraw = now;
  lcdCtx.fillStyle = '#08111c'; lcdCtx.fillRect(0, 0, 256, 160);
  lcdCtx.fillStyle = state.team === 'blue' ? '#1d6ce0' : '#d9a416';
  lcdCtx.fillRect(0, 0, 256, 30);
  lcdCtx.fillStyle = '#fff'; lcdCtx.font = 'bold 16px monospace';
  lcdCtx.fillText(`EUROBOT 27  ${state.team.toUpperCase()}`, 10, 21);
  lcdCtx.fillStyle = '#38bdf8'; lcdCtx.font = 'bold 20px monospace';
  lcdCtx.fillText(`PTS: ${state.score}   ${state.timeLeft.toFixed(0)}s`, 10, 62);
  lcdCtx.fillStyle = '#cbd5e1'; lcdCtx.font = '15px monospace';
  lcdCtx.fillText(`LIFT: ${Math.round(state.liftMm)}mm  FLIP: ${Math.round(state.flipDeg)}°`, 10, 96);
  lcdCtx.fillStyle = state.vacuumOn ? '#34d399' : '#f87171';
  lcdCtx.fillText(`VAC: ${state.vacuumOn ? 'ON (-'+state.vacKpa+'kPa)' : 'OFF'}`, 10, 124);
  lcdCtx.fillStyle = '#94a3b8'; lcdCtx.font = '13px monospace';
  lcdCtx.fillText(`BAT: 11.8V  ESP32 OK`, 10, 148);
  lcdTex.needsUpdate = true;
}

// ============================================================
// Main Bootstrap
// ============================================================
async function init() {
  await RAPIER.init();

  const stage = document.getElementById('stage');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#161c26');
  scene.fog = new THREE.Fog('#161c26', 6.5, 16.0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.70;

  const camera = new THREE.PerspectiveCamera(44, stage.clientWidth / stage.clientHeight, 0.02, 30);
  camera.position.set(2.1, 1.05, 1.35);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 0.14;
  controls.maxDistance = 6.8;
  controls.target.set(0, 0.12, 0);
  controls.addEventListener('start', () => { if (state.phase === 'playing') state.camMode = 'free'; });

  // Studio Competition Hall Lighting
  scene.add(new THREE.HemisphereLight(0xe4efff, 0x2c3340, 0.52));
  const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.35);
  keyLight.position.set(1.6, 4.2, 2.1);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5; keyLight.shadow.camera.far = 11.0;
  keyLight.shadow.camera.left = -2.3; keyLight.shadow.camera.right = 2.3;
  keyLight.shadow.camera.top = 1.9; keyLight.shadow.camera.bottom = -1.9;
  keyLight.shadow.bias = -0.00035;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x9bc8ff, 0.72);
  rimLight.position.set(-2.4, 2.4, -1.8);
  scene.add(rimLight);

  // ============================================================
  // Competition Hall Environment + Table Frame & Steel Legs
  // ============================================================
  const hallFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshStandardMaterial({ map: makeHallFloorTexture(), roughness: 0.78, metalness: 0.08 })
  );
  hallFloor.rotation.x = -Math.PI / 2;
  hallFloor.position.y = -0.78;
  hallFloor.receiveShadow = true;
  scene.add(hallFloor);

  // Aluminum table frame apron & 6 sturdy competition legs
  const legMat = new THREE.MeshStandardMaterial({ color: 0x3b4250, metalness: 0.75, roughness: 0.35 });
  const apron = new THREE.Mesh(new THREE.BoxGeometry(3.044, 0.055, 2.044), new THREE.MeshStandardMaterial({ color: 0x262b35, roughness: 0.8 }));
  apron.position.set(0, -0.028, 0); apron.receiveShadow = true; apron.castShadow = true;
  scene.add(apron);
  for (const lx of [-1.42, 0, 1.42]) for (const lz of [-0.92, 0.92]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.74, 0.05), legMat);
    leg.position.set(lx, -0.41, lz); leg.castShadow = true; leg.receiveShadow = true;
    scene.add(leg);
  }

  // Official Eurobot 2027 Playmat (3.00 × 2.00 m)
  const playmatTex = new THREE.TextureLoader().load('/assets/playmat_2027.jpg');
  playmatTex.colorSpace = THREE.SRGBColorSpace;
  playmatTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const tableTop = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 2.0),
    new THREE.MeshStandardMaterial({ map: playmatTex, roughness: 0.68, metalness: 0.04 })
  );
  tableTop.rotation.x = -Math.PI / 2;
  tableTop.receiveShadow = true;
  scene.add(tableTop);

  // ============================================================
  // Rapier3D World + Static Table & Borders
  // ============================================================
  const world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(1.6, 0.05, 1.1).setTranslation(0, -0.05, 0).setFriction(0.75));

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e232c, roughness: 0.65, metalness: 0.12 });
  const walls = [
    { pos: [0, 0.035, -1.011], size: [3.044, 0.07, 0.022] },
    { pos: [0, 0.035,  1.011], size: [3.044, 0.07, 0.022] },
    { pos: [-1.511, 0.035, 0], size: [0.022, 0.07, 2.0] },
    { pos: [ 1.511, 0.035, 0], size: [0.022, 0.07, 2.0] }
  ];
  for (const w of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...w.size), wallMat);
    m.position.set(...w.pos); m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    world.createCollider(RAPIER.ColliderDesc.cuboid(w.size[0]/2, w.size[1]/2, w.size[2]/2).setTranslation(...w.pos).setRestitution(0.25).setFriction(0.5));
  }

  // Team Golden Grails
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf6c93b, metalness: 0.94, roughness: 0.16 });
  for (const gx of [-1.40, 1.40]) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.014, 24), goldMat); b.position.y = 0.007;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.045, 16), goldMat); s.position.y = 0.036;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.014, 0.042, 24), goldMat); c.position.y = 0.075;
    g.add(b, s, c); g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.position.set(gx, 0, -0.17); scene.add(g);
  }

  // ============================================================
  // 30 Bump-Mapped Cardboard Stones + 20 Cannonballs
  // ============================================================
  const cbAruco = makeCardboardTextures(true);
  const cbPlain = makeCardboardTextures(false);
  const matAruco = new THREE.MeshStandardMaterial({ map: cbAruco.map, bumpMap: cbAruco.bump, bumpScale: 0.0022, roughness: 0.86, metalness: 0.02 });
  const matPlain = new THREE.MeshStandardMaterial({ map: cbPlain.map, bumpMap: cbPlain.bump, bumpScale: 0.0022, roughness: 0.88, metalness: 0.02 });
  const boxMats = [matPlain, matPlain, matAruco, matAruco, matAruco, matAruco];
  const stoneGeo = new THREE.BoxGeometry(0.32, 0.11, 0.11);

  const stones = [], balls = [];

  function spawnGameElements() {
    for (const s of stones) { scene.remove(s.mesh); world.removeRigidBody(s.body); }
    for (const b of balls)  { scene.remove(b.mesh); world.removeRigidBody(b.body); }
    stones.length = 0; balls.length = 0; state.carried = null;

    let id = 1;
    const massKg = state.massG / 1000;
    for (const q of QUARRIES) {
      for (let layer = 0; layer < 3; layer++) {
        const y = 0.055 + layer * 0.1105;
        const mesh = new THREE.Mesh(stoneGeo, boxMats);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh);

        const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.yaw);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(q.x, y, q.z)
            .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
            .setLinearDamping(0.45).setAngularDamping(0.75)
        );
        world.createCollider(RAPIER.ColliderDesc.cuboid(0.16, 0.055, 0.055).setMass(massKg).setFriction(0.68).setRestitution(0.12), body);
        stones.push({ id: `Stone-${id++}`, mesh, body });
      }
    }

    const ballGeo = new THREE.SphereGeometry(0.0225, 18, 14);
    const blueBallMat = new THREE.MeshStandardMaterial({ color: 0x1d63dc, roughness: 0.78 });
    const yelBallMat  = new THREE.MeshStandardMaterial({ color: 0xf4c524, roughness: 0.78 });
    for (let i = 0; i < 10; i++) {
      for (const isBlue of [true, false]) {
        const bx = isBlue ? (1.36 - (i % 5) * 0.052) : (-1.36 + (i % 5) * 0.052);
        const bz = 0.84 + Math.floor(i / 5) * 0.052;
        const mesh = new THREE.Mesh(ballGeo, isBlue ? blueBallMat : yelBallMat);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh);
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(bx, 0.024, bz).setLinearDamping(0.55).setAngularDamping(0.5));
        world.createCollider(RAPIER.ColliderDesc.ball(0.0225).setMass(0.015).setFriction(0.5).setRestitution(0.45), body);
        balls.push({ mesh, body });
      }
    }
  }
  spawnGameElements();

  // ============================================================
  // Realistic PBR Robot + Live TFT LCD + Vacuum Pump + Main Air Hose + Target Reticle
  // ============================================================
  const robotRoot = new THREE.Group();
  scene.add(robotRoot);

  const acrylicMat = new THREE.MeshPhysicalMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.34, roughness: 0.06, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.05 });
  const yellowTTMat = new THREE.MeshStandardMaterial({ color: 0xf2c81b, roughness: 0.36, metalness: 0.05 });
  const rubberMat   = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.92, metalness: 0.02 });
  const chromeMat   = new THREE.MeshStandardMaterial({ color: 0xeaf0f6, roughness: 0.10, metalness: 0.96 });
  const aluMat      = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.26, metalness: 0.86 });
  const darkMetal   = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.40, metalness: 0.58 });
  const bronzePLA   = new THREE.MeshStandardMaterial({ color: 0xa6704e, roughness: 0.48, metalness: 0.12 });
  const tealPLA     = new THREE.MeshStandardMaterial({ color: 0x0ec292, roughness: 0.38, metalness: 0.08 });
  const cyanClamp   = new THREE.MeshStandardMaterial({ color: 0x249fb8, roughness: 0.40, metalness: 0.08 });
  const purpleBrk   = new THREE.MeshStandardMaterial({ color: 0x6f55c8, roughness: 0.40, metalness: 0.08 });
  const orangeFork  = new THREE.MeshStandardMaterial({ color: 0xed6f24, roughness: 0.38, metalness: 0.08 });
  const redHornMat  = new THREE.MeshStandardMaterial({ color: 0xd9262e, roughness: 0.24, metalness: 0.82 });
  const brassMat    = new THREE.MeshStandardMaterial({ color: 0xd9a838, roughness: 0.24, metalness: 0.88 });
  const plaqueMat   = new THREE.MeshStandardMaterial({ color: 0x2f72b8, roughness: 0.36, metalness: 0.12 });
  const cupMatOff   = new THREE.MeshPhysicalMaterial({ color: 0xe8eff5, transparent: true, opacity: 0.82, roughness: 0.22, clearcoat: 0.6 });
  const cupMatOn    = new THREE.MeshPhysicalMaterial({ color: 0x18d88e, transparent: true, opacity: 0.92, roughness: 0.18, clearcoat: 0.7 });
  const vacLedMat   = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x000000, emissiveIntensity: 2.0 });

  function addPart(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }

  // Acrylic Chassis + M3 corner bolts
  addPart(robotRoot, new THREE.BoxGeometry(0.244, 0.005, 0.184), acrylicMat, -0.005, 0.044, 0);
  for (const bx of [-0.115, 0.105]) for (const bz of [-0.082, 0.082])
    addPart(robotRoot, new THREE.CylinderGeometry(0.0028, 0.0028, 0.009, 10), chromeMat, bx, 0.045, bz);

  // 4× Mecanum Wheels
  const wheelGroups = [];
  for (const [wx, wz, idx] of [[0.078,0.098,0],[0.078,-0.098,1],[-0.082,0.098,2],[-0.082,-0.098,3]]) {
    const side = wz > 0 ? 1 : -1;
    addPart(robotRoot, new THREE.BoxGeometry(0.022, 0.022, 0.046), yellowTTMat, wx, 0.030, wz - side*0.022);
    addPart(robotRoot, new THREE.CylinderGeometry(0.0095, 0.0095, 0.018, 16), chromeMat, wx, 0.030, wz - side*0.049, Math.PI/2, 0, 0);
    addPart(robotRoot, new THREE.BoxGeometry(0.016, 0.006, 0.014), aluMat, wx, 0.042, wz - side*0.016);

    const wg = new THREE.Group();
    wg.position.set(wx, 0.030, wz + side*0.006);
    robotRoot.add(wg); wheelGroups.push(wg);
    addPart(wg, new THREE.CylinderGeometry(0.024, 0.024, 0.024, 24), yellowTTMat, 0, 0, 0, Math.PI/2, 0, 0);
    addPart(wg, new THREE.CylinderGeometry(0.012, 0.012, 0.027, 16), rubberMat, 0, 0, 0, Math.PI/2, 0, 0);
    for (let k = 0; k < 8; k++) {
      const a = k/8*Math.PI*2;
      const rg = new THREE.Group();
      rg.position.set(Math.cos(a)*0.0255, Math.sin(a)*0.0255, 0); rg.rotation.z = a;
      const rm = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.0175, 10), rubberMat);
      rm.rotation.x = Math.PI/2; rm.rotation.y = (idx===0||idx===3)?0.65:-0.65; rm.castShadow = true;
      rg.add(rm); wg.add(rg);
    }
  }

  // Electronics: Breadboard, ESP32 + Blue LED, Live TFT LCD, 18650 Pack, E-Stop, Vacuum Pump!
  addPart(robotRoot, new THREE.BoxGeometry(0.148, 0.009, 0.056), new THREE.MeshStandardMaterial({ color: 0xf0f2f5, roughness: 0.5 }), -0.010, 0.051, -0.006);
  addPart(robotRoot, new THREE.PlaneGeometry(0.146, 0.054), new THREE.MeshStandardMaterial({ map: makeBreadboardTexture(), roughness: 0.6 }), -0.010, 0.0558, -0.006, -Math.PI/2, 0, 0);
  addPart(robotRoot, new THREE.BoxGeometry(0.054, 0.005, 0.026), darkMetal, -0.018, 0.059, -0.010);
  addPart(robotRoot, new THREE.BoxGeometry(0.018, 0.0032, 0.018), chromeMat, -0.034, 0.063, -0.010);
  addPart(robotRoot, new THREE.SphereGeometry(0.0022, 8, 8), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2.5 }), 0.004, 0.063, -0.005);
  addPart(robotRoot, new THREE.BoxGeometry(0.020, 0.005, 0.016), new THREE.MeshStandardMaterial({ color: 0x0f756e, roughness: 0.4 }), 0.036, 0.059, -0.018);
  addPart(robotRoot, new THREE.BoxGeometry(0.010, 0.006, 0.010), aluMat, 0.036, 0.064, -0.018);

  // Physical TFT LCD with LIVE canvas telemetry texture!
  addPart(robotRoot, new THREE.BoxGeometry(0.072, 0.005, 0.046), new THREE.MeshStandardMaterial({ color: 0xc22525, roughness: 0.45 }), -0.055, 0.050, 0.052);
  addPart(robotRoot, new THREE.PlaneGeometry(0.056, 0.038), new THREE.MeshStandardMaterial({ map: lcdTex, emissiveMap: lcdTex, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.12 }), -0.055, 0.0532, 0.052, -Math.PI/2, 0, 0);

  // 18650 Pack + Mini 12V Vacuum Pump + Vacuum Status LED
  addPart(robotRoot, new THREE.BoxGeometry(0.076, 0.018, 0.042), rubberMat, 0.020, 0.057, 0.064);
  addPart(robotRoot, new THREE.CylinderGeometry(0.009, 0.009, 0.065, 16), darkMetal, 0.020, 0.059, 0.054, 0, 0, Math.PI/2);
  addPart(robotRoot, new THREE.CylinderGeometry(0.009, 0.009, 0.065, 16), darkMetal, 0.020, 0.059, 0.074, 0, 0, Math.PI/2);
  // Vacuum Pump mounted beside NEMA 17
  addPart(robotRoot, new THREE.CylinderGeometry(0.013, 0.013, 0.048, 20), aluMat, 0.032, 0.060, -0.058, 0, 0, Math.PI/2);
  addPart(robotRoot, new THREE.BoxGeometry(0.018, 0.024, 0.024), darkMetal, 0.058, 0.060, -0.058);
  addPart(robotRoot, new THREE.SphereGeometry(0.003, 10, 10), vacLedMat, 0.058, 0.074, -0.058);

  // Red E-Stop + Purple Card Flap + Jumper Wires
  addPart(robotRoot, new THREE.BoxGeometry(0.028, 0.022, 0.028), darkMetal, -0.096, 0.058, 0.064);
  addPart(robotRoot, new THREE.CylinderGeometry(0.013, 0.013, 0.008, 18), yellowTTMat, -0.096, 0.071, 0.064);
  addPart(robotRoot, new THREE.CylinderGeometry(0.019, 0.016, 0.013, 24), new THREE.MeshStandardMaterial({ color: 0xdd1e1e, roughness: 0.28 }), -0.096, 0.080, 0.064);
  addPart(robotRoot, new THREE.BoxGeometry(0.0035, 0.044, 0.054), new THREE.MeshStandardMaterial({ color: 0x52319e, roughness: 0.35 }), -0.110, 0.072, -0.048);

  function addTubeWire(parent, pts, r, color) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, r, 6, false), new THREE.MeshStandardMaterial({ color, roughness: 0.45 }));
    m.castShadow = true; parent.add(m);
  }
  addTubeWire(robotRoot, [[-0.018,0.060,-0.018],[0.008,0.088,-0.016],[0.034,0.060,-0.018]], 0.0012, 0xe8382c);
  addTubeWire(robotRoot, [[-0.010,0.060,-0.004],[0.012,0.082, 0.005],[0.034,0.060, 0.008]], 0.0012, 0xf2c522);
  addTubeWire(robotRoot, [[-0.028,0.060, 0.004],[-0.040,0.078, 0.020],[-0.052,0.054, 0.032]], 0.0012, 0x2d9bf0);
  addTubeWire(robotRoot, [[ 0.016,0.062, 0.044],[-0.036,0.090, 0.055],[-0.088,0.064, 0.058]], 0.0014, 0x22c55e);

  // µDelta Vertical Lift Tower + Carriage + Actual uDelta_eM4_M5_Holder.stl
  const towerX = 0.104;
  addPart(robotRoot, new THREE.BoxGeometry(0.042, 0.042, 0.042), darkMetal, towerX - 0.030, 0.068, 0);
  addPart(robotRoot, new THREE.BoxGeometry(0.0426, 0.014, 0.0426), aluMat, towerX - 0.030, 0.068, 0);
  addPart(robotRoot, new THREE.CylinderGeometry(0.007, 0.007, 0.014, 18), aluMat, towerX + 0.002, 0.068, 0, 0, 0, Math.PI/2);
  addPart(robotRoot, new THREE.CylinderGeometry(0.007, 0.007, 0.014, 18), aluMat, towerX + 0.002, 0.415, 0, 0, 0, Math.PI/2);
  addPart(robotRoot, new THREE.BoxGeometry(0.002, 0.348, 0.006), rubberMat, towerX + 0.006, 0.241,  0.0065);
  addPart(robotRoot, new THREE.BoxGeometry(0.002, 0.348, 0.006), rubberMat, towerX + 0.006, 0.241, -0.0065);
  addPart(robotRoot, new THREE.CylinderGeometry(0.004, 0.004, 0.390, 18), chromeMat, towerX, 0.240,  0.024);
  addPart(robotRoot, new THREE.CylinderGeometry(0.004, 0.004, 0.390, 18), chromeMat, towerX, 0.240, -0.024);
  addPart(robotRoot, new THREE.BoxGeometry(0.024, 0.014, 0.068), bronzePLA, towerX, 0.432, 0);
  addPart(robotRoot, new THREE.BoxGeometry(0.028, 0.010, 0.068), bronzePLA, towerX, 0.049, 0);

  const carriageGroup = new THREE.Group();
  carriageGroup.position.set(towerX, 0.072 + state.liftMm / 1000, 0);
  robotRoot.add(carriageGroup);

  addPart(carriageGroup, new THREE.CylinderGeometry(0.0075, 0.0075, 0.044, 16), bronzePLA, 0, 0,  0.024);
  addPart(carriageGroup, new THREE.CylinderGeometry(0.0075, 0.0075, 0.044, 16), bronzePLA, 0, 0, -0.024);
  addPart(carriageGroup, new THREE.BoxGeometry(0.016, 0.008, 0.056), bronzePLA, 0.005,  0.016, 0);
  addPart(carriageGroup, new THREE.BoxGeometry(0.016, 0.008, 0.056), bronzePLA, 0.005, -0.016, 0);
  addPart(carriageGroup, new THREE.BoxGeometry(0.017, 0.0025, 0.017), rubberMat, 0, 0.010,  0.024);
  addPart(carriageGroup, new THREE.BoxGeometry(0.017, 0.0025, 0.017), rubberMat, 0, 0.010, -0.024);

  const holderGroup = new THREE.Group();
  carriageGroup.add(holderGroup);
  const holderFallback = addPart(holderGroup, new THREE.BoxGeometry(0.022, 0.016, 0.01715), tealPLA, 0.014, 0, 0);
  new STLLoader().load('/assets/uDelta_eM4_M5_Holder.stl', (geo) => {
    geo.computeVertexNormals(); geo.center();
    const stlMesh = new THREE.Mesh(geo, tealPLA);
    stlMesh.scale.setScalar(0.001);
    stlMesh.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    stlMesh.position.set(0.013, 0, 0);
    stlMesh.castShadow = true; stlMesh.receiveShadow = true;
    holderGroup.remove(holderFallback); holderGroup.add(stlMesh);
  });

  // Dynamic main silicone vacuum hose from chassis pump up to moving carriage!
  let mainHoseMesh = null;
  const hoseMat = new THREE.MeshPhysicalMaterial({ color: 0xc2e9ff, transparent: true, opacity: 0.65, roughness: 0.15 });
  function updateMainHose() {
    if (mainHoseMesh) { robotRoot.remove(mainHoseMesh); mainHoseMesh.geometry.dispose(); }
    const carY = carriageGroup.position.y;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.066, 0.064, -0.058),
      new THREE.Vector3(0.075, (0.064 + carY)*0.5, -0.078),
      new THREE.Vector3(towerX + 0.050, carY + 0.012, -0.016)
    ]);
    mainHoseMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.0028, 7, false), hoseMat);
    robotRoot.add(mainHoseMesh);
  }
  updateMainHose();

  // Coaxial Shaft, T-Pin, Fork, 25T Horn & Rotating Suction Plaque
  const plaqueOffX = 0.101;
  addPart(carriageGroup, new THREE.CylinderGeometry(0.004, 0.004, 0.136, 18), chromeMat, 0.088, 0, 0, 0, 0, Math.PI/2);
  addPart(carriageGroup, new THREE.CylinderGeometry(0.0015, 0.0015, 0.022, 12), brassMat, plaqueOffX + 0.047, 0, 0, Math.PI/2, 0, 0);
  const forkMesh = addPart(carriageGroup, new THREE.CylinderGeometry(0.013, 0.013, 0.022, 24), orangeFork, plaqueOffX + 0.054, 0, 0, 0, 0, Math.PI/2);
  const hornMesh = addPart(carriageGroup, new THREE.CylinderGeometry(0.010, 0.010, 0.0045, 24), redHornMat, plaqueOffX + 0.067, 0, 0, 0, 0, Math.PI/2);

  const plaqueGroup = new THREE.Group();
  plaqueGroup.position.set(plaqueOffX, 0, 0);
  carriageGroup.add(plaqueGroup);

  const plaqueParts = [], boltMeshes = [], cupMeshes = [];
  const clampTop = new THREE.Group(), clampBot = new THREE.Group(), servoAsm = new THREE.Group();
  plaqueGroup.add(clampTop, clampBot, servoAsm);

  function rebuildPlaqueGeometry() {
    for (const m of plaqueParts) plaqueGroup.remove(m);
    plaqueParts.length = 0; clampTop.clear(); clampBot.clear(); servoAsm.clear();
    boltMeshes.length = 0; cupMeshes.length = 0;

    const T = state.plateTMm / 1000, cupR = (state.cupDMm / 2) / 1000, cupH = state.cupHMm / 1000;
    plaqueParts.push(
      addPart(plaqueGroup, new THREE.BoxGeometry(0.154, T, 0.038), plaqueMat, 0, 0,  0.036),
      addPart(plaqueGroup, new THREE.BoxGeometry(0.154, T, 0.038), plaqueMat, 0, 0, -0.036),
      addPart(plaqueGroup, new THREE.BoxGeometry(0.042, T, 0.034), plaqueMat, -0.056, 0, 0),
      addPart(plaqueGroup, new THREE.BoxGeometry(0.042, T, 0.034), plaqueMat,  0.056, 0, 0)
    );
    for (const bx of [-0.026, 0.026]) {
      plaqueParts.push(
        addPart(plaqueGroup, new THREE.CylinderGeometry(0.011, 0.011, 0.007, 24), chromeMat, bx, 0, 0, 0, 0, Math.PI/2),
        addPart(plaqueGroup, new THREE.CylinderGeometry(0.0078, 0.0078, 0.0073, 20), rubberMat, bx, 0, 0, 0, 0, Math.PI/2),
        addPart(plaqueGroup, new THREE.CylinderGeometry(0.0054, 0.0054, 0.0076, 18), chromeMat, bx, 0, 0, 0, 0, Math.PI/2)
      );
    }
    for (const [grp, sgn] of [[clampTop, 1], [clampBot, -1]]) {
      addPart(grp, new THREE.BoxGeometry(0.070, 0.005, 0.044), cyanClamp, 0, sgn*(T/2 + 0.0025), 0);
      addPart(grp, new THREE.BoxGeometry(0.010, 0.012, 0.032), cyanClamp, -0.026, sgn*(T/2 + 0.008), 0);
      addPart(grp, new THREE.BoxGeometry(0.010, 0.012, 0.032), cyanClamp,  0.026, sgn*(T/2 + 0.008), 0);
    }
    for (const bx of [-0.029, 0.029]) for (const bz of [-0.017, 0.017]) {
      const bm = addPart(plaqueGroup, new THREE.CylinderGeometry(0.0017, 0.0017, T + 0.016, 10), chromeMat, bx, 0, bz);
      plaqueParts.push(bm); boltMeshes.push(bm);
    }

    const srv = SERVOS[state.servoKey];
    const brkX = 0.072;
    addPart(servoAsm, new THREE.BoxGeometry(0.006, 0.034, 0.056), purpleBrk, brkX, 0, srv.off*0.5);
    addPart(servoAsm, new THREE.BoxGeometry(0.020, 0.005, 0.012), purpleBrk, brkX - 0.010, T/2 + 0.0025, srv.off*0.5 + 0.024);
    addPart(servoAsm, new THREE.BoxGeometry(0.020, 0.005, 0.012), purpleBrk, brkX - 0.010, T/2 + 0.0025, srv.off*0.5 - 0.024);
    addPart(servoAsm, new THREE.BoxGeometry(srv.h, srv.d, srv.w), darkMetal, brkX + srv.h*0.42, 0, srv.off);
    addPart(servoAsm, new THREE.BoxGeometry(0.003, srv.d, srv.w + 0.013), darkMetal, brkX + 0.004, 0, srv.off);
    addPart(servoAsm, new THREE.CylinderGeometry(0.003, 0.003, 0.009, 14), brassMat, brkX - 0.003, 0, 0, 0, 0, Math.PI/2);

    const cMat = state.vacuumOn ? cupMatOn : cupMatOff;
    for (const [cx, cz] of [[-0.056, 0.038],[0.056, 0.038],[-0.056, -0.038],[0.056, -0.038]]) {
      plaqueParts.push(addPart(plaqueGroup, new THREE.CylinderGeometry(0.0036, 0.0036, T + 0.008, 12), brassMat, cx, 0.002, cz));
      const c1 = addPart(plaqueGroup, new THREE.CylinderGeometry(cupR*0.64, cupR*0.64, cupH*0.45, 20), cMat, cx, -(T/2 + cupH*0.26), cz);
      const c2 = addPart(plaqueGroup, new THREE.CylinderGeometry(cupR*0.52, cupR, cupH*0.76, 22), cMat, cx, -(T/2 + cupH*0.62), cz);
      plaqueParts.push(c1, c2); cupMeshes.push(c1, c2);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx, T/2 + 0.005, cz),
        new THREE.Vector3((cx - 0.048)*0.5, T/2 + 0.020, cz*0.5),
        new THREE.Vector3(-0.048, T/2 + 0.008, 0)
      ]);
      const tm = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0022, 6, false), hoseMat);
      plaqueGroup.add(tm); plaqueParts.push(tm);
    }
    plaqueParts.push(addPart(plaqueGroup, new THREE.BoxGeometry(0.018, 0.011, 0.024), darkMetal, -0.048, T/2 + 0.006, 0));
  }
  rebuildPlaqueGeometry();

  // 3D Target Reticle directly beneath Suction Plaque
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.038, 0.048, 32),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  );
  reticle.rotation.x = -Math.PI / 2;
  scene.add(reticle);

  // Rapier3D Kinematic Colliders for Chassis + Tower + Rotating Plaque
  const chassisBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.125, 0.045, 0.108).setTranslation(-0.005, 0.046, 0).setFriction(0.4), chassisBody);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.025, 0.20, 0.036).setTranslation(0.095, 0.23, 0).setFriction(0.4), chassisBody);

  const plaqueBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.078, 0.015, 0.056).setFriction(0.75).setRestitution(0.08), plaqueBody);

  // ============================================================
  // Official Eurobot 2027 Scoring Engine
  // ============================================================
  function evaluateScore() {
    const z = RAMPART_ZONES[state.team];
    let stonesInRampart = 0, towers = 0, wallsBuilt = 0;
    const wallCounts = z.walls.map(() => 0);
    const towerHit = z.towers.map(() => 0);

    for (const st of stones) {
      if (state.carried && state.carried.stone === st) continue;
      const p = st.body.translation();
      const r = st.body.rotation();
      const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
      // Local X axis (long 320 mm axis of box) in world space -> upright if |y| > 0.78
      const longAxisY = Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(q).y);
      const isUpright = longAxisY > 0.78;

      let counted = false;
      z.towers.forEach((t, idx) => {
        if (Math.hypot(p.x - t.x, p.z - t.z) < t.r + 0.06) {
          if (!counted) { stonesInRampart++; counted = true; }
          if (isUpright) towerHit[idx] = 1;
        }
      });
      z.walls.forEach((w, idx) => {
        if (Math.abs(p.x - w.x) < w.hx + 0.06 && Math.abs(p.z - w.z) < w.hz + 0.06) {
          if (!counted) { stonesInRampart++; counted = true; }
          if (!isUpright) wallCounts[idx]++;
        }
      });
    }
    for (const t of towerHit) towers += t;
    for (const c of wallCounts) if (c >= 3) wallsBuilt++;

    const grailSafe = 5; // Team Grail safely inside courtyard
    const inThrone = Math.abs(state.rx - z.throne.x) < z.throne.hx && Math.abs(state.rz - z.throne.z) < z.throne.hz;
    const returnPts = inThrone ? 10 : 0;
    const total = stonesInRampart * 1 + towers * 5 + wallsBuilt * 5 + grailSafe + returnPts;
    state.score = total;
    return { stonesInRampart, towers, wallsBuilt, grailSafe, returnPts, total };
  }

  function updateHighScore(sc) {
    if (sc > state.hiScore) {
      state.hiScore = sc;
      localStorage.setItem(HI_KEY, String(sc));
      return true;
    }
    return false;
  }

  // ============================================================
  // Match Lifecycle (Menu, Start, Pause, Match Over)
  // ============================================================
  const menuOv = document.getElementById('menuOverlay');
  const pauseOv = document.getElementById('pauseOverlay');
  const endOv = document.getElementById('endOverlay');
  const phasePill = document.getElementById('phasePill');

  function placeRobotAtStart() {
    if (state.team === 'blue') {
      state.rx = 1.20; state.rz = 0.0; state.yaw = Math.PI;
    } else {
      state.rx = -1.20; state.rz = 0.0; state.yaw = 0.0;
    }
    state.vx = state.vz = state.omega = 0;
    state.liftMm = 140; state.flipDeg = 0; state.explode = 0;
    if (state.vacuumOn) toggleVacuum();
    document.getElementById('sExplode').value = 0;
    document.getElementById('hudTeamLbl').textContent = state.team === 'blue' ? 'Blue Score' : 'Yellow Score';
    syncUI();
  }

  function startMatch() {
    spawnGameElements();
    placeRobotAtStart();
    state.timeLeft = 100.0;
    state.lastBeepSec = 11;
    state.demo = false;
    document.getElementById('btnDemo').textContent = '▶ Auto Pick & Flip';
    state.phase = 'playing';
    state.camMode = 'follow';
    menuOv.classList.add('hidden');
    pauseOv.classList.add('hidden');
    endOv.classList.add('hidden');
    phasePill.style.display = 'none';
    const dir = state.team === 'blue' ? 1 : -1;
    controls.target.set(state.rx - 0.10*dir, 0.12, 0);
    camera.position.set(state.rx + 0.68*dir, 0.66, 0.72);
    playBeep(true);
  }

  function finishMatch() {
    state.phase = 'ended';
    setVacuumHum(false);
    playBuzzer();
    phasePill.style.display = 'none';
    const b = evaluateScore();
    const isNew = updateHighScore(b.total);
    document.getElementById('hudHi').textContent = state.hiScore;
    document.getElementById('menuHi').textContent = state.hiScore;
    document.getElementById('newRecordBanner').style.display = isNew ? 'inline-flex' : 'none';
    document.getElementById('scoreBreakdown').innerHTML = `
      <div class="sb-row"><span>Stones in Ramparts (${b.stonesInRampart} × 1)</span><b>+${b.stonesInRampart}</b></div>
      <div class="sb-row"><span>Camelot Towers (${b.towers} × 5)</span><b>+${b.towers * 5}</b></div>
      <div class="sb-row"><span>3-Stone Walls (${b.wallsBuilt} × 5)</span><b>+${b.wallsBuilt * 5}</b></div>
      <div class="sb-row"><span>Grail Secured in Castle</span><b>+${b.grailSafe}</b></div>
      <div class="sb-row"><span>Return of the King (Throne Room)</span><b>+${b.returnPts}</b></div>
      <div class="sb-row total"><span>TOTAL SCORE</span><span>${b.total} PTS</span></div>
    `;
    endOv.classList.remove('hidden');
  }

  // ============================================================
  // Physics Step & Telemetry
  // ============================================================
  const _q = new THREE.Quaternion();

  function getPlaqueWorldTransform() {
    plaqueGroup.updateWorldMatrix(true, false);
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
    plaqueGroup.getWorldPosition(pos); plaqueGroup.getWorldQuaternion(quat);
    const normal = new THREE.Vector3(0, -1, 0).applyQuaternion(quat).normalize();
    const tipPos = pos.clone().addScaledVector(normal, (state.plateTMm/2 + state.cupHMm)/1000);
    return { pos, quat, normal, tipPos };
  }

  function releaseCarried() {
    if (!state.carried) return;
    const { stone } = state.carried;
    stone.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    stone.body.setLinvel({ x: state.vx*c + state.vz*s, y: 0, z: -state.vx*s + state.vz*c }, true);
    stone.body.wakeUp();
    state.carried = null;
    playRelease();
  }

  function updateTelemetry() {
    const srv = SERVOS[state.servoKey];
    const payloadG = state.carried ? state.massG : 0;
    const r_m = (state.cupDMm / 2) / 1000;
    const fVacN = state.vacuumOn ? (state.vacKpa * 1000 * 4 * Math.PI * r_m * r_m * 0.75) : 0;

    const stackG = 180 + srv.mass + payloadG;
    const comCm = state.carried ? ((180*0.6 + payloadG*5.8)/(180 + payloadG)) : 0.7;
    const reqKgCm = Math.max((stackG/1000)*comCm*(0.25 + 0.75*Math.abs(Math.sin(state.flipDeg*Math.PI/180))), (stackG/1000)*comCm);
    const liftKgCm = ((140 + stackG)/1000) * 0.64;
    const clearanceMm = state.cupHMm - Math.max(11.0 - state.plateTMm/2, (srv.d*1000/2) - state.plateTMm/2);

    const bSeal = document.getElementById('bSeal');
    if (state.carried) { bSeal.className='badge ok'; bSeal.textContent='LOCKED (VACUUM)'; }
    else if (state.sealCandidate) { bSeal.className='badge ok'; bSeal.textContent='SEAL READY (SPACE)'; }
    else { bSeal.className='badge warn'; bSeal.textContent='NO CONTACT'; }

    document.getElementById('tServo').textContent = `${reqKgCm.toFixed(2)} / ${srv.stall.toFixed(1)} kg·cm`;
    const bServo = document.getElementById('bServo');
    if (reqKgCm > srv.stall) { bServo.className='badge err'; bServo.textContent=`STALL (${srv.name})`; }
    else if (reqKgCm > srv.work) { bServo.className='badge warn'; bServo.textContent=`HEAVY (${(srv.stall/reqKgCm).toFixed(1)}×)`; }
    else { bServo.className='badge ok'; bServo.textContent=`SAFE (${(srv.stall/Math.max(0.05,reqKgCm)).toFixed(1)}×)`; }

    document.getElementById('tLift').textContent = `${liftKgCm.toFixed(2)} / 3.50 kg·cm`;
    document.getElementById('tVac').textContent = state.vacuumOn ? `${fVacN.toFixed(1)} N (${(fVacN/9.81).toFixed(2)} kgf)` : '0.0 N (OFF)';

    const bClear = document.getElementById('bClear');
    if (clearanceMm < 0) { bClear.className='badge err'; bClear.textContent=`COLLISION (${clearanceMm.toFixed(1)} mm)`; }
    else if (clearanceMm < 3) { bClear.className='badge warn'; bClear.textContent=`TIGHT (+${clearanceMm.toFixed(1)} mm)`; }
    else { bClear.className='badge ok'; bClear.textContent=`OK (+${clearanceMm.toFixed(1)} mm)`; }

    document.getElementById('tCarry').textContent = state.carried ? `${state.carried.stone.id} (${state.massG}g)` : 'None';

    // Arcade Score + Timer HUD
    evaluateScore();
    document.getElementById('hudScore').textContent = state.score;
    document.getElementById('hudHi').textContent = Math.max(state.hiScore, state.score);
    const tEl = document.getElementById('hudTimer');
    if (state.mode === 'free') {
      tEl.textContent = 'FREE'; tEl.className = 'gb-val timer';
    } else {
      tEl.textContent = `${state.timeLeft.toFixed(1)}s`;
      if (state.timeLeft <= 10.0) tEl.className = 'gb-val timer urgent';
      else if (state.timeLeft <= 15.0) tEl.className = 'gb-val timer attack';
      else tEl.className = 'gb-val timer';
    }
    return { fVacN };
  }

  function stepDemo(dt) {
    state.demoT += dt;
    const isBlue = state.team === 'blue';
    const dir = isBlue ? 1 : -1;
    if (!state.demoStone) {
      state.demoStone = stones.find(s => Math.abs(s.body.translation().x) < 0.05 && s.body.translation().z < -0.4 && s.body.translation().y > 0.22) || stones[0];
    }
    const st = state.demoStone, sp = st.body.translation();
    const targetYaw = isBlue ? Math.PI : 0;

    if (state.demoPhase === 0) {
      if (state.vacuumOn) toggleVacuum();
      state.liftMm += (278 - state.liftMm) * 4 * dt;
      state.flipDeg += (0 - state.flipDeg) * 5 * dt;
      const dx = (sp.x + 0.205*dir) - state.rx, dz = sp.z - state.rz;
      state.vx = Math.max(-0.46, Math.min(0.46, -dx*dir * 2.3));
      state.vz = Math.max(-0.46, Math.min(0.46, -dz*dir * 2.3));
      state.omega = (targetYaw - state.yaw) * 3.0;
      if (Math.hypot(dx, dz) < 0.016) { state.vx = state.vz = state.omega = 0; state.demoPhase = 1; state.demoT = 0; }
    } else if (state.demoPhase === 1) {
      const targetLift = Math.max(0, (sp.y + 0.055 + (state.cupHMm + state.plateTMm/2)/1000 - 0.072) * 1000);
      state.liftMm += (targetLift - state.liftMm) * 5 * dt;
      if (state.demoT > 0.35 && !state.vacuumOn) toggleVacuum();
      if (state.carried && state.demoT > 0.8) { state.demoPhase = 2; state.demoT = 0; }
    } else if (state.demoPhase === 2) {
      state.liftMm += (275 - state.liftMm) * 4 * dt;
      const tx = 0.85 * dir, tz = -0.24;
      const dx = tx - state.rx, dz = tz - state.rz;
      state.vx = Math.max(-0.40, Math.min(0.40, -dx*dir * 2.0));
      state.vz = Math.max(-0.40, Math.min(0.40, -dz*dir * 2.0));
      if (Math.hypot(dx, dz) < 0.02) { state.vx = state.vz = 0; state.demoPhase = 3; state.demoT = 0; }
    } else if (state.demoPhase === 3) {
      state.flipDeg = Math.min(90, state.flipDeg + 115 * dt);
      if (state.flipDeg >= 89.5 && state.demoT > 1.0) {
        if (state.vacuumOn) toggleVacuum();
        state.demoPhase = 4; state.demoT = 0;
      }
    } else if (state.demoPhase === 4) {
      state.vx = -0.24; state.flipDeg = Math.max(0, state.flipDeg - 115 * dt);
      if (state.demoT > 1.0) {
        state.vx = 0; state.demo = false; state.demoStone = null;
        document.getElementById('btnDemo').textContent = '▶ Auto Pick & Flip';
      }
    }
    syncUI();
  }

  let prevLift = -1;
  function step(dt, now) {
    // Menu cinematic orbit!
    if (state.phase === 'menu') {
      const a = now * 0.00018;
      camera.position.set(Math.cos(a) * 2.4, 1.35, Math.sin(a) * 2.1);
      controls.target.set(0, 0.08, 0);
      controls.update();
      updateRobotLCD(now);
      return;
    }
    if (state.phase !== 'playing') { controls.update(); return; }

    // 100-second official countdown
    if (state.mode === 'match') {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      phasePill.style.display = (state.timeLeft <= 15.0 && state.timeLeft > 0) ? 'block' : 'none';
      const sec = Math.ceil(state.timeLeft);
      if (sec <= 10 && sec > 0 && sec < state.lastBeepSec) {
        state.lastBeepSec = sec;
        playBeep(sec <= 3);
      }
      if (state.timeLeft <= 0) { finishMatch(); return; }
    }

    if (state.demo) stepDemo(dt);
    else {
      const k = state.keys, p = state.pad, az = state.keyLayout === 'AZERTY';
      const fwd = (k[az?'z':'w'] || k['arrowup']    || p.fwd   ? 1 : 0) - (k['s'] || k['arrowdown']  || p.back  ? 1 : 0);
      const str = (k[az?'q':'a'] || k['arrowleft']  || p.left  ? 1 : 0) - (k['d'] || k['arrowright'] || p.right ? 1 : 0);
      const rot = (k[az?'a':'q'] || p.rotL ? 1 : 0) - (k['e'] || p.rotR ? 1 : 0);
      const acc = Math.min(1, 14 * dt);
      state.vx    += (fwd * 0.52 - state.vx) * acc;
      state.vz    += (-str * 0.52 - state.vz) * acc;
      state.omega += (rot * 2.25 - state.omega) * acc;

      if (k['r']) state.liftMm  = Math.min(280, state.liftMm  + 155 * dt);
      if (k['f']) state.liftMm  = Math.max(0,   state.liftMm  - 155 * dt);
      if (k['t']) state.flipDeg = Math.min(180, state.flipDeg + 140 * dt);
      if (k['g']) state.flipDeg = Math.max(0,   state.flipDeg - 140 * dt);
      syncUI();
    }

    const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    state.rx = Math.max(-1.35, Math.min(1.35, state.rx + (state.vx*c + state.vz*s) * dt));
    state.rz = Math.max(-0.85, Math.min(0.85, state.rz + (-state.vx*s + state.vz*c) * dt));
    state.yaw += state.omega * dt;

    const rW = 0.03, L = 0.19;
    state.wheelAng[0] += ((state.vx + state.vz - state.omega*L)/rW) * dt;
    state.wheelAng[1] += ((state.vx - state.vz + state.omega*L)/rW) * dt;
    state.wheelAng[2] += ((state.vx - state.vz - state.omega*L)/rW) * dt;
    state.wheelAng[3] += ((state.vx + state.vz + state.omega*L)/rW) * dt;
    for (let i = 0; i < 4; i++) wheelGroups[i].rotation.z = -state.wheelAng[i];

    const minLiftMm = Math.max(0, (state.plateTMm/2 + state.cupHMm) - 68);
    if (state.liftMm < minLiftMm) { state.liftMm = minLiftMm; syncUI(); }

    robotRoot.position.set(state.rx, 0, state.rz);
    robotRoot.rotation.y = state.yaw;
    carriageGroup.position.y = 0.072 + state.liftMm / 1000;
    plaqueGroup.rotation.x = state.flipDeg * Math.PI / 180;
    if (Math.abs(state.liftMm - prevLift) > 1.5) { prevLift = state.liftMm; updateMainHose(); }

    const ex = state.explode;
    holderGroup.position.x = ex * 0.018;
    forkMesh.position.x = plaqueOffX + 0.054 + ex * 0.026;
    hornMesh.position.x = plaqueOffX + 0.067 + ex * 0.044;
    clampTop.position.y =  ex * 0.026;
    clampBot.position.y = -ex * 0.026;
    servoAsm.position.x =  ex * 0.055;
    for (const bm of boltMeshes) bm.position.y = ex * 0.040;

    // Sync Rapier3D Kinematic Colliders
    _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), state.yaw);
    chassisBody.setNextKinematicTranslation({ x: state.rx, y: 0, z: state.rz });
    chassisBody.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });

    const pWorld = getPlaqueWorldTransform();
    const plCenter = pWorld.pos.clone().addScaledVector(pWorld.normal, (state.cupHMm * 0.45)/1000);
    plaqueBody.setNextKinematicTranslation({ x: plCenter.x, y: plCenter.y, z: plCenter.z });
    plaqueBody.setNextKinematicRotation({ x: pWorld.quat.x, y: pWorld.quat.y, z: pWorld.quat.z, w: pWorld.quat.w });

    // Vacuum Lock & Reticle
    const tel = updateTelemetry();
    const objWeightN = (state.massG / 1000) * 9.81;
    state.sealCandidate = null;
    let reticleY = 0.002;

    if (state.carried) {
      if (!state.vacuumOn || tel.fVacN < objWeightN * 1.05) {
        releaseCarried();
      } else {
        const targetPos = pWorld.tipPos.clone().addScaledVector(pWorld.normal, 0.055);
        targetPos.y = Math.max(0.056, targetPos.y);
        const stQuat = pWorld.quat.clone().multiply(state.carried.relQuat);
        state.carried.stone.body.setNextKinematicTranslation({ x: targetPos.x, y: targetPos.y, z: targetPos.z });
        state.carried.stone.body.setNextKinematicRotation({ x: stQuat.x, y: stQuat.y, z: stQuat.z, w: stQuat.w });
      }
    } else {
      let bestDist = 0.042;
      for (const st of stones) {
        const p = st.body.translation();
        const horiz = Math.hypot(pWorld.tipPos.x - p.x, pWorld.tipPos.z - p.z);
        if (horiz < 0.14 && p.y + 0.055 < pWorld.tipPos.y + 0.04) reticleY = Math.max(reticleY, p.y + 0.057);
        const topDist = Math.abs(pWorld.tipPos.y - (p.y + 0.055));
        if (horiz < 0.14 && topDist < bestDist && pWorld.normal.y < -0.65) {
          bestDist = topDist; state.sealCandidate = st;
        }
      }
      if (state.vacuumOn && state.sealCandidate && tel.fVacN >= objWeightN * 1.05) {
        const st = state.sealCandidate;
        const r = st.body.rotation();
        const relQuat = pWorld.quat.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
        st.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
        state.carried = { stone: st, relQuat };
        playSealPop();
      }
    }
    reticle.position.set(pWorld.tipPos.x, reticleY, pWorld.tipPos.z);
    reticle.material.color.setHex(state.carried || state.sealCandidate ? 0x10b981 : 0x38bdf8);

    // Step Rapier3D
    world.timestep = dt;
    world.step();

    for (const st of stones) {
      const t = st.body.translation(), r = st.body.rotation();
      st.mesh.position.set(t.x, t.y, t.z);
      st.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const b of balls) {
      const t = b.body.translation(), r = b.body.rotation();
      b.mesh.position.set(t.x, t.y, t.z);
      b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    // Camera Follow / Chase Cam
    if (state.camMode === 'follow') {
      const target = new THREE.Vector3(state.rx + 0.08*c, 0.12, state.rz - 0.08*s);
      const delta = target.clone().sub(controls.target).multiplyScalar(Math.min(1, 5.5*dt));
      controls.target.add(delta); camera.position.add(delta);
    } else if (state.camMode === 'chase') {
      const desiredTarget = new THREE.Vector3(state.rx + 0.14*c, 0.14, state.rz - 0.14*s);
      const desiredCam = new THREE.Vector3(state.rx - 0.62*c, 0.44, state.rz + 0.62*s);
      controls.target.lerp(desiredTarget, Math.min(1, 6*dt));
      camera.position.lerp(desiredCam, Math.min(1, 5*dt));
    }
    controls.update();
    updateRobotLCD(now);
  }

  // ============================================================
  // UI & Menu Bindings
  // ============================================================
  document.getElementById('hudHi').textContent = state.hiScore;
  document.getElementById('menuHi').textContent = state.hiScore;

  function syncUI() {
    document.getElementById('sLift').value = Math.round(state.liftMm);
    document.getElementById('vLift').textContent = `${Math.round(state.liftMm)} mm`;
    document.getElementById('sFlip').value = Math.round(state.flipDeg);
    document.getElementById('vFlip').textContent = `${Math.round(state.flipDeg)}°`;
    document.getElementById('vExplode').textContent = `${Math.round(state.explode*100)}%`;
  }

  function toggleVacuum() {
    state.vacuumOn = !state.vacuumOn;
    const b = document.getElementById('btnVac');
    b.textContent = state.vacuumOn ? 'Vacuum: ON' : 'Vacuum: OFF';
    b.className = state.vacuumOn ? 'btn vac-on' : 'btn secondary';
    const mat = state.vacuumOn ? cupMatOn : cupMatOff;
    for (const cm of cupMeshes) cm.material = mat;
    vacLedMat.emissive.setHex(state.vacuumOn ? 0x10b981 : 0x000000);
    setVacuumHum(state.vacuumOn);
    if (!state.vacuumOn) releaseCarried();
  }

  // Main Menu buttons
  document.getElementById('pickBlue').onclick = () => {
    state.team = 'blue';
    document.getElementById('pickBlue').className = 'seg-btn active';
    document.getElementById('pickYellow').className = 'seg-btn';
  };
  document.getElementById('pickYellow').onclick = () => {
    state.team = 'yellow';
    document.getElementById('pickYellow').className = 'seg-btn active yellow';
    document.getElementById('pickBlue').className = 'seg-btn';
  };
  document.getElementById('modeMatch').onclick = () => {
    state.mode = 'match';
    document.getElementById('modeMatch').className = 'seg-btn active';
    document.getElementById('modeFree').className = 'seg-btn';
  };
  document.getElementById('modeFree').onclick = () => {
    state.mode = 'free';
    document.getElementById('modeFree').className = 'seg-btn active';
    document.getElementById('modeMatch').className = 'seg-btn';
  };
  document.getElementById('btnPlayMatch').onclick = startMatch;
  document.getElementById('btnPlayAgain').onclick = startMatch;
  document.getElementById('btnRestartPause').onclick = startMatch;
  document.getElementById('btnResume').onclick = () => {
    state.phase = 'playing'; pauseOv.classList.add('hidden');
    setVacuumHum(state.vacuumOn);
  };
  document.getElementById('btnBackMenu').onclick = document.getElementById('btnEndMenu').onclick = () => {
    state.phase = 'menu'; setVacuumHum(false);
    pauseOv.classList.add('hidden'); endOv.classList.add('hidden');
    menuOv.classList.remove('hidden'); phasePill.style.display = 'none';
  };
  document.getElementById('btnPause').onclick = () => {
    if (state.phase === 'playing') { state.phase = 'paused'; setVacuumHum(false); pauseOv.classList.remove('hidden'); }
    else if (state.phase === 'paused') { state.phase = 'playing'; pauseOv.classList.add('hidden'); setVacuumHum(state.vacuumOn); }
  };
  document.getElementById('btnSfx').onclick = () => {
    state.sfxOn = !state.sfxOn;
    document.getElementById('btnSfx').textContent = state.sfxOn ? '🔊 SFX' : '🔇 Mute';
    if (!state.sfxOn) setVacuumHum(false); else if (state.vacuumOn) setVacuumHum(true);
  };

  // Sidebar Controls
  document.getElementById('btnVac').onclick = toggleVacuum;
  document.getElementById('btnDemo').onclick = () => {
    if (state.phase === 'menu') startMatch();
    state.demo = !state.demo; state.demoPhase = 0; state.demoT = 0; state.demoStone = null;
    if (!state.demo) state.vx = state.vz = state.omega = 0;
    document.getElementById('btnDemo').textContent = state.demo ? '■ Stop Demo' : '▶ Auto Pick & Flip';
  };
  document.getElementById('btnReset').onclick = startMatch;
  document.getElementById('btnSnap').onclick = () => {
    if (state.phase === 'menu') startMatch();
    state.demo = false;
    const dir = state.team === 'blue' ? 1 : -1;
    const st = stones.find(s => Math.abs(s.body.translation().x) < 0.05 && s.body.translation().z < -0.4 && s.body.translation().y > 0.22) || stones[0];
    const p = st.body.translation();
    state.rx = p.x + 0.205*dir; state.rz = p.z; state.yaw = state.team === 'blue' ? Math.PI : 0; state.flipDeg = 0;
    state.liftMm = Math.min(280, Math.max(0, (p.y + 0.055 + (state.cupHMm + state.plateTMm/2)/1000 - 0.072)*1000));
    syncUI();
  };

  document.getElementById('sLift').oninput = e => { state.demo = false; state.liftMm = +e.target.value; syncUI(); };
  document.getElementById('sFlip').oninput = e => { state.demo = false; state.flipDeg = +e.target.value; syncUI(); };
  document.getElementById('sExplode').oninput = e => { state.explode = +e.target.value / 100; syncUI(); };

  function onSpecChange() {
    state.servoKey = document.getElementById('selServo').value;
    state.cupDMm = +document.getElementById('sCupD').value;
    state.cupHMm = +document.getElementById('sCupH').value;
    state.vacKpa = +document.getElementById('sVacP').value;
    state.plateTMm = +document.getElementById('sPlateT').value;
    state.massG = +document.getElementById('sMass').value;
    document.getElementById('vCupD').textContent = `${state.cupDMm} mm`;
    document.getElementById('vCupH').textContent = `${state.cupHMm} mm`;
    document.getElementById('vVacP').textContent = `-${state.vacKpa} kPa`;
    document.getElementById('vPlateT').textContent = `${state.plateTMm.toFixed(1)} mm`;
    document.getElementById('vMass').textContent = `${state.massG} g`;
    rebuildPlaqueGeometry();
  }
  for (const id of ['selServo','sCupD','sCupH','sVacP','sPlateT','sMass'])
    document.getElementById(id).oninput = onSpecChange;

  document.getElementById('chLayout').onclick = () => {
    state.keyLayout = state.keyLayout === 'AZERTY' ? 'QWERTY' : 'AZERTY';
    const az = state.keyLayout === 'AZERTY';
    document.getElementById('chLayout').textContent = state.keyLayout;
    document.getElementById('padRotL').textContent = az ? '⟲ A' : '⟲ Q';
    document.getElementById('padFwd').textContent  = az ? '▲ Z' : '▲ W';
    document.getElementById('padLeft').textContent = az ? '◀ Q' : '◀ A';
    document.getElementById('hudKeys').innerHTML = az
      ? `<kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> Drive/Strafe &nbsp;|&nbsp; <kbd>A</kbd><kbd>E</kbd> Rotate &nbsp;|&nbsp; <kbd>R</kbd><kbd>F</kbd> Lift &nbsp;|&nbsp; <kbd>T</kbd><kbd>G</kbd> Flip &nbsp;|&nbsp; <kbd>Space</kbd> Vacuum &nbsp;|&nbsp; <kbd>Esc</kbd> Pause`
      : `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive/Strafe &nbsp;|&nbsp; <kbd>Q</kbd><kbd>E</kbd> Rotate &nbsp;|&nbsp; <kbd>R</kbd><kbd>F</kbd> Lift &nbsp;|&nbsp; <kbd>T</kbd><kbd>G</kbd> Flip &nbsp;|&nbsp; <kbd>Space</kbd> Vacuum &nbsp;|&nbsp; <kbd>Esc</kbd> Pause`;
  };

  for (const [elId, key] of Object.entries({ padRotL:'rotL', padFwd:'fwd', padRotR:'rotR', padLeft:'left', padBack:'back', padRight:'right' })) {
    const el = document.getElementById(elId);
    el.onpointerdown = () => state.pad[key] = 1;
    el.onpointerup = el.onpointerleave = () => state.pad[key] = 0;
  }

  document.querySelectorAll('[data-cam]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-cam]').forEach(c => c.classList.remove('active'));
      el.classList.add('active');
      const m = el.dataset.cam, pW = getPlaqueWorldTransform();
      if (m === 'follow' || m === 'chase') {
        state.camMode = m;
      } else if (m === 'plaque') {
        state.camMode = 'free'; controls.target.copy(pW.pos); camera.position.copy(pW.pos).add(new THREE.Vector3(0.20, 0.14, 0.22));
      } else if (m === 'lift') {
        state.camMode = 'free'; const cp = new THREE.Vector3(); carriageGroup.getWorldPosition(cp);
        controls.target.copy(cp); camera.position.copy(cp).add(new THREE.Vector3(0.20, 0.12, 0.24));
      } else if (m === 'top') {
        state.camMode = 'free'; controls.target.set(0, 0, 0); camera.position.set(0, 3.35, 0.4);
      }
    };
  });

  window.addEventListener('keydown', e => {
    if (e.code === 'Escape') {
      if (state.phase === 'playing') { state.phase = 'paused'; setVacuumHum(false); pauseOv.classList.remove('hidden'); }
      else if (state.phase === 'paused') { state.phase = 'playing'; pauseOv.classList.add('hidden'); setVacuumHum(state.vacuumOn); }
      return;
    }
    if (state.phase !== 'playing') return;
    const k = e.key.toLowerCase();
    if (['z','q','s','d','a','e','w','r','f','t','g','arrowup','arrowdown','arrowleft','arrowright'].includes(k)) {
      state.keys[k] = true; if (k.startsWith('arrow')) e.preventDefault();
    }
    if (e.code === 'Space') { e.preventDefault(); toggleVacuum(); }
  });
  window.addEventListener('keyup', e => { state.keys[e.key.toLowerCase()] = false; });
  window.addEventListener('resize', () => {
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(stage.clientWidth, stage.clientHeight);
  });

  let last = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    step(dt, now);
    renderer.render(scene, camera);
  }
  syncUI();
  requestAnimationFrame(animate);
}

init();
