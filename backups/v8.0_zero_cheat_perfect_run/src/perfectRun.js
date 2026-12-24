// Zero-Cheat Autonomous "Perfect Run" Controller for Eurobot Junior 2027
// STRICT NO-CHEAT GUARANTEE:
// - NEVER modifies Rapier bodies directly (no setTranslation, no setRotation, no snap-grab, no snap-place).
// - Outputs ONLY human-equivalent robot commands: { fwd, str, rot, liftDir, flipDir, wantVac }.
// - Uses the exact same player speed (0.54 m/s), acceleration, uDelta lift (155 mm/s),
//   rail limits (0-322 mm), flip speed (140 deg/s), and real VASB30 4-cup vacuum seal check.
// - Stays strictly inside Blue's own half (X >= -0.14 m).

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
    this.taskLabel = 'Idle — press Start Run';
    this.targetItem = null; // { kind: 'stone'|'grail', item }
    this.targetBuild = null;
    this.approachDir = { x: 1, z: 0, yaw: Math.PI };
    this.buildIdx = 0;
    this.completedTasks = [];
    this.plan = [
      { id: 't0', kind: 'tower', label: 'Tower #1 (Upright)', x: this.zones.towers[0].x, z: this.zones.towers[0].z, done: false },
      { id: 't1', kind: 'tower', label: 'Tower #2 (Upright)', x: this.zones.towers[1].x, z: this.zones.towers[1].z, done: false },
      { id: 't2', kind: 'tower', label: 'Tower #3 (Upright)', x: this.zones.towers[2].x, z: this.zones.towers[2].z, done: false },
      { id: 't3', kind: 'tower', label: 'Tower #4 (Upright)', x: this.zones.towers[3].x, z: this.zones.towers[3].z, done: false },
      { id: 'w0', kind: 'wall',  label: 'Wall #1 Stone 1/3',  x: this.zones.walls[0].x,  z: this.zones.walls[0].z, layer: 0, done: false },
      { id: 'w1', kind: 'wall',  label: 'Wall #1 Stone 2/3',  x: this.zones.walls[0].x,  z: this.zones.walls[0].z, layer: 1, done: false },
      { id: 'w2', kind: 'wall',  label: 'Wall #1 Stone 3/3',  x: this.zones.walls[0].x,  z: this.zones.walls[0].z, layer: 2, done: false },
      { id: 'th', kind: 'throne', label: 'Throne Return (+10)', x: this.zones.throne.x, z: this.zones.throne.z, done: false }
    ];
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

  // Convert desired world position & yaw into robot-local { fwd, str, rot } in [-1, 1]
  _driveCmd(state, tx, tz, desiredYaw, speedCap = 1.0) {
    const cx = Math.max(-0.14, Math.min(1.35, tx)); // Strictly own half (X >= -0.14)
    const cz = Math.max(-0.85, Math.min(0.85, tz));
    const dx = cx - state.rx;
    const dz = cz - state.rz;
    const dist = Math.hypot(dx, dz);

    const c = Math.cos(state.yaw);
    const s = Math.sin(state.yaw);
    // Invert world velocity mapping:
    // wx = vx*c + vz*s, wz = -vx*s + vz*c, with fwd -> vx, -str -> vz
    const localVx = dx * c - dz * s;
    const localVz = dx * s + dz * c;

    const gain = Math.min(1.0, Math.max(0.18, dist * 4.5)) * speedCap;
    const norm = Math.max(1e-4, Math.hypot(localVx, localVz));
    const fwd = dist > 0.008 ? (localVx / norm) * gain : 0;
    const str = dist > 0.008 ? (-localVz / norm) * gain : 0;

    let dyaw = desiredYaw - state.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const rot = Math.max(-1, Math.min(1, dyaw * 3.0));

    return { fwd, str, rot, arrived: dist < 0.020 && Math.abs(dyaw) < 0.07 };
  }

  _pickStone(state, stones) {
    let best = null, bestScore = 1e9;
    for (const st of stones) {
      const p = st.body.translation();
      // Only pick stones strictly on Blue's own half or neutral center
      if (p.x < -0.05) continue;
      // Skip stones already in our build zones
      const inTower = this.zones.towers.some(t => Math.hypot(p.x - t.x, p.z - t.z) < 0.17);
      const inWall  = this.zones.walls.some(w => Math.abs(p.x - w.x) < w.hx + 0.06 && Math.abs(p.z - w.z) < w.hz + 0.06);
      if (inTower || inWall) continue;
      // Prefer topmost quarry stones closest to robot
      const score = Math.hypot(p.x - state.rx, p.z - state.rz) - p.y * 2.5;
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

    // Endgame return to Blue Throne Room in the last 9.0 seconds
    if (state.timeLeft <= 9.0 && !state.carried && this.phase !== 'returnThrone') {
      this._setPhase('returnThrone', 'Endgame: Returning to Throne Room (+10)');
    }

    // Timeout safety if a real physics bump delayed pickup/drop
    if (this.phaseTime > 8.5 && this.phase !== 'returnThrone') {
      this.targetItem = null;
      this._setPhase('select', 'Re-planning next quarry stone');
    }

    let fwd = 0, str = 0, rot = 0, liftTarget = state.liftMm, flipTarget = state.flipDeg, wantVac = state.vacuumOn;

    if (this.phase === 'returnThrone') {
      wantVac = false;
      flipTarget = 0;
      liftTarget = 160;
      const d = this._driveCmd(state, this.zones.throne.x, this.zones.throne.z, Math.PI, 1.0);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this.plan[this.plan.length - 1].done = true;
        this.taskLabel = 'Parked in Throne Room (+10) — Holding';
      }
    } else if (this.phase === 'select') {
      wantVac = false;
      flipTarget = 0;
      liftTarget = 274; // Keep under 350 mm start height while travelling!
      if (this.buildIdx >= this.plan.length - 1) {
        this._setPhase('returnThrone', 'All objectives built — Returning to Throne Room');
      } else {
        const st = this._pickStone(state, stones);
        if (!st) {
          this._setPhase('returnThrone', 'No remaining stones — Returning to Throne Room');
        } else {
          this.targetItem = { kind: 'stone', item: st };
          this.targetBuild = this.plan[this.buildIdx];
          this._setPhase('stage', `Approaching quarry for ${this.targetBuild.label}`);
        }
      }
    } else if (this.phase === 'stage') {
      wantVac = false;
      flipTarget = 0;
      const sp = this.targetItem.item.body.translation();
      // Always approach from Blue's side or inward from top/bottom border
      let dirX = 1, dirZ = 0;
      if (Math.abs(sp.z) > 0.72) { dirX = 0; dirZ = sp.z > 0 ? -1 : 1; }
      const yaw = Math.atan2(dirZ, -dirX);
      liftTarget = Math.min(310, Math.max(185, (sp.y + 0.145) * 1000));
      const d = this._driveCmd(state, sp.x + dirX * 0.34, sp.z + dirZ * 0.34, yaw, 1.0);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this.approachDir = { x: dirX, z: dirZ, yaw };
        this._setPhase('align', `Aligning VASB30 cups over stone`);
      }
    } else if (this.phase === 'align') {
      wantVac = false;
      flipTarget = 0;
      const sp = this.targetItem.item.body.translation();
      const d = this._driveCmd(state, sp.x + this.approachDir.x * 0.205, sp.z + this.approachDir.z * 0.205, this.approachDir.yaw, 0.70);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) this._setPhase('lowerGrab', `Lowering plaque for real vacuum seal`);
    } else if (this.phase === 'lowerGrab') {
      const sp = this.targetItem.item.body.translation();
      const targetMm = Math.max(0, (sp.y + 0.055 + (state.cupHMm + state.plateTMm / 2) / 1000 - 0.076) * 1000);
      liftTarget = targetMm;
      wantVac = (this.phaseTime > 0.22);
      // Real vacuum seal check: wait until the ACTUAL physics loop sets state.carried!
      if (state.carried) {
        this._setPhase('liftClear', `Seal locked — Lifting stone`);
      } else if (this.phaseTime > 2.6) {
        wantVac = false;
        this._setPhase('select', 'Missed seal — Retrying cleanly');
      }
    } else if (this.phase === 'liftClear') {
      wantVac = true;
      liftTarget = 290;
      if (state.liftMm >= 270 || this.phaseTime > 1.4) {
        this._setPhase('carry', `Carrying to ${this.targetBuild.label}`);
      }
    } else if (this.phase === 'carry') {
      wantVac = true;
      liftTarget = 290;
      const d = this._driveCmd(state, this.targetBuild.x + 0.205, this.targetBuild.z, Math.PI, 1.0);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this._setPhase(this.targetBuild.kind === 'tower' ? 'flip' : 'lowerPlace',
          this.targetBuild.kind === 'tower' ? `Flipping Miuzei 15kg servo to 90°` : `Lowering stone onto ${this.targetBuild.label}`);
      }
    } else if (this.phase === 'flip') {
      wantVac = true;
      liftTarget = 285;
      flipTarget = 90;
      if (state.flipDeg >= 88.5) {
        this._setPhase('lowerPlace', `Setting upright stone for ${this.targetBuild.label}`);
      }
    } else if (this.phase === 'lowerPlace') {
      wantVac = true;
      if (this.targetBuild.kind === 'tower') {
        flipTarget = 90;
        liftTarget = 112; // Upright stone rests smoothly on table under real gravity!
      } else {
        flipTarget = 0;
        liftTarget = Math.min(310, 42 + (this.targetBuild.layer || 0) * 114);
      }
      if (Math.abs(state.liftMm - liftTarget) < 12 || this.phaseTime > 1.8) {
        // Real gravity release (zero snapping!)
        wantVac = false;
        this.targetBuild.done = true;
        this.completedTasks.push(this.targetBuild.label);
        this.buildIdx++;
        this._setPhase('retreat', `Released! Backing clear of ${this.targetBuild.label}`);
      }
    } else if (this.phase === 'retreat') {
      wantVac = false;
      fwd = -0.52;
      flipTarget = 0;
      liftTarget = 250;
      if (this.phaseTime > 0.72) {
        this._setPhase('select', 'Selecting next own-half stone');
      }
    }

    const liftDir = Math.abs(liftTarget - state.liftMm) > 2.0 ? Math.sign(liftTarget - state.liftMm) : 0;
    const flipDir = Math.abs(flipTarget - state.flipDeg) > 1.5 ? Math.sign(flipTarget - state.flipDeg) : 0;
    return { fwd, str, rot, liftDir, flipDir, wantVac };
  }
}
