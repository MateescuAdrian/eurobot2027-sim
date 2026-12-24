// Pre-Made Optimal Zero-Cheat Script for Eurobot Junior 2027 ("The Legend of Camelot")
// STRICT NO-CHEAT GUARANTEE:
// - Pre-planned shortest-path choreography pairing each quarry directly with its closest rampart pad.
// - NEVER modifies Rapier bodies directly (no setTranslation, no setRotation, no snap-grab, no snap-place).
// - Outputs ONLY human-equivalent commands: { fwd, str, rot, liftDir, flipDir, wantVac }.
// - Exact player limits: <= 0.54 m/s drive, 155 mm/s uDelta lift (0-322 mm), 140 deg/s Miuzei 15kg flip,
//   real 4-cup VASB30 vacuum seal lock, dead-stop release, and straight-back retreat before unflipping.

const OPTIMAL_RUN_SCRIPT = [
  // Shortest-travel, zero-crossing quarry -> rampart pairs:
  // NOTE: approach vector points FROM stone TOWARD the robot (inside the table!).
  {
    id: 's1', kind: 'tower', label: '1. Tower #1 (Upper Corner · +6)',
    quarry: { x: 0.75, z: -0.925 }, approach: { x: 0, z:  1 }, // stand INSIDE table at z=-0.72!
    target: { x: 0.98, z: -0.60 },  placeFrom: { x: 1, z: 0 }
  },
  {
    id: 's2', kind: 'tower', label: '2. Tower #2 (Lower Corner · +6)',
    quarry: { x: 0.75, z:  0.925 }, approach: { x: 0, z: -1 }, // stand INSIDE table at z=+0.72!
    target: { x: 0.98, z:  0.60 },  placeFrom: { x: 1, z: 0 }
  },
  {
    id: 's3', kind: 'tower', label: '3. Tower #3 (Upper Center · +6)',
    quarry: { x: 0.00, z: -0.50 },  approach: { x: 1, z:  0 },
    target: { x: 0.65, z: -0.24 },  placeFrom: { x: 1, z: 0 }
  },
  {
    id: 's4', kind: 'tower', label: '4. Tower #4 (Lower Center · +6)',
    quarry: { x: 0.00, z:  0.50 },  approach: { x: 1, z:  0 },
    target: { x: 0.65, z:  0.24 },  placeFrom: { x: 1, z: 0 }
  },
  {
    id: 'w1', kind: 'wall', layer: 0, label: '5. Side Wall 1/3 (+1)',
    quarry: { x: 0.75, z: -0.925 }, approach: { x: 0, z:  1 },
    target: { x: 1.25, z: -0.60 },  placeFrom: { x: -1, z: 0 }
  },
  {
    id: 'w2', kind: 'wall', layer: 1, label: '6. Side Wall 2/3 (+1)',
    quarry: { x: 0.75, z: -0.925 }, approach: { x: 0, z:  1 },
    target: { x: 1.25, z: -0.60 },  placeFrom: { x: -1, z: 0 }
  },
  {
    id: 'w3', kind: 'wall', layer: 2, label: '7. Side Wall 3/3 (+6 Bonus)',
    quarry: { x: 0.25, z: -0.925 }, approach: { x: 0, z:  1 },
    target: { x: 1.25, z: -0.60 },  placeFrom: { x: -1, z: 0 }
  },
  {
    id: 'th', kind: 'throne', label: '8. Throne Return (+10)',
    target: { x: 1.25, z: 0.0 }
  }
];

export class PerfectRunController {
  constructor(zones) {
    this.zones = zones; // RAMPART_ZONES.blue
    this.reset();
  }

  reset() {
    this.active = false;
    this.finished = false;
    this.speedMult = 1;
    this.phase = 'select';
    this.phaseTime = 0;
    this.taskLabel = 'Pre-made Optimal Script ready — press Start Run';
    this.targetItem = null;
    this.targetBuild = null;
    this.approachDir = { x: 1, z: 0, yaw: Math.PI };
    this.buildIdx = 0;
    this.completedTasks = [];
    this.plan = OPTIMAL_RUN_SCRIPT.map(s => ({
      ...s,
      x: s.target.x,
      z: s.target.z,
      done: false
    }));
    this.stats = {
      teleports: 0,
      peakSpeed: 0,
      minX: 1.20,
      maxLiftMm: 140,
      realSeals: 0,
      wasCarried: false
    };
  }

  _setPhase(p, label) {
    this.phase = p;
    this.phaseTime = 0;
    if (label) this.taskLabel = label;
  }

  _driveCmd(state, tx, tz, desiredYaw, speedCap = 1.0, avoidBuilt = true) {
    const cx = Math.max(-0.14, Math.min(1.35, tx));
    const cz = Math.max(-0.85, Math.min(0.85, tz));
    let dx = cx - state.rx;
    let dz = cz - state.rz;
    const dist = Math.hypot(dx, dz);

    // Keep-out repulsion around already-built towers & walls so we never bump them!
    if (avoidBuilt && dist > 0.06) {
      for (const b of this.plan) {
        if (!b.done || b.kind === 'throne') continue;
        if (this.targetBuild && Math.hypot(b.x - this.targetBuild.x, b.z - this.targetBuild.z) < 0.05) continue;
        const ox = state.rx - b.x;
        const oz = state.rz - b.z;
        const od = Math.hypot(ox, oz);
        const keepOut = b.kind === 'tower' ? 0.36 : 0.38;
        if (od < keepOut && od > 0.01) {
          const push = ((keepOut - od) / keepOut) * 1.15;
          dx += (ox / od) * push;
          dz += (oz / od) * push;
        }
      }
    }

    const c = Math.cos(state.yaw);
    const s = Math.sin(state.yaw);
    const localVx = dx * c - dz * s;
    const localVz = dx * s + dz * c;

    const gain = Math.min(1.0, Math.max(0.14, dist * 4.4)) * speedCap;
    const norm = Math.max(1e-4, Math.hypot(localVx, localVz));
    const fwd = dist > 0.008 ? (localVx / norm) * gain : 0;
    const str = dist > 0.008 ? (-localVz / norm) * gain : 0;

    let dyaw = desiredYaw - state.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const rot = Math.max(-1, Math.min(1, dyaw * 3.2));

    return { fwd, str, rot, arrived: dist < 0.018 && Math.abs(dyaw) < 0.06 };
  }

  // Pick the TOPMOST stone at the scripted quarry coordinate (falls back to nearest safe own-half stone if depleted)
  _pickScriptedStone(stones, step) {
    let best = null, bestScore = 1e9;
    for (const st of stones) {
      const p = st.body.translation();
      if (p.x < -0.05) continue;
      const inBuilt = this.plan.some(b => b.done && b.kind !== 'throne' && Math.hypot(p.x - b.x, p.z - b.z) < 0.24);
      if (inBuilt) continue;
      const qDist = Math.hypot(p.x - step.quarry.x, p.z - step.quarry.z);
      if (qDist < 0.22) {
        const score = -p.y * 10 + qDist; // Strictly grab topmost layer first!
        if (score < bestScore) { bestScore = score; best = st; }
      }
    }
    if (best) return best;
    // Fallback to nearest available own-half quarry stone
    for (const st of stones) {
      const p = st.body.translation();
      if (p.x < -0.05) continue;
      const inBuilt = this.plan.some(b => b.done && b.kind !== 'throne' && Math.hypot(p.x - b.x, p.z - b.z) < 0.26);
      if (inBuilt) continue;
      const score = Math.hypot(p.x - step.quarry.x, p.z - step.quarry.z) - p.y * 2.0;
      if (score < bestScore) { bestScore = score; best = st; }
    }
    return best;
  }

  step(dt, state, stones) {
    if (!this.active || this.finished) {
      return { fwd: 0, str: 0, rot: 0, liftDir: 0, flipDir: 0, wantVac: false };
    }
    this.phaseTime += dt;

    // Live no-cheat audit telemetry
    const spd = Math.hypot(state.vx, state.vz);
    if (spd > this.stats.peakSpeed) this.stats.peakSpeed = spd;
    if (state.rx < this.stats.minX) this.stats.minX = state.rx;
    if (state.liftMm > this.stats.maxLiftMm) this.stats.maxLiftMm = state.liftMm;
    if (state.carried && !this.stats.wasCarried) this.stats.realSeals++;
    this.stats.wasCarried = !!state.carried;

    if (state.timeLeft <= 9.0 && !state.carried && this.phase !== 'returnThrone') {
      this._setPhase('returnThrone', 'Script Step 8: Returning to Throne Room (+10)');
    }
    if (this.phaseTime > 9.5 && this.phase !== 'returnThrone') {
      this.targetItem = null;
      this._setPhase('select', 'Re-syncing optimal script');
    }

    let fwd = 0, str = 0, rot = 0, liftTarget = state.liftMm, flipTarget = state.flipDeg, wantVac = state.vacuumOn;

    if (this.phase === 'returnThrone') {
      wantVac = false;
      flipTarget = 0;
      liftTarget = 220;
      const d = this._driveCmd(state, 1.25, 0.0, Math.PI, 0.92, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this.plan[this.plan.length - 1].done = true;
        this.taskLabel = 'Script Complete — Parked in Throne Room (+10)';
      }
    } else if (this.phase === 'select') {
      wantVac = false;
      flipTarget = 0;
      liftTarget = 274;
      if (this.buildIdx >= this.plan.length - 1) {
        this._setPhase('returnThrone', 'All script steps done — Returning to Throne Room');
      } else {
        const step = this.plan[this.buildIdx];
        const st = this._pickScriptedStone(stones, step);
        if (!st) {
          this._setPhase('returnThrone', 'No stones left — Returning to Throne Room');
        } else {
          this.targetItem = { kind: 'stone', item: st };
          this.targetBuild = step;
          this.approachDir = { x: step.approach.x, z: step.approach.z, yaw: Math.atan2(step.approach.z, -step.approach.x) };
          this._setPhase('stage', `${step.label} — Heading to quarry`);
        }
      }
    } else if (this.phase === 'stage') {
      wantVac = false;
      flipTarget = 0;
      const sp = this.targetItem.item.body.translation();
      const dirX = this.approachDir.x, dirZ = this.approachDir.z;
      const yaw = this.approachDir.yaw;
      liftTarget = Math.min(315, Math.max(195, (sp.y + 0.145) * 1000));
      const d = this._driveCmd(state, sp.x + dirX * 0.34, sp.z + dirZ * 0.34, yaw, 1.0, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) this._setPhase('align', `${this.targetBuild.label} — Aligning VASB30 cups`);
    } else if (this.phase === 'align') {
      wantVac = false;
      flipTarget = 0;
      const sp = this.targetItem.item.body.translation();
      const d = this._driveCmd(state, sp.x + this.approachDir.x * 0.205, sp.z + this.approachDir.z * 0.205, this.approachDir.yaw, 0.70, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) this._setPhase('lowerGrab', `${this.targetBuild.label} — Real vacuum seal`);
    } else if (this.phase === 'lowerGrab') {
      const sp = this.targetItem.item.body.translation();
      liftTarget = Math.max(0, (sp.y + 0.055 + (state.cupHMm + state.plateTMm / 2) / 1000 - 0.076) * 1000);
      wantVac = (this.phaseTime > 0.20);
      if (state.carried) {
        this._setPhase('liftClear', `${this.targetBuild.label} — Locked! Lifting`);
      } else if (this.phaseTime > 2.5) {
        wantVac = false;
        this._setPhase('select', 'Missed seal — Retrying step');
      }
    } else if (this.phase === 'liftClear') {
      wantVac = true;
      liftTarget = 315;
      if (state.liftMm >= 298 || this.phaseTime > 1.4) {
        this._setPhase('stageCarry', `${this.targetBuild.label} — Open lane transit`);
      }
    } else if (this.phase === 'stageCarry') {
      wantVac = true;
      liftTarget = 315;
      const pf = this.targetBuild.placeFrom;
      const stageX = this.targetBuild.x + pf.x * 0.42;
      const stageZ = this.targetBuild.z + pf.z * 0.42;
      const yaw = Math.atan2(pf.z, -pf.x);
      const d = this._driveCmd(state, stageX, stageZ, yaw, 0.96, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) this._setPhase('carry', `${this.targetBuild.label} — Final slide-in`);
    } else if (this.phase === 'carry') {
      wantVac = true;
      liftTarget = 315;
      const pf = this.targetBuild.placeFrom;
      const goalX = this.targetBuild.x + pf.x * 0.205;
      const goalZ = this.targetBuild.z + pf.z * 0.205;
      const yaw = Math.atan2(pf.z, -pf.x);
      const d = this._driveCmd(state, goalX, goalZ, yaw, 0.62, false);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this._setPhase(this.targetBuild.kind === 'tower' ? 'flip' : 'lowerPlace',
          this.targetBuild.kind === 'tower' ? `${this.targetBuild.label} — Flip 90°` : `${this.targetBuild.label} — Lowering`);
      }
    } else if (this.phase === 'flip') {
      wantVac = true;
      fwd = 0; str = 0; rot = 0;
      liftTarget = 290;
      flipTarget = 90;
      if (state.flipDeg >= 89.2) this._setPhase('lowerPlace', `${this.targetBuild.label} — Placing gently`);
    } else if (this.phase === 'lowerPlace') {
      wantVac = true;
      fwd = 0; str = 0; rot = 0;
      const settled = Math.hypot(state.vx, state.vz) < 0.020 && Math.abs(state.omega) < 0.04;
      if (this.targetBuild.kind === 'tower') {
        flipTarget = 90;
        liftTarget = 114;
      } else {
        flipTarget = 0;
        liftTarget = Math.min(315, 44 + (this.targetBuild.layer || 0) * 114);
      }
      const angleOk = this.targetBuild.kind !== 'tower' || state.flipDeg >= 89.2;
      if ((Math.abs(state.liftMm - liftTarget) < 6 && settled && angleOk) || this.phaseTime > 2.2) {
        wantVac = false;
        this.targetBuild.done = true;
        this.completedTasks.push(this.targetBuild.label);
        this.buildIdx++;
        this._setPhase('settlePause', `${this.targetBuild.label} — Settling`);
      }
    } else if (this.phase === 'settlePause') {
      wantVac = false;
      fwd = 0; str = 0; rot = 0;
      flipTarget = this.targetBuild.kind === 'tower' ? 90 : 0;
      liftTarget = state.liftMm;
      if (this.phaseTime > 0.28) this._setPhase('retreatBack', `Backing clear of ${this.targetBuild.label}`);
    } else if (this.phase === 'retreatBack') {
      wantVac = false;
      flipTarget = this.targetBuild.kind === 'tower' ? 90 : 0;
      liftTarget = Math.min(310, state.liftMm + 22);
      fwd = -0.40;
      if (this.phaseTime > 0.95) this._setPhase('retreatUnflip', `Resetting plaque horizontal`);
    } else if (this.phase === 'retreatUnflip') {
      wantVac = false;
      fwd = -0.18;
      flipTarget = 0;
      liftTarget = 274;
      if (state.flipDeg < 5 || this.phaseTime > 1.1) this._setPhase('select', 'Next optimal script step');
    }

    const liftDir = Math.abs(liftTarget - state.liftMm) > 2.0 ? Math.sign(liftTarget - state.liftMm) : 0;
    const flipDir = Math.abs(flipTarget - state.flipDeg) > 1.5 ? Math.sign(flipTarget - state.flipDeg) : 0;
    return { fwd, str, rot, liftDir, flipDir, wantVac };
  }
}
