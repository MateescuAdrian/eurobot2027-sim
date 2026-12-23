import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

export const SERVOS = {
  mg996r:   { name:'MG996R',   stall:9.4,  work:5.5,  mass:55,  w:0.0407, d:0.0197, h:0.0429, off:0.01025 },
  ds3218:   { name:'DS3218',   stall:20.5, work:12.0, mass:60,  w:0.0400, d:0.0200, h:0.0405, off:0.0100  },
  mg92b:    { name:'MG92B',    stall:3.5,  work:2.0,  mass:13.8,w:0.0228, d:0.0120, h:0.0310, off:0.0057  },
  ad002:    { name:'AD002',    stall:2.0,  work:0.9,  mass:13.0,w:0.0228, d:0.0122, h:0.0285, off:0.0057  },
  generic6: { name:'6kg Servo',stall:6.0,  work:3.0,  mass:42.0,w:0.0380, d:0.0185, h:0.0380, off:0.0095  }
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
  ctx.fillStyle = '#f2f4f7'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e03e3e'; ctx.fillRect(14, 14, W-28, 4); ctx.fillRect(14, H-34, W-28, 4);
  ctx.fillStyle = '#2b72d6'; ctx.fillRect(14, 34, W-28, 4); ctx.fillRect(14, H-16, W-28, 4);
  ctx.fillStyle = '#d8dee6'; ctx.fillRect(10, H/2-8, W-20, 16);
  ctx.fillStyle = '#232933';
  for (let x = 20; x < W - 20; x += 10)
    for (const y of [24,48,62,76,90,104,152,166,180,194,208,232]) ctx.fillRect(x, y, 4, 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const sharedBBTex = makeBreadboardTexture();

export function createRealisticRobot(scene, opts = {}) {
  const teamAccent = opts.team === 'yellow' ? 0xf2b71d : 0x2b74c7;
  const root = new THREE.Group();
  scene.add(root);

  // Realistic PBR Materials
  const acrylicMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6f5ff, transparent: true, opacity: 0.30, roughness: 0.05, metalness: 0.04,
    clearcoat: 1.0, clearcoatRoughness: 0.04
  });
  const acrylicEdge = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.45 });
  const yellowTTMat = new THREE.MeshStandardMaterial({ color: 0xf4ca1b, roughness: 0.34, metalness: 0.05 });
  const rubberMat   = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92, metalness: 0.02 });
  const chromeMat   = new THREE.MeshStandardMaterial({ color: 0xeef3f8, roughness: 0.08, metalness: 0.98 });
  const aluMat      = new THREE.MeshStandardMaterial({ color: 0xc5ced8, roughness: 0.24, metalness: 0.88 });
  const darkMetal   = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.38, metalness: 0.62 });
  const bronzePLA   = new THREE.MeshStandardMaterial({ color: 0xa86f4c, roughness: 0.46, metalness: 0.14 });
  const tealPLA     = new THREE.MeshStandardMaterial({ color: 0x0ec292, roughness: 0.36, metalness: 0.08 });
  const cyanClamp   = new THREE.MeshStandardMaterial({ color: 0x249fb8, roughness: 0.38, metalness: 0.08 });
  const purpleBrk   = new THREE.MeshStandardMaterial({ color: 0x6f55c8, roughness: 0.38, metalness: 0.08 });
  const orangeFork  = new THREE.MeshStandardMaterial({ color: 0xed6f24, roughness: 0.36, metalness: 0.08 });
  const redHornMat  = new THREE.MeshStandardMaterial({ color: 0xd9262e, roughness: 0.22, metalness: 0.84 });
  const brassMat    = new THREE.MeshStandardMaterial({ color: 0xdca936, roughness: 0.22, metalness: 0.90 });
  const plaqueMat   = new THREE.MeshStandardMaterial({ color: teamAccent, roughness: 0.34, metalness: 0.14 });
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

  // 1. Acrylic Deck with visible machined edges + M3 hex screws & brass standoffs
  const deckGeo = new THREE.BoxGeometry(0.244, 0.005, 0.184);
  add(root, deckGeo, acrylicMat, -0.005, 0.044, 0);
  const deckEdges = new THREE.LineSegments(new THREE.EdgesGeometry(deckGeo), acrylicEdge);
  deckEdges.position.set(-0.005, 0.044, 0);
  root.add(deckEdges);
  for (const bx of [-0.115, -0.04, 0.04, 0.105]) for (const bz of [-0.082, 0.082]) {
    add(root, new THREE.CylinderGeometry(0.0028, 0.0028, 0.009, 6), chromeMat, bx, 0.045, bz);
  }

  // 2. 4× Detailed Yellow TT Gearmotors + 12-Roller Mecanum Wheels
  const wheelGroups = [];
  for (const [wx, wz, idx] of [[0.078,0.098,0],[0.078,-0.098,1],[-0.082,0.098,2],[-0.082,-0.098,3]]) {
    const side = wz > 0 ? 1 : -1;
    // TT yellow gearbox + aluminum L-bracket + brushed silver motor can
    add(root, new THREE.BoxGeometry(0.022, 0.022, 0.046), yellowTTMat, wx, 0.030, wz - side*0.022);
    add(root, new THREE.CylinderGeometry(0.0095, 0.0095, 0.019, 18), chromeMat, wx, 0.030, wz - side*0.049, Math.PI/2, 0, 0);
    add(root, new THREE.BoxGeometry(0.018, 0.006, 0.016), aluMat, wx, 0.042, wz - side*0.016);
    add(root, new THREE.CylinderGeometry(0.002, 0.002, 0.026, 8), chromeMat, wx, 0.030, wz - side*0.016);

    const wg = new THREE.Group();
    wg.position.set(wx, 0.030, wz + side*0.006);
    root.add(wg); wheelGroups.push(wg);
    add(wg, new THREE.CylinderGeometry(0.0245, 0.0245, 0.024, 24), yellowTTMat, 0, 0, 0, Math.PI/2, 0, 0);
    add(wg, new THREE.CylinderGeometry(0.012, 0.012, 0.028, 16), darkMetal, 0, 0, 0, Math.PI/2, 0, 0);
    add(wg, new THREE.CylinderGeometry(0.004, 0.004, 0.030, 12), chromeMat, 0, 0, 0, Math.PI/2, 0, 0);
    for (let k = 0; k < 10; k++) {
      const a = k / 10 * Math.PI * 2;
      const rg = new THREE.Group();
      rg.position.set(Math.cos(a)*0.0255, Math.sin(a)*0.0255, 0); rg.rotation.z = a;
      const rm = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.0175, 10), rubberMat);
      rm.rotation.x = Math.PI/2; rm.rotation.y = (idx===0||idx===3)?0.68:-0.68; rm.castShadow = true;
      rg.add(rm); wg.add(rg);
    }
  }

  // 3. Detailed Electronics (Breadboard, ESP32-WROOM-32, Heatsinked Driver, Live TFT LCD, 18650 Pack, Vacuum Pump, E-Stop)
  add(root, new THREE.BoxGeometry(0.148, 0.009, 0.056), new THREE.MeshStandardMaterial({ color: 0xf2f4f7, roughness: 0.48 }), -0.010, 0.051, -0.006);
  add(root, new THREE.PlaneGeometry(0.146, 0.054), new THREE.MeshStandardMaterial({ map: sharedBBTex, roughness: 0.58 }), -0.010, 0.0558, -0.006, -Math.PI/2, 0, 0);
  // ESP32-WROOM-32 with RF shield, USB port, gold header rows & glowing power LED
  add(root, new THREE.BoxGeometry(0.054, 0.0045, 0.026), darkMetal, -0.018, 0.059, -0.010);
  add(root, new THREE.BoxGeometry(0.018, 0.0032, 0.018), chromeMat, -0.034, 0.063, -0.010);
  add(root, new THREE.BoxGeometry(0.007, 0.0035, 0.009), chromeMat,  0.007, 0.062, -0.010);
  add(root, new THREE.BoxGeometry(0.046, 0.003, 0.0022), brassMat, -0.018, 0.0615, -0.021);
  add(root, new THREE.BoxGeometry(0.046, 0.003, 0.0022), brassMat, -0.018, 0.0615,  0.001);
  add(root, new THREE.SphereGeometry(0.0022, 8, 8), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2.8 }), 0.003, 0.063, -0.005);

  // Stepper Driver + Finned Aluminum Heatsink
  add(root, new THREE.BoxGeometry(0.020, 0.005, 0.016), new THREE.MeshStandardMaterial({ color: 0x0f756e, roughness: 0.4 }), 0.036, 0.059, -0.018);
  add(root, new THREE.BoxGeometry(0.011, 0.007, 0.011), aluMat, 0.036, 0.065, -0.018);

  // Red-PCB TFT LCD with Live Canvas Telemetry
  add(root, new THREE.BoxGeometry(0.072, 0.005, 0.046), new THREE.MeshStandardMaterial({ color: 0xc22525, roughness: 0.42 }), -0.055, 0.050, 0.052);
  if (opts.lcdTex) {
    add(root, new THREE.PlaneGeometry(0.056, 0.038), new THREE.MeshStandardMaterial({
      map: opts.lcdTex, emissiveMap: opts.lcdTex, emissive: 0xffffff, emissiveIntensity: 0.62, roughness: 0.12
    }), -0.055, 0.0532, 0.052, -Math.PI/2, 0, 0);
  } else {
    add(root, new THREE.BoxGeometry(0.056, 0.0015, 0.038), new THREE.MeshStandardMaterial({ color: teamAccent, emissive: teamAccent, emissiveIntensity: 0.35 }), -0.055, 0.0532, 0.052);
  }

  // Dual 18650 Battery Pack + 12V Mini Vacuum Pump + Status LED
  add(root, new THREE.BoxGeometry(0.076, 0.018, 0.042), rubberMat, 0.020, 0.057, 0.064);
  add(root, new THREE.CylinderGeometry(0.009, 0.009, 0.065, 16), darkMetal, 0.020, 0.059, 0.054, 0, 0, Math.PI/2);
  add(root, new THREE.CylinderGeometry(0.009, 0.009, 0.065, 16), darkMetal, 0.020, 0.059, 0.074, 0, 0, Math.PI/2);
  add(root, new THREE.CylinderGeometry(0.013, 0.013, 0.048, 20), aluMat, 0.032, 0.060, -0.058, 0, 0, Math.PI/2);
  add(root, new THREE.BoxGeometry(0.018, 0.024, 0.024), darkMetal, 0.058, 0.060, -0.058);
  add(root, new THREE.SphereGeometry(0.003, 10, 10), vacLedMat, 0.058, 0.074, -0.058);

  // Red E-Stop Mushroom Button + Purple Card Flap + Curved DuPont Wires
  add(root, new THREE.BoxGeometry(0.028, 0.022, 0.028), darkMetal, -0.096, 0.058, 0.064);
  add(root, new THREE.CylinderGeometry(0.013, 0.013, 0.008, 18), yellowTTMat, -0.096, 0.071, 0.064);
  add(root, new THREE.CylinderGeometry(0.019, 0.016, 0.013, 24), new THREE.MeshStandardMaterial({ color: 0xdd1e1e, roughness: 0.25 }), -0.096, 0.080, 0.064);
  add(root, new THREE.BoxGeometry(0.0035, 0.044, 0.054), new THREE.MeshStandardMaterial({ color: 0x52319e, roughness: 0.35 }), -0.110, 0.072, -0.048);

  function addWire(pts, r, color) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, r, 6, false), new THREE.MeshStandardMaterial({ color, roughness: 0.42 }));
    m.castShadow = true; root.add(m);
  }
  addWire([[-0.018,0.060,-0.018],[0.008,0.088,-0.016],[0.034,0.060,-0.018]], 0.0012, 0xe8382c);
  addWire([[-0.010,0.060,-0.004],[0.012,0.082, 0.005],[0.034,0.060, 0.008]], 0.0012, 0xf2c522);
  addWire([[-0.028,0.060, 0.004],[-0.040,0.078, 0.020],[-0.052,0.054, 0.032]], 0.0012, 0x2d9bf0);
  addWire([[ 0.016,0.062, 0.044],[-0.036,0.090, 0.055],[-0.088,0.064, 0.058]], 0.0014, 0x22c55e);

  // 4. µDelta 1st Gen Vertical Lift Tower (Detailed NEMA 17 + Chrome Rods + GT2 Belt)
  const towerX = 0.104;
  add(root, new THREE.BoxGeometry(0.042, 0.042, 0.042), darkMetal, towerX - 0.030, 0.068, 0);
  add(root, new THREE.BoxGeometry(0.0426, 0.015, 0.0426), aluMat, towerX - 0.030, 0.068, 0);
  for (const sy of [-0.015, 0.015]) for (const sz of [-0.015, 0.015])
    add(root, new THREE.CylinderGeometry(0.002, 0.002, 0.044, 8), chromeMat, towerX - 0.030, 0.068 + sy, sz, 0, 0, Math.PI/2);
  add(root, new THREE.CylinderGeometry(0.007, 0.007, 0.014, 20), aluMat, towerX + 0.002, 0.068, 0, 0, 0, Math.PI/2);
  add(root, new THREE.CylinderGeometry(0.007, 0.007, 0.014, 20), aluMat, towerX + 0.002, 0.415, 0, 0, 0, Math.PI/2);
  add(root, new THREE.BoxGeometry(0.002, 0.348, 0.006), rubberMat, towerX + 0.006, 0.241,  0.0065);
  add(root, new THREE.BoxGeometry(0.002, 0.348, 0.006), rubberMat, towerX + 0.006, 0.241, -0.0065);
  add(root, new THREE.CylinderGeometry(0.004, 0.004, 0.390, 20), chromeMat, towerX, 0.240,  0.024);
  add(root, new THREE.CylinderGeometry(0.004, 0.004, 0.390, 20), chromeMat, towerX, 0.240, -0.024);
  add(root, new THREE.BoxGeometry(0.024, 0.014, 0.068), bronzePLA, towerX, 0.432, 0);
  add(root, new THREE.BoxGeometry(0.028, 0.010, 0.068), bronzePLA, towerX, 0.049, 0);

  // Moving µDelta Carriage + LM8UU Bearings + Real uDelta_eM4_M5_Holder.stl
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

  // Dynamic Silicone Main Vacuum Hose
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

  // 5. Split-Sandwich Coaxial Suction Plaque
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

    const T = (cfg.plateTMm || 4) / 1000, cupR = ((cfg.cupDMm || 25)/2)/1000, cupH = (cfg.cupHMm || 18)/1000;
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

    const srv = SERVOS[cfg.servoKey || 'mg996r'];
    const brkX = 0.072;
    add(servoAsm, new THREE.BoxGeometry(0.006, 0.034, 0.056), purpleBrk, brkX, 0, srv.off*0.5);
    add(servoAsm, new THREE.BoxGeometry(0.020, 0.005, 0.012), purpleBrk, brkX - 0.010, T/2 + 0.0025, srv.off*0.5 + 0.024);
    add(servoAsm, new THREE.BoxGeometry(0.020, 0.005, 0.012), purpleBrk, brkX - 0.010, T/2 + 0.0025, srv.off*0.5 - 0.024);
    add(servoAsm, new THREE.BoxGeometry(srv.h, srv.d, srv.w), darkMetal, brkX + srv.h*0.42, 0, srv.off);
    add(servoAsm, new THREE.BoxGeometry(0.003, srv.d, srv.w + 0.013), darkMetal, brkX + 0.004, 0, srv.off);
    add(servoAsm, new THREE.CylinderGeometry(0.003, 0.003, 0.009, 14), brassMat, brkX - 0.003, 0, 0, 0, 0, Math.PI/2);

    const cMat = cfg.vacuumOn ? cupMatOn : cupMatOff;
    for (const [cx, cz] of [[-0.056, 0.038],[0.056, 0.038],[-0.056, -0.038],[0.056, -0.038]]) {
      plaqueParts.push(add(plaqueGroup, new THREE.CylinderGeometry(0.0036, 0.0036, T + 0.008, 12), brassMat, cx, 0.002, cz));
      const c1 = add(plaqueGroup, new THREE.CylinderGeometry(cupR*0.64, cupR*0.64, cupH*0.45, 20), cMat, cx, -(T/2 + cupH*0.26), cz);
      const c2 = add(plaqueGroup, new THREE.CylinderGeometry(cupR*0.52, cupR, cupH*0.76, 22), cMat, cx, -(T/2 + cupH*0.62), cz);
      plaqueParts.push(c1, c2); cupMeshes.push(c1, c2);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx, T/2 + 0.005, cz),
        new THREE.Vector3((cx - 0.048)*0.5, T/2 + 0.020, cz*0.5),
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
    setTeamColor(team) {
      plaqueMat.color.setHex(team === 'yellow' ? 0xf2b71d : 0x2b74c7);
    }
  };
}
