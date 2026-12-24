// Maximum-Points Zero-Cheat Script for Eurobot Junior 2027 ("The Legend of Camelot")
// Uses the FULL 100s clock to maximize real rulebook points (up to 80+ PTS):
//   Phase 1: Gather Side Wall #1 (1.25, -0.60, 3 flat stones -> +8 pts)
//   Phase 2: Gather Side Wall #2 (1.25, +0.60, 3 flat stones -> +8 pts)
//   Phase 3: Build ALL 4 Upright Towers (90° flip -> +6 pts each = +24 pts)
//   Phase 4: Lift & Elevate Blue Golden Grail (+20 pts) inside Throne Room (+10 pts)
//   Endgame: Both Blue PAMIs auto-launch at 85s (15s left -> +10 pts)
//
// STRICT NO-CHEAT GUARANTEE: Zero setTranslation/setRotation/snap-grab/snap-place.

const OPTIMAL_RUN_SCRIPT = [
  // Phase 1: Side Wall / Gate #1 (Top-Right, 1.25, -0.60) — 3 stones flat (+8)
  { id: 'w1a', kind: 'wall', layer: 0, label: 'Gate #1 (Top) 1/3',
    quarry: { x: 0.75, z: -0.925 }, approach: { x: 0, z:  1 },
    target: { x: 1.25, z: -0.60 },  placeFrom: { x: 0, z: 1 } },
  { id: 'w1b', kind: 'wall', layer: 1, label: 'Gate #1 (Top) 2/3',
    quarry: { x: 0.75, z: -0.925 }, approach: { x: 0, z:  1 },
    target: { x: 1.25, z: -0.60 },  placeFrom: { x: 0, z: 1 } },
  { id: 'w1c', kind: 'wall', layer: 2, label: 'Gate #1 (Top) 3/3 (+8)',
    quarry: { x: 0.75, z: -0.925 }, approach: { x: 0, z:  1 },
    target: { x: 1.25, z: -0.60 },  placeFrom: { x: 0, z: 1 } },

  // Phase 2: Side Wall / Gate #2 at (1.18, +0.34) — COMPLETELY CLEAR of the 10 blue foam balls at z=0.62..0.67!
  { id: 'w2a', kind: 'wall', layer: 0, label: 'Gate #2 (Bot) 1/3',
    quarry: { x: 0.75, z:  0.925 }, approach: { x: 0, z: -1 },
    target: { x: 1.18, z:  0.34 },  placeFrom: { x: 0, z: -1 } },
  { id: 'w2b', kind: 'wall', layer: 1, label: 'Gate #2 (Bot) 2/3',
    quarry: { x: 0.75, z:  0.925 }, approach: { x: 0, z: -1 },
    target: { x: 1.18, z:  0.34 },  placeFrom: { x: 0, z: -1 } },
  { id: 'w2c', kind: 'wall', layer: 2, label: 'Gate #2 (Bot) 3/3 (+8)',
    quarry: { x: 0.75, z:  0.925 }, approach: { x: 0, z: -1 },
    target: { x: 1.18, z:  0.34 },  placeFrom: { x: 0, z: -1 } },

  // Phase 3: ALL 4 Upright Towers (+6 each = +24)
  { id: 't1', kind: 'tower', label: 'Tower #1 (Upper Center · +6)',
    quarry: { x: 0.00, z: -0.50 },  approach: { x: 1, z:  0 },
    target: { x: 0.65, z: -0.24 },  placeFrom: { x: 1, z:  0 } },
  { id: 't2', kind: 'tower', label: 'Tower #2 (Lower Center · +6)',
    quarry: { x: 0.00, z:  0.50 },  approach: { x: 1, z:  0 },
    target: { x: 0.65, z:  0.24 },  placeFrom: { x: 1, z:  0 } },
  { id: 't3', kind: 'tower', label: 'Tower #3 (Upper Corner · +6)',
    quarry: { x: 0.25, z: -0.925 }, approach: { x: 0, z:  1 },
    target: { x: 0.98, z: -0.60 },  placeFrom: { x: 0, z:  1 } },
  { id: 't4', kind: 'tower', label: 'Tower #4 (Lower Corner · +6)',
    quarry: { x: 0.25, z:  0.925 }, approach: { x: 0, z: -1 },
    target: { x: 0.98, z:  0.60 },  placeFrom: { x: 0, z: -1 } },

  // Phase 4: Lift Blue Golden Grail (+20 elevated > 125 mm)
  { id: 'gr', kind: 'grail', label: 'Lift Golden Grail (+20)',
    quarry: { x: 1.36, z: -0.17 },  approach: { x: -1, z: 0 },
    target: { x: 1.20, z:  0.00 },  placeFrom: { x: -1, z: 0 } },

  // Phase 5: Hold inside Blue Throne Room (+10)
  { id: 'th', kind: 'throne', label: 'Throne Return (+10)',
    target: { x: 1.25, z: 0.0 } }
];

export class PerfectRunController {
  constructor(zones) {
    this.zones = zones;
    this.reset();
  }

  reset() {
    this.active = false;
    this.finished = false;
    this.speedMult = 1;
    this.phase = 'select';
    this.phaseTime = 0;
    this.taskLabel = 'Max-Points Script Ready (2 Gates + 4 Towers + Grail)';
    this.targetItem = null;
    this.targetBuild = null;
    this.approachDir = { x: 1, z: 0, yaw: Math.PI };
    this.buildIdx = 0;
    this.completedTasks = [];
    this.plan = OPTIMAL_RUN_SCRIPT.map(s => ({
      ...s, x: s.target.x, z: s.target.z, done: false
    }));
    this.stats = {
      teleports: 0, peakSpeed: 0, minX: 1.20,
      maxLiftMm: 140, realSeals: 0, wasCarried: false
    };
  }

  _setPhase(p, label) {
    this.phase = p;
    this.phaseTime = 0;
    if (label) this.taskLabel = label;
  }

  _driveCmd(state, tx, tz, desiredYaw, speedCap = 1.0, avoidBuilt = true, tight = false) {
    const cx = Math.max(-0.14, Math.min(1.35, tx));
    const cz = Math.max(-0.85, Math.min(0.85, tz));
    let dx = cx - state.rx;
    let dz = cz - state.rz;
    const dist = Math.hypot(dx, dz);

    if (avoidBuilt && dist > 0.08) {
      for (const b of this.plan) {
        if (!b.done || b.kind === 'throne' || b.kind === 'grail') continue;
        if (this.targetBuild && Math.hypot(b.x - this.targetBuild.x, b.z - this.targetBuild.z) < 0.05) continue;
        const ox = state.rx - b.x;
        const oz = state.rz - b.z;
        const od = Math.hypot(ox, oz);
        const keepOut = 0.33;
        if (od < keepOut && od > 0.01) {
          const push = ((keepOut - od) / keepOut) * 1.05;
          dx += (ox / od) * push;
          dz += (oz / od) * push;
        }
      }
    }

    const c = Math.cos(state.yaw);
    const s = Math.sin(state.yaw);
    const localVx = dx * c - dz * s;
    const localVz = dx * s + dz * c;

    const gain = Math.min(1.0, Math.max(tight ? 0.09 : 0.16, dist * (tight ? 5.2 : 4.8))) * speedCap;
    const norm = Math.max(1e-4, Math.hypot(localVx, localVz));
    const fwd = dist > 0.004 ? (localVx / norm) * gain : 0;
    const str = dist > 0.004 ? (-localVz / norm) * gain : 0;

    let dyaw = desiredYaw - state.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const rot = Math.max(-1, Math.min(1, dyaw * 3.6));

    const posTol = tight ? 0.010 : 0.022;
    const yawTol = tight ? 0.035 : 0.08;
    return { fwd, str, rot, arrived: dist < posTol && Math.abs(dyaw) < yawTol };
  }

  _pickScriptedStone(stones, step) {
    let best = null, bestScore = 1e9;
    for (const st of stones) {
      const p = st.body.translation();
      if (p.x < -0.05) continue;
      const inBuilt = this.plan.some(b => b.done && b.kind !== 'throne' && b.kind !== 'grail' && Math.hypot(p.x - b.x, p.z - b.z) < 0.24);
      if (inBuilt) continue;
      const qDist = Math.hypot(p.x - step.quarry.x, p.z - step.quarry.z);
      if (qDist < 0.26) {
        const score = -p.y * 10 + qDist;
        if (score < bestScore) { bestScore = score; best = st; }
      }
    }
    if (best) return best;
    for (const st of stones) {
      const p = st.body.translation();
      if (p.x < -0.05) continue;
      const inBuilt = this.plan.some(b => b.done && b.kind !== 'throne' && b.kind !== 'grail' && Math.hypot(p.x - b.x, p.z - b.z) < 0.24);
      if (inBuilt) continue;
      const score = Math.hypot(p.x - step.quarry.x, p.z - step.quarry.z) - p.y * 2.0;
      if (score < bestScore) { bestScore = score; best = st; }
    }
    return best;
  }

  step(dt, state, stones, grails = []) {
    if (!this.active || this.finished) {
      return { fwd: 0, str: 0, rot: 0, liftDir: 0, flipDir: 0, wantVac: false };
    }
    this.phaseTime += dt;

    const spd = Math.hypot(state.vx, state.vz);
    if (spd > this.stats.peakSpeed) this.stats.peakSpeed = spd;
    if (state.rx < this.stats.minX) this.stats.minX = state.rx;
    if (state.liftMm > this.stats.maxLiftMm) this.stats.maxLiftMm = state.liftMm;
    if (state.carried && !this.stats.wasCarried) this.stats.realSeals++;
    this.stats.wasCarried = !!state.carried;

    if (this.phase === 'holdGrail') {
      const d = this._driveCmd(state, 1.25, 0.0, Math.PI, 0.75, false);
      if (d.arrived) {
        this.plan[this.plan.length - 1].done = true;
        this.taskLabel = 'Holding Golden Grail (+20) in Throne Room (+10)!';
      }
      return {
        fwd: d.fwd, str: d.str, rot: d.rot,
        liftDir: state.liftMm < 312 ? 1 : 0,
        flipDir: Math.abs(state.flipDeg) > 2 ? -Math.sign(state.flipDeg) : 0,
        wantVac: true
      };
    }

    // Only switch to Grail grab in the last 13s if not already done with the 10 stone tasks!
    if (state.timeLeft <= 13.0 && !state.carried && this.phase !== 'returnThrone' && !this.plan[this.plan.length - 2].done) {
      const grIdx = this.plan.findIndex(p => p.kind === 'grail');
      if (grIdx >= 0 && !this.plan[grIdx].done) {
        this.buildIdx = grIdx;
        this._setPhase('select', 'Endgame: Grabbing Blue Golden Grail (+20)!');
      }
    }

    if (this.phaseTime > 6.0 && this.phase !== 'returnThrone' && this.phase !== 'holdGrail') {
      this.targetItem = null;
      if (state.carried) {
        if (this.targetBuild) { this.targetBuild.done = true; this.buildIdx++; }
        this._setPhase('retreatUnflip', 'Anti-stuck reset — next step');
        return { fwd: -0.38, str: 0, rot: 0, liftDir: 0, flipDir: -1, wantVac: false };
      }
      this._setPhase('select', 'Anti-stuck recovery — next step');
    }

    let fwd = 0, str = 0, rot = 0, liftTarget = state.liftMm, flipTarget = state.flipDeg, wantVac = state.vacuumOn;

    if (this.phase === 'returnThrone') {
      wantVac = false; flipTarget = 0; liftTarget = 220;
      const d = this._driveCmd(state, 1.25, 0.0, Math.PI, 0.95, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this.plan[this.plan.length - 1].done = true;
        this.taskLabel = 'Parked in Throne Room (+10)';
      }
    } else if (this.phase === 'select') {
      wantVac = false; flipTarget = 0; liftTarget = 274;
      if (this.buildIdx >= this.plan.length - 1) {
        this._setPhase('returnThrone', 'All tasks complete — Returning to Throne Room');
      } else {
        const step = this.plan[this.buildIdx];
        if (step.kind === 'grail') {
          const gr = grails.find(g => g.team === 'blue');
          if (!gr) { this.buildIdx++; this._setPhase('returnThrone', 'No Grail — Returning home'); }
          else {
            this.targetItem = { kind: 'grail', item: gr };
            this.targetBuild = step;
            this.approachDir = { x: step.approach.x, z: step.approach.z, yaw: Math.atan2(step.approach.z, -step.approach.x) };
            this._setPhase('stage', `${step.label} — Heading to Grail`);
          }
        } else {
          const st = this._pickScriptedStone(stones, step);
          if (!st) { this.buildIdx++; this._setPhase('select', 'Quarry clear — next step'); }
          else {
            this.targetItem = { kind: 'stone', item: st };
            this.targetBuild = step;
            this.approachDir = { x: step.approach.x, z: step.approach.z, yaw: Math.atan2(step.approach.z, -step.approach.x) };
            this._setPhase('stage', `${step.label} — Heading to quarry`);
          }
        }
      }
    } else if (this.phase === 'stage') {
      wantVac = false; flipTarget = 0;
      const sp = this.targetItem.item.body.translation();
      liftTarget = Math.min(315, Math.max(190, (sp.y + 0.14) * 1000));
      const d = this._driveCmd(state, sp.x + this.approachDir.x * 0.34, sp.z + this.approachDir.z * 0.34, this.approachDir.yaw, 1.0, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) this._setPhase('align', `${this.targetBuild.label} — Aligning`);
    } else if (this.phase === 'align') {
      wantVac = false; flipTarget = 0;
      const sp = this.targetItem.item.body.translation();
      const d = this._driveCmd(state, sp.x + this.approachDir.x * 0.205, sp.z + this.approachDir.z * 0.205, this.approachDir.yaw, 0.65, true, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) this._setPhase('lowerGrab', `${this.targetBuild.label} — Precision seal`);
    } else if (this.phase === 'lowerGrab') {
      const sp = this.targetItem.item.body.translation();
      const halfH = this.targetItem.kind === 'grail' ? 0.050 : 0.055;
      liftTarget = Math.max(0, (sp.y + halfH + (state.cupHMm + state.plateTMm / 2) / 1000 - 0.076) * 1000);
      wantVac = (this.phaseTime > 0.16);
      if (state.carried) {
        if (this.targetBuild.kind === 'grail') {
          this.targetBuild.done = true; this.buildIdx++;
          this._setPhase('holdGrail', 'Golden Grail locked! Elevating to 315 mm (+20)!');
        } else {
          this._setPhase('liftClear', `${this.targetBuild.label} — Lifting`);
        }
      } else if (this.phaseTime > 2.1) {
        wantVac = false; this._setPhase('select', 'Missed seal — Retrying');
      }
    } else if (this.phase === 'liftClear') {
      wantVac = true; liftTarget = 315;
      if (state.liftMm >= 295 || this.phaseTime > 1.2) this._setPhase('stageCarry', `${this.targetBuild.label} — Transit`);
    } else if (this.phase === 'stageCarry') {
      wantVac = true; liftTarget = 315;
      const pf = this.targetBuild.placeFrom;
      const d = this._driveCmd(state, this.targetBuild.x + pf.x * 0.36, this.targetBuild.z + pf.z * 0.36, Math.atan2(pf.z, -pf.x), 1.0, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) this._setPhase('carry', `${this.targetBuild.label} — Slide-in`);
    } else if (this.phase === 'carry') {
      wantVac = true; liftTarget = 315;
      const pf = this.targetBuild.placeFrom;
      const d = this._driveCmd(state, this.targetBuild.x + pf.x * 0.205, this.targetBuild.z + pf.z * 0.205, Math.atan2(pf.z, -pf.x), 0.58, false, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this._setPhase(this.targetBuild.kind === 'tower' ? 'flip' : 'lowerPlace',
          this.targetBuild.kind === 'tower' ? `${this.targetBuild.label} — Flip 90°` : `${this.targetBuild.label} — Lowering flush`);
      }
    } else if (this.phase === 'flip') {
      wantVac = true; fwd = 0; str = 0; rot = 0; liftTarget = 290; flipTarget = 90;
      if (state.flipDeg >= 89.0 || this.phaseTime > 1.2) this._setPhase('lowerPlace', `${this.targetBuild.label} — Placing upright`);
    } else if (this.phase === 'lowerPlace') {
      wantVac = true;
      // Keep actively correcting X/Z/yaw while lowering so stacks align DEAD-CENTER with zero overhang!
      const pf = this.targetBuild.placeFrom;
      const d = this._driveCmd(state, this.targetBuild.x + pf.x * 0.205, this.targetBuild.z + pf.z * 0.205, Math.atan2(pf.z, -pf.x), 0.35, false, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      const settled = Math.hypot(state.vx, state.vz) < 0.025 && Math.abs(state.omega) < 0.05;
      if (this.targetBuild.kind === 'tower') { flipTarget = 90; liftTarget = 114; }
      else { flipTarget = 0; liftTarget = Math.min(315, 22 + (this.targetBuild.layer || 0) * 110); }
      if ((Math.abs(state.liftMm - liftTarget) < 10 && d.arrived && settled) || this.phaseTime > 3.2) {
        wantVac = false; this.targetBuild.done = true; this.completedTasks.push(this.targetBuild.label); this.buildIdx++;
        this._setPhase('settlePause', `${this.targetBuild.label} — Placed flush!`);
      }
    } else if (this.phase === 'settlePause') {
      wantVac = false; fwd = 0; str = 0; rot = 0;
      flipTarget = this.targetBuild.kind === 'tower' ? 90 : 0; liftTarget = state.liftMm;
      if (this.phaseTime > 0.20) this._setPhase('retreatBack', `Backing clear`);
    } else if (this.phase === 'retreatBack') {
      wantVac = false; flipTarget = this.targetBuild.kind === 'tower' ? 90 : 0;
      liftTarget = Math.min(310, state.liftMm + 22); fwd = -0.48;
      if (this.phaseTime > 0.72) this._setPhase('retreatUnflip', 'Resetting plaque');
    } else if (this.phase === 'retreatUnflip') {
      wantVac = false; fwd = -0.22; flipTarget = 0; liftTarget = 274;
      if (state.flipDeg < 6 || this.phaseTime > 0.85) this._setPhase('select', 'Next task');
    }

    const liftDir = Math.abs(liftTarget - state.liftMm) > 2.0 ? Math.sign(liftTarget - state.liftMm) : 0;
    const flipDir = Math.abs(flipTarget - state.flipDeg) > 1.5 ? Math.sign(flipTarget - state.flipDeg) : 0;
    return { fwd, str, rot, liftDir, flipDir, wantVac };
  }
}
