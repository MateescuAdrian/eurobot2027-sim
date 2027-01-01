import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { SoundEngine } from './sfx.js';
import { PartyManager } from './multiplayer.js';
import { createRealisticRobot, createPamiVisuals, SERVOS } from './robotBuilder.js';
import { CpuOpponent } from './cpuAI.js';
import { PerfectRunController } from './perfectRun.js';
import { GamepadInput } from './gamepad.js';

// ============================================================
// CAMELOT 2027 v8.0 — Zero-Cheat Perfect Run, Realistic Height
// Limits, 3D Robot Analyzer, Miuzei 15kg + VASB30 + Rapier3D
// ============================================================

const QUARRIES = [
  { x: -0.75, z: -0.925, yaw: 0 }, { x: -0.25, z: -0.925, yaw: 0 },
  { x:  0.25, z: -0.925, yaw: 0 }, { x:  0.75, z: -0.925, yaw: 0 },
  { x: -0.75, z:  0.925, yaw: 0 }, { x: -0.25, z:  0.925, yaw: 0 },
  { x:  0.25, z:  0.925, yaw: 0 }, { x:  0.75, z:  0.925, yaw: 0 },
  { x:  0.00, z: -0.50,  yaw: Math.PI / 2 }, { x:  0.00, z:  0.50,  yaw: Math.PI / 2 }
];

const RAMPART_ZONES = {
  blue: {
    throne: { x: 1.25, z: 0.0, hx: 0.26, hz: 0.26 },
    courtyardXMin: 0.60,
    enemyMoatTargets: [{ x: -0.52, z: -0.52 }, { x: -0.52, z: 0.52 }],
    towers: [
      { x: 0.65, z: -0.24, r: 0.13 }, { x: 0.65, z: 0.24, r: 0.13 },
      { x: 0.98, z: -0.60, r: 0.13 }, { x: 0.98, z: 0.60, r: 0.13 }
    ],
    walls: [
      { x: 0.65, z: 0.0, hx: 0.14, hz: 0.24 },
      { x: 1.25, z: -0.60, hx: 0.24, hz: 0.14 },
      { x: 1.25, z:  0.60, hx: 0.24, hz: 0.14 }
    ]
  },
  yellow: {
    throne: { x: -1.25, z: 0.0, hx: 0.26, hz: 0.26 },
    courtyardXMax: -0.60,
    enemyMoatTargets: [{ x: 0.52, z: -0.52 }, { x: 0.52, z: 0.52 }],
    towers: [
      { x: -0.65, z: -0.24, r: 0.13 }, { x: -0.65, z: 0.24, r: 0.13 },
      { x: -0.98, z: -0.60, r: 0.13 }, { x: -0.98, z: 0.60, r: 0.13 }
    ],
    walls: [
      { x: -0.65, z: 0.0, hx: 0.14, hz: 0.24 },
      { x: -1.25, z: -0.60, hx: 0.24, hz: 0.14 },
      { x: -1.25, z:  0.60, hx: 0.24, hz: 0.14 }
    ]
  }
};

const HI_KEY = 'eurobot2027_v5_hi_score';
const sfx = new SoundEngine();
const gamepad = new GamepadInput();

// Physical µDelta 1st Gen & Eurobot Junior 2027 Height Limits
const LIFT_BASE_Y = 0.076;            // Carriage center Y at Z=0 mm (resting on bottom bracket)
const LIFT_RAIL_MAX_MM = 252;       // Exact 350 mm (35 cm) MAX robot height (76 + 252 + 22 = 350 mm!)
const EUROBOT_START_MAX_MM = 350;   // Eurobot Junior max robot height limit (35 cm)
const PLAQUE_HALF_SPAN_M = 0.077;   // 154 mm plaque half-span (sweeps downward when flipped 90°)

function computePlaqueDropM(plateTMm, cupHMm, flipDeg) {
  const rad = flipDeg * Math.PI / 180;
  const cupReach = (plateTMm / 2 + cupHMm) / 1000;
  return Math.abs(Math.cos(rad)) * cupReach + Math.abs(Math.sin(rad)) * PLAQUE_HALF_SPAN_M;
}

const state = {
  phase: 'menu',       // 'menu' | 'countdown' | 'playing' | 'paused' | 'ended'
  activeMenuTab: 'play',
  analyzePart: 'servo',
  team: 'blue',
  skin: 'workshop',
  mode: 'match',       // 'match' | 'arcade' | 'free'
  cpuDiff: 'medium',   // 'off' | 'easy' | 'medium' | 'pro'
  countdown: 0,
  timeLeft: 100.0,
  lastBeepSec: 11,
  blueScore: 0,
  yellowScore: 0,
  arcadeScore: 0,
  prevMyScore: 0,
  hiScore: parseInt(localStorage.getItem(HI_KEY) || '0', 10) || 0,
  boostTimer: 0,
  shakeTimer: 0,
  pamisLaunched: false,

  rx: 1.20, rz: 0.0, yaw: Math.PI,
  vx: 0, vz: 0, omega: 0,
  wheelAng: [0, 0, 0, 0],

  liftMm: 140, flipDeg: 0, explode: 0, vacuumOn: false,
  servoKey: 'miuzei15', cupDMm: 30, cupHMm: 26, vacKpa: 55, plateTMm: 4.0, massG: 90,

  keyLayout: 'AZERTY', keys: {}, pad: {},
  camMode: 'follow',
  demo: false, demoPhase: 0, demoT: 0, demoStone: null,

  carried: null,
  sealCandidate: null
};

function spawnPopup(text, color = '#38bdf8') {
  const el = document.createElement('div');
  el.className = 'pop'; el.textContent = text; el.style.color = color;
  el.style.left = `${48 + (Math.random() - 0.5) * 14}%`;
  document.getElementById('popups').appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

// ============================================================
// Procedural Textures
// ============================================================
function makeCardboardTextures(withAruco) {
  const S = 512;
  const colC = document.createElement('canvas'); colC.width = S; colC.height = S;
  const ctx = colC.getContext('2d');
  const bmpC = document.createElement('canvas'); bmpC.width = S; bmpC.height = S;
  const bctx = bmpC.getContext('2d');

  ctx.fillStyle = '#c69d6e'; ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = '#808080'; bctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 3) {
    ctx.fillStyle = (y % 6 === 0) ? 'rgba(85,55,25,0.09)' : 'rgba(255,235,205,0.05)';
    ctx.fillRect(0, y, S, 1.5);
    bctx.fillStyle = (y % 6 === 0) ? '#686868' : '#969696';
    bctx.fillRect(0, y, S, 1.5);
  }
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = (i % 2) ? 'rgba(68,42,18,0.11)' : 'rgba(252,232,200,0.08)';
    ctx.fillRect(Math.random()*S, Math.random()*S, 2 + Math.random()*4, 1 + Math.random()*2);
  }
  ctx.strokeStyle = 'rgba(65,42,20,0.50)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, S/2); ctx.lineTo(S, S/2); ctx.stroke();
  ctx.fillStyle = 'rgba(218,180,132,0.38)'; ctx.fillRect(0, S/2 - 20, S, 40);
  ctx.strokeStyle = 'rgba(60,38,16,0.45)'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, S-14, S-14);

  if (withAruco) {
    const boxW = 145, boxH = 260, x0 = (S - boxW)/2, y0 = (S - boxH)/2;
    ctx.fillStyle = '#f6f7f8'; ctx.fillRect(x0-12, y0-18, boxW+24, boxH+36);
    ctx.fillStyle = '#101216'; ctx.fillRect(x0, y0, boxW, boxH);
    const cw = boxW/6, ch = boxH/6;
    const bits = [[1,0,1,1],[0,1,1,0],[1,1,0,1],[0,0,1,0]];
    ctx.fillStyle = '#f6f7f8';
    for (let r = 0; r < 4; r++) for (let col = 0; col < 4; col++)
      if (bits[r][col]) ctx.fillRect(x0 + (col+1)*cw, y0 + (r+1)*ch, cw+0.6, ch+0.6);
  }
  const map = new THREE.CanvasTexture(colC); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bmpC);
  return { map, bump };
}

function makeHallFloorTexture() {
  const S = 512;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#252b36'; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = '#1b2029'; ctx.lineWidth = 3;
  for (let i = 0; i <= S; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(S, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardStripeTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e53935'; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#f8fafc';
  for (let i = -S; i < S*2; i += 48) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i+24, 0); ctx.lineTo(i-40, S); ctx.lineTo(i-64, S); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const lcdCanvas = document.createElement('canvas'); lcdCanvas.width = 256; lcdCanvas.height = 160;
const lcdCtx = lcdCanvas.getContext('2d');
const lcdTex = new THREE.CanvasTexture(lcdCanvas); lcdTex.colorSpace = THREE.SRGBColorSpace;
let lastLcdDraw = 0;
function updateRobotLCD(now) {
  if (now - lastLcdDraw < 140) return;
  lastLcdDraw = now;
  const myPts = state.team === 'blue' ? state.blueScore : state.yellowScore;
  lcdCtx.fillStyle = '#08111c'; lcdCtx.fillRect(0, 0, 256, 160);
  lcdCtx.fillStyle = state.team === 'blue' ? '#1d6ce0' : '#d9a416';
  lcdCtx.fillRect(0, 0, 256, 30);
  lcdCtx.fillStyle = '#fff'; lcdCtx.font = 'bold 16px monospace';
  lcdCtx.fillText(`EUROBOT 27  ${state.team.toUpperCase()}`, 10, 21);
  lcdCtx.fillStyle = '#38bdf8'; lcdCtx.font = 'bold 20px monospace';
  lcdCtx.fillText(`PTS: ${myPts}   ${state.timeLeft.toFixed(0)}s`, 10, 62);
  lcdCtx.fillStyle = '#cbd5e1'; lcdCtx.font = '15px monospace';
  lcdCtx.fillText(`LIFT: ${Math.round(state.liftMm)}mm  FLIP: ${Math.round(state.flipDeg)}°`, 10, 96);
  lcdCtx.fillStyle = state.vacuumOn ? '#34d399' : '#f87171';
  lcdCtx.fillText(`VAC: ${state.vacuumOn ? 'ON (-'+state.vacKpa+'kPa)' : 'OFF'}`, 10, 124);
  lcdCtx.fillStyle = state.pamisLaunched ? '#fbbf24' : '#94a3b8'; lcdCtx.font = '13px monospace';
  lcdCtx.fillText(state.pamisLaunched ? '⚔️ PAMIs DEPLOYED!' : 'BAT: 11.8V  ESP32 OK', 10, 148);
  lcdTex.needsUpdate = true;
}

const _eQ = new THREE.Quaternion(), _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3();
function orientedBoxHalfHeight(qObj, hx, hy, hz) {
  _eQ.set(qObj.x, qObj.y, qObj.z, qObj.w);
  _ax.set(1,0,0).applyQuaternion(_eQ);
  _ay.set(0,1,0).applyQuaternion(_eQ);
  _az.set(0,0,1).applyQuaternion(_eQ);
  return Math.abs(_ax.y)*hx + Math.abs(_ay.y)*hy + Math.abs(_az.y)*hz;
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
  renderer.toneMappingExposure = 1.08;
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#141a24');
  scene.fog = new THREE.Fog('#141a24', 6.5, 17.0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;

  const camera = new THREE.PerspectiveCamera(44, stage.clientWidth / stage.clientHeight, 0.02, 30);
  camera.position.set(2.2, 1.15, 1.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 0.14; controls.maxDistance = 6.8;
  controls.target.set(0, 0.12, 0);
  controls.addEventListener('start', () => {
    if (state.phase === 'playing') state.camMode = 'free';
    anaCamGoal = null;
  });

  // Studio Arena Lighting (NO chained scene.add().position!)
  scene.add(new THREE.HemisphereLight(0xe4efff, 0x2c3340, 0.56));
  const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.4);
  keyLight.position.set(1.6, 4.2, 2.1);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5; keyLight.shadow.camera.far = 11.0;
  keyLight.shadow.camera.left = -2.3; keyLight.shadow.camera.right = 2.3;
  keyLight.shadow.camera.top = 1.9; keyLight.shadow.camera.bottom = -1.9;
  keyLight.shadow.bias = -0.00035;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x9bc8ff, 0.78);
  rimLight.position.set(-2.4, 2.4, -1.8);
  scene.add(rimLight);

  // Subtle floating golden arena motes for AAA atmosphere
  const motePos = new Float32Array(120 * 3);
  for (let i = 0; i < 120; i++) {
    motePos[i*3] = (Math.random() - 0.5) * 4.5;
    motePos[i*3+1] = 0.15 + Math.random() * 1.4;
    motePos[i*3+2] = (Math.random() - 0.5) * 3.5;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: 0xfde68a, size: 0.018, transparent: true, opacity: 0.45 }));
  scene.add(motes);

  // Competition Hall Floor + Table Frame + Legs + Official Playmat
  const hallFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshStandardMaterial({ map: makeHallFloorTexture(), roughness: 0.78, metalness: 0.08 })
  );
  hallFloor.rotation.x = -Math.PI / 2; hallFloor.position.y = -0.78; hallFloor.receiveShadow = true;
  scene.add(hallFloor);

  const legMat = new THREE.MeshStandardMaterial({ color: 0x3b4250, metalness: 0.78, roughness: 0.34 });
  const apron = new THREE.Mesh(new THREE.BoxGeometry(3.044, 0.055, 2.044), new THREE.MeshStandardMaterial({ color: 0x252a34, roughness: 0.8 }));
  apron.position.set(0, -0.028, 0); apron.receiveShadow = true; apron.castShadow = true; scene.add(apron);
  for (const lx of [-1.42, 0, 1.42]) for (const lz of [-0.92, 0.92]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.74, 0.05), legMat);
    leg.position.set(lx, -0.41, lz); leg.castShadow = true; leg.receiveShadow = true; scene.add(leg);
  }

  const playmatTex = new THREE.TextureLoader().load('./assets/playmat_2027.jpg');
  playmatTex.colorSpace = THREE.SRGBColorSpace;
  playmatTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const tableTop = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 2.0),
    new THREE.MeshStandardMaterial({ map: playmatTex, roughness: 0.68, metalness: 0.04 })
  );
  tableTop.rotation.x = -Math.PI / 2; tableTop.receiveShadow = true; scene.add(tableTop);

  // Rapier3D World + Thick Floor + Borders
  const world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(2.2, 0.25, 1.6).setTranslation(0, -0.25, 0).setFriction(0.80));

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e232c, roughness: 0.65, metalness: 0.12 });
  const walls = [
    { pos: [0, 0.035, -1.011], size: [3.044, 0.07, 0.022] },
    { pos: [0, 0.035,  1.011], size: [3.044, 0.07, 0.022] },
    { pos: [-1.511, 0.035, 0], size: [0.022, 0.07, 2.0] },
    { pos: [ 1.511, 0.035, 0], size: [0.022, 0.07, 2.0] }
  ];
  for (const w of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...w.size), wallMat);
    m.position.set(...w.pos); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    world.createCollider(RAPIER.ColliderDesc.cuboid(w.size[0]/2, w.size[1]/2, w.size[2]/2).setTranslation(...w.pos).setRestitution(0.20).setFriction(0.55));
  }

  // ============================================================
  // 30 Stones + 2 Physical Grails + 4 PAMIs + 20 Balls
  // ============================================================
  const cbAruco = makeCardboardTextures(true), cbPlain = makeCardboardTextures(false);
  const matAruco = new THREE.MeshStandardMaterial({ map: cbAruco.map, bumpMap: cbAruco.bump, bumpScale: 0.0022, roughness: 0.86 });
  const matPlain = new THREE.MeshStandardMaterial({ map: cbPlain.map, bumpMap: cbPlain.bump, bumpScale: 0.0022, roughness: 0.88 });
  const boxMats = [matPlain, matPlain, matAruco, matAruco, matAruco, matAruco];
  const stoneGeo = new THREE.BoxGeometry(0.32, 0.11, 0.11);
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf6c93b, metalness: 0.94, roughness: 0.16 });

  const stones = [], grails = [], balls = [], pamis = [];
  let cpuBot = null;

  function makeGrailMesh(team) {
    const g = new THREE.Group();
    const ringCol = team === 'blue' ? 0x2563eb : 0xeab308;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.014, 24), goldMat); base.position.y = -0.043;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.008, 24), new THREE.MeshStandardMaterial({ color: ringCol, roughness: 0.3 })); band.position.y = -0.043;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.012, 0.044, 16), goldMat); stem.position.y = -0.014;
    const cup  = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.016, 0.042, 24), goldMat); cup.position.y = 0.029;
    const lid  = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.004, 24), goldMat); lid.position.y = 0.048;
    g.add(base, band, stem, cup, lid);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  function spawnGameElements() {
    for (const s of stones) { scene.remove(s.mesh); world.removeRigidBody(s.body); }
    for (const g of grails) { scene.remove(g.mesh); world.removeRigidBody(g.body); }
    for (const b of balls)  { scene.remove(b.mesh); world.removeRigidBody(b.body); }
    for (const p of pamis)  { scene.remove(p.vis.group); world.removeRigidBody(p.body); }
    stones.length = 0; grails.length = 0; balls.length = 0; pamis.length = 0;
    if (cpuBot) { cpuBot.destroy(scene); cpuBot = null; }
    state.carried = null;
    state.pamisLaunched = false;

    let id = 1;
    const massKg = state.massG / 1000;
    for (const q of QUARRIES) {
      for (let layer = 0; layer < 3; layer++) {
        const y = 0.0555 + layer * 0.1104;
        const mesh = new THREE.Mesh(stoneGeo, boxMats);
        mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
        const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.yaw);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(q.x, y, q.z)
            .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
            .setLinearDamping(2.2).setAngularDamping(2.8).setCcdEnabled(true)
            .setSleeping(true)
        );
        world.createCollider(RAPIER.ColliderDesc.cuboid(0.16, 0.055, 0.055).setMass(massKg).setFriction(0.78).setRestitution(0.06), body);
        stones.push({ id: `Stone-${id++}`, mesh, body });
      }
    }

    for (const [team, gx] of [['blue', 1.36], ['yellow', -1.36]]) {
      const mesh = makeGrailMesh(team); scene.add(mesh);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(gx, 0.052, -0.17).setLinearDamping(2.0).setAngularDamping(2.5).setCcdEnabled(true).setSleeping(true)
      );
      world.createCollider(RAPIER.ColliderDesc.cylinder(0.050, 0.038).setMass(0.11).setFriction(0.75).setRestitution(0.10), body);
      grails.push({ id: `${team === 'blue' ? 'Blue' : 'Yellow'} Grail`, team, mesh, body, elevatedNotified: false });
    }

    const pamiConfigs = [
      { team: 'blue',   x:  1.34, z: -0.84, yaw: Math.PI, waypoints: [[0.82,-0.78],[0.0,-0.68],[-0.52,-0.52]] },
      { team: 'blue',   x:  1.34, z:  0.84, yaw: Math.PI, waypoints: [[0.82, 0.78],[0.0, 0.68],[-0.52, 0.52]] },
      { team: 'yellow', x: -1.34, z: -0.84, yaw: 0,       waypoints: [[-0.82,-0.78],[0.0,-0.68],[0.52,-0.52]] },
      { team: 'yellow', x: -1.34, z:  0.84, yaw: 0,       waypoints: [[-0.82, 0.78],[0.0, 0.68],[0.52, 0.52]] }
    ];
    for (const pc of pamiConfigs) {
      const vis = createPamiVisuals(scene, pc.team);
      vis.group.position.set(pc.x, 0, pc.z); vis.group.rotation.y = pc.yaw;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pc.x, 0.04, pc.z));
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.050, 0.040, 0.046).setFriction(0.5), body);
      pamis.push({ ...pc, vis, body, wpIdx: 0, done: false });
    }

    // Foam cannonballs temporarily disabled per user request (v9.4)
    const _spawnBalls = false;
    if (_spawnBalls) {
      const ballGeo = new THREE.SphereGeometry(0.0225, 18, 14);
      const blueBallMat = new THREE.MeshStandardMaterial({ color: 0x1d63dc, roughness: 0.78 });
      const yelBallMat  = new THREE.MeshStandardMaterial({ color: 0xf4c524, roughness: 0.78 });
      for (let i = 0; i < 10; i++) {
        for (const isBlue of [true, false]) {
          const bx = isBlue ? (1.36 - (i%5)*0.052) : (-1.36 + (i%5)*0.052);
          const bz = 0.62 + Math.floor(i/5)*0.052;
          const mesh = new THREE.Mesh(ballGeo, isBlue ? blueBallMat : yelBallMat);
          mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
          const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(bx, 0.024, bz).setLinearDamping(0.6).setAngularDamping(0.6));
          world.createCollider(RAPIER.ColliderDesc.ball(0.0225).setMass(0.015).setFriction(0.5).setRestitution(0.45), body);
          balls.push({ mesh, body });
        }
      }
    }

    // Spawn 1v1 Autonomous CPU Opponent if not in multiplayer and CPU is enabled!
    if (!party.isMultiplayer() && state.cpuDiff !== 'off') {
      const cpuTeam = state.team === 'blue' ? 'yellow' : 'blue';
      const cpuSkin = state.cpuDiff === 'pro' ? 'carbon' : (state.cpuDiff === 'medium' ? 'knight' : 'emerald');
      const cpuVis = createRealisticRobot(scene, { team: cpuTeam, skin: cpuSkin });
      cpuBot = new CpuOpponent(cpuVis, cpuTeam, state.cpuDiff, world, RAMPART_ZONES);
      cpuBot._syncVisuals();
    }
  }

  // ============================================================
  // ARCADE MODE ENTITIES
  // ============================================================
  const arcadeGroup = new THREE.Group(); scene.add(arcadeGroup);
  const arcadeCoins = [], arcadeBombs = [], arcadeObstacles = [], arcadeBoosts = [];
  const hazardTex = makeHazardStripeTexture();

  function clearArcade() {
    arcadeGroup.clear();
    for (const o of arcadeObstacles) world.removeRigidBody(o.body);
    arcadeCoins.length = 0; arcadeBombs.length = 0; arcadeObstacles.length = 0; arcadeBoosts.length = 0;
  }

  function spawnArcadeEntities() {
    clearArcade();
    if (state.mode !== 'arcade') return;

    const coinGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.012, 24);
    const coinMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.92, roughness: 0.16, emissive: 0x664400, emissiveIntensity: 0.35 });
    for (const [cx, cz] of [[-0.55,-0.55],[-0.55,0.55],[0.55,-0.55],[0.55,0.55],[0,0],[-0.30,0],[0.30,0],[0,-0.78],[0,0.78],[0.88,0]]) {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.rotation.x = Math.PI/2; m.position.set(cx, 0.075, cz); m.castShadow = true;
      arcadeGroup.add(m); arcadeCoins.push({ mesh: m, x: cx, z: cz, active: true, respawn: 0 });
    }
    const bombGeo = new THREE.SphereGeometry(0.052, 20, 16);
    const bombMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.25, emissive: 0x550000, emissiveIntensity: 0.5 });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (const [bx, bz] of [[-0.42,-0.26],[-0.42,0.26],[0.42,-0.26],[0.42,0.26]]) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(bombGeo, bombMat); b.castShadow = true;
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.008,0.008,0.032,8), new THREE.MeshStandardMaterial({ color: 0x333333 })); fuse.position.y = 0.056;
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.014,10,10), sparkMat); spark.position.y = 0.074;
      g.add(b, fuse, spark); g.position.set(bx, 0.054, bz); arcadeGroup.add(g);
      arcadeBombs.push({ group: g, spark, x: bx, z: bz, active: true, respawn: 0 });
    }
    const barMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.5 });
    for (const [ox, dir] of [[-0.22, 1], [0.22, -1]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.26), barMat); m.castShadow = true; arcadeGroup.add(m);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(ox, 0.06, 0));
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.03, 0.06, 0.13).setFriction(0.5), body);
      arcadeObstacles.push({ mesh: m, body, baseX: ox, dir, phase: dir > 0 ? 0 : Math.PI });
    }
    const padMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
    for (const [px, pz] of [[-0.82, 0], [0.82, 0]]) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.11, 24), padMat);
      m.rotation.x = -Math.PI/2; m.position.set(px, 0.004, pz); arcadeGroup.add(m);
      arcadeBoosts.push({ mesh: m, x: px, z: pz });
    }
  }

  // ============================================================
  // Local Robot + Remote Multiplayer Robots + Reticle
  // ============================================================
  const myRobot = createRealisticRobot(scene, { team: state.team, skin: state.skin, lcdTex });
  myRobot.root.position.set(1.20, 0, 0); myRobot.root.rotation.y = Math.PI;
  const remoteRobots = new Map();
  const perfectRun = new PerfectRunController(RAMPART_ZONES.blue);

  function renderPerfectUI() {
    const cl = document.getElementById('prClock');
    if (!cl) return;
    const myEv = evaluateTeamScore('blue');
    const inThrone = Math.abs(state.rx - RAMPART_ZONES.blue.throne.x) < RAMPART_ZONES.blue.throne.hx &&
                     Math.abs(state.rz - RAMPART_ZONES.blue.throne.z) < RAMPART_ZONES.blue.throne.hz;
    const totalPts = Math.max(0, myEv.liveTotal + (myEv.grailPts > 0 ? 5 : 0) + (state.timeLeft <= 0 && inThrone ? 10 : 0));
    cl.textContent = `${state.timeLeft.toFixed(1)}s`;
    document.getElementById('prScore').textContent = `${totalPts} PTS`;
    const curSpd = Math.hypot(state.vx, state.vz);
    document.getElementById('prSpd').textContent = `${curSpd.toFixed(2)} m/s`;
    document.getElementById('prTask').textContent = perfectRun.taskLabel;

    document.getElementById('prChkSnap').textContent = `${perfectRun.stats.teleports} (CLEAN)`;
    document.getElementById('prChkSpd').textContent  = `${perfectRun.stats.peakSpeed.toFixed(2)} m/s`;
    document.getElementById('prChkHalf').textContent = `${perfectRun.stats.minX.toFixed(2)} m OK`;
    document.getElementById('prChkSeal').textContent = `${perfectRun.stats.realSeals}`;
    document.getElementById('prChkLift').textContent = `${Math.round(state.liftMm)} mm`;

    const listEl = document.getElementById('prPlanList');
    if (listEl) {
      listEl.innerHTML = perfectRun.plan.map((item, idx) => {
        const cls = item.done ? 'pr-item done' : (perfectRun.active && idx === perfectRun.buildIdx ? 'pr-item active' : 'pr-item');
        const tag = item.done ? 'DONE' : (perfectRun.active && idx === perfectRun.buildIdx ? 'ACTIVE' : 'QUEUED');
        return `<div class="${cls}"><span>${item.label}</span><b>${tag}</b></div>`;
      }).join('');
    }
  }

  function startPerfectRun() {
    perfectRun.reset();
    perfectRun.active = true;
    state.team = 'blue';
    state.mode = 'match';
    state.cpuDiff = 'off'; // Pure solo Blue no-cheat run
    spawnGameElements();
    clearArcade();
    placeRobotAtStart();
    state.timeLeft = 100.0;
    state.blueScore = 0; state.yellowScore = 0; state.arcadeScore = 0; state.prevMyScore = 0;
    state.pamisLaunched = false;
    state.demo = false;
    state.phase = 'menu';
    state.activeMenuTab = 'perfect';
    heightLimitLine.visible = false;
    calloutLayer.style.display = 'none';
    controls.target.set(0.75, 0.12, 0.0);
    camera.position.set(1.65, 1.38, 1.55);
    controls.update();
    renderPerfectUI();
  }

  function stopPerfectRun() {
    perfectRun.reset();
    if (state.vacuumOn) toggleVacuum();
    placeRobotAtStart();
    state.timeLeft = 100.0;
    renderPerfectUI();
  }

  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.038, 0.048, 32),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
  );
  reticle.rotation.x = -Math.PI / 2; scene.add(reticle);

  // Subtle 350 mm Eurobot Junior starting-height reference frame (shown in Analyze tab)
  const heightLimitLine = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.18, EUROBOT_START_MAX_MM / 1000, -0.15),
      new THREE.Vector3( 0.24, EUROBOT_START_MAX_MM / 1000, -0.15),
      new THREE.Vector3( 0.24, EUROBOT_START_MAX_MM / 1000,  0.15),
      new THREE.Vector3(-0.18, EUROBOT_START_MAX_MM / 1000,  0.15)
    ]),
    new THREE.LineDashedMaterial({ color: 0xe5b31a, dashSize: 0.02, gapSize: 0.015, transparent: true, opacity: 0.85 })
  );
  heightLimitLine.computeLineDistances();
  heightLimitLine.visible = false;
  myRobot.root.add(heightLimitLine);

  const chassisBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.116, 0.042, 0.098).setTranslation(-0.005, 0.046, 0).setFriction(0.25).setRestitution(0.0), chassisBody);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.020, 0.190, 0.032).setTranslation(0.095, 0.23, 0).setFriction(0.25).setRestitution(0.0), chassisBody);

  const plaqueBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.072, 0.008, 0.050).setFriction(0.60).setRestitution(0.0), plaqueBody);

  // ============================================================
  // Online Lobbies & Synced Multiplayer Manager
  // ============================================================
  const party = new PartyManager({
    onStatus(txt) {
      document.getElementById('partyStatusText').textContent = txt;
      const pill = document.getElementById('partyPill');
      if (party.roomCode) {
        pill.style.display = 'flex';
        document.getElementById('partyPillCode').textContent = party.roomCode;
        document.getElementById('btnCopyInvite').style.display = 'inline-block';
      } else {
        pill.style.display = 'none';
        document.getElementById('btnCopyInvite').style.display = 'none';
      }
    },
    onPlayers(list) {
      document.getElementById('partyPillCount').textContent = Math.max(1, list.length);
      document.getElementById('partyRosterText').textContent = list.map(p => `${p.name}(${p.team[0].toUpperCase()})`).join(', ');
      const ids = new Set(list.map(p => p.id));
      for (const [pid, obj] of remoteRobots.entries()) {
        if (!ids.has(pid)) {
          scene.remove(obj.vis.root);
          if (obj.chassisBody) world.removeRigidBody(obj.chassisBody);
          remoteRobots.delete(pid);
        }
      }
    },
    onStartMatch(mode) {
      state.mode = mode || 'match';
      state.team = party.myTeam === 'yellow' ? 'yellow' : 'blue';
      startMatch(false);
    },
    onPeerPose(peerId, msg) {
      let rem = remoteRobots.get(peerId);
      if (!rem) {
        const vis = createRealisticRobot(scene, { team: msg.team || 'yellow', skin: msg.skin || 'workshop' });
        let rBody = null;
        if (party.isHost) {
          rBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
          world.createCollider(RAPIER.ColliderDesc.cuboid(0.116, 0.042, 0.098).setTranslation(-0.005, 0.046, 0).setFriction(0.25).setRestitution(0.0), rBody);
        }
        rem = { vis, target: msg, skin: msg.skin || 'workshop', chassisBody: rBody };
        remoteRobots.set(peerId, rem);
      }
      if (msg.skin && msg.skin !== rem.skin) { rem.skin = msg.skin; rem.vis.applySkin(msg.skin, msg.team || 'yellow'); }
      rem.target = msg;
    },
    onWorldSnapshot(snap) {
      if (party.isHost) return;
      if (typeof snap.t === 'number') state.timeLeft = snap.t;
      if (typeof snap.bs === 'number') state.blueScore = snap.bs;
      if (typeof snap.ys === 'number') state.yellowScore = snap.ys;
      state.pamisLaunched = !!snap.pl;

      // Sync authoritative scoreboard & Grail badge immediately on every snapshot!
      document.getElementById('hudBlue').textContent = state.blueScore;
      document.getElementById('hudYellow').textContent = state.yellowScore;
      const myS = state.team === 'blue' ? state.blueScore : state.yellowScore;
      document.getElementById('hudHi').textContent = Math.max(state.hiScore, myS);
      if (snap.bEv && snap.yEv) {
        const myEv = state.team === 'blue' ? snap.bEv : snap.yEv;
        const bGrail = document.getElementById('bGrail');
        if (bGrail && myEv.grailStatus) {
          bGrail.textContent = myEv.grailStatus;
          bGrail.className = myEv.grailPts >= 20 ? 'badge ok' : (myEv.grailPts > 0 ? 'badge warn' : 'badge err');
        }
      }

      if (snap.ended && state.phase === 'playing') {
        state.timeLeft = 0;
        finishMatch(snap);
        return;
      }

      if (snap.st && snap.st.length === stones.length) {
        for (let i = 0; i < stones.length; i++) {
          if (state.carried && state.carried.kind === 'stone' && state.carried.idx === i) continue;
          const d = snap.st[i];
          stones[i].body.setTranslation({ x: d[0], y: d[1], z: d[2] }, true);
          stones[i].body.setRotation({ x: d[3], y: d[4], z: d[5], w: d[6] }, true);
          stones[i].body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }
      }
      if (snap.gr && snap.gr.length === grails.length) {
        for (let i = 0; i < grails.length; i++) {
          if (state.carried && state.carried.kind === 'grail' && state.carried.idx === i) continue;
          const d = snap.gr[i];
          grails[i].body.setTranslation({ x: d[0], y: d[1], z: d[2] }, true);
          grails[i].body.setRotation({ x: d[3], y: d[4], z: d[5], w: d[6] }, true);
          grails[i].body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }
      }
      if (snap.pm && snap.pm.length === pamis.length) {
        for (let i = 0; i < pamis.length; i++) {
          const d = snap.pm[i];
          pamis[i].x = d[0]; pamis[i].z = d[1]; pamis[i].yaw = d[2];
          pamis[i].vis.group.position.set(d[0], 0, d[1]); pamis[i].vis.group.rotation.y = d[2];
        }
      }
    }
  });

  spawnGameElements();

  const urlParty = new URLSearchParams(window.location.search).get('party');
  if (urlParty) {
    document.getElementById('inpPartyCode').value = urlParty.toUpperCase();
    party.joinParty(urlParty, 'Friend');
  }

  // ============================================================
  // Scoring & Match Lifecycle
  // ============================================================
  function evaluateTeamScore(team) {
    const z = RAMPART_ZONES[team];
    let stonesInRampart = 0, towers = 0, wallsBuilt = 0, gatesBuilt = 0;
    const wallCounts = z.walls.map(() => 0);
    const wallUprights = z.walls.map(() => 0);
    const wallLintels = z.walls.map(() => 0);
    const towerHit = z.towers.map(() => 0);

    for (const st of stones) {
      if ((state.carried && state.carried.item === st) || (cpuBot && cpuBot.carried && cpuBot.carried.stone === st)) continue;
      const p = st.body.translation(), r = st.body.rotation();
      const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
      const isUpright = Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(q).y) > 0.78;

      let counted = false;
      z.towers.forEach((t, idx) => {
        if (Math.hypot(p.x - t.x, p.z - t.z) < t.r + 0.06) {
          if (!counted) { stonesInRampart++; counted = true; }
          if (isUpright) towerHit[idx] = 1;
        }
      });
      z.walls.forEach((w, idx) => {
        if (Math.abs(p.x - w.x) < w.hx + 0.08 && Math.abs(p.z - w.z) < w.hz + 0.08) {
          if (!counted) { stonesInRampart++; counted = true; }
          if (isUpright) wallUprights[idx]++;
          else {
            wallCounts[idx]++;
            if (p.y >= 0.30) wallLintels[idx]++;
          }
        }
      });
    }
    for (const t of towerHit) towers += t;
    for (let idx = 0; idx < z.walls.length; idx++) {
      // Official Eurobot 2027 Rule: Gate/Door = 2 vertical pillars + 1 horizontal lintel on top (+20 bonus!)
      // Both upright pillars in a Gate also count as full Towers (+6 pts each = +1 stone + +5 tower bonus)!
      if (wallUprights[idx] >= 2 && wallLintels[idx] >= 1) {
        gatesBuilt++;
        towers += 2;
      } else if (wallCounts[idx] >= 3) {
        wallsBuilt++;
      }
    }

    const gr = grails.find(g => g.team === team);
    let grailPts = 0, grailStatus = 'OUTSIDE';
    if (gr) {
      const gp = gr.body.translation();
      const inCourtyard = team === 'blue' ? (gp.x >= z.courtyardXMin) : (gp.x <= z.courtyardXMax);
      if (inCourtyard) {
        grailPts = 5; grailStatus = 'SAFE (+5)';
        if (gp.y >= 0.125) {
          grailPts = 20; grailStatus = 'ELEVATED (+20)';
          if (!gr.elevatedNotified && team === state.team && state.phase === 'playing') {
            gr.elevatedNotified = true; spawnPopup('👑 +15 GRAIL ELEVATED!', '#facc15'); sfx.scoreUp();
          }
        }
      }
    }

    let pamiPts = 0;
    for (const pm of pamis) {
      if (pm.team !== team) continue;
      for (const tgt of z.enemyMoatTargets) {
        if (Math.hypot(pm.x - tgt.x, pm.z - tgt.z) < 0.22) { pamiPts += 5; break; }
      }
    }

    const liveTotal = stonesInRampart + towers * 5 + wallsBuilt * 5 + gatesBuilt * 20 + (grailPts > 5 ? 15 : 0) + pamiPts + (team === state.team ? state.arcadeScore : 0);
    return { stonesInRampart, towers, wallsBuilt, gatesBuilt, grailPts, grailStatus, pamiPts, liveTotal };
  }

  const menuOv = document.getElementById('menuOverlay');
  const pauseOv = document.getElementById('pauseOverlay');
  const endOv = document.getElementById('endOverlay');
  const phasePill = document.getElementById('phasePill');
  const gameBar = document.getElementById('gameBar');
  const hudTel = document.getElementById('hudTel');
  const hudKeys = document.getElementById('hudKeys');
  const cdBanner = document.getElementById('countdownBanner');
  const calloutLayer = document.getElementById('calloutLayer');

  // ============================================================
  // 3D Robot Analyzer (Interactive Callout Pins + Live Datasheets)
  // ============================================================
  const ANALYZE_PARTS = [
    { key: 'servo',    label: '01 · Servo' },
    { key: 'suction',  label: '02 · 4× Cups' },
    { key: 'bearings', label: '03 · 608 + Fork' },
    { key: 'lift',     label: '04 · µDelta Lift' },
    { key: 'drive',    label: '05 · Mecanum' },
    { key: 'elec',     label: '06 · Electronics' }
  ];
  const pinEls = {};
  for (const ap of ANALYZE_PARTS) {
    const el = document.createElement('button');
    el.className = 'pin' + (ap.key === state.analyzePart ? ' active' : '');
    el.textContent = ap.label;
    el.onclick = () => selectAnalyzePart(ap.key, true);
    calloutLayer.appendChild(el);
    pinEls[ap.key] = el;
  }

  let anaCamGoal = null;
  const _pinV = new THREE.Vector3();

  function getAnalyzePartWorldPos(key) {
    myRobot.root.updateWorldMatrix(true, true);
    const v = new THREE.Vector3();
    if (key === 'servo') {
      myRobot.servoAsm.getWorldPosition(v);
      v.add(new THREE.Vector3(-0.075, 0.015, 0));
    } else if (key === 'suction') {
      myRobot.plaqueGroup.getWorldPosition(v);
      v.y -= 0.018;
    } else if (key === 'bearings') {
      myRobot.plaqueGroup.getWorldPosition(v);
      v.y += 0.014;
    } else if (key === 'lift') {
      myRobot.carriageGroup.getWorldPosition(v);
      v.x += 0.025;
    } else if (key === 'drive') {
      myRobot.wheelGroups[0].getWorldPosition(v);
    } else {
      myRobot.root.getWorldPosition(v);
      v.y += 0.068;
    }
    return v;
  }

  function focusAnalyzeCamera(key) {
    const p = getAnalyzePartWorldPos(key);
    const offsets = {
      servo:    new THREE.Vector3(-0.22, 0.14, 0.24),
      suction:  new THREE.Vector3(-0.26, 0.06, 0.26),
      bearings: new THREE.Vector3(-0.20, 0.15, 0.22),
      lift:     new THREE.Vector3(-0.34, 0.18, 0.34),
      drive:    new THREE.Vector3(-0.26, 0.12, 0.26),
      elec:     new THREE.Vector3( 0.24, 0.28, 0.32),
      overview: new THREE.Vector3(-0.44, 0.30, 0.56)
    };
    const off = offsets[key] || offsets.overview;
    anaCamGoal = {
      tgt: p.clone().add(new THREE.Vector3(0, 0, -0.04)),
      pos: p.clone().add(off)
    };
  }

  function renderAnalyzerDatasheet() {
    const ds = document.getElementById('analyzerDatasheet');
    if (!ds) return;
    const srv = SERVOS[state.servoKey];
    const r_m = (state.cupDMm / 2) / 1000;
    const fVacN = state.vacKpa * 1000 * 4 * Math.PI * r_m * r_m * 0.75;
    const stoneN = (state.massG / 1000) * 9.81;
    const vacSF = fVacN / Math.max(0.01, stoneN);
    const stackG = 180 + srv.mass + state.massG;
    const comCm = (180 * 0.6 + state.massG * 5.8) / (180 + state.massG);
    const peakKgCm = (stackG / 1000) * comCm;
    const srvSF = srv.stall / Math.max(0.01, peakKgCm);
    const clearanceMm = (LIFT_BASE_Y + state.liftMm / 1000 - computePlaqueDropM(state.plateTMm, state.cupHMm, state.flipDeg)) * 1000;
    const carriageTopMm = (LIFT_BASE_Y + state.liftMm / 1000 + 0.022) * 1000;
    const startLimitOk = carriageTopMm <= EUROBOT_START_MAX_MM + 0.5;

    const specs = {
      servo: {
        title: `01 · Coaxial Flip Servo — ${srv.name}`,
        rows: [
          ['Stall / Working Torque', `${srv.stall.toFixed(1)} / ${srv.work.toFixed(1)} kg·cm`],
          ['Speed & Voltage', `${srv.speed} @ ${srv.volt}`],
          ['PWM Signal / Cable', `${srv.pwm} · ${srv.cable}`],
          ['Output Spline', srv.spline],
          ['Body Dimensions', `${(srv.w*1000).toFixed(1)} × ${(srv.d*1000).toFixed(1)} × ${(srv.h*1000).toFixed(1)} mm (${srv.mass} g)`],
          ['Bracket Y-Offset', `${(srv.off*1000).toFixed(2)} mm coaxial alignment`],
          ['Loaded Peak Torque', `${peakKgCm.toFixed(2)} kg·cm (SF ${srvSF.toFixed(1)}×)`]
        ],
        note: 'Mounted on MidPlane_Servo_Bracket. Pure rotational torque drives the 25T horn & dog clutch; radial bending loads are isolated by the dual 608-2RS bearings.'
      },
      suction: {
        title: '02 · JXD VASB30 1.5-Fold Bellows Suction',
        rows: [
          ['Cup Model', `JXD VASB${state.cupDMm} (1.5× bellows silicone)`],
          ['4-Cup Span (C-to-C)', '80 × 52 mm (outer 110 × 82 mm)'],
          ['Cup Height / Plate', `${state.cupHMm} mm cup · ${state.plateTMm.toFixed(1)} mm plaque`],
          ['Vacuum Pump', '370 Micro Diaphragm (3.7 / 6 / 12 V)'],
          ['Vacuum Pressure', `-${state.vacKpa} kPa (75% seal efficiency)`],
          ['4-Cup Holding Force', `${fVacN.toFixed(1)} N vs ${stoneN.toFixed(2)} N stone (${vacSF.toFixed(1)}×)`],
          ['Ground Margin @ Z=0', `${clearanceMm >= 0 ? '+' : ''}${clearanceMm.toFixed(1)} mm clearance`]
        ],
        note: 'Single/double 1.5-fold silicone bellows flex to seal corrugated cardboard stones, driven by the 370 negative-pressure diaphragm vacuum pump.'
      },
      bearings: {
        title: '03 · Split-Sandwich 608-2RS & Dog Clutch',
        rows: [
          ['Main Bearings', '2× 608-2RS (8×22×7 mm) · 52 mm C-to-C'],
          ['Coaxial Shaft', 'Ø8 mm hollow steel/alu pivot rod'],
          ['Clamp Halves', '2× Split_608_Bearing_Clamp_Half + 4× M3'],
          ['Torque Coupling', 'Fork_Coupling_Dog_Clutch (Ø26×22 mm)'],
          ['Pin & Horn', 'M3 T-Pin + 25T red anodized alu horn']
        ],
        note: 'Drag the Explode Sandwich slider below to inspect the dual-clamp halves, 608 bearing races, M3 clamping bolts, and dog-clutch engagement.'
      },
      lift: {
        title: '04 · eMotion Tech µDelta 1st Gen Vertical Lift',
        rows: [
          ['Actuator', 'NEMA 17 stepper (3.5 kg·cm holding, CE)'],
          ['Transmission', '20T GT2 pulley + closed-loop GT2 belt'],
          ['Linear Guides', '2× Ø8 mm chrome rods (390 mm)'],
          ['Physical Rail Travel', `0 – ${LIFT_RAIL_MAX_MM} mm (Live Z: ${Math.round(state.liftMm)} mm)`],
          ['Carriage Top Height', `${Math.round(carriageTopMm)} mm (${startLimitOk ? '≤ 350 mm OK' : 'EXCEEDS 350 mm'})`],
          ['Plaque Floor Clearance', `${clearanceMm >= 0 ? '+' : ''}${clearanceMm.toFixed(1)} mm @ ${Math.round(state.flipDeg)}°`],
          ['Custom CAD Adapter', 'uDelta_eM4_M5_Holder.stl (14.0 / 17.15 mm)']
        ],
        note: 'Hard stops at bottom (54 mm) & top (425 mm) brackets prevent carriage crash. Flipping the plaque near Z=0 auto-raises Z so the 154 mm plaque never clips the table.'
      },
      drive: {
        title: '05 · 4× Mecanum Holonomic Drivetrain',
        rows: [
          ['Wheels', '4× Ø60 mm 9-roller Mecanum (45° X-pattern)'],
          ['Drive Motors', '4× Yellow TT geared DC (1:48, 200 RPM)'],
          ['Chassis Deck', '4 mm notched clear cast acrylic (235×198 mm)'],
          ['Kinematics', 'Full holonomic (Vx, Vz strafe, ω zero-turn)'],
          ['Eurobot Perimeter', 'Compliant < 1200 mm Junior starting limit']
        ],
        note: 'Independent 4-wheel Mecanum mixing allows millimeter-accurate lateral alignment over Camelot quarries and rampart tower pads.'
      },
      elec: {
        title: '06 · Electronics Deck, Power & Safety',
        rows: [
          ['Main Controller', 'ESP32-S3 DevKit on 830-pt breadboard'],
          ['Motor Drivers', 'DRV8833 dual H-bridge driver(s)'],
          ['Vacuum Pump', '370 Micro Diaphragm (3.7 / 6 / 12 V)'],
          ['Telemetry Display', '2.4" TFT LCD (red PCB + rear SD cage)'],
          ['Battery Pack', '2× 18650 Li-Ion (2S pack)'],
          ['Safety & Start', 'Red E-Stop mushroom + purple card flap']
        ],
        note: 'Exact specs from your real robot build: ESP32-S3 + DRV8833 + 370 diaphragm vacuum pump + 2× 18650 pack on notched clear acrylic chassis.'
      }
    };
    const info = specs[state.analyzePart] || specs.servo;
    ds.innerHTML = `
      <h3>${info.title}</h3>
      <div class="ds-rows">
        ${info.rows.map(([k, v]) => `<div class="ds-row"><span>${k}</span><b>${v}</b></div>`).join('')}
      </div>
      <div class="ds-note">${info.note}</div>
    `;
  }

  function selectAnalyzePart(key, moveCam = true) {
    state.analyzePart = key;
    document.querySelectorAll('.part-btn').forEach(b => b.classList.toggle('active', b.dataset.part === key));
    for (const [k, el] of Object.entries(pinEls)) el.classList.toggle('active', k === key);
    renderAnalyzerDatasheet();
    if (moveCam) focusAnalyzeCamera(key);
  }

  function updateCalloutPins() {
    const show = state.phase === 'menu' && state.activeMenuTab === 'analyze';
    calloutLayer.style.display = show ? 'block' : 'none';
    if (!show) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    for (const ap of ANALYZE_PARTS) {
      const el = pinEls[ap.key];
      const wp = getAnalyzePartWorldPos(ap.key);
      _pinV.copy(wp).project(camera);
      const sx = (_pinV.x * 0.5 + 0.5) * w;
      const sy = (-_pinV.y * 0.5 + 0.5) * h;
      const behind = _pinV.z > 1.0 || _pinV.z < -1.0;
      const clipped = sx < 440 && w > 820;
      if (behind || clipped || sx < 20 || sx > w - 20 || sy < 20 || sy > h - 20) {
        el.style.display = 'none';
      } else {
        el.style.display = 'block';
        el.style.left = `${sx.toFixed(1)}px`;
        el.style.top = `${sy.toFixed(1)}px`;
      }
    }
  }

  function setHudVisible(vis) {
    gameBar.classList.toggle('hidden', !vis);
    hudTel.style.display = vis ? 'flex' : 'none';
    hudKeys.style.display = vis ? 'block' : 'none';
  }

  function placeRobotAtStart() {
    state.rx = state.team === 'blue' ? 1.20 : -1.20;
    state.rz = 0.0;
    state.yaw = state.team === 'blue' ? Math.PI : 0.0;
    state.vx = state.vz = state.omega = 0;
    state.liftMm = 140; state.flipDeg = 0; state.explode = 0;
    state.boostTimer = 0; state.shakeTimer = 0;
    if (state.vacuumOn) toggleVacuum();
    myRobot.applySkin(state.skin, state.team);
    myRobot.root.position.set(state.rx, 0, state.rz);
    myRobot.root.rotation.y = state.yaw;
    document.getElementById('sExplode').value = 0;
    syncUI();
  }

  function startMatch(broadcast = true) {
    if (broadcast && party.isHost) party.broadcastStart(state.mode);
    spawnGameElements();
    spawnArcadeEntities();
    placeRobotAtStart();
    state.timeLeft = 100.0; state.lastBeepSec = 11;
    state.blueScore = 0; state.yellowScore = 0; state.arcadeScore = 0; state.prevMyScore = 0;
    state.demo = false; document.getElementById('btnDemo').textContent = '▶ Auto Pick';
    state.camMode = 'follow';
    menuOv.classList.add('hidden'); pauseOv.classList.add('hidden'); endOv.classList.add('hidden');
    calloutLayer.style.display = 'none';
    phasePill.style.display = 'none';
    setHudVisible(true);

    // Update scoreboard labels to show CPU if active
    document.getElementById('lblBlue').textContent = (cpuBot && cpuBot.team === 'blue') ? `CPU (${state.cpuDiff})` : 'Blue';
    document.getElementById('lblYellow').textContent = (cpuBot && cpuBot.team === 'yellow') ? `CPU (${state.cpuDiff})` : 'Yellow';

    const dir = state.team === 'blue' ? 1 : -1;
    controls.enableDamping = false;
    controls.target.set(state.rx - 0.12*dir, 0.14, 0);
    camera.position.set(state.rx + 0.72*dir, 0.68, 0.78);
    controls.update();
    controls.enableDamping = true;

    // 3.. 2.. 1.. GO! Countdown
    state.phase = 'countdown';
    state.countdown = 2.6;
    cdBanner.style.display = 'flex';
    cdBanner.textContent = '3';
    sfx.beep(false);
  }

  function finishMatch(hostSnap = null) {
    state.phase = 'ended';
    sfx.stopContinuous(); sfx.buzzer();
    phasePill.style.display = 'none';
    const localMyEv = evaluateTeamScore(state.team);
    const oppTeam = state.team === 'blue' ? 'yellow' : 'blue';
    const localOppEv = evaluateTeamScore(oppTeam);
    const z = RAMPART_ZONES[state.team];
    const inThrone = Math.abs(state.rx - z.throne.x) < z.throne.hx && Math.abs(state.rz - z.throne.z) < z.throne.hz;
    const returnPts = inThrone ? 10 : 0;

    // In multiplayer, host computes & broadcasts authoritative final scores so both players always match!
    const myEv = (hostSnap && (state.team === 'blue' ? hostSnap.bEv : hostSnap.yEv)) || localMyEv;
    const oppEv = (hostSnap && (state.team === 'blue' ? hostSnap.yEv : hostSnap.bEv)) || localOppEv;
    const myTotal = hostSnap
      ? (state.team === 'blue' ? hostSnap.bs : hostSnap.ys)
      : Math.max(0, myEv.stonesInRampart + myEv.towers*5 + myEv.wallsBuilt*5 + myEv.gatesBuilt*20 + myEv.grailPts + myEv.pamiPts + returnPts + state.arcadeScore);
    const oppTotal = hostSnap
      ? (state.team === 'blue' ? hostSnap.ys : hostSnap.bs)
      : Math.max(0, oppEv.stonesInRampart + oppEv.towers*5 + oppEv.wallsBuilt*5 + oppEv.gatesBuilt*20 + oppEv.grailPts + oppEv.pamiPts);

    if (party.isHost && party.isMultiplayer()) {
      const bEv = evaluateTeamScore('blue'), yEv = evaluateTeamScore('yellow');
      const bFinal = state.team === 'blue' ? myTotal : oppTotal;
      const yFinal = state.team === 'yellow' ? myTotal : oppTotal;
      party.sendWorldSnapshot({ t: 0, bs: bFinal, ys: yFinal, pl: state.pamisLaunched ? 1 : 0, ended: true, bEv, yEv });
    }

    const resEl = document.getElementById('endResult');
    if (cpuBot || party.isMultiplayer()) {
      if (myTotal > oppTotal) { resEl.textContent = 'VICTORY'; resEl.className = 'result-banner win'; }
      else if (myTotal < oppTotal) { resEl.textContent = 'DEFEAT'; resEl.className = 'result-banner lose'; }
      else { resEl.textContent = 'DRAW'; resEl.className = 'result-banner draw'; }
    } else {
      resEl.textContent = `${myTotal} PTS`; resEl.className = 'result-banner win';
    }

    let isNew = false;
    if (myTotal > state.hiScore) { state.hiScore = myTotal; localStorage.setItem(HI_KEY, String(myTotal)); isNew = true; }
    document.getElementById('hudHi').textContent = state.hiScore;
    document.getElementById('menuHi').textContent = state.hiScore;
    document.getElementById('newRecordBanner').style.display = isNew ? 'block' : 'none';
    document.getElementById('scoreBreakdown').innerHTML = `
      <div class="sb-row"><span>Rampart Stones (${myEv.stonesInRampart} × 1)</span><b>+${myEv.stonesInRampart}</b></div>
      <div class="sb-row"><span>Camelot Towers (${myEv.towers} × 5)</span><b>+${myEv.towers * 5}</b></div>
      <div class="sb-row"><span>3-Stone Walls (${myEv.wallsBuilt} × 5)</span><b>+${myEv.wallsBuilt * 5}</b></div>
      <div class="sb-row"><span>Gates / Doors (${myEv.gatesBuilt} × 20)</span><b>+${myEv.gatesBuilt * 20}</b></div>
      <div class="sb-row"><span>Grail (${myEv.grailStatus})</span><b>+${myEv.grailPts}</b></div>
      <div class="sb-row"><span>PAMIs in Enemy Moats</span><b>+${myEv.pamiPts}</b></div>
      <div class="sb-row"><span>Return to Throne Room</span><b>+${returnPts}</b></div>
      ${state.mode === 'arcade' ? `<div class="sb-row"><span>Arcade Coins / Bombs</span><b>${state.arcadeScore >= 0 ? '+' : ''}${state.arcadeScore}</b></div>` : ''}
      ${(cpuBot || party.isMultiplayer()) ? `<div class="sb-row" style="color:#f87171;"><span>Opponent Final Score</span><b>${oppTotal} PTS</b></div>` : ''}
      <div class="sb-row total"><span>YOUR FINAL SCORE</span><span>${myTotal} PTS</span></div>
    `;
    endOv.classList.remove('hidden');
  }

  // ============================================================
  // Physics Step
  // ============================================================
  const _q = new THREE.Quaternion();
  let lastPoseSend = 0, lastWorldSend = 0, prevLift = -1, lastCdInt = 3;

  function getPlaqueWorldTransform() {
    myRobot.plaqueGroup.updateWorldMatrix(true, false);
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
    myRobot.plaqueGroup.getWorldPosition(pos); myRobot.plaqueGroup.getWorldQuaternion(quat);
    const normal = new THREE.Vector3(0, -1, 0).applyQuaternion(quat).normalize();
    const tipPos = pos.clone().addScaledVector(normal, (state.plateTMm/2 + state.cupHMm)/1000);
    return { pos, quat, normal, tipPos };
  }

  function releaseCarried() {
    if (!state.carried) return;
    const { item } = state.carried;
    item.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    const spd = Math.hypot(state.vx, state.vz);
    if (spd > 0.04) {
      const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
      item.body.setLinvel({ x: (state.vx*c + state.vz*s)*0.55, y: 0, z: (-state.vx*s + state.vz*c)*0.55 }, true);
    } else {
      item.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      item.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    item.body.wakeUp();
    state.carried = null;
    sfx.release();
  }

  function stepPamis(dt) {
    if (!state.pamisLaunched) return;
    for (const pm of pamis) {
      if (pm.done) continue;
      const wp = pm.waypoints[pm.wpIdx];
      const dx = wp[0] - pm.x, dz = wp[1] - pm.z, d = Math.hypot(dx, dz);
      if (d < 0.04) {
        pm.wpIdx++;
        if (pm.wpIdx >= pm.waypoints.length) {
          pm.done = true;
          if (pm.team === state.team) { spawnPopup('⚔️ +5 PAMI MOAT!', '#fbbf24'); sfx.scoreUp(); }
        }
      } else {
        const spd = 0.24;
        pm.x += (dx/d)*spd*dt; pm.z += (dz/d)*spd*dt; pm.yaw = Math.atan2(-dz, dx);
        pm.vis.group.position.set(pm.x, 0, pm.z); pm.vis.group.rotation.y = pm.yaw;
        pm.vis.wheels[0].rotation.z -= 10*dt; pm.vis.wheels[1].rotation.z -= 10*dt;
        pm.body.setNextKinematicTranslation({ x: pm.x, y: 0.04, z: pm.z });
      }
    }
  }

  function updateTelemetry() {
    const srv = SERVOS[state.servoKey];
    const payloadG = state.carried ? state.massG : 0;
    const r_m = (state.cupDMm / 2) / 1000;
    const fVacN = state.vacuumOn ? (state.vacKpa * 1000 * 4 * Math.PI * r_m * r_m * 0.75) : 0;
    const stackG = 180 + srv.mass + payloadG;
    const comCm = state.carried ? ((180*0.6 + payloadG*5.8)/(180 + payloadG)) : 0.7;
    const reqKgCm = Math.max((stackG/1000)*comCm*(0.25 + 0.75*Math.abs(Math.sin(state.flipDeg*Math.PI/180))), (stackG/1000)*comCm);

    const bSeal = document.getElementById('bSeal');
    if (state.carried) { bSeal.className='badge ok'; bSeal.textContent='LOCKED'; }
    else if (state.sealCandidate) { bSeal.className='badge ok'; bSeal.textContent='SEAL READY'; }
    else { bSeal.className='badge warn'; bSeal.textContent='NO CONTACT'; }

    document.getElementById('tServo').textContent = `${reqKgCm.toFixed(2)} / ${srv.stall.toFixed(1)}`;
    document.getElementById('tCarry').textContent = state.carried ? state.carried.item.id : 'None';

    if (!party.isMultiplayer() || party.isHost) {
      const bEv = evaluateTeamScore('blue'), yEv = evaluateTeamScore('yellow');
      state.blueScore = Math.max(0, bEv.liveTotal);
      state.yellowScore = Math.max(0, yEv.liveTotal);
      const myEv = state.team === 'blue' ? bEv : yEv;
      const bGrail = document.getElementById('bGrail');
      bGrail.textContent = myEv.grailStatus;
      bGrail.className = myEv.grailPts >= 20 ? 'badge ok' : (myEv.grailPts > 0 ? 'badge warn' : 'badge err');
    }

    const myScore = state.team === 'blue' ? state.blueScore : state.yellowScore;
    if (myScore > state.prevMyScore && state.phase === 'playing') {
      const diff = myScore - state.prevMyScore;
      if (diff > 0 && diff < 10) { spawnPopup(`+${diff} PTS!`, '#34d399'); sfx.scoreUp(); }
    }
    state.prevMyScore = myScore;

    document.getElementById('hudBlue').textContent = state.blueScore;
    document.getElementById('hudYellow').textContent = state.yellowScore;
    document.getElementById('hudHi').textContent = Math.max(state.hiScore, myScore);

    const bPami = document.getElementById('bPami');
    bPami.textContent = state.pamisLaunched ? 'DEPLOYED!' : 'STABLE (85s)';
    bPami.className = state.pamisLaunched ? 'badge ok' : 'badge warn';

    const bHeight = document.getElementById('bHeight');
    if (bHeight) {
      const carTopMm = Math.round((LIFT_BASE_Y + state.liftMm / 1000 + 0.022) * 1000);
      if (state.liftMm >= LIFT_RAIL_MAX_MM - 0.5) {
        bHeight.textContent = `RAIL MAX (${carTopMm}mm)`; bHeight.className = 'badge err';
      } else if (carTopMm > EUROBOT_START_MAX_MM) {
        bHeight.textContent = `>350mm (${carTopMm}mm)`; bHeight.className = 'badge warn';
      } else {
        bHeight.textContent = `OK (${carTopMm}mm)`; bHeight.className = 'badge ok';
      }
    }

    const tEl = document.getElementById('hudTimer');
    if (state.mode === 'free') { tEl.textContent = 'FREE'; tEl.className = 'gb-val timer'; }
    else {
      tEl.textContent = `${state.timeLeft.toFixed(1)}s`;
      tEl.className = state.timeLeft <= 10 ? 'gb-val timer urgent' : (state.timeLeft <= 15 ? 'gb-val timer attack' : 'gb-val timer');
    }
    return { fVacN };
  }

  function stepDemo(dt) {
    state.demoT += dt;
    const isBlue = state.team === 'blue', dir = isBlue ? 1 : -1;
    if (!state.demoStone) state.demoStone = stones.find(s => Math.abs(s.body.translation().x) < 0.05 && s.body.translation().z < -0.4 && s.body.translation().y > 0.22) || stones[0];
    const st = state.demoStone, sp = st.body.translation(), targetYaw = isBlue ? Math.PI : 0;
    if (state.demoPhase === 0) {
      if (state.vacuumOn) toggleVacuum();
      state.liftMm += (278 - state.liftMm)*4*dt; state.flipDeg += (0 - state.flipDeg)*5*dt;
      const dx = (sp.x + 0.205*dir) - state.rx, dz = sp.z - state.rz;
      state.vx = Math.max(-0.46, Math.min(0.46, -dx*dir*2.3)); state.vz = Math.max(-0.46, Math.min(0.46, -dz*dir*2.3));
      state.omega = (targetYaw - state.yaw)*3.0;
      if (Math.hypot(dx, dz) < 0.016) { state.vx = state.vz = state.omega = 0; state.demoPhase = 1; state.demoT = 0; }
    } else if (state.demoPhase === 1) {
      const targetLift = Math.max(0, (sp.y + 0.055 + (state.cupHMm + state.plateTMm/2)/1000 - 0.072)*1000);
      state.liftMm += (targetLift - state.liftMm)*5*dt;
      if (state.demoT > 0.35 && !state.vacuumOn) toggleVacuum();
      if (state.carried && state.demoT > 0.8) { state.demoPhase = 2; state.demoT = 0; }
    } else if (state.demoPhase === 2) {
      state.liftMm += (275 - state.liftMm)*4*dt;
      const dx = (0.85*dir) - state.rx, dz = -0.24 - state.rz;
      state.vx = Math.max(-0.40, Math.min(0.40, -dx*dir*2.0)); state.vz = Math.max(-0.40, Math.min(0.40, -dz*dir*2.0));
      if (Math.hypot(dx, dz) < 0.02) { state.vx = state.vz = 0; state.demoPhase = 3; state.demoT = 0; }
    } else if (state.demoPhase === 3) {
      state.flipDeg = Math.min(90, state.flipDeg + 115*dt);
      if (state.flipDeg >= 89.5 && state.demoT > 1.0) { if (state.vacuumOn) toggleVacuum(); state.demoPhase = 4; state.demoT = 0; }
    } else if (state.demoPhase === 4) {
      state.vx = -0.24; state.flipDeg = Math.max(0, state.flipDeg - 115*dt);
      if (state.demoT > 1.0) { state.vx = 0; state.demo = false; state.demoStone = null; document.getElementById('btnDemo').textContent = '▶ Auto Pick'; }
    }
    syncUI();
  }

  function step(dt, now) {
    motes.rotation.y = now * 0.00004;

    if (state.phase === 'menu') {
      // Zero-Cheat Perfect Run lives cleanly right inside the Home Screen tab!
      if (state.activeMenuTab === 'perfect' && perfectRun.active && !perfectRun.finished) {
        heightLimitLine.visible = false;
        calloutLayer.style.display = 'none';
        const subSteps = perfectRun.speedMult;
        const subDt = Math.min(0.025, dt);
        for (let s = 0; s < subSteps; s++) {
          if (state.timeLeft <= 0) {
            perfectRun.finished = true;
            perfectRun.active = false;
            if (state.vacuumOn) toggleVacuum();
            const ev = evaluateTeamScore('blue');
            const inTh = Math.abs(state.rx - RAMPART_ZONES.blue.throne.x) < RAMPART_ZONES.blue.throne.hx &&
                         Math.abs(state.rz - RAMPART_ZONES.blue.throne.z) < RAMPART_ZONES.blue.throne.hz;
            const fin = Math.max(0, ev.liveTotal + (inTh ? 10 : 0));
            perfectRun.taskLabel = `Complete! Final Zero-Cheat Score: ${fin} PTS (${ev.towers} Towers, ${ev.wallsBuilt} Walls, ${inTh ? 'Throne +10' : 'No Throne'})`;
            break;
          }
          stepPerfectTick(subDt, now);
        }
        renderPerfectUI();
        controls.update();
        updateRobotLCD(now);
        return;
      }

      // Keep robot kinematics, height limits & exploded view live on the Home / Analyze screen!
      const dropM = computePlaqueDropM(state.plateTMm, state.cupHMm, state.flipDeg);
      const minAnaLift = Math.max(0, (0.004 + dropM - LIFT_BASE_Y) * 1000);
      if (state.liftMm < minAnaLift) { state.liftMm = minAnaLift; syncUI(); renderAnalyzerDatasheet(); }
      if (state.liftMm > LIFT_RAIL_MAX_MM) { state.liftMm = LIFT_RAIL_MAX_MM; syncUI(); renderAnalyzerDatasheet(); }
      heightLimitLine.visible = (state.activeMenuTab === 'analyze');

      myRobot.root.position.set(1.20, 0, 0);
      myRobot.root.rotation.y = Math.PI;
      myRobot.carriageGroup.position.y = LIFT_BASE_Y + state.liftMm / 1000;
      myRobot.plaqueGroup.rotation.x = state.flipDeg * Math.PI / 180;
      if (Math.abs(state.liftMm - prevLift) > 1.5) { prevLift = state.liftMm; myRobot.updateMainHose(); }
      const ex = state.explode;
      myRobot.holderGroup.position.x = ex * 0.018;
      myRobot.forkMesh.position.x = myRobot.plaqueOffX + 0.054 + ex * 0.026;
      myRobot.hornMesh.position.x = myRobot.plaqueOffX + 0.067 + ex * 0.044;
      myRobot.clampTop.position.y =  ex * 0.026; myRobot.clampBot.position.y = -ex * 0.026;
      myRobot.servoAsm.position.x =  ex * 0.055;
      for (const bm of myRobot.boltMeshes) bm.position.y = ex * 0.040;

      if (state.activeMenuTab === 'analyze') {
        if (anaCamGoal) {
          const lerpK = Math.min(1, 7.5 * dt);
          camera.position.lerp(anaCamGoal.pos, lerpK);
          controls.target.lerp(anaCamGoal.tgt, lerpK);
          if (camera.position.distanceTo(anaCamGoal.pos) < 0.008 && controls.target.distanceTo(anaCamGoal.tgt) < 0.008) {
            anaCamGoal = null;
          }
        }
        controls.update();
        updateCalloutPins();
      } else {
        calloutLayer.style.display = 'none';
        const a = now * 0.00022;
        camera.position.set(1.20 + Math.cos(a) * 1.15, 0.55 + Math.sin(a * 0.7) * 0.12, Math.sin(a) * 1.15);
        controls.target.set(0.85, 0.16, 0.0);
        controls.update();
      }
      updateRobotLCD(now);
      return;
    }

    if (state.phase === 'countdown') {
      state.countdown -= dt;
      const n = Math.ceil(state.countdown);
      if (n !== lastCdInt && n > 0) { lastCdInt = n; cdBanner.textContent = String(n); sfx.beep(false); }
      if (state.countdown <= 0) {
        cdBanner.textContent = 'GO!'; sfx.beep(true);
        state.phase = 'playing';
        setTimeout(() => { cdBanner.style.display = 'none'; }, 550);
      }
      controls.update();
      return;
    }

    if (state.phase !== 'playing') { controls.update(); return; }

    const isAuthority = !party.isMultiplayer() || party.isHost;

    if (state.mode !== 'free' && isAuthority) {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      if (state.timeLeft <= 15.0 && !state.pamisLaunched) {
        state.pamisLaunched = true;
        spawnPopup('⚔️ ATTACK PHASE! PAMIs LAUNCHED!', '#fbbf24');
        sfx.boost();
      }
      const sec = Math.ceil(state.timeLeft);
      if (sec <= 10 && sec > 0 && sec < state.lastBeepSec) { state.lastBeepSec = sec; sfx.beep(sec <= 3); }
      if (state.timeLeft <= 0) { finishMatch(); return; }
    }
    phasePill.style.display = (state.pamisLaunched || (state.mode !== 'free' && state.timeLeft <= 15.0)) ? 'block' : 'none';

    if (state.boostTimer > 0) state.boostTimer = Math.max(0, state.boostTimer - dt);
    if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    const speedMult = state.boostTimer > 0 ? 1.75 : 1.0;

    if (state.demo) stepDemo(dt);
    else {
      const k = state.keys, p = state.pad, az = state.keyLayout === 'AZERTY';
      const gp = gamepad.poll();
      const bCtrl = document.getElementById('bCtrl');
      if (bCtrl) {
        bCtrl.textContent = gp.connected ? gp.label.toUpperCase() : 'NO PAD';
        bCtrl.className = gp.connected ? 'badge ok' : 'badge warn';
      }
      if (gp.vacPressed) { toggleVacuum(); gamepad.rumble(0.4, 0.3, 80); }
      if (gp.pausePressed) {
        state.phase = 'paused'; sfx.stopContinuous(); pauseOv.classList.remove('hidden'); return;
      }
      if (gp.camPressed) {
        state.camMode = state.camMode === 'follow' ? 'chase' : (state.camMode === 'chase' ? 'free' : 'follow');
      }
      if (gp.resetPressed) placeRobotAtStart();

      const kbFwd = (k[az?'z':'w'] || k['arrowup']    || p.fwd   ? 1 : 0) - (k['s'] || k['arrowdown']  || p.back  ? 1 : 0);
      const kbStr = (k[az?'q':'a'] || k['arrowleft']  || p.left  ? 1 : 0) - (k['d'] || k['arrowright'] || p.right ? 1 : 0);
      const kbRot = (k[az?'a':'q'] || p.rotL ? 1 : 0) - (k['e'] || p.rotR ? 1 : 0);
      const fwd = Math.max(-1, Math.min(1, kbFwd + (gp.connected ? gp.fwd : 0)));
      const str = Math.max(-1, Math.min(1, kbStr + (gp.connected ? -gp.str : 0)));
      const rot = Math.max(-1, Math.min(1, kbRot + (gp.connected ? -gp.rot : 0)));
      const acc = Math.min(1, 14 * dt);
      state.vx    += (fwd * 0.54 * speedMult - state.vx) * acc;
      state.vz    += (-str * 0.54 * speedMult - state.vz) * acc;
      state.omega += (rot * 2.25 - state.omega) * acc;
      const liftIn = (k['r'] ? 1 : 0) - (k['f'] ? 1 : 0) + (gp.connected ? gp.liftDelta : 0);
      const flipIn = (k['t'] ? 1 : 0) - (k['g'] ? 1 : 0) + (gp.connected ? gp.flipDelta : 0);
      if (Math.abs(liftIn) > 0.05) {
        state.liftMm = Math.max(0, Math.min(LIFT_RAIL_MAX_MM, state.liftMm + liftIn * 155 * dt));
        sfx.stepClick();
      }
      if (Math.abs(flipIn) > 0.05) {
        state.flipDeg = Math.max(0, Math.min(180, state.flipDeg + flipIn * 140 * dt));
        sfx.servoZip();
      }
      syncUI();
    }
    sfx.setDriveSpeed(Math.hypot(state.vx, state.vz) / 0.6);

    const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    state.rx = Math.max(-1.35, Math.min(1.35, state.rx + (state.vx*c + state.vz*s) * dt));
    state.rz = Math.max(-0.85, Math.min(0.85, state.rz + (-state.vx*s + state.vz*c) * dt));
    state.yaw += state.omega * dt;

    const rW = 0.03, L = 0.19;
    state.wheelAng[0] += ((state.vx + state.vz - state.omega*L)/rW) * dt;
    state.wheelAng[1] += ((state.vx - state.vz + state.omega*L)/rW) * dt;
    state.wheelAng[2] += ((state.vx - state.vz - state.omega*L)/rW) * dt;
    state.wheelAng[3] += ((state.vx + state.vz + state.omega*L)/rW) * dt;
    for (let i = 0; i < 4; i++) myRobot.wheelGroups[i].rotation.z = -state.wheelAng[i];

    // Realistic Plaque-Flip, Carried-Object & µDelta Rail Height Limits
    const plaqueWorldX = state.rx + 0.205 * c, plaqueWorldZ = state.rz - 0.205 * s;
    const dropM = computePlaqueDropM(state.plateTMm, state.cupHMm, state.flipDeg);
    let floorStopY = 0.004;
    if (!state.carried) {
      const currentTipY = LIFT_BASE_Y + state.liftMm / 1000 - dropM;
      for (const st of stones) {
        const p = st.body.translation();
        if (Math.hypot(plaqueWorldX - p.x, plaqueWorldZ - p.z) < 0.165 && currentTipY >= p.y + 0.015)
          floorStopY = Math.max(floorStopY, p.y + 0.059);
      }
      for (const gr of grails) {
        const p = gr.body.translation();
        if (Math.hypot(plaqueWorldX - p.x, plaqueWorldZ - p.z) < 0.085 && currentTipY >= p.y + 0.012)
          floorStopY = Math.max(floorStopY, p.y + 0.054);
      }
    }
    const minLiftMm = Math.max(0, (floorStopY + dropM - LIFT_BASE_Y) * 1000);
    if (state.liftMm < minLiftMm) { state.liftMm = minLiftMm; syncUI(); }
    if (state.liftMm > LIFT_RAIL_MAX_MM) { state.liftMm = LIFT_RAIL_MAX_MM; syncUI(); }

    heightLimitLine.visible = false;
    myRobot.root.position.set(state.rx, 0, state.rz);
    myRobot.root.rotation.y = state.yaw;
    myRobot.carriageGroup.position.y = LIFT_BASE_Y + state.liftMm / 1000;
    myRobot.plaqueGroup.rotation.x = state.flipDeg * Math.PI / 180;
    if (Math.abs(state.liftMm - prevLift) > 1.5) { prevLift = state.liftMm; myRobot.updateMainHose(); }

    const ex = state.explode;
    myRobot.holderGroup.position.x = ex * 0.018;
    myRobot.forkMesh.position.x = myRobot.plaqueOffX + 0.054 + ex * 0.026;
    myRobot.hornMesh.position.x = myRobot.plaqueOffX + 0.067 + ex * 0.044;
    myRobot.clampTop.position.y =  ex * 0.026; myRobot.clampBot.position.y = -ex * 0.026;
    myRobot.servoAsm.position.x =  ex * 0.055;
    for (const bm of myRobot.boltMeshes) bm.position.y = ex * 0.040;

    _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), state.yaw);
    chassisBody.setNextKinematicTranslation({ x: state.rx, y: 0, z: state.rz });
    chassisBody.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });

    const pWorld = getPlaqueWorldTransform();
    const plCenter = pWorld.pos.clone().addScaledVector(pWorld.normal, (state.cupHMm * 0.35)/1000);
    plaqueBody.setNextKinematicTranslation({ x: plCenter.x, y: plCenter.y, z: plCenter.z });
    plaqueBody.setNextKinematicRotation({ x: pWorld.quat.x, y: pWorld.quat.y, z: pWorld.quat.z, w: pWorld.quat.w });

    // Arcade Mode
    if (state.mode === 'arcade') {
      for (const coin of arcadeCoins) {
        if (!coin.active) { coin.respawn -= dt; if (coin.respawn <= 0) { coin.active = true; coin.mesh.visible = true; } continue; }
        coin.mesh.rotation.z = now * 0.004; coin.mesh.position.y = 0.075 + Math.sin(now*0.005 + coin.x*4)*0.014;
        if (Math.hypot(state.rx - coin.x, state.rz - coin.z) < 0.17 || Math.hypot(pWorld.pos.x - coin.x, pWorld.pos.z - coin.z) < 0.14) {
          coin.active = false; coin.mesh.visible = false; coin.respawn = 12.0;
          state.arcadeScore += 10; spawnPopup('+10 COIN!', '#ffd700'); sfx.coin();
        }
      }
      for (const bomb of arcadeBombs) {
        if (!bomb.active) { bomb.respawn -= dt; if (bomb.respawn <= 0) { bomb.active = true; bomb.group.visible = true; } continue; }
        bomb.spark.scale.setScalar(0.8 + 0.5 * Math.sin(now * 0.025));
        if (Math.hypot(state.rx - bomb.x, state.rz - bomb.z) < 0.18) {
          bomb.active = false; bomb.group.visible = false; bomb.respawn = 14.0;
          state.arcadeScore -= 15; state.shakeTimer = 0.45;
          spawnPopup('💥 BOMB -15!', '#ef4444'); sfx.explosion();
          for (const st of stones) {
            if (state.carried && state.carried.item === st) continue;
            const sp = st.body.translation(), dx = sp.x - bomb.x, dz = sp.z - bomb.z, d = Math.hypot(dx, dz);
            if (d < 0.75 && d > 0.01) {
              const str = (1.0 - d/0.75) * 0.30;
              st.body.applyImpulse({ x: (dx/d)*str, y: str*0.8, z: (dz/d)*str }, true);
            }
          }
        }
      }
      for (const ob of arcadeObstacles) {
        const zPos = Math.sin(now * 0.0014 + ob.phase) * 0.56;
        ob.mesh.position.set(ob.baseX, 0.06, zPos);
        ob.body.setNextKinematicTranslation({ x: ob.baseX, y: 0.06, z: zPos });
        if (Math.abs(state.rx - ob.baseX) < 0.16 && Math.abs(state.rz - zPos) < 0.24) {
          state.rx += (state.rx >= ob.baseX ? 0.02 : -0.02); sfx.thud(0.8);
        }
      }
      for (const bp of arcadeBoosts) {
        bp.mesh.rotation.z = now * 0.003;
        if (Math.hypot(state.rx - bp.x, state.rz - bp.z) < 0.16 && state.boostTimer <= 0.2) {
          state.boostTimer = 3.2; spawnPopup('⚡ TURBO BOOST!', '#38bdf8'); sfx.boost();
        }
      }
    }

    // Step Autonomous CPU Opponent!
    if (cpuBot) {
      cpuBot.step(dt, stones, state.carried ? state.carried.item : null, arcadeCoins, state.mode, state.timeLeft, grails, { x: state.rx, z: state.rz });
    }

    // Vacuum Pickup for Stones & Grails
    const tel = updateTelemetry();
    const objWeightN = (state.massG / 1000) * 9.81;
    state.sealCandidate = null;
    let reticleY = 0.003;

    if (state.carried) {
      if (!state.vacuumOn || tel.fVacN < objWeightN * 1.05) releaseCarried();
      else {
        const halfH = state.carried.kind === 'grail' ? 0.050 : 0.055;
        const stQuat = pWorld.quat.clone().multiply(state.carried.relQuat);
        const minCenterY = state.carried.kind === 'grail' ? 0.052 : orientedBoxHalfHeight(stQuat, 0.16, 0.055, 0.055) + 0.002;
        const targetPos = pWorld.tipPos.clone().addScaledVector(pWorld.normal, halfH);
        targetPos.y = Math.max(minCenterY, targetPos.y);
        state.carried.item.body.setNextKinematicTranslation({ x: targetPos.x, y: targetPos.y, z: targetPos.z });
        state.carried.item.body.setNextKinematicRotation({ x: stQuat.x, y: stQuat.y, z: stQuat.z, w: stQuat.w });
      }
    } else {
      let bestDist = 0.046;
      stones.forEach((st, idx) => {
        if (cpuBot && cpuBot.carried && cpuBot.carried.stone === st) return;
        const p = st.body.translation();
        const horiz = Math.hypot(pWorld.tipPos.x - p.x, pWorld.tipPos.z - p.z);
        if (horiz < 0.14 && p.y + 0.055 < pWorld.tipPos.y + 0.04) reticleY = Math.max(reticleY, p.y + 0.057);
        const topDist = Math.abs(pWorld.tipPos.y - (p.y + 0.055));
        if (horiz < 0.14 && topDist < bestDist && pWorld.normal.y < -0.65) {
          bestDist = topDist; state.sealCandidate = { kind: 'stone', idx, item: st };
        }
      });
      grails.forEach((gr, idx) => {
        const p = gr.body.translation();
        const horiz = Math.hypot(pWorld.tipPos.x - p.x, pWorld.tipPos.z - p.z);
        if (horiz < 0.08 && p.y + 0.050 < pWorld.tipPos.y + 0.04) reticleY = Math.max(reticleY, p.y + 0.052);
        const topDist = Math.abs(pWorld.tipPos.y - (p.y + 0.050));
        if (horiz < 0.08 && topDist < bestDist && pWorld.normal.y < -0.65) {
          bestDist = topDist; state.sealCandidate = { kind: 'grail', idx, item: gr };
        }
      });
      if (state.vacuumOn && state.sealCandidate && tel.fVacN >= objWeightN * 1.05) {
        const { kind, idx, item } = state.sealCandidate;
        const r = item.body.rotation();
        const relQuat = pWorld.quat.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
        item.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
        state.carried = { kind, idx, item, relQuat };
        sfx.sealPop();
      }
    }
    reticle.position.set(pWorld.tipPos.x, reticleY, pWorld.tipPos.z);
    reticle.material.color.setHex(state.carried || state.sealCandidate ? 0x10b981 : 0x38bdf8);

    // Host applies remote guest collider & carried object
    if (party.isHost) {
      for (const rem of remoteRobots.values()) {
        const t = rem.target;
        if (rem.chassisBody) {
          _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw || 0);
          rem.chassisBody.setNextKinematicTranslation({ x: t.rx, y: 0, z: t.rz });
          rem.chassisBody.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
        }
        if (t.carry && t.carry.kind === 'stone' && stones[t.carry.idx]) {
          const st = stones[t.carry.idx];
          st.body.setTranslation({ x: t.carry.x, y: t.carry.y, z: t.carry.z }, true);
          st.body.setRotation({ x: t.carry.qx, y: t.carry.qy, z: t.carry.qz, w: t.carry.qw }, true);
          st.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        } else if (t.carry && t.carry.kind === 'grail' && grails[t.carry.idx]) {
          const gr = grails[t.carry.idx];
          gr.body.setTranslation({ x: t.carry.x, y: t.carry.y, z: t.carry.z }, true);
          gr.body.setRotation({ x: t.carry.qx, y: t.carry.qy, z: t.carry.qz, w: t.carry.qw }, true);
          gr.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }
      }
    }

    if (isAuthority) stepPamis(dt);

    world.timestep = dt;
    world.step();

    // Anti-Floor-Phase (only if genuinely dipping > 4mm below floor!) & Micro-Drift Sleep Clamp
    for (const st of stones) {
      const held = (state.carried && state.carried.item === st) || (cpuBot && cpuBot.carried && cpuBot.carried.stone === st);
      if (!held && !st.body.isSleeping()) {
        const t = st.body.translation(), r = st.body.rotation(), lv = st.body.linvel();
        const minCenterY = orientedBoxHalfHeight(r, 0.16, 0.055, 0.055);
        if (t.y < minCenterY - 0.004) {
          st.body.setTranslation({ x: t.x, y: minCenterY, z: t.z }, false);
          if (lv.y < 0) st.body.setLinvel({ x: lv.x*0.8, y: 0, z: lv.z*0.8 }, false);
        }
        const spd = Math.hypot(lv.x, lv.y, lv.z);
        const av = st.body.angvel(), aspd = Math.hypot(av.x, av.y, av.z);
        if (spd > 1.5) { const sc = 1.5/spd; st.body.setLinvel({ x: lv.x*sc, y: lv.y*sc, z: lv.z*sc }, false); }
        else if (spd < 0.015 && aspd < 0.04 && Math.abs(lv.y) < 0.01) {
          st.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
          st.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
        }
        if (aspd > 3.0) { const asc = 3.0/aspd; st.body.setAngvel({ x: av.x*asc, y: av.y*asc, z: av.z*asc }, false); }
      }
      const t = st.body.translation(), r = st.body.rotation();
      st.mesh.position.set(t.x, t.y, t.z); st.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const gr of grails) {
      const heldGrail = (state.carried && state.carried.item === gr) || (cpuBot && cpuBot.carried && cpuBot.carried.item === gr);
      if (!heldGrail && !gr.body.isSleeping()) {
        const t = gr.body.translation(), lv = gr.body.linvel();
        if (t.y < 0.046) { gr.body.setTranslation({ x: t.x, y: 0.050, z: t.z }, false); if (lv.y < 0) gr.body.setLinvel({ x: lv.x*0.8, y: 0, z: lv.z*0.8 }, false); }
      }
      const t = gr.body.translation(), r = gr.body.rotation();
      gr.mesh.position.set(t.x, t.y, t.z); gr.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const b of balls) {
      const t = b.body.translation(), r = b.body.rotation();
      b.mesh.position.set(t.x, t.y, t.z); b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    // Multiplayer Sync
    if (now - lastPoseSend > 40 && party.isMultiplayer()) {
      lastPoseSend = now;
      let carry = null;
      if (state.carried) {
        const ct = state.carried.item.body.translation(), cr = state.carried.item.body.rotation();
        carry = { kind: state.carried.kind, idx: state.carried.idx, x: +ct.x.toFixed(3), y: +ct.y.toFixed(3), z: +ct.z.toFixed(3), qx: +cr.x.toFixed(3), qy: +cr.y.toFixed(3), qz: +cr.z.toFixed(3), qw: +cr.w.toFixed(3) };
      }
      party.sendPose({ team: state.team, skin: state.skin, rx: +state.rx.toFixed(3), rz: +state.rz.toFixed(3), yaw: +state.yaw.toFixed(3), liftMm: Math.round(state.liftMm), flipDeg: Math.round(state.flipDeg), vacuumOn: state.vacuumOn, carry });
    }
    if (party.isHost && party.isMultiplayer() && now - lastWorldSend > 60) {
      lastWorldSend = now;
      const bEv = evaluateTeamScore('blue'), yEv = evaluateTeamScore('yellow');
      state.blueScore = Math.max(0, bEv.liveTotal);
      state.yellowScore = Math.max(0, yEv.liveTotal);
      party.sendWorldSnapshot({
        t: +state.timeLeft.toFixed(2), bs: state.blueScore, ys: state.yellowScore, pl: state.pamisLaunched ? 1 : 0,
        bEv, yEv,
        st: stones.map(s => { const p = s.body.translation(), r = s.body.rotation(); return [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3), +r.x.toFixed(3), +r.y.toFixed(3), +r.z.toFixed(3), +r.w.toFixed(3)]; }),
        gr: grails.map(g => { const p = g.body.translation(), r = g.body.rotation(); return [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3), +r.x.toFixed(3), +r.y.toFixed(3), +r.z.toFixed(3), +r.w.toFixed(3)]; }),
        pm: pamis.map(pm => [+pm.x.toFixed(3), +pm.z.toFixed(3), +pm.yaw.toFixed(3)])
      });
    }

    for (const rem of remoteRobots.values()) {
      const t = rem.target;
      rem.vis.root.position.x += (t.rx - rem.vis.root.position.x) * Math.min(1, 14*dt);
      rem.vis.root.position.z += (t.rz - rem.vis.root.position.z) * Math.min(1, 14*dt);
      rem.vis.root.rotation.y = t.yaw;
      rem.vis.carriageGroup.position.y = 0.072 + (t.liftMm || 140)/1000;
      rem.vis.plaqueGroup.rotation.x = (t.flipDeg || 0) * Math.PI / 180;
      rem.vis.setVacuumVisual(!!t.vacuumOn);
    }

    if (state.camMode === 'follow') {
      const target = new THREE.Vector3(state.rx + 0.08*c, 0.12, state.rz - 0.08*s);
      const delta = target.clone().sub(controls.target).multiplyScalar(Math.min(1, 5.5*dt));
      controls.target.add(delta); camera.position.add(delta);
    } else if (state.camMode === 'chase') {
      controls.target.lerp(new THREE.Vector3(state.rx + 0.14*c, 0.14, state.rz - 0.14*s), Math.min(1, 6*dt));
      camera.position.lerp(new THREE.Vector3(state.rx - 0.62*c, 0.44, state.rz + 0.62*s), Math.min(1, 5*dt));
    }
    if (camera.position.y < 0.12) camera.position.y = 0.12;
    if (state.shakeTimer > 0) { camera.position.x += (Math.random()-0.5)*0.03; camera.position.y += (Math.random()-0.5)*0.03; }
    controls.update();
    updateRobotLCD(now);
  }

  function stepPerfectTick(dt, now) {
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (state.timeLeft <= 15.0 && !state.pamisLaunched) state.pamisLaunched = true;
    const cmd = perfectRun.step(dt, state, stones, grails);

    // Apply EXACT same player drive speed, accel, lift speed, flip speed & vacuum seal logic!
    const acc = Math.min(1, 14 * dt);
    state.vx    += (cmd.fwd * 0.54 - state.vx) * acc;
    state.vz    += (-cmd.str * 0.54 - state.vz) * acc;
    state.omega += (cmd.rot * 2.25 - state.omega) * acc;
    if (cmd.liftDir > 0) state.liftMm = Math.min(LIFT_RAIL_MAX_MM, state.liftMm + 155 * dt);
    if (cmd.liftDir < 0) state.liftMm = Math.max(0, state.liftMm - 155 * dt);
    if (cmd.flipDir > 0) state.flipDeg = Math.min(180, state.flipDeg + 140 * dt);
    if (cmd.flipDir < 0) state.flipDeg = Math.max(0, state.flipDeg - 140 * dt);
    if (cmd.wantVac !== state.vacuumOn) toggleVacuum();

    const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    state.rx = Math.max(-0.14, Math.min(1.42, state.rx + (state.vx * c + state.vz * s) * dt));
    state.rz = Math.max(-0.85, Math.min(0.85, state.rz + (-state.vx * s + state.vz * c) * dt));
    state.yaw += state.omega * dt;

    const rW = 0.03, L = 0.19;
    state.wheelAng[0] += ((state.vx + state.vz - state.omega * L) / rW) * dt;
    state.wheelAng[1] += ((state.vx - state.vz + state.omega * L) / rW) * dt;
    state.wheelAng[2] += ((state.vx - state.vz - state.omega * L) / rW) * dt;
    state.wheelAng[3] += ((state.vx + state.vz + state.omega * L) / rW) * dt;
    for (let i = 0; i < 4; i++) myRobot.wheelGroups[i].rotation.z = -state.wheelAng[i];

    // Exact same plaque-flip & stone-top floor stop!
    const plaqueWorldX = state.rx + 0.205 * c, plaqueWorldZ = state.rz - 0.205 * s;
    const dropM = computePlaqueDropM(state.plateTMm, state.cupHMm, state.flipDeg);
    let floorStopY = 0.004;
    if (!state.carried) {
      const currentTipY = LIFT_BASE_Y + state.liftMm / 1000 - dropM;
      for (const st of stones) {
        const p = st.body.translation();
        if (Math.hypot(plaqueWorldX - p.x, plaqueWorldZ - p.z) < 0.165 && currentTipY >= p.y + 0.015)
          floorStopY = Math.max(floorStopY, p.y + 0.059);
      }
    }
    const minLiftMm = Math.max(0, (floorStopY + dropM - LIFT_BASE_Y) * 1000);
    if (state.liftMm < minLiftMm) state.liftMm = minLiftMm;
    if (state.liftMm > LIFT_RAIL_MAX_MM) state.liftMm = LIFT_RAIL_MAX_MM;

    myRobot.root.position.set(state.rx, 0, state.rz);
    myRobot.root.rotation.y = state.yaw;
    myRobot.carriageGroup.position.y = LIFT_BASE_Y + state.liftMm / 1000;
    myRobot.plaqueGroup.rotation.x = state.flipDeg * Math.PI / 180;
    if (Math.abs(state.liftMm - prevLift) > 1.5) { prevLift = state.liftMm; myRobot.updateMainHose(); }

    _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), state.yaw);
    chassisBody.setNextKinematicTranslation({ x: state.rx, y: 0, z: state.rz });
    chassisBody.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });

    const pWorld = getPlaqueWorldTransform();
    const plCenter = pWorld.pos.clone().addScaledVector(pWorld.normal, (state.cupHMm * 0.35) / 1000);
    plaqueBody.setNextKinematicTranslation({ x: plCenter.x, y: plCenter.y, z: plCenter.z });
    plaqueBody.setNextKinematicRotation({ x: pWorld.quat.x, y: pWorld.quat.y, z: pWorld.quat.z, w: pWorld.quat.w });

    // Real 4-cup VASB30 vacuum seal logic for BOTH stones & Golden Grails (ZERO snap-grab!)
    const tel = updateTelemetry();
    const objWeightN = (state.massG / 1000) * 9.81;
    state.sealCandidate = null;
    if (state.carried) {
      if (!state.vacuumOn || tel.fVacN < objWeightN * 1.05) releaseCarried();
      else {
        const halfH = state.carried.kind === 'grail' ? 0.050 : 0.055;
        const stQuat = pWorld.quat.clone().multiply(state.carried.relQuat);
        const minCenterY = state.carried.kind === 'grail' ? 0.052 : orientedBoxHalfHeight(stQuat, 0.16, 0.055, 0.055) + 0.002;
        const targetPos = pWorld.tipPos.clone().addScaledVector(pWorld.normal, halfH);
        targetPos.y = Math.max(minCenterY, targetPos.y);
        state.carried.item.body.setNextKinematicTranslation({ x: targetPos.x, y: targetPos.y, z: targetPos.z });
        state.carried.item.body.setNextKinematicRotation({ x: stQuat.x, y: stQuat.y, z: stQuat.z, w: stQuat.w });
      }
    } else {
      let bestDist = 0.056;
      stones.forEach((st, idx) => {
        const p = st.body.translation();
        const horiz = Math.hypot(pWorld.tipPos.x - p.x, pWorld.tipPos.z - p.z);
        const topDist = Math.abs(pWorld.tipPos.y - (p.y + 0.055));
        if (horiz < 0.15 && topDist < bestDist && pWorld.normal.y < -0.65) {
          bestDist = topDist; state.sealCandidate = { kind: 'stone', idx, item: st };
        }
      });
      grails.forEach((gr, idx) => {
        const p = gr.body.translation();
        const horiz = Math.hypot(pWorld.tipPos.x - p.x, pWorld.tipPos.z - p.z);
        const topDist = Math.abs(pWorld.tipPos.y - (p.y + 0.050));
        if (horiz < 0.10 && topDist < bestDist && pWorld.normal.y < -0.65) {
          bestDist = topDist; state.sealCandidate = { kind: 'grail', idx, item: gr };
        }
      });
      if (state.vacuumOn && state.sealCandidate && tel.fVacN >= objWeightN * 1.05) {
        const { kind, idx, item } = state.sealCandidate;
        const r = item.body.rotation();
        const relQuat = pWorld.quat.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
        item.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
        state.carried = { kind, idx, item, relQuat };
      }
    }

    stepPamis(dt);
    world.timestep = dt;
    world.step();

    for (const st of stones) {
      const held = (state.carried && state.carried.item === st);
      if (!held && !st.body.isSleeping()) {
        const t = st.body.translation(), r = st.body.rotation(), lv = st.body.linvel();
        const minCenterY = orientedBoxHalfHeight(r, 0.16, 0.055, 0.055);
        if (t.y < minCenterY - 0.004) {
          st.body.setTranslation({ x: t.x, y: minCenterY, z: t.z }, false);
          if (lv.y < 0) st.body.setLinvel({ x: lv.x * 0.8, y: 0, z: lv.z * 0.8 }, false);
        }
      }
      const t = st.body.translation(), r = st.body.rotation();
      st.mesh.position.set(t.x, t.y, t.z); st.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const gr of grails) {
      const t = gr.body.translation(), r = gr.body.rotation();
      gr.mesh.position.set(t.x, t.y, t.z); gr.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const b of balls) {
      const t = b.body.translation(), r = b.body.rotation();
      b.mesh.position.set(t.x, t.y, t.z); b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    syncUI();
  }

  // ============================================================
  // UI Wiring
  // ============================================================
  document.getElementById('hudHi').textContent = state.hiScore;
  document.getElementById('menuHi').textContent = state.hiScore;

  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      state.activeMenuTab = btn.dataset.tab;
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      if (state.activeMenuTab === 'analyze') {
        renderAnalyzerDatasheet();
        focusAnalyzeCamera('overview');
      } else if (state.activeMenuTab === 'perfect') {
        calloutLayer.style.display = 'none';
        anaCamGoal = null;
        renderPerfectUI();
      } else {
        calloutLayer.style.display = 'none';
        anaCamGoal = null;
      }
    };
  });

  document.getElementById('btnStartPerfect').onclick = startPerfectRun;
  document.getElementById('btnStopPerfect').onclick  = stopPerfectRun;
  document.querySelectorAll('[data-prspd]').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('[data-prspd]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      perfectRun.speedMult = +btn.dataset.prspd;
    };
  });

  document.querySelectorAll('.part-btn').forEach(btn => {
    btn.onclick = () => selectAnalyzePart(btn.dataset.part, true);
  });
  document.getElementById('anaServo').onchange = e => {
    state.servoKey = e.target.value;
    document.getElementById('selServo').value = state.servoKey;
    myRobot.rebuildPlaque(state);
    renderAnalyzerDatasheet();
  };
  document.getElementById('asLift').oninput = e => {
    state.liftMm = +e.target.value;
    syncUI();
    renderAnalyzerDatasheet();
  };
  document.getElementById('asFlip').oninput = e => {
    state.flipDeg = +e.target.value;
    syncUI();
  };
  document.getElementById('asExplode').oninput = e => {
    state.explode = +e.target.value / 100;
    document.getElementById('sExplode').value = e.target.value;
    syncUI();
  };
  document.getElementById('anaVacBtn').onclick = toggleVacuum;
  document.getElementById('anaResetCam').onclick = () => focusAnalyzeCamera('overview');

  document.querySelectorAll('.skin-card').forEach(card => {
    card.onclick = () => {
      document.querySelectorAll('.skin-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      state.skin = card.dataset.skin;
      myRobot.applySkin(state.skin, state.team);
      sfx.coin();
    };
  });

  // Public Lobbies buttons
  document.querySelectorAll('[data-pub]').forEach(btn => {
    btn.onclick = () => {
      const slot = btn.dataset.pub;
      party.joinOrHostPublic(slot, 'Player');
      document.getElementById('inpPartyCode').value = slot;
    };
  });

  function setCpuBtn(d) {
    state.cpuDiff = d;
    document.getElementById('cpuOff').className  = 'seg-btn' + (d==='off'    ? ' active' : '');
    document.getElementById('cpuEasy').className = 'seg-btn' + (d==='easy'   ? ' active' : '');
    document.getElementById('cpuMed').className  = 'seg-btn' + (d==='medium' ? ' active' : '');
    document.getElementById('cpuPro').className  = 'seg-btn' + (d==='pro'    ? ' active pro' : '');
  }
  document.getElementById('cpuOff').onclick  = () => setCpuBtn('off');
  document.getElementById('cpuEasy').onclick = () => setCpuBtn('easy');
  document.getElementById('cpuMed').onclick  = () => setCpuBtn('medium');
  document.getElementById('cpuPro').onclick  = () => setCpuBtn('pro');

  function setModeBtn(m) {
    state.mode = m;
    document.getElementById('modeMatch').className  = 'seg-btn' + (m==='match'  ? ' active' : '');
    document.getElementById('modeArcade').className = 'seg-btn' + (m==='arcade' ? ' active arcade' : '');
    document.getElementById('modeFree').className   = 'seg-btn' + (m==='free'   ? ' active' : '');
  }
  document.getElementById('modeMatch').onclick  = () => setModeBtn('match');
  document.getElementById('modeArcade').onclick = () => setModeBtn('arcade');
  document.getElementById('modeFree').onclick   = () => setModeBtn('free');

  document.getElementById('pickBlue').onclick = () => {
    state.team = 'blue';
    document.getElementById('pickBlue').className = 'seg-btn active';
    document.getElementById('pickYellow').className = 'seg-btn';
    myRobot.applySkin(state.skin, state.team);
  };
  document.getElementById('pickYellow').onclick = () => {
    state.team = 'yellow';
    document.getElementById('pickYellow').className = 'seg-btn active yellow';
    document.getElementById('pickBlue').className = 'seg-btn';
    myRobot.applySkin(state.skin, state.team);
  };

  document.getElementById('btnCreateParty').onclick = () => {
    const code = party.createParty('Host');
    document.getElementById('inpPartyCode').value = code;
  };
  document.getElementById('btnJoinParty').onclick = () => {
    const code = document.getElementById('inpPartyCode').value;
    if (code) party.joinParty(code, 'Player2');
  };
  document.getElementById('btnCopyInvite').onclick = () => {
    navigator.clipboard?.writeText(party.getInviteUrl());
    document.getElementById('btnCopyInvite').textContent = 'Copied';
    setTimeout(() => document.getElementById('btnCopyInvite').textContent = 'Copy Link', 1500);
  };

  for (const id of ['btnPlayMatch','btnPlayFromGarage','btnPlayFromParty','btnPlayAgain','btnRestartPause'])
    document.getElementById(id).onclick = () => startMatch(true);

  const drawer = document.getElementById('drawer');
  document.getElementById('btnTuning').onclick = () => drawer.classList.toggle('open');
  document.getElementById('btnCloseDrawer').onclick = () => drawer.classList.remove('open');

  document.getElementById('btnResume').onclick = () => { state.phase = 'playing'; pauseOv.classList.add('hidden'); sfx.setVacuum(state.vacuumOn); };
  document.getElementById('btnBackMenu').onclick = document.getElementById('btnEndMenu').onclick = () => {
    state.phase = 'menu'; sfx.stopContinuous(); setHudVisible(false); drawer.classList.remove('open');
    pauseOv.classList.add('hidden'); endOv.classList.add('hidden'); menuOv.classList.remove('hidden'); phasePill.style.display = 'none';
  };
  document.getElementById('btnPause').onclick = () => {
    if (state.phase === 'playing') { state.phase = 'paused'; sfx.stopContinuous(); pauseOv.classList.remove('hidden'); }
    else if (state.phase === 'paused') { state.phase = 'playing'; pauseOv.classList.add('hidden'); sfx.setVacuum(state.vacuumOn); }
  };
  document.getElementById('btnSfx').onclick = () => {
    sfx.enabled = !sfx.enabled;
    document.getElementById('btnSfx').textContent = sfx.enabled ? 'SFX ON' : 'SFX OFF';
    if (!sfx.enabled) sfx.stopContinuous(); else if (state.vacuumOn) sfx.setVacuum(true);
  };

  function syncUI() {
    document.getElementById('sLift').value = Math.round(state.liftMm);
    document.getElementById('vLift').textContent = `${Math.round(state.liftMm)} mm`;
    document.getElementById('sFlip').value = Math.round(state.flipDeg);
    document.getElementById('vFlip').textContent = `${Math.round(state.flipDeg)}°`;
    document.getElementById('vExplode').textContent = `${Math.round(state.explode*100)}%`;

    const asL = document.getElementById('asLift');
    if (asL) {
      asL.value = Math.round(state.liftMm);
      document.getElementById('avLift').textContent = `${Math.round(state.liftMm)} mm`;
      document.getElementById('asFlip').value = Math.round(state.flipDeg);
      document.getElementById('avFlip').textContent = `${Math.round(state.flipDeg)}°`;
      document.getElementById('asExplode').value = Math.round(state.explode*100);
      document.getElementById('avExplode').textContent = `${Math.round(state.explode*100)}%`;
    }
  }

  function toggleVacuum() {
    state.vacuumOn = !state.vacuumOn;
    const b = document.getElementById('btnVac');
    b.textContent = state.vacuumOn ? 'Vacuum: ON' : 'Vacuum: OFF';
    b.className = state.vacuumOn ? 'btn vac-on' : 'btn secondary';
    const ab = document.getElementById('anaVacBtn');
    if (ab) {
      ab.textContent = state.vacuumOn ? 'Test Vacuum: ON' : 'Test Vacuum: OFF';
      ab.className = state.vacuumOn ? 'btn vac-on' : 'btn';
    }
    myRobot.setVacuumVisual(state.vacuumOn);
    sfx.setVacuum(state.vacuumOn);
    if (!state.vacuumOn) releaseCarried();
  }
  document.getElementById('btnVac').onclick = toggleVacuum;
  document.getElementById('btnPamiLaunch').onclick = () => {
    state.pamisLaunched = true; spawnPopup('⚔️ 4 PAMIs LAUNCHED!', '#fbbf24'); sfx.boost();
  };
  document.getElementById('btnDemo').onclick = () => {
    state.demo = !state.demo; state.demoPhase = 0; state.demoT = 0; state.demoStone = null;
    if (!state.demo) state.vx = state.vz = state.omega = 0;
    document.getElementById('btnDemo').textContent = state.demo ? 'Stop Auto' : 'Auto Pick';
  };
  document.getElementById('btnSnap').onclick = () => {
    state.demo = false;
    const dir = state.team === 'blue' ? 1 : -1;
    const st = stones.find(s => Math.abs(s.body.translation().x) < 0.05 && s.body.translation().z < -0.4 && s.body.translation().y > 0.22) || stones[0];
    const p = st.body.translation();
    state.rx = p.x + 0.205*dir; state.rz = p.z; state.yaw = state.team === 'blue' ? Math.PI : 0; state.flipDeg = 0;
    state.liftMm = Math.min(LIFT_RAIL_MAX_MM, Math.max(0, (p.y + 0.055 + (state.cupHMm + state.plateTMm/2)/1000 - LIFT_BASE_Y)*1000));
    syncUI();
  };

  document.getElementById('sLift').oninput = e => { state.demo = false; state.liftMm = +e.target.value; syncUI(); };
  document.getElementById('sFlip').oninput = e => { state.demo = false; state.flipDeg = +e.target.value; syncUI(); };
  document.getElementById('sExplode').oninput = e => { state.explode = +e.target.value / 100; syncUI(); };

  function onSpecChange() {
    state.servoKey = document.getElementById('selServo').value;
    const anaSel = document.getElementById('anaServo');
    if (anaSel) anaSel.value = state.servoKey;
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
    myRobot.rebuildPlaque(state);
    renderAnalyzerDatasheet();
  }
  for (const id of ['selServo','sCupD','sCupH','sVacP','sPlateT','sMass']) document.getElementById(id).oninput = onSpecChange;

  document.getElementById('chLayout').onclick = () => {
    state.keyLayout = state.keyLayout === 'AZERTY' ? 'QWERTY' : 'AZERTY';
    const az = state.keyLayout === 'AZERTY';
    document.getElementById('chLayout').textContent = state.keyLayout;
    document.getElementById('padRotL').textContent = az ? '⟲ A' : '⟲ Q';
    document.getElementById('padFwd').textContent  = az ? '▲ Z' : '▲ W';
    document.getElementById('padLeft').textContent = az ? '◀ Q' : '◀ A';
    document.getElementById('hudKeys').innerHTML = az
      ? `<kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> Drive &nbsp;|&nbsp; <kbd>A</kbd><kbd>E</kbd> Rotate &nbsp;|&nbsp; <kbd>R</kbd><kbd>F</kbd> Lift &nbsp;|&nbsp; <kbd>T</kbd><kbd>G</kbd> Flip &nbsp;|&nbsp; <kbd>Space</kbd> Vacuum &nbsp;|&nbsp; <kbd>Esc</kbd> Pause`
      : `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive &nbsp;|&nbsp; <kbd>Q</kbd><kbd>E</kbd> Rotate &nbsp;|&nbsp; <kbd>R</kbd><kbd>F</kbd> Lift &nbsp;|&nbsp; <kbd>T</kbd><kbd>G</kbd> Flip &nbsp;|&nbsp; <kbd>Space</kbd> Vacuum &nbsp;|&nbsp; <kbd>Esc</kbd> Pause`;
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
      if (m === 'follow' || m === 'chase') state.camMode = m;
      else if (m === 'plaque') { state.camMode = 'free'; controls.target.copy(pW.pos); camera.position.copy(pW.pos).add(new THREE.Vector3(0.20, 0.14, 0.22)); }
      else if (m === 'top')    { state.camMode = 'free'; controls.target.set(0, 0, 0); camera.position.set(0, 3.35, 0.4); }
    };
  });

  window.addEventListener('keydown', e => {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    if (e.code === 'Escape') {
      if (state.phase === 'playing') { state.phase = 'paused'; sfx.stopContinuous(); pauseOv.classList.remove('hidden'); }
      else if (state.phase === 'paused') { state.phase = 'playing'; pauseOv.classList.add('hidden'); sfx.setVacuum(state.vacuumOn); }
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
  renderAnalyzerDatasheet();
  requestAnimationFrame(animate);
}

init();
