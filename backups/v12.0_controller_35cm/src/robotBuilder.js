import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

export const SERVOS = {
  miuzei15: { name:'Miuzei 15kg',   stall:15.0, work:8.5,  volt:'4.8–7.4 V', cur:'2.0 A', speed:'0.13 s/60°', pwm:'0.5–2.5 ms', cable:'320 mm', spline:'25T Copper-Metal', mass:58,   w:0.0407, d:0.0200, h:0.0405, off:0.0100  },
  mg996r:   { name:'MG996R',        stall:9.4,  work:5.5,  volt:'4.8–6.0 V', cur:'1.4 A', speed:'0.17 s/60°', pwm:'0.5–2.5 ms', cable:'300 mm', spline:'25T Metal',        mass:55,   w:0.0407, d:0.0197, h:0.0429, off:0.01025 },
  ds3218:   { name:'DS3218 20kg',   stall:20.5, work:12.0, volt:'6.0–6.8 V', cur:'2.5 A', speed:'0.14 s/60°', pwm:'0.5–2.5 ms', cable:'300 mm', spline:'25T Metal',        mass:60,   w:0.0400, d:0.0200, h:0.0405, off:0.0100  },
  mg92b:    { name:'TowerPro MG92B',stall:3.5,  work:2.0,  volt:'5.0–6.0 V', cur:'0.8 A', speed:'0.08 s/60°', pwm:'0.5–2.5 ms', cable:'250 mm', spline:'Micro',            mass:13.8, w:0.0228, d:0.0120, h:0.0310, off:0.0057  },
  ad002:    { name:'Adeept AD002',  stall:2.0,  work:0.9,  volt:'4.8–6.0 V', cur:'0.6 A', speed:'0.10 s/60°', pwm:'0.5–2.5 ms', cable:'250 mm', spline:'Micro',            mass:13.0, w:0.0228, d:0.0122, h:0.0285, off:0.0057  },
  generic6: { name:'6 kg·cm Servo', stall:6.0,  work:3.0,  volt:'6.0 V',     cur:'1.1 A', speed:'0.16 s/60°', pwm:'0.5–2.5 ms', cable:'300 mm', spline:'25T',              mass:42.0, w:0.0380, d:0.0185, h:0.0380, off:0.0095  }
};

export const SKINS = {
  workshop: {
    name: 'Real Workshop',
    deckColor: 0xe6f4ff, deckOpacity: 0.28, edgeColor: 0xc2e2f8,
    wheelRim: 0xf4c818, ttBody: 0xf4c818, carriage: 0xa66e4b, holder: 0x0ec292,
    clamp: 0x249fb8, bracket: 0x6f55c8, fork: 0xed6f24, plaque: null
  },
  knight: {
    name: 'Camelot Royal',
    deckColor: 0x1a1d24, deckOpacity: 0.94, edgeColor: 0xf6c93b,
    wheelRim: 0xf6c93b, ttBody: 0x222630, carriage: 0xd9a838, holder: 0xf6c93b,
    clamp: 0x252a36, bracket: 0xb8860b, fork: 0xf6c93b, plaque: 0x1e293b
  },
  carbon: {
    name: 'Carbon Crimson',
    deckColor: 0x14171d, deckOpacity: 0.96, edgeColor: 0xef4444,
    wheelRim: 0xdc2626, ttBody: 0x1d2129, carriage: 0x272c36, holder: 0xef4444,
    clamp: 0x1f242d, bracket: 0xb91c1c, fork: 0xef4444, plaque: 0x1f242d
  },
  neon: {
    name: 'Arctic White',
    deckColor: 0xf1f5f9, deckOpacity: 0.92, edgeColor: 0x38bdf8,
    wheelRim: 0x0284c7, ttBody: 0xe2e8f0, carriage: 0x334155, holder: 0x0ea5e9,
    clamp: 0x0284c7, bracket: 0x475569, fork: 0x0ea5e9, plaque: 0x0f172a
  },
  emerald: {
    name: 'Emerald Forge',
    deckColor: 0x0f2922, deckOpacity: 0.92, edgeColor: 0x34d399,
    wheelRim: 0x10b981, ttBody: 0x064e3b, carriage: 0xb45309, holder: 0x34d399,
    clamp: 0x047857, bracket: 0xd97706, fork: 0x34d399, plaque: 0x065f46
  }
};

let cachedHolderGeo = null;
const holderCallbacks = [];
new STLLoader().load('./assets/uDelta_eM4_M5_Holder.stl', (geo) => {
  geo.computeVertexNormals();
  geo.center();
  cachedHolderGeo = geo;
  for (const fn of holderCallbacks) fn(geo);
  holderCallbacks.length = 0;
});

function makeBreadboardTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f3f5f8'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#dc2626'; ctx.fillRect(14, 14, W-28, 4); ctx.fillRect(14, H-34, W-28, 4);
  ctx.fillStyle = '#2563eb'; ctx.fillRect(14, 34, W-28, 4); ctx.fillRect(14, H-16, W-28, 4);
  ctx.fillStyle = '#d6dce4'; ctx.fillRect(10, H/2-8, W-20, 16);
  ctx.fillStyle = '#202630';
  for (let x = 20; x < W - 20; x += 10)
    for (const y of [24,48,62,76,90,104,152,166,180,194,208,232]) ctx.fillRect(x, y, 4, 4);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeEstopTexture() {
  const S = 128;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d41b1b'; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(S/2, S/2, 34, 0.4, Math.PI * 1.7); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('STOP', S/2, S/2 + 7);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCeStickerTexture() {
  const S = 128;
  const c = document.createElement('canvas'); c.width = S; c.height = S;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1a1d22'; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#f1f5f9'; ctx.beginPath(); ctx.arc(S/2, S/2, 42, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#111827'; ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('CE', S/2, S/2 + 12);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function make18650Texture() {
  const W = 256, H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#14161a'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#d4d8df'; ctx.font = 'bold 16px monospace';
  ctx.fillText('INR 18650 3.7V', 42, 56);
  ctx.fillStyle = '#9aa2ae'; ctx.font = '12px monospace';
  ctx.fillText('3000mAh  LI-ION', 42, 80);
  ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0, 0, 12, H);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePurpleCardTexture() {
  const W = 256, H = 160;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#3b2478'); g.addColorStop(1, '#6a2c91');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#f1f5f9'; ctx.fillRect(18, 22, W - 36, 22);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
  for (let r = 8; r <= 24; r += 8) { ctx.beginPath(); ctx.arc(204, 110, r, -0.7, 0.7); ctx.stroke(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeServoLabelTexture(name) {
  const W = 256, H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#16191f'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, W - 16, H - 16);
  ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(name, W/2, 58);
  ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 16px monospace';
  ctx.fillText('METAL GEAR · HIGH TORQUE', W/2, 92);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const sharedBBTex = makeBreadboardTexture();
const sharedEstopTex = makeEstopTexture();
const sharedCeTex = makeCeStickerTexture();
const shared18650Tex = make18650Texture();
const sharedCardTex = makePurpleCardTexture();

function createBarrelRollerGeo() {
  const pts = [
    new THREE.Vector2(0.0022, -0.0092),
    new THREE.Vector2(0.0044, -0.0074),
    new THREE.Vector2(0.0056, -0.0032),
    new THREE.Vector2(0.0060,  0.0000),
    new THREE.Vector2(0.0056,  0.0032),
    new THREE.Vector2(0.0044,  0.0074),
    new THREE.Vector2(0.0022,  0.0092)
  ];
  return new THREE.LatheGeometry(pts, 14);
}
const sharedRollerGeo = createBarrelRollerGeo();

function createNotchedAcrylicDeckGeo() {
  const s = new THREE.Shape();
  const L = 0.124, W = 0.093, nw = 0.044, nd = 0.022;
  s.moveTo(-L + nw, -W);
  s.lineTo( L - nw, -W);
  s.lineTo( L - nw, -W + nd);
  s.lineTo( L,      -W + nd);
  s.lineTo( L,       W - nd);
  s.lineTo( L - nw,  W - nd);
  s.lineTo( L - nw,  W);
  s.lineTo(-L + nw,  W);
  s.lineTo(-L + nw,  W - nd);
  s.lineTo(-L,       W - nd);
  s.lineTo(-L,      -W + nd);
  s.lineTo(-L + nw, -W + nd);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: true, bevelThickness: 0.0006, bevelSize: 0.0006, bevelSegments: 2 });
  geo.rotateX(Math.PI / 2);
  return geo;
}
const sharedDeckGeo = createNotchedAcrylicDeckGeo();

export function createRealisticRobot(scene, opts = {}) {
  const root = new THREE.Group();
  scene.add(root);

  const skin = SKINS[opts.skin || 'workshop'] || SKINS.workshop;
  const teamAccent = opts.team === 'yellow' ? 0xf2b71d : 0x2b74c7;

  const acrylicMat  = new THREE.MeshPhysicalMaterial({ color: skin.deckColor, transparent: true, opacity: skin.deckOpacity, roughness: 0.05, metalness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.04 });
  const acrylicEdge = new THREE.LineBasicMaterial({ color: skin.edgeColor, transparent: true, opacity: 0.50 });
  const wheelRimMat = new THREE.MeshStandardMaterial({ color: skin.wheelRim, roughness: 0.30, metalness: 0.12 });
  const ttBodyMat   = new THREE.MeshStandardMaterial({ color: skin.ttBody, roughness: 0.35, metalness: 0.08 });
  const rubberMat   = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.90, metalness: 0.04 });
  const chromeMat   = new THREE.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.08, metalness: 0.98 });
  const aluMat      = new THREE.MeshStandardMaterial({ color: 0xc5ced8, roughness: 0.24, metalness: 0.88 });
  const darkMetal   = new THREE.MeshStandardMaterial({ color: 0x1b1f27, roughness: 0.38, metalness: 0.62 });
  const bronzePLA   = new THREE.MeshStandardMaterial({ color: skin.carriage, roughness: 0.44, metalness: 0.16 });
  const tealPLA     = new THREE.MeshStandardMaterial({ color: skin.holder, roughness: 0.36, metalness: 0.10 });
  const cyanClamp   = new THREE.MeshStandardMaterial({ color: skin.clamp, roughness: 0.38, metalness: 0.10 });
  const purpleBrk   = new THREE.MeshStandardMaterial({ color: skin.bracket, roughness: 0.38, metalness: 0.10 });
  const orangeFork  = new THREE.MeshStandardMaterial({ color: skin.fork, roughness: 0.36, metalness: 0.10 });
  const redHornMat  = new THREE.MeshStandardMaterial({ color: 0xd9262e, roughness: 0.22, metalness: 0.84 });
  const brassMat    = new THREE.MeshStandardMaterial({ color: 0xdca936, roughness: 0.22, metalness: 0.90 });
  const plaqueMat   = new THREE.MeshStandardMaterial({ color: skin.plaque || teamAccent, roughness: 0.34, metalness: 0.16 });
  const cupMatOff   = new THREE.MeshPhysicalMaterial({ color: 0xe8eff5, transparent: true, opacity: 0.82, roughness: 0.20, clearcoat: 0.6 });
  const cupMatOn    = new THREE.MeshPhysicalMaterial({ color: 0x18d88e, transparent: true, opacity: 0.92, roughness: 0.16, clearcoat: 0.7 });
  const vacLedMat   = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x000000, emissiveIntensity: 2.2 });
  const hoseMat     = new THREE.MeshPhysicalMaterial({ color: 0xc4ebff, transparent: true, opacity: 0.66, roughness: 0.14 });

  function add(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }

  // 1. Notched Laser-Cut Acrylic Deck
  add(root, sharedDeckGeo, acrylicMat, -0.005, 0.047, 0);
  const deckEdges = new THREE.LineSegments(new THREE.EdgesGeometry(sharedDeckGeo, 25), acrylicEdge);
  deckEdges.position.set(-0.005, 0.047, 0);
  root.add(deckEdges);
  for (const bx of [-0.072, 0.062]) for (const bz of [-0.082, 0.082])
    add(root, new THREE.CylinderGeometry(0.0032, 0.0032, 0.009, 6), chromeMat, bx, 0.046, bz);

  // 2. 4× Yellow TT Motors + Slotted Aluminum L-Brackets + 9-Roller Barrel Mecanum Wheels
  const wheelGroups = [];
  for (const [wx, wz, idx] of [[0.078,0.098,0],[0.078,-0.098,1],[-0.082,0.098,2],[-0.082,-0.098,3]]) {
    const side = wz > 0 ? 1 : -1;
    add(root, new THREE.BoxGeometry(0.022, 0.022, 0.046), ttBodyMat, wx, 0.030, wz - side*0.022);
    add(root, new THREE.CylinderGeometry(0.0095, 0.0095, 0.019, 18), chromeMat, wx, 0.030, wz - side*0.049, Math.PI/2, 0, 0);
    add(root, new THREE.BoxGeometry(0.020, 0.006, 0.018), aluMat, wx, 0.042, wz - side*0.016);
    add(root, new THREE.BoxGeometry(0.020, 0.016, 0.003), aluMat, wx, 0.036, wz - side*0.008);
    add(root, new THREE.CylinderGeometry(0.0025, 0.0025, 0.014, 6), chromeMat, wx, 0.047, wz - side*0.016);
    add(root, new THREE.CylinderGeometry(0.0032, 0.0032, 0.024, 10), chromeMat, wx, 0.030, wz + side*0.002, Math.PI/2, 0, 0);

    const wg = new THREE.Group();
    wg.position.set(wx, 0.030, wz + side*0.007);
    root.add(wg); wheelGroups.push(wg);

    add(wg, new THREE.CylinderGeometry(0.0235, 0.0235, 0.004, 24), wheelRimMat, 0, 0,  0.0095, Math.PI/2, 0, 0);
    add(wg, new THREE.CylinderGeometry(0.0235, 0.0235, 0.004, 24), wheelRimMat, 0, 0, -0.0095, Math.PI/2, 0, 0);
    add(wg, new THREE.CylinderGeometry(0.0165, 0.0165, 0.017, 20), darkMetal, 0, 0, 0, Math.PI/2, 0, 0);
    add(wg, new THREE.CylinderGeometry(0.0095, 0.0095, 0.0245, 16), rubberMat, 0, 0, 0, Math.PI/2, 0, 0);
    add(wg, new THREE.CylinderGeometry(0.0045, 0.0045, 0.026, 6), brassMat, 0, 0, 0, Math.PI/2, 0, 0);

    for (let k = 0; k < 9; k++) {
      const a = k / 9 * Math.PI * 2;
      const rg = new THREE.Group();
      rg.position.set(Math.cos(a) * 0.0242, Math.sin(a) * 0.0242, 0); rg.rotation.z = a;
      const rHolder = new THREE.Group();
      rHolder.rotation.x = Math.PI / 2; rHolder.rotation.y = (idx === 0 || idx === 3) ? 0.785 : -0.785;
      const roller = new THREE.Mesh(sharedRollerGeo, rubberMat); roller.castShadow = true; roller.receiveShadow = true;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.021, 8), chromeMat);
      rHolder.add(roller, pin); rg.add(rHolder); wg.add(rg);
    }
  }

  // 3. Detailed Electronics matching your exact photo
  add(root, new THREE.BoxGeometry(0.148, 0.009, 0.056), new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.48 }), -0.010, 0.051, -0.006);
  add(root, new THREE.PlaneGeometry(0.146, 0.054), new THREE.MeshStandardMaterial({ map: sharedBBTex, roughness: 0.58 }), -0.010, 0.0558, -0.006, -Math.PI/2, 0, 0);
  add(root, new THREE.BoxGeometry(0.054, 0.0045, 0.026), darkMetal, -0.018, 0.059, -0.010);
  add(root, new THREE.BoxGeometry(0.018, 0.0032, 0.018), chromeMat, -0.034, 0.063, -0.010);
  add(root, new THREE.BoxGeometry(0.007, 0.0035, 0.009), chromeMat,  0.007, 0.062, -0.010);
  add(root, new THREE.BoxGeometry(0.046, 0.003, 0.0022), brassMat, -0.018, 0.0615, -0.021);
  add(root, new THREE.BoxGeometry(0.046, 0.003, 0.0022), brassMat, -0.018, 0.0615,  0.001);
  add(root, new THREE.SphereGeometry(0.0022, 8, 8), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2.8 }), 0.003, 0.063, -0.005);
  add(root, new THREE.BoxGeometry(0.020, 0.005, 0.016), new THREE.MeshStandardMaterial({ color: 0x0f756e, roughness: 0.4 }), 0.036, 0.059, -0.018);
  add(root, new THREE.BoxGeometry(0.011, 0.007, 0.011), aluMat, 0.036, 0.065, -0.018);
  add(root, new THREE.BoxGeometry(0.018, 0.005, 0.015), new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.4 }), 0.036, 0.059,  0.006);

  // Red-PCB 2.4" TFT LCD + Metallic SD Cage + Pin Header
  add(root, new THREE.BoxGeometry(0.074, 0.005, 0.046), new THREE.MeshStandardMaterial({ color: 0xc22525, roughness: 0.42 }), -0.055, 0.050, 0.052);
  add(root, new THREE.BoxGeometry(0.004, 0.004, 0.034), brassMat, -0.020, 0.053, 0.052);
  add(root, new THREE.BoxGeometry(0.018, 0.003, 0.024), aluMat, -0.088, 0.048, 0.052);
  if (opts.lcdTex) {
    add(root, new THREE.PlaneGeometry(0.056, 0.038), new THREE.MeshStandardMaterial({ map: opts.lcdTex, emissiveMap: opts.lcdTex, emissive: 0xffffff, emissiveIntensity: 0.62, roughness: 0.12 }), -0.057, 0.0532, 0.052, -Math.PI/2, 0, 0);
  } else {
    add(root, new THREE.BoxGeometry(0.056, 0.0015, 0.038), new THREE.MeshStandardMaterial({ color: teamAccent, emissive: teamAccent, emissiveIntensity: 0.35 }), -0.057, 0.0532, 0.052);
  }

  // Dual 18650 Pack with INR 18650 3.7V Cell Wraps + Mini 12V Vacuum Pump
  const cellMat = new THREE.MeshStandardMaterial({ map: shared18650Tex, roughness: 0.38, metalness: 0.12 });
  add(root, new THREE.BoxGeometry(0.078, 0.018, 0.042), rubberMat, 0.020, 0.057, 0.064);
  for (const bz of [0.054, 0.074]) {
    add(root, new THREE.CylinderGeometry(0.009, 0.009, 0.065, 18), cellMat, 0.020, 0.059, bz, 0, 0, Math.PI/2);
    add(root, new THREE.CylinderGeometry(0.004, 0.004, 0.069, 12), chromeMat, 0.020, 0.059, bz, 0, 0, Math.PI/2);
  }
  add(root, new THREE.CylinderGeometry(0.013, 0.013, 0.048, 20), aluMat, 0.032, 0.060, -0.058, 0, 0, Math.PI/2);
  add(root, new THREE.BoxGeometry(0.018, 0.024, 0.024), darkMetal, 0.058, 0.060, -0.058);
  add(root, new THREE.SphereGeometry(0.003, 10, 10), vacLedMat, 0.058, 0.074, -0.058);

  // Industrial Red E-Stop + Textured Purple Contactless Card Flap
  add(root, new THREE.BoxGeometry(0.028, 0.022, 0.028), darkMetal, -0.096, 0.058, 0.064);
  add(root, new THREE.CylinderGeometry(0.013, 0.013, 0.008, 18), new THREE.MeshStandardMaterial({ color: 0xf4ca1b, roughness: 0.35 }), -0.096, 0.071, 0.064);
  add(root, new THREE.CylinderGeometry(0.019, 0.016, 0.013, 24), new THREE.MeshStandardMaterial({ color: 0xd41b1b, roughness: 0.25 }), -0.096, 0.080, 0.064);
  add(root, new THREE.CircleGeometry(0.0185, 24), new THREE.MeshStandardMaterial({ map: sharedEstopTex, roughness: 0.28 }), -0.096, 0.0868, 0.064, -Math.PI/2, 0, 0);
  add(root, new THREE.BoxGeometry(0.0035, 0.044, 0.054), new THREE.MeshStandardMaterial({ map: sharedCardTex, roughness: 0.30 }), -0.110, 0.072, -0.048);

  function addWire(pts, r, color) {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 14, r, 6, false), new THREE.MeshStandardMaterial({ color, roughness: 0.42 }));
    m.castShadow = true; root.add(m);
  }
  addWire([[-0.018,0.060,-0.020],[0.008,0.092,-0.018],[0.034,0.060,-0.018]], 0.0012, 0xe8382c);
  addWire([[-0.014,0.060,-0.018],[0.012,0.086,-0.014],[0.036,0.060,-0.014]], 0.0012, 0xf2c522);
  addWire([[-0.010,0.060,-0.004],[0.012,0.084, 0.005],[0.034,0.060, 0.006]], 0.0012, 0x22c55e);
  addWire([[-0.028,0.060, 0.002],[-0.034,0.084, 0.024],[-0.020,0.054, 0.042]], 0.0012, 0x2d9bf0);
  addWire([[-0.024,0.060, 0.002],[-0.030,0.080, 0.028],[-0.020,0.054, 0.052]], 0.0012, 0xf97316);
  addWire([[-0.020,0.060, 0.002],[-0.026,0.076, 0.032],[-0.020,0.054, 0.060]], 0.0012, 0xa855f7);
  addWire([[ 0.016,0.062, 0.044],[-0.036,0.092, 0.055],[-0.088,0.064, 0.058]], 0.0014, 0xef4444);
  addWire([[ 0.016,0.062, 0.048],[-0.036,0.085, 0.060],[-0.088,0.064, 0.064]], 0.0014, 0x1e293b);
  addWire([[ 0.038,0.060,-0.018],[0.058,0.088,-0.008],[0.074,0.072, 0.000]], 0.0013, 0x3b82f6);

  // 4. µDelta 1st Gen Vertical Lift Tower (NEMA 17 + CE sticker + Chrome Rods + GT2 Belt)
  const towerX = 0.104;
  add(root, new THREE.BoxGeometry(0.042, 0.042, 0.042), darkMetal, towerX - 0.030, 0.068, 0);
  add(root, new THREE.BoxGeometry(0.0426, 0.015, 0.0426), aluMat, towerX - 0.030, 0.068, 0);
  add(root, new THREE.PlaneGeometry(0.016, 0.016), new THREE.MeshStandardMaterial({ map: sharedCeTex, roughness: 0.4 }), towerX - 0.030, 0.0895, 0.005, -Math.PI/2, 0, 0);
  add(root, new THREE.CylinderGeometry(0.007, 0.007, 0.014, 20), aluMat, towerX + 0.002, 0.068, 0, 0, 0, Math.PI/2);
  add(root, new THREE.CylinderGeometry(0.007, 0.007, 0.014, 20), aluMat, towerX + 0.002, 0.328, 0, 0, 0, Math.PI/2);
  add(root, new THREE.BoxGeometry(0.002, 0.260, 0.006), rubberMat, towerX + 0.006, 0.198,  0.0065);
  add(root, new THREE.BoxGeometry(0.002, 0.260, 0.006), rubberMat, towerX + 0.006, 0.198, -0.0065);
  add(root, new THREE.CylinderGeometry(0.004, 0.004, 0.295, 20), chromeMat, towerX, 0.1925,  0.024);
  add(root, new THREE.CylinderGeometry(0.004, 0.004, 0.295, 20), chromeMat, towerX, 0.1925, -0.024);
  add(root, new THREE.BoxGeometry(0.024, 0.014, 0.068), bronzePLA, towerX, 0.343, 0);
  add(root, new THREE.BoxGeometry(0.028, 0.010, 0.068), bronzePLA, towerX, 0.049, 0);
  // Physical top & bottom mechanical limit-switch collars on guide rods (EXACT 350 mm max robot height)
  const limMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4, metalness: 0.25 });
  add(root, new THREE.CylinderGeometry(0.0058, 0.0058, 0.004, 14), limMat, towerX, 0.056,  0.024);
  add(root, new THREE.CylinderGeometry(0.0058, 0.0058, 0.004, 14), limMat, towerX, 0.056, -0.024);
  add(root, new THREE.CylinderGeometry(0.0058, 0.0058, 0.004, 14), limMat, towerX, 0.334,  0.024);
  add(root, new THREE.CylinderGeometry(0.0058, 0.0058, 0.004, 14), limMat, towerX, 0.334, -0.024);

  const carriageGroup = new THREE.Group();
  carriageGroup.position.set(towerX, 0.212, 0);
  root.add(carriageGroup);
  add(carriageGroup, new THREE.CylinderGeometry(0.0075, 0.0075, 0.044, 18), bronzePLA, 0, 0,  0.024);
  add(carriageGroup, new THREE.CylinderGeometry(0.0075, 0.0075, 0.044, 18), bronzePLA, 0, 0, -0.024);
  add(carriageGroup, new THREE.CylinderGeometry(0.0062, 0.0062, 0.048, 16), chromeMat, 0, 0,  0.024);
  add(carriageGroup, new THREE.CylinderGeometry(0.0062, 0.0062, 0.048, 16), chromeMat, 0, 0, -0.024);
  add(carriageGroup, new THREE.BoxGeometry(0.016, 0.008, 0.056), bronzePLA, 0.005,  0.016, 0);
  add(carriageGroup, new THREE.BoxGeometry(0.016, 0.008, 0.056), bronzePLA, 0.005, -0.016, 0);
  add(carriageGroup, new THREE.BoxGeometry(0.017, 0.0025, 0.017), rubberMat, 0, 0.010,  0.024);
  add(carriageGroup, new THREE.BoxGeometry(0.017, 0.0025, 0.017), rubberMat, 0, 0.010, -0.024);

  const holderGroup = new THREE.Group();
  carriageGroup.add(holderGroup);
  const holderFallback = add(holderGroup, new THREE.BoxGeometry(0.022, 0.016, 0.01715), tealPLA, 0.014, 0, 0);
  const attachSTL = (geo) => {
    const stlMesh = new THREE.Mesh(geo, tealPLA);
    stlMesh.scale.setScalar(0.001);
    stlMesh.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    stlMesh.position.set(0.013, 0, 0);
    stlMesh.castShadow = true; stlMesh.receiveShadow = true;
    holderGroup.remove(holderFallback); holderGroup.add(stlMesh);
  };
  if (cachedHolderGeo) attachSTL(cachedHolderGeo); else holderCallbacks.push(attachSTL);

  let mainHoseMesh = null;
  function updateMainHose() {
    if (mainHoseMesh) { root.remove(mainHoseMesh); mainHoseMesh.geometry.dispose(); }
    const carY = carriageGroup.position.y;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.066, 0.064, -0.058),
      new THREE.Vector3(0.075, (0.064 + carY)*0.5, -0.078),
      new THREE.Vector3(towerX + 0.050, carY + 0.012, -0.016)
    ]);
    mainHoseMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.0028, 7, false), hoseMat);
    root.add(mainHoseMesh);
  }
  updateMainHose();

  // 5. Coaxial Suction Plaque (with Servo Label Decal + 25T Horn Bolts + 608-2RS Bearings)
  const plaqueOffX = 0.101;
  add(carriageGroup, new THREE.CylinderGeometry(0.004, 0.004, 0.136, 18), chromeMat, 0.088, 0, 0, 0, 0, Math.PI/2);
  add(carriageGroup, new THREE.CylinderGeometry(0.0015, 0.0015, 0.022, 12), brassMat, plaqueOffX + 0.047, 0, 0, Math.PI/2, 0, 0);
  const forkMesh = add(carriageGroup, new THREE.CylinderGeometry(0.013, 0.013, 0.022, 24), orangeFork, plaqueOffX + 0.054, 0, 0, 0, 0, Math.PI/2);
  const hornMesh = add(carriageGroup, new THREE.CylinderGeometry(0.010, 0.010, 0.0045, 24), redHornMat, plaqueOffX + 0.067, 0, 0, 0, 0, Math.PI/2);

  const plaqueGroup = new THREE.Group();
  plaqueGroup.position.set(plaqueOffX, 0, 0);
  carriageGroup.add(plaqueGroup);

  const plaqueParts = [], boltMeshes = [], cupMeshes = [];
  const clampTop = new THREE.Group(), clampBot = new THREE.Group(), servoAsm = new THREE.Group();
  plaqueGroup.add(clampTop, clampBot, servoAsm);

  function rebuildPlaque(cfg) {
    for (const m of plaqueParts) plaqueGroup.remove(m);
    plaqueParts.length = 0; clampTop.clear(); clampBot.clear(); servoAsm.clear();
    boltMeshes.length = 0; cupMeshes.length = 0;

    const T = (cfg.plateTMm || 4) / 1000, cupR = ((cfg.cupDMm || 30)/2)/1000, cupH = (cfg.cupHMm || 26)/1000;
    plaqueParts.push(
      add(plaqueGroup, new THREE.BoxGeometry(0.154, T, 0.038), plaqueMat, 0, 0,  0.036),
      add(plaqueGroup, new THREE.BoxGeometry(0.154, T, 0.038), plaqueMat, 0, 0, -0.036),
      add(plaqueGroup, new THREE.BoxGeometry(0.042, T, 0.034), plaqueMat, -0.056, 0, 0),
      add(plaqueGroup, new THREE.BoxGeometry(0.042, T, 0.034), plaqueMat,  0.056, 0, 0)
    );
    for (const bx of [-0.026, 0.026]) {
      plaqueParts.push(
        add(plaqueGroup, new THREE.CylinderGeometry(0.011, 0.011, 0.007, 24), chromeMat, bx, 0, 0, 0, 0, Math.PI/2),
        add(plaqueGroup, new THREE.CylinderGeometry(0.0078, 0.0078, 0.0073, 20), rubberMat, bx, 0, 0, 0, 0, Math.PI/2),
        add(plaqueGroup, new THREE.CylinderGeometry(0.0054, 0.0054, 0.0076, 18), chromeMat, bx, 0, 0, 0, 0, Math.PI/2)
      );
    }
    for (const [grp, sgn] of [[clampTop, 1], [clampBot, -1]]) {
      add(grp, new THREE.BoxGeometry(0.070, 0.005, 0.044), cyanClamp, 0, sgn*(T/2 + 0.0025), 0);
      add(grp, new THREE.BoxGeometry(0.010, 0.012, 0.032), cyanClamp, -0.026, sgn*(T/2 + 0.008), 0);
      add(grp, new THREE.BoxGeometry(0.010, 0.012, 0.032), cyanClamp,  0.026, sgn*(T/2 + 0.008), 0);
    }
    for (const bx of [-0.029, 0.029]) for (const bz of [-0.017, 0.017]) {
      const bm = add(plaqueGroup, new THREE.CylinderGeometry(0.0017, 0.0017, T + 0.016, 10), chromeMat, bx, 0, bz);
      plaqueParts.push(bm); boltMeshes.push(bm);
    }

    const srv = SERVOS[cfg.servoKey || 'miuzei15'];
    const srvTex = makeServoLabelTexture(srv.name);
    const srvLabelMat = new THREE.MeshStandardMaterial({ map: srvTex, roughness: 0.35 });
    const brkX = 0.072;
    add(servoAsm, new THREE.BoxGeometry(0.006, 0.034, 0.056), purpleBrk, brkX, 0, srv.off*0.5);
    add(servoAsm, new THREE.BoxGeometry(0.020, 0.005, 0.012), purpleBrk, brkX - 0.010, T/2 + 0.0025, srv.off*0.5 + 0.024);
    add(servoAsm, new THREE.BoxGeometry(0.020, 0.005, 0.012), purpleBrk, brkX - 0.010, T/2 + 0.0025, srv.off*0.5 - 0.024);
    add(servoAsm, new THREE.BoxGeometry(srv.h, srv.d, srv.w), darkMetal, brkX + srv.h*0.42, 0, srv.off);
    add(servoAsm, new THREE.PlaneGeometry(srv.h*0.85, srv.w*0.80), srvLabelMat, brkX + srv.h*0.42, srv.d/2 + 0.0005, srv.off, -Math.PI/2, 0, 0);
    add(servoAsm, new THREE.BoxGeometry(0.003, srv.d, srv.w + 0.013), darkMetal, brkX + 0.004, 0, srv.off);
    add(servoAsm, new THREE.CylinderGeometry(0.003, 0.003, 0.009, 14), brassMat, brkX - 0.003, 0, 0, 0, 0, Math.PI/2);

    const cMat = cfg.vacuumOn ? cupMatOn : cupMatOff;
    // Compact 80 x 52 mm C-to-C span (outer 110 x 82 mm) so all 4 VASB30 Ø30mm cups seal cleanly on a 110mm stone face!
    for (const [cx, cz] of [[-0.040, 0.026],[0.040, 0.026],[-0.040, -0.026],[0.040, -0.026]]) {
      plaqueParts.push(add(plaqueGroup, new THREE.CylinderGeometry(0.0036, 0.0036, T + 0.008, 12), brassMat, cx, 0.002, cz));
      // VASB30 1.5-fold bellows silicone suction cup profile
      const stem = add(plaqueGroup, new THREE.CylinderGeometry(cupR*0.42, cupR*0.46, cupH*0.24, 18), cMat, cx, -(T/2 + cupH*0.12), cz);
      const b1   = add(plaqueGroup, new THREE.CylinderGeometry(cupR*0.46, cupR*0.86, cupH*0.26, 22), cMat, cx, -(T/2 + cupH*0.35), cz);
      const b2   = add(plaqueGroup, new THREE.CylinderGeometry(cupR*0.86, cupR*0.56, cupH*0.20, 22), cMat, cx, -(T/2 + cupH*0.57), cz);
      const lip  = add(plaqueGroup, new THREE.CylinderGeometry(cupR*0.56, cupR,      cupH*0.36, 24), cMat, cx, -(T/2 + cupH*0.82), cz);
      plaqueParts.push(stem, b1, b2, lip); cupMeshes.push(stem, b1, b2, lip);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx, T/2 + 0.005, cz),
        new THREE.Vector3((cx - 0.048)*0.5, T/2 + 0.018, cz*0.5),
        new THREE.Vector3(-0.048, T/2 + 0.008, 0)
      ]);
      const tm = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.0022, 6, false), hoseMat);
      plaqueGroup.add(tm); plaqueParts.push(tm);
    }
    plaqueParts.push(add(plaqueGroup, new THREE.BoxGeometry(0.018, 0.011, 0.024), darkMetal, -0.048, T/2 + 0.006, 0));
  }
  rebuildPlaque(opts);

  return {
    root, wheelGroups, carriageGroup, holderGroup, plaqueGroup,
    forkMesh, hornMesh, clampTop, clampBot, servoAsm, boltMeshes, cupMeshes,
    vacLedMat, cupMatOn, cupMatOff, plaqueOffX,
    rebuildPlaque, updateMainHose,
    setVacuumVisual(on) {
      const mat = on ? cupMatOn : cupMatOff;
      for (const cm of cupMeshes) cm.material = mat;
      vacLedMat.emissive.setHex(on ? 0x10b981 : 0x000000);
    },
    applySkin(skinKey, team) {
      const s = SKINS[skinKey] || SKINS.workshop;
      acrylicMat.color.setHex(s.deckColor); acrylicMat.opacity = s.deckOpacity;
      acrylicEdge.color.setHex(s.edgeColor);
      wheelRimMat.color.setHex(s.wheelRim);
      ttBodyMat.color.setHex(s.ttBody);
      bronzePLA.color.setHex(s.carriage);
      tealPLA.color.setHex(s.holder);
      cyanClamp.color.setHex(s.clamp);
      purpleBrk.color.setHex(s.bracket);
      orangeFork.color.setHex(s.fork);
      plaqueMat.color.setHex(s.plaque || (team === 'yellow' ? 0xf2b71d : 0x2b74c7));
    }
  };
}

export function createPamiVisuals(scene, team) {
  const g = new THREE.Group();
  scene.add(g);
  const col = team === 'blue' ? 0x2563eb : 0xeab308;
  const bodyMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.2 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e2, roughness: 0.2, metalness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.85 });
  const visorMat = new THREE.MeshStandardMaterial({ color: team === 'blue' ? 0x38bdf8 : 0xfef08a, emissive: team === 'blue' ? 0x0ea5e9 : 0xf59e0b, emissiveIntensity: 1.4 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.048, 0.082), bodyMat);
  chassis.position.y = 0.036; chassis.castShadow = true; chassis.receiveShadow = true;
  const helmet = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.036, 16), steelMat);
  helmet.position.set(0.008, 0.076, 0); helmet.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.010, 0.040), visorMat);
  visor.position.set(0.030, 0.076, 0);
  const plume = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.022, 0.008), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }));
  plume.position.set(-0.005, 0.102, 0); plume.castShadow = true;
  const wL = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.012, 16), darkMat);
  wL.rotation.x = Math.PI / 2; wL.position.set(0, 0.020,  0.046); wL.castShadow = true;
  const wR = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.012, 16), darkMat);
  wR.rotation.x = Math.PI / 2; wR.position.set(0, 0.020, -0.046); wR.castShadow = true;

  g.add(chassis, helmet, visor, plume, wL, wR);
  return { group: g, wheels: [wL, wR] };
}
