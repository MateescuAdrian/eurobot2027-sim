import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';

// ============================================================
// Eurobot Junior 2027 ("The Legend of Camelot") — Three.js + Rapier3D
// Units: METERS (1.0 = 1000 mm), Y-UP (Three.js & Rapier3D standard)
// Table: X in [-1.5, +1.5], Z in [-1.0, +1.0], Y = 0 is playmat surface
// Right side (X > 0) = Blue Throne Room, Left side (X < 0) = Yellow Throne Room
// ============================================================

const SERVOS = {
  mg996r:   { name:'MG996R',   stall:9.4,  work:5.5,  mass:55,  w:0.0407, d:0.0197, h:0.0429, off:0.01025 },
  ds3218:   { name:'DS3218',   stall:20.5, work:12.0, mass:60,  w:0.0400, d:0.0200, h:0.0405, off:0.0100  },
  mg92b:    { name:'MG92B',    stall:3.5,  work:2.0,  mass:13.8,w:0.0228, d:0.0120, h:0.0310, off:0.0057  },
  ad002:    { name:'AD002',    stall:2.0,  work:0.9,  mass:13.0,w:0.0228, d:0.0122, h:0.0285, off:0.0057  },
  generic6: { name:'6kg Servo',stall:6.0,  work:3.0,  mass:42.0,w:0.0380, d:0.0185, h:0.0380, off:0.0095  }
};

// Exact 10 Quarry positions from official Eurobot 2027 playmat_2027.jpg & Figure 2
const QUARRIES = [
  // Top edge (Z = -0.925 m) — 4 stacks of 3 horizontal stones
  { x: -0.75, z: -0.925, yaw: 0 },
  { x: -0.25, z: -0.925, yaw: 0 },
  { x:  0.25, z: -0.925, yaw: 0 },
  { x:  0.75, z: -0.925, yaw: 0 },
  // Bottom edge (Z = +0.925 m) — 4 stacks of 3 horizontal stones
  { x: -0.75, z:  0.925, yaw: 0 },
  { x: -0.25, z:  0.925, yaw: 0 },
  { x:  0.25, z:  0.925, yaw: 0 },
  { x:  0.75, z:  0.925, yaw: 0 },
  // Center (X = 0, Z = ±0.50 m) — 2 vertical-aligned stacks of 3 stones
  { x:  0.00, z: -0.50,  yaw: Math.PI / 2 },
  { x:  0.00, z:  0.50,  yaw: Math.PI / 2 }
];

const state = {
  // Robot starts in Blue Throne Room (X = +1.25, Z = 0) facing -X toward center
  rx: 1.18, rz: 0.0, yaw: Math.PI,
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
  keys: {},
  pad: {},
  followRobot: true,
  demo: false, demoPhase: 0, demoT: 0, demoStone: null,

  carried: null,      // { body, mesh, localPos, localQuat }
  sealCandidate: null // stone currently touching suction cups
};

// ============================================================
// Procedural PBR Textures for Cardboard Boxes (ArUco #13) & Breadboard
// ============================================================
function makeCardboardTexture(withAruco) {
  const S = 512;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  // Rich kraft cardboard base
  ctx.fillStyle = '#c59c6d'; ctx.fillRect(0, 0, S, S);
  // Corrugated flutes + organic paper fibers
  for (let y = 0; y < S; y += 3) {
    ctx.fillStyle = (y % 6 === 0) ? 'rgba(88,58,28,0.08)' : 'rgba(255,235,205,0.05)';
    ctx.fillRect(0, y, S, 1.5);
  }
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = (i % 2) ? 'rgba(72,46,20,0.11)' : 'rgba(252,230,198,0.08)';
    ctx.fillRect(Math.random()*S, Math.random()*S, 2 + Math.random()*4, 1 + Math.random()*2);
  }
  // Box seam & packing tape
  ctx.strokeStyle = 'rgba(70,46,22,0.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, S/2); ctx.lineTo(S, S/2); ctx.stroke();
  ctx.fillStyle = 'rgba(215,178,132,0.34)'; ctx.fillRect(0, S/2 - 20, S, 40);
  // Corner edge wear
  ctx.strokeStyle = 'rgba(65,42,18,0.42)'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, S - 14, S - 14);

  if (withAruco) {
    // ArUco #13 centered on long face (scaled to look crisp on 320x110 face)
    const boxW = 145, boxH = 260;
    const x0 = (S - boxW) / 2, y0 = (S - boxH) / 2;
    ctx.fillStyle = '#f6f7f8'; ctx.fillRect(x0 - 12, y0 - 18, boxW + 24, boxH + 36);
    ctx.fillStyle = '#101216'; ctx.fillRect(x0, y0, boxW, boxH);
    const cw = boxW / 6, ch = boxH / 6;
    const bits = [[1,0,1,1],[0,1,1,0],[1,1,0,1],[0,0,1,0]];
    ctx.fillStyle = '#f6f7f8';
    for (let r = 0; r < 4; r++) for (let col = 0; col < 4; col++) {
      if (bits[r][col]) ctx.fillRect(x0 + (col + 1)*cw, y0 + (r + 1)*ch, cw + 0.6, ch + 0.6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeBreadboardTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f0f2f5'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e03e3e'; ctx.fillRect(14, 14, W - 28, 4); ctx.fillRect(14, H - 34, W - 28, 4);
  ctx.fillStyle = '#2b72d6'; ctx.fillRect(14, 34, W - 28, 4); ctx.fillRect(14, H - 16, W - 28, 4);
  ctx.fillStyle = '#d5dbe2'; ctx.fillRect(10, H/2 - 8, W - 20, 16);
  ctx.fillStyle = '#252b34';
  for (let x = 20; x < W - 20; x += 10)
    for (const y of [24, 48, 62, 76, 90, 104, 152, 166, 180, 194, 208, 232])
      ctx.fillRect(x, y, 4, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================
// Main Async Bootstrap (Rapier3D WASM + Three.js PBR Scene)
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
  scene.fog = new THREE.Fog('#141a24', 5.5, 13.0);

  // Studio PBR Environment Map (chrome reflections + realistic acrylic)
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.65;

  const camera = new THREE.PerspectiveCamera(44, stage.clientWidth / stage.clientHeight, 0.02, 25);
  camera.position.set(1.85, 0.72, 0.85);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 0.14;
  controls.maxDistance = 6.0;
  controls.target.set(1.05, 0.12, 0.0);
  controls.addEventListener('start', () => { state.followRobot = false; });

  // Overhead Eurobot Arena Lighting + Real 2048px Shadows
  const hemi = new THREE.HemisphereLight(0xdce8ff, 0x303642, 0.55);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff8ee, 2.2);
  keyLight.position.set(1.8, 3.6, 1.9);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 9.0;
  keyLight.shadow.camera.left = -2.2;
  keyLight.shadow.camera.right = 2.2;
  keyLight.shadow.camera.top = 1.8;
  keyLight.shadow.camera.bottom = -1.8;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xaad0ff, 0.65);
  fillLight.position.set(-2.2, 2.0, -1.5);
  scene.add(fillLight);

  // ============================================================
  // Rapier3D Physics World
  // ============================================================
  const world = new RAPIER.World({ x: 0.0, y: -9.81, z: 0.0 });

  // ============================================================
  // 1. Official Eurobot 2027 Table (3.00 × 2.00 m + Official Playmat Image!)
  // ============================================================
  const texLoader = new THREE.TextureLoader();
  const playmatTex = texLoader.load('/assets/playmat_2027.jpg');
  playmatTex.colorSpace = THREE.SRGBColorSpace;
  playmatTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const tableTop = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 2.0),
    new THREE.MeshStandardMaterial({ map: playmatTex, roughness: 0.72, metalness: 0.02 })
  );
  tableTop.rotation.x = -Math.PI / 2;
  tableTop.receiveShadow = true;
  scene.add(tableTop);

  // Wooden table slab underneath + workshop floor
  const tableBase = new THREE.Mesh(
    new THREE.BoxGeometry(3.044, 0.04, 2.044),
    new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.85 })
  );
  tableBase.position.set(0, -0.021, 0);
  tableBase.receiveShadow = true;
  scene.add(tableBase);

  // Static floor collider in Rapier3D
  world.createCollider(RAPIER.ColliderDesc.cuboid(1.6, 0.05, 1.1).setTranslation(0, -0.05, 0).setFriction(0.75));

  // 70 mm tall × 22 mm thick official Eurobot borders (visual + Rapier colliders)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.7, metalness: 0.08 });
  const walls = [
    { pos: [0, 0.035, -1.011], size: [3.044, 0.07, 0.022] },
    { pos: [0, 0.035,  1.011], size: [3.044, 0.07, 0.022] },
    { pos: [-1.511, 0.035, 0], size: [0.022, 0.07, 2.0] },
    { pos: [ 1.511, 0.035, 0], size: [0.022, 0.07, 2.0] }
  ];
  for (const w of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...w.size), wallMat);
    m.position.set(...w.pos);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(w.size[0]/2, w.size[1]/2, w.size[2]/2)
        .setTranslation(...w.pos).setRestitution(0.25).setFriction(0.5)
    );
  }

  // Golden Grails in both Throne Rooms
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, metalness: 0.92, roughness: 0.18 });
  for (const gx of [-1.40, 1.40]) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.014, 24), goldMat);
    base.position.y = 0.007;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.045, 16), goldMat);
    stem.position.y = 0.036;
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.014, 0.042, 24), goldMat);
    cup.position.y = 0.075;
    g.add(base, stem, cup);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.position.set(gx, 0, -0.17);
    scene.add(g);
  }

  // ============================================================
  // 2. 30 Realistic 6-DOF Corrugated Cardboard Boxes (320×110×110 mm, 90 g)
  // ============================================================
  const texBoxAruco = makeCardboardTexture(true);
  const texBoxPlain = makeCardboardTexture(false);
  const matAruco = new THREE.MeshStandardMaterial({ map: texBoxAruco, roughness: 0.88, metalness: 0.02 });
  const matPlain = new THREE.MeshStandardMaterial({ map: texBoxPlain, roughness: 0.90, metalness: 0.02 });
  // BoxGeometry face order: +x, -x, +y (top), -y (bottom), +z (front), -z (back)
  // Long faces are +y, -y, +z, -z -> ArUco #13 on all 4 long faces!
  const boxMats = [matPlain, matPlain, matAruco, matAruco, matAruco, matAruco];
  const stoneGeo = new THREE.BoxGeometry(0.32, 0.11, 0.11);

  const stones = []; // { id, mesh, body, collider }
  const balls = [];  // { mesh, body }

  function spawnGameElements() {
    // Clear existing
    for (const s of stones) { scene.remove(s.mesh); world.removeRigidBody(s.body); }
    for (const b of balls)  { scene.remove(b.mesh); world.removeRigidBody(b.body); }
    stones.length = 0; balls.length = 0;
    state.carried = null;

    let id = 1;
    const massKg = state.massG / 1000;
    for (const q of QUARRIES) {
      for (let layer = 0; layer < 3; layer++) {
        const y = 0.055 + layer * 0.1105;
        const mesh = new THREE.Mesh(stoneGeo, boxMats);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);

        const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.yaw);
        const rbDesc = RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(q.x, y, q.z)
          .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
          .setLinearDamping(0.45)
          .setAngularDamping(0.75);
        const body = world.createRigidBody(rbDesc);
        const col = world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.16, 0.055, 0.055)
            .setMass(massKg)
            .setFriction(0.68)
            .setRestitution(0.12),
          body
        );
        stones.push({ id: `Stone-${id++}`, mesh, body, collider: col });
      }
    }

    // 20 Foam Cannonballs (Ø45 mm, Blue & Yellow)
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
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic().setTranslation(bx, 0.024, bz).setLinearDamping(0.55).setAngularDamping(0.5)
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0225).setMass(0.015).setFriction(0.5).setRestitution(0.45),
          body
        );
        balls.push({ mesh, body });
      }
    }
  }
  spawnGameElements();

  // ============================================================
  // 3. Realistic PBR Robot (From Your Photo + Actual uDelta_eM4_M5_Holder.stl!)
  // ============================================================
  const robotRoot = new THREE.Group();
  scene.add(robotRoot);

  // Materials
  const acrylicMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff2ff, transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.06
  });
  const yellowTTMat = new THREE.MeshStandardMaterial({ color: 0xf2c81b, roughness: 0.38, metalness: 0.05 });
  const rubberMat   = new THREE.MeshStandardMaterial({ color: 0x191b1f, roughness: 0.92, metalness: 0.02 });
  const chromeMat   = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.12, metalness: 0.96 });
  const aluMat      = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.28, metalness: 0.85 });
  const darkMetal   = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.42, metalness: 0.55 });
  const bronzePLA   = new THREE.MeshStandardMaterial({ color: 0xa6704e, roughness: 0.48, metalness: 0.12 });
  const tealPLA     = new THREE.MeshStandardMaterial({ color: 0x0ec292, roughness: 0.40, metalness: 0.08 });
  const cyanClamp   = new THREE.MeshStandardMaterial({ color: 0x249fb8, roughness: 0.42, metalness: 0.08 });
  const purpleBrk   = new THREE.MeshStandardMaterial({ color: 0x6f55c8, roughness: 0.42, metalness: 0.08 });
  const orangeFork  = new THREE.MeshStandardMaterial({ color: 0xed6f24, roughness: 0.40, metalness: 0.08 });
  const redHornMat  = new THREE.MeshStandardMaterial({ color: 0xd9262e, roughness: 0.25, metalness: 0.80 });
  const brassMat    = new THREE.MeshStandardMaterial({ color: 0xd9a838, roughness: 0.25, metalness: 0.88 });
  const plaqueMat   = new THREE.MeshStandardMaterial({ color: 0x2f72b8, roughness: 0.38, metalness: 0.12 });
  const cupMatOff   = new THREE.MeshPhysicalMaterial({ color: 0xe8eff5, transparent: true, opacity: 0.82, roughness: 0.22, clearcoat: 0.6 });
  const cupMatOn    = new THREE.MeshPhysicalMaterial({ color: 0x18d88e, transparent: true, opacity: 0.90, roughness: 0.20, clearcoat: 0.7 });

  function addPart(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // Transparent Acrylic Deck (244 × 5 × 184 mm at Y = 44 mm)
  addPart(robotRoot, new THREE.BoxGeometry(0.244, 0.005, 0.184), acrylicMat, -0.005, 0.044, 0);

  // 4× Yellow TT Motors + Animated Mecanum Wheels
  const wheelGroups = [];
  const wheelCoords = [
    [ 0.078,  0.098, 0], // FL
    [ 0.078, -0.098, 1], // FR
    [-0.082,  0.098, 2], // RL
    [-0.082, -0.098, 3]  // RR
  ];
  for (const [wx, wz, idx] of wheelCoords) {
    const side = wz > 0 ? 1 : -1;
    addPart(robotRoot, new THREE.BoxGeometry(0.022, 0.022, 0.046), yellowTTMat, wx, 0.030, wz - side * 0.022);
    addPart(robotRoot, new THREE.CylinderGeometry(0.0095, 0.0095, 0.018, 16), chromeMat, wx, 0.030, wz - side * 0.049, Math.PI/2, 0, 0);
    addPart(robotRoot, new THREE.BoxGeometry(0.016, 0.006, 0.014), aluMat, wx, 0.042, wz - side * 0.016);

    const wg = new THREE.Group();
    wg.position.set(wx, 0.030, wz + side * 0.006);
    robotRoot.add(wg);
    wheelGroups.push(wg);
    addPart(wg, new THREE.CylinderGeometry(0.024, 0.024, 0.024, 24), yellowTTMat, 0, 0, 0, Math.PI/2, 0, 0);
    addPart(wg, new THREE.CylinderGeometry(0.012, 0.012, 0.027, 16), rubberMat, 0, 0, 0, Math.PI/2, 0, 0);
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      const rg = new THREE.Group();
      rg.position.set(Math.cos(a) * 0.0255, Math.sin(a) * 0.0255, 0);
      rg.rotation.z = a;
      const rMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.0175, 10), rubberMat);
      rMesh.rotation.x = Math.PI / 2;
      rMesh.rotation.y = (idx === 0 || idx === 3) ? 0.65 : -0.65;
      rMesh.castShadow = true;
      rg.add(rMesh);
      wg.add(rg);
    }
  }

  // White Breadboard + ESP32 + TFT LCD + 18650 Pack + Red E-Stop + Jumper Wires
  const bbTex = makeBreadboardTexture();
  addPart(robotRoot, new THREE.BoxGeometry(0.148, 0.009, 0.056), new THREE.MeshStandardMaterial({ color: 0xf0f2f5, roughness: 0.5 }), -0.010, 0.051, -0.006);
  addPart(robotRoot, new THREE.PlaneGeometry(0.146, 0.054), new THREE.MeshStandardMaterial({ map: bbTex, roughness: 0.6 }), -0.010, 0.0558, -0.006, -Math.PI/2, 0, 0);
  addPart(robotRoot, new THREE.BoxGeometry(0.054, 0.005, 0.026), darkMetal, -0.018, 0.059, -0.010);
  addPart(robotRoot, new THREE.BoxGeometry(0.018, 0.0032, 0.018), chromeMat, -0.034, 0.063, -0.010);
  addPart(robotRoot, new THREE.BoxGeometry(0.020, 0.005, 0.016), new THREE.MeshStandardMaterial({ color: 0x0f756e, roughness: 0.4 }), 0.036, 0.059, -0.018);
  addPart(robotRoot, new THREE.BoxGeometry(0.010, 0.006, 0.010), aluMat, 0.036, 0.064, -0.018);
  // Red-PCB TFT LCD
  addPart(robotRoot, new THREE.BoxGeometry(0.072, 0.005, 0.046), new THREE.MeshStandardMaterial({ color: 0xc22525, roughness: 0.45 }), -0.055, 0.050, 0.052);
  addPart(robotRoot, new THREE.BoxGeometry(0.056, 0.0018, 0.040), new THREE.MeshStandardMaterial({ color: 0x222c34, roughness: 0.12, metalness: 0.3 }), -0.055, 0.0532, 0.052);
  // 18650 Battery Pack
  addPart(robotRoot, new THREE.BoxGeometry(0.076, 0.018, 0.042), rubberMat, 0.020, 0.057, 0.064);
  addPart(robotRoot, new THREE.CylinderGeometry(0.009, 0.009, 0.065, 16), darkMetal, 0.020, 0.059, 0.054, 0, 0, Math.PI/2);
  addPart(robotRoot, new THREE.CylinderGeometry(0.009, 0.009, 0.065, 16), darkMetal, 0.020, 0.059, 0.074, 0, 0, Math.PI/2);
  // Red E-Stop Mushroom Button
  addPart(robotRoot, new THREE.BoxGeometry(0.028, 0.022, 0.028), darkMetal, -0.096, 0.058, 0.064);
  addPart(robotRoot, new THREE.CylinderGeometry(0.013, 0.013, 0.008, 18), yellowTTMat, -0.096, 0.071, 0.064);
  addPart(robotRoot, new THREE.CylinderGeometry(0.019, 0.016, 0.013, 24), new THREE.MeshStandardMaterial({ color: 0xdd1e1e, roughness: 0.3 }), -0.096, 0.080, 0.064);
  // Purple Card Flap (from photo!)
  addPart(robotRoot, new THREE.BoxGeometry(0.0035, 0.044, 0.054), new THREE.MeshStandardMaterial({ color: 0x52319e, roughness: 0.35 }), -0.110, 0.072, -0.048);

  // Curved DuPont Jumper Wires
  function addTubeWire(parent, pts, r, color) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, r, 6, false), new THREE.MeshStandardMaterial({ color, roughness: 0.45 }));
    mesh.castShadow = true;
    parent.add(mesh);
  }
  addTubeWire(robotRoot, [[-0.018,0.060,-0.018],[0.008,0.088,-0.016],[0.034,0.060,-0.018]], 0.0012, 0xe8382c);
  addTubeWire(robotRoot, [[-0.010,0.060,-0.004],[0.012,0.082, 0.005],[0.034,0.060, 0.008]], 0.0012, 0xf2c522);
  addTubeWire(robotRoot, [[-0.028,0.060, 0.004],[-0.040,0.078, 0.020],[-0.052,0.054, 0.032]], 0.0012, 0x2d9bf0);
  addTubeWire(robotRoot, [[ 0.016,0.062, 0.044],[-0.036,0.090, 0.055],[-0.088,0.064, 0.058]], 0.0014, 0x22c55e);

  // µDelta 1st Gen Vertical Linear Lift Tower (X = +104 mm)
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

  // Moving µDelta Carriage Group
  const carriageGroup = new THREE.Group();
  carriageGroup.position.set(towerX, 0.072 + state.liftMm / 1000, 0);
  robotRoot.add(carriageGroup);

  addPart(carriageGroup, new THREE.CylinderGeometry(0.0075, 0.0075, 0.044, 16), bronzePLA, 0, 0,  0.024);
  addPart(carriageGroup, new THREE.CylinderGeometry(0.0075, 0.0075, 0.044, 16), bronzePLA, 0, 0, -0.024);
  addPart(carriageGroup, new THREE.BoxGeometry(0.016, 0.008, 0.056), bronzePLA, 0.005,  0.016, 0);
  addPart(carriageGroup, new THREE.BoxGeometry(0.016, 0.008, 0.056), bronzePLA, 0.005, -0.016, 0);
  addPart(carriageGroup, new THREE.BoxGeometry(0.017, 0.0025, 0.017), rubberMat, 0, 0.010,  0.024);
  addPart(carriageGroup, new THREE.BoxGeometry(0.017, 0.0025, 0.017), rubberMat, 0, 0.010, -0.024);

  // Load user's ACTUAL uDelta_eM4_M5_Holder.stl! (Fallback parametric mesh until loaded)
  const holderGroup = new THREE.Group();
  carriageGroup.add(holderGroup);
  const holderFallback = addPart(holderGroup, new THREE.BoxGeometry(0.022, 0.016, 0.01715), tealPLA, 0.014, 0, 0);
  new STLLoader().load('/assets/uDelta_eM4_M5_Holder.stl', (geo) => {
    geo.computeVertexNormals();
    geo.center();
    const stlMesh = new THREE.Mesh(geo, tealPLA);
    stlMesh.scale.setScalar(0.001); // mm -> m
    stlMesh.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    stlMesh.position.set(0.013, 0, 0);
    stlMesh.castShadow = true; stlMesh.receiveShadow = true;
    holderGroup.remove(holderFallback);
    holderGroup.add(stlMesh);
  });

  // Coaxial Fixed Shaft, T-Pin, Fork Coupling & 25T Horn
  const plaqueOffX = 0.101;
  addPart(carriageGroup, new THREE.CylinderGeometry(0.004, 0.004, 0.136, 18), chromeMat, 0.088, 0, 0, 0, 0, Math.PI/2);
  addPart(carriageGroup, new THREE.CylinderGeometry(0.0015, 0.0015, 0.022, 12), brassMat, plaqueOffX + 0.047, 0, 0, Math.PI/2, 0, 0);
  const forkMesh = addPart(carriageGroup, new THREE.CylinderGeometry(0.013, 0.013, 0.022, 24), orangeFork, plaqueOffX + 0.054, 0, 0, 0, 0, Math.PI/2);
  const hornMesh = addPart(carriageGroup, new THREE.CylinderGeometry(0.010, 0.010, 0.0045, 24), redHornMat, plaqueOffX + 0.067, 0, 0, 0, 0, Math.PI/2);

  // Rotating Suction Plaque Assembly (rotates around X!)
  const plaqueGroup = new THREE.Group();
  plaqueGroup.position.set(plaqueOffX, 0, 0);
  carriageGroup.add(plaqueGroup);

  const plaqueParts = [];
  const clampTop = new THREE.Group(), clampBot = new THREE.Group();
  plaqueGroup.add(clampTop, clampBot);
  const boltMeshes = [];
  const servoAsm = new THREE.Group();
  plaqueGroup.add(servoAsm);
  const cupMeshes = [];

  function rebuildPlaqueGeometry() {
    for (const m of plaqueParts) plaqueGroup.remove(m);
    plaqueParts.length = 0;
    clampTop.clear(); clampBot.clear(); servoAsm.clear();
    boltMeshes.length = 0; cupMeshes.length = 0;

    const T = state.plateTMm / 1000;
    const cupR = (state.cupDMm / 2) / 1000;
    const cupH = state.cupHMm / 1000;

    // Plate with central cutout for 608 bearings
    plaqueParts.push(
      addPart(plaqueGroup, new THREE.BoxGeometry(0.154, T, 0.038), plaqueMat, 0, 0,  0.036),
      addPart(plaqueGroup, new THREE.BoxGeometry(0.154, T, 0.038), plaqueMat, 0, 0, -0.036),
      addPart(plaqueGroup, new THREE.BoxGeometry(0.042, T, 0.034), plaqueMat, -0.056, 0, 0),
      addPart(plaqueGroup, new THREE.BoxGeometry(0.042, T, 0.034), plaqueMat,  0.056, 0, 0)
    );

    // 2× 608 Ball Bearings (52 mm C-to-C)
    for (const bx of [-0.026, 0.026]) {
      plaqueParts.push(
        addPart(plaqueGroup, new THREE.CylinderGeometry(0.011, 0.011, 0.007, 24), chromeMat, bx, 0, 0, 0, 0, Math.PI/2),
        addPart(plaqueGroup, new THREE.CylinderGeometry(0.0078, 0.0078, 0.0073, 20), rubberMat, bx, 0, 0, 0, 0, Math.PI/2),
        addPart(plaqueGroup, new THREE.CylinderGeometry(0.0054, 0.0054, 0.0076, 18), chromeMat, bx, 0, 0, 0, 0, Math.PI/2)
      );
    }

    // Split_608_Bearing_Clamp_Half × 2
    for (const [grp, sgn] of [[clampTop, 1], [clampBot, -1]]) {
      addPart(grp, new THREE.BoxGeometry(0.070, 0.005, 0.044), cyanClamp, 0, sgn * (T/2 + 0.0025), 0);
      addPart(grp, new THREE.BoxGeometry(0.010, 0.012, 0.032), cyanClamp, -0.026, sgn * (T/2 + 0.008), 0);
      addPart(grp, new THREE.BoxGeometry(0.010, 0.012, 0.032), cyanClamp,  0.026, sgn * (T/2 + 0.008), 0);
    }
    for (const bx of [-0.029, 0.029]) for (const bz of [-0.017, 0.017]) {
      const bm = addPart(plaqueGroup, new THREE.CylinderGeometry(0.0017, 0.0017, T + 0.016, 10), chromeMat, bx, 0, bz);
      plaqueParts.push(bm); boltMeshes.push(bm);
    }

    // MidPlane_Servo_Bracket + Servo (with critical 10.25 mm spline offset!)
    const srv = SERVOS[state.servoKey];
    const brkX = 0.072;
    addPart(servoAsm, new THREE.BoxGeometry(0.006, 0.034, 0.056), purpleBrk, brkX, 0, srv.off * 0.5);
    addPart(servoAsm, new THREE.BoxGeometry(0.020, 0.005, 0.012), purpleBrk, brkX - 0.010, T/2 + 0.0025, srv.off*0.5 + 0.024);
    addPart(servoAsm, new THREE.BoxGeometry(0.020, 0.005, 0.012), purpleBrk, brkX - 0.010, T/2 + 0.0025, srv.off*0.5 - 0.024);
    addPart(servoAsm, new THREE.BoxGeometry(srv.h, srv.d, srv.w), darkMetal, brkX + srv.h * 0.42, 0, srv.off);
    addPart(servoAsm, new THREE.BoxGeometry(0.003, srv.d, srv.w + 0.013), darkMetal, brkX + 0.004, 0, srv.off);
    addPart(servoAsm, new THREE.CylinderGeometry(0.003, 0.003, 0.009, 14), brassMat, brkX - 0.003, 0, 0, 0, 0, Math.PI/2);

    // 4× Translucent Bellowed Silicone Suction Cups + Vacuum Manifold + Tubes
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
      const tm = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 12, 0.0022, 6, false),
        new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.65, roughness: 0.15 })
      );
      plaqueGroup.add(tm); plaqueParts.push(tm);
    }
    plaqueParts.push(addPart(plaqueGroup, new THREE.BoxGeometry(0.018, 0.011, 0.024), darkMetal, -0.048, T/2 + 0.006, 0));
  }
  rebuildPlaqueGeometry();

  // ============================================================
  // 4. Real Kinematic Rapier3D Colliders for Robot Chassis + Tower + Rotating Plaque!
  // ============================================================
  const chassisBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.125, 0.045, 0.108).setTranslation(-0.005, 0.046, 0).setFriction(0.4), chassisBody);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.025, 0.20, 0.036).setTranslation(0.095, 0.23, 0).setFriction(0.4), chassisBody);

  const plaqueBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const plaqueCol = world.createCollider(RAPIER.ColliderDesc.cuboid(0.078, 0.015, 0.056).setFriction(0.75).setRestitution(0.08), plaqueBody);

  // ============================================================
  // Physics Step, Vacuum Lock, Telemetry & Demo
  // ============================================================
  const _v3 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

  function getPlaqueWorldTransform() {
    plaqueGroup.updateWorldMatrix(true, false);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    plaqueGroup.getWorldPosition(pos);
    plaqueGroup.getWorldQuaternion(quat);
    // Suction cup face normal in world space is local -Y
    const normal = new THREE.Vector3(0, -1, 0).applyQuaternion(quat).normalize();
    const tipDist = (state.plateTMm / 2 + state.cupHMm) / 1000;
    const tipPos = pos.clone().addScaledVector(normal, tipDist);
    return { pos, quat, normal, tipPos };
  }

  function updateTelemetry() {
    const srv = SERVOS[state.servoKey];
    const payloadG = state.carried ? state.massG : 0;
    const r_m = (state.cupDMm / 2) / 1000;
    const fVacN = state.vacuumOn ? (state.vacKpa * 1000 * 4 * Math.PI * r_m * r_m * 0.75) : 0;

    const stackG = 180 + srv.mass + payloadG;
    const comCm = state.carried ? ((180*0.6 + payloadG*5.8) / (180 + payloadG)) : 0.7;
    const flipRad = state.flipDeg * Math.PI / 180;
    const reqKgCm = Math.max((stackG/1000)*comCm*(0.25 + 0.75*Math.abs(Math.sin(flipRad))), (stackG/1000)*comCm);
    const liftKgCm = ((140 + stackG) / 1000) * 0.64;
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
    return { fVacN };
  }

  function releaseCarried() {
    if (!state.carried) return;
    const { stone } = state.carried;
    stone.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    stone.body.setLinvel({ x: state.vx * c - state.vz * s, y: 0, z: -(state.vx * s + state.vz * c) }, true);
    stone.body.wakeUp();
    state.carried = null;
  }

  function stepDemo(dt) {
    state.demoT += dt;
    if (!state.demoStone) {
      // Pick top stone of center-top quarry (0, -0.50)
      state.demoStone = stones.find(s => Math.abs(s.body.translation().x) < 0.05 && s.body.translation().z < -0.4 && s.body.translation().y > 0.22) || stones[0];
    }
    const st = state.demoStone;
    const sp = st.body.translation();

    if (state.demoPhase === 0) {
      if (state.vacuumOn) toggleVacuum();
      state.liftMm += (278 - state.liftMm) * 4 * dt;
      state.flipDeg += (0 - state.flipDeg) * 5 * dt;
      // Approach from +X side (robot faces -X at yaw=PI)
      const tx = sp.x + 0.205, tz = sp.z;
      const dx = tx - state.rx, dz = tz - state.rz;
      // Local velocity when yaw = PI: local +X is world -X, local +Z is world -Z
      state.vx = Math.max(-0.42, Math.min(0.42, -dx * 2.2));
      state.vz = Math.max(-0.42, Math.min(0.42, -dz * 2.2));
      state.omega = (Math.PI - state.yaw) * 3.0;
      if (Math.hypot(dx, dz) < 0.015) { state.vx = state.vz = state.omega = 0; state.demoPhase = 1; state.demoT = 0; }
    } else if (state.demoPhase === 1) {
      const targetLift = Math.max(0, (sp.y + 0.055 + (state.cupHMm + state.plateTMm/2)/1000 - 0.072) * 1000);
      state.liftMm += (targetLift - state.liftMm) * 5 * dt;
      if (state.demoT > 0.35 && !state.vacuumOn) toggleVacuum();
      if (state.carried && state.demoT > 0.8) { state.demoPhase = 2; state.demoT = 0; }
    } else if (state.demoPhase === 2) {
      state.liftMm += (275 - state.liftMm) * 4 * dt;
      const dx = 0.95 - state.rx, dz = 0.0 - state.rz;
      state.vx = Math.max(-0.38, Math.min(0.38, -dx * 2.0));
      state.vz = Math.max(-0.38, Math.min(0.38, -dz * 2.0));
      if (Math.hypot(dx, dz) < 0.02) { state.vx = state.vz = 0; state.demoPhase = 3; state.demoT = 0; }
    } else if (state.demoPhase === 3) {
      state.flipDeg = Math.min(90, state.flipDeg + 110 * dt);
      if (state.flipDeg >= 89.5 && state.demoT > 1.0) {
        if (state.vacuumOn) toggleVacuum();
        state.demoPhase = 4; state.demoT = 0;
      }
    } else if (state.demoPhase === 4) {
      state.vx = -0.22; state.flipDeg = Math.max(0, state.flipDeg - 110 * dt);
      if (state.demoT > 1.0) {
        state.vx = 0; state.demo = false; state.demoStone = null;
        document.getElementById('btnDemo').textContent = '▶ Auto Pick & Flip';
      }
    }
    syncUI();
  }

  function step(dt) {
    if (state.demo) stepDemo(dt);
    else {
      const k = state.keys, p = state.pad, az = state.keyLayout === 'AZERTY';
      const fwd = (k[az?'z':'w'] || k['arrowup']    || p.fwd   ? 1 : 0) - (k['s'] || k['arrowdown']  || p.back  ? 1 : 0);
      const str = (k[az?'q':'a'] || k['arrowleft']  || p.left  ? 1 : 0) - (k['d'] || k['arrowright'] || p.right ? 1 : 0);
      const rot = (k[az?'a':'q'] || p.rotL ? 1 : 0) - (k['e'] || p.rotR ? 1 : 0);
      const acc = Math.min(1, 14 * dt);
      state.vx    += (fwd * 0.48 - state.vx) * acc;
      state.vz    += (-str * 0.48 - state.vz) * acc;
      state.omega += (rot * 2.2 - state.omega) * acc;

      if (k['r']) state.liftMm  = Math.min(280, state.liftMm  + 150 * dt);
      if (k['f']) state.liftMm  = Math.max(0,   state.liftMm  - 150 * dt);
      if (k['t']) state.flipDeg = Math.min(180, state.flipDeg + 135 * dt);
      if (k['g']) state.flipDeg = Math.max(0,   state.flipDeg - 135 * dt);
      syncUI();
    }

    // Move robot (robot local +X is forward, local -Z is left)
    const c = Math.cos(state.yaw), s = Math.sin(state.yaw);
    state.rx += (state.vx * c + state.vz * s) * dt;
    state.rz += (-state.vx * s + state.vz * c) * dt;
    state.yaw += state.omega * dt;

    // Keep chassis inside 3.00 × 2.00 m borders
    state.rx = Math.max(-1.35, Math.min(1.35, state.rx));
    state.rz = Math.max(-0.85, Math.min(0.85, state.rz));

    // Animate Mecanum wheels
    const rW = 0.03, L = 0.19;
    state.wheelAng[0] += ((state.vx + state.vz - state.omega*L) / rW) * dt;
    state.wheelAng[1] += ((state.vx - state.vz + state.omega*L) / rW) * dt;
    state.wheelAng[2] += ((state.vx - state.vz - state.omega*L) / rW) * dt;
    state.wheelAng[3] += ((state.vx + state.vz + state.omega*L) / rW) * dt;
    for (let i = 0; i < 4; i++) wheelGroups[i].rotation.z = -state.wheelAng[i];

    // Prevent suction plaque from clipping below floor Y = 0
    const minLiftMm = Math.max(0, (state.plateTMm/2 + state.cupHMm) - 68);
    if (state.liftMm < minLiftMm) { state.liftMm = minLiftMm; syncUI(); }

    // Update Three.js Robot Transforms
    robotRoot.position.set(state.rx, 0, state.rz);
    robotRoot.rotation.y = state.yaw;
    carriageGroup.position.y = 0.072 + state.liftMm / 1000;
    plaqueGroup.rotation.x = state.flipDeg * Math.PI / 180;

    // Exploded view offsets
    const ex = state.explode;
    holderGroup.position.x = ex * 0.018;
    forkMesh.position.x = plaqueOffX + 0.054 + ex * 0.026;
    hornMesh.position.x = plaqueOffX + 0.067 + ex * 0.044;
    clampTop.position.y =  ex * 0.026;
    clampBot.position.y = -ex * 0.026;
    servoAsm.position.x =  ex * 0.055;
    for (const bm of boltMeshes) bm.position.y = ex * 0.040;

    // Sync Kinematic Rapier3D Colliders (Chassis + Rotating Plaque!)
    _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), state.yaw);
    chassisBody.setNextKinematicTranslation({ x: state.rx, y: 0, z: state.rz });
    chassisBody.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });

    const pWorld = getPlaqueWorldTransform();
    const plCenter = pWorld.pos.clone().addScaledVector(pWorld.normal, (state.cupHMm * 0.45) / 1000);
    plaqueBody.setNextKinematicTranslation({ x: plCenter.x, y: plCenter.y, z: plCenter.z });
    plaqueBody.setNextKinematicRotation({ x: pWorld.quat.x, y: pWorld.quat.y, z: pWorld.quat.z, w: pWorld.quat.w });

    // Check Seal Contact & Vacuum Pickup
    const tel = updateTelemetry();
    const objWeightN = (state.massG / 1000) * 9.81;
    state.sealCandidate = null;

    if (state.carried) {
      if (!state.vacuumOn || tel.fVacN < objWeightN * 1.05) {
        releaseCarried();
      } else {
        // Carry stone solidly with plaque (kinematic while locked by vacuum)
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
        const topDist = Math.abs(pWorld.tipPos.y - (p.y + 0.055));
        const horiz = Math.hypot(pWorld.tipPos.x - p.x, pWorld.tipPos.z - p.z);
        if (horiz < 0.14 && topDist < bestDist && pWorld.normal.y < -0.65) {
          bestDist = topDist;
          state.sealCandidate = st;
        }
      }
      if (state.vacuumOn && state.sealCandidate && tel.fVacN >= objWeightN * 1.05) {
        const st = state.sealCandidate;
        const r = st.body.rotation();
        const stQ = new THREE.Quaternion(r.x, r.y, r.z, r.w);
        const relQuat = pWorld.quat.clone().invert().multiply(stQ);
        st.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
        state.carried = { stone: st, relQuat };
      }
    }

    // Step real Rapier3D physics!
    world.timestep = dt;
    world.step();

    // Sync all 30 Stones & 20 Balls from Rapier3D to Three.js meshes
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

    // Smooth camera follow
    if (state.followRobot) {
      const target = new THREE.Vector3(state.rx + 0.08 * c, 0.12, state.rz - 0.08 * s);
      const delta = target.clone().sub(controls.target).multiplyScalar(Math.min(1, 5 * dt));
      controls.target.add(delta);
      camera.position.add(delta);
    }
    controls.update();
  }

  // ============================================================
  // UI Bindings
  // ============================================================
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
    if (!state.vacuumOn) releaseCarried();
  }

  document.getElementById('btnVac').onclick = toggleVacuum;
  document.getElementById('btnDemo').onclick = () => {
    state.demo = !state.demo;
    state.demoPhase = 0; state.demoT = 0; state.demoStone = null;
    if (!state.demo) state.vx = state.vz = state.omega = 0;
    document.getElementById('btnDemo').textContent = state.demo ? '■ Stop Demo' : '▶ Auto Pick & Flip';
  };
  document.getElementById('btnReset').onclick = () => {
    state.demo = false; document.getElementById('btnDemo').textContent = '▶ Auto Pick & Flip';
    if (state.vacuumOn) toggleVacuum();
    state.rx = 1.18; state.rz = 0; state.yaw = Math.PI;
    state.vx = state.vz = state.omega = 0;
    state.liftMm = 140; state.flipDeg = 0; state.explode = 0;
    document.getElementById('sExplode').value = 0;
    spawnGameElements(); syncUI();
  };
  document.getElementById('btnSnap').onclick = () => {
    state.demo = false;
    const st = stones.find(s => Math.abs(s.body.translation().x) < 0.05 && s.body.translation().z < -0.4 && s.body.translation().y > 0.22) || stones[0];
    const p = st.body.translation();
    state.rx = p.x + 0.205; state.rz = p.z; state.yaw = Math.PI; state.flipDeg = 0;
    state.liftMm = Math.min(280, Math.max(0, (p.y + 0.055 + (state.cupHMm + state.plateTMm/2)/1000 - 0.072) * 1000));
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

  // AZERTY / QWERTY Toggle
  document.getElementById('chLayout').onclick = () => {
    state.keyLayout = state.keyLayout === 'AZERTY' ? 'QWERTY' : 'AZERTY';
    const az = state.keyLayout === 'AZERTY';
    document.getElementById('chLayout').textContent = state.keyLayout;
    document.getElementById('padRotL').textContent = az ? '⟲ A' : '⟲ Q';
    document.getElementById('padFwd').textContent  = az ? '▲ Z' : '▲ W';
    document.getElementById('padLeft').textContent = az ? '◀ Q' : '◀ A';
    document.getElementById('hudKeys').innerHTML = az
      ? `<kbd>Z</kbd><kbd>Q</kbd><kbd>S</kbd><kbd>D</kbd> Drive/Strafe &nbsp;|&nbsp; <kbd>A</kbd><kbd>E</kbd> Rotate &nbsp;|&nbsp; <kbd>R</kbd><kbd>F</kbd> Lift &nbsp;|&nbsp; <kbd>T</kbd><kbd>G</kbd> Flip &nbsp;|&nbsp; <kbd>Space</kbd> Vacuum &nbsp;|&nbsp; Left-drag: Orbit • Right-drag: Pan • Scroll: Zoom`
      : `<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Drive/Strafe &nbsp;|&nbsp; <kbd>Q</kbd><kbd>E</kbd> Rotate &nbsp;|&nbsp; <kbd>R</kbd><kbd>F</kbd> Lift &nbsp;|&nbsp; <kbd>T</kbd><kbd>G</kbd> Flip &nbsp;|&nbsp; <kbd>Space</kbd> Vacuum &nbsp;|&nbsp; Left-drag: Orbit • Right-drag: Pan • Scroll: Zoom`;
  };

  // On-screen D-Pad
  const padMap = { padRotL:'rotL', padFwd:'fwd', padRotR:'rotR', padLeft:'left', padBack:'back', padRight:'right' };
  for (const [elId, key] of Object.entries(padMap)) {
    const el = document.getElementById(elId);
    el.onpointerdown = () => state.pad[key] = 1;
    el.onpointerup = el.onpointerleave = () => state.pad[key] = 0;
  }

  // Camera Presets
  document.querySelectorAll('[data-cam]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-cam]').forEach(c => c.classList.remove('active'));
      el.classList.add('active');
      const mode = el.dataset.cam;
      const pW = getPlaqueWorldTransform();
      if (mode === 'follow') {
        state.followRobot = true;
        controls.target.set(state.rx - 0.08, 0.12, state.rz);
        camera.position.set(state.rx + 0.65, 0.65, state.rz + 0.72);
      } else if (mode === 'plaque') {
        state.followRobot = false;
        controls.target.copy(pW.pos);
        camera.position.copy(pW.pos).add(new THREE.Vector3(0.20, 0.14, 0.22));
      } else if (mode === 'lift') {
        state.followRobot = false;
        const cp = new THREE.Vector3(); carriageGroup.getWorldPosition(cp);
        controls.target.copy(cp);
        camera.position.copy(cp).add(new THREE.Vector3(0.20, 0.12, 0.24));
      } else if (mode === 'side') {
        state.followRobot = false;
        controls.target.copy(pW.pos).add(new THREE.Vector3(0, -0.02, 0));
        camera.position.copy(pW.pos).add(new THREE.Vector3(0, 0.01, 0.34));
      } else if (mode === 'top') {
        state.followRobot = false;
        controls.target.set(0, 0, 0);
        camera.position.set(0, 3.3, 0.4);
      }
    };
  });

  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (['z','q','s','d','a','e','w','r','f','t','g','arrowup','arrowdown','arrowleft','arrowright'].includes(k)) {
      state.keys[k] = true;
      if (k.startsWith('arrow')) e.preventDefault();
    }
    if (e.code === 'Space') { e.preventDefault(); toggleVacuum(); }
  });
  window.addEventListener('keyup', e => { state.keys[e.key.toLowerCase()] = false; });
  window.addEventListener('resize', () => {
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(stage.clientWidth, stage.clientHeight);
  });

  // Render Loop
  let last = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    step(dt);
    renderer.render(scene, camera);
  }
  syncUI();
  requestAnimationFrame(animate);
}

init();
