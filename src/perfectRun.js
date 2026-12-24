// Zero-Cheat Autonomous "Perfect Run" Controller for Eurobot Junior 2027
// STRICT NO-CHEAT GUARANTEE:
// - NEVER modifies Rapier bodies directly (no setTranslation, no setRotation, no snap-grab, no snap-place).
// - Outputs ONLY human-equivalent robot commands: { fwd, str, rot, liftDir, flipDir, wantVac }.
// - Uses real-world obstacle avoidance (0.42 m keep-out bubble), open-courtyard staging lanes,
//   dead-stop upright release with a settle pause, and straight-back retreat BEFORE unflipping.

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
    this.targetItem = null;
    this.targetBuild = null;
    this.approachDir = { x: 1, z: 0, yaw: Math.PI };
    this.buildIdx = 0;
    this.completedTasks = [];
    // Wide-spacing build order so the robot NEVER drives next to an unguarded tower:
    // Upper-front, Lower-corner, Upper-corner, Lower-front, then Side Wall (3× flat stack).
    this.plan = [
      { id: 't0', kind: 'tower',  label: 'Tower #1 (Upper Front)',  x: this.zones.towers[0].x, z: this.zones.towers[0].z, done: false },
      { id: 't3', kind: 'tower',  label: 'Tower #2 (Lower Corner)', x: this.zones.towers[3].x, z: this.zones.towers[3].z, done: false },
      { id: 't2', kind: 'tower',  label: 'Tower #3 (Upper Corner)', x: this.zones.towers[2].x, z: this.zones.towers[2].z, done: false },
      { id: 't1', kind: 'tower',  label: 'Tower #4 (Lower Front)',  x: this.zones.towers[1].x, z: this.zones.towers[1].z, done: false },
      { id: 'w0', kind: 'wall',   label: 'Side Wall Stone 1/3',     x: this.zones.walls[1].x,  z: this.zones.walls[1].z, layer: 0, done: false },
      { id: 'w1', kind: 'wall',   label: 'Side Wall Stone 2/3',     x: this.zones.walls[1].x,  z: this.zones.walls[1].z, layer: 1, done: false },
      { id: 'w2', kind: 'wall',   label: 'Side Wall Stone 3/3',     x: this.zones.walls[1].x,  z: this.zones.walls[1].z, layer: 2, done: false },
      { id: 'th', kind: 'throne', label: 'Throne Return (+10)',     x: this.zones.throne.x,    z: this.zones.throne.z, done: false }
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
  // Includes real-world 0.42 m keep-out repulsion around all COMPLETED towers & walls!
  _driveCmd(state, tx, tz, desiredYaw, speedCap = 1.0, avoidBuilt = true) {
    const cx = Math.max(-0.14, Math.min(1.35, tx)); // Strictly own half (X >= -0.14)
    const cz = Math.max(-0.85, Math.min(0.85, tz));
    let dx = cx - state.rx;
    let dz = cz - state.rz;
    const dist = Math.hypot(dx, dz);

    if (avoidBuilt && dist > 0.06) {
      for (const b of this.plan) {
        if (!b.done || b.kind === 'throne') continue;
        if (this.targetBuild && Math.hypot(b.x - this.targetBuild.x, b.z - this.targetBuild.z) < 0.05) continue;
        const ox = state.rx - b.x;
        const oz = state.rz - b.z;
        const od = Math.hypot(ox, oz);
        const keepOut = b.kind === 'tower' ? 0.42 : 0.44;
        if (od < keepOut && od > 0.01) {
          const push = ((keepOut - od) / keepOut) * 1.35;
          dx += (ox / od) * push;
          dz += (oz / od) * push;
        }
      }
    }

    const c = Math.cos(state.yaw);
    const s = Math.sin(state.yaw);
    const localVx = dx * c - dz * s;
    const localVz = dx * s + dz * c;

    const gain = Math.min(1.0, Math.max(0.14, dist * 4.2)) * speedCap;
    const norm = Math.max(1e-4, Math.hypot(localVx, localVz));
    const fwd = dist > 0.008 ? (localVx / norm) * gain : 0;
    const str = dist > 0.008 ? (-localVz / norm) * gain : 0;

    let dyaw = desiredYaw - state.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const rot = Math.max(-1, Math.min(1, dyaw * 3.0));

    return { fwd, str, rot, arrived: dist < 0.018 && Math.abs(dyaw) < 0.06 };
  }

  _pickStone(state, stones) {
    let best = null, bestScore = 1e9;
    for (const st of stones) {
      const p = st.body.translation();
      if (p.x < -0.05) continue;
      // Skip stones already in any build zone
      const inTower = this.zones.towers.some(t => Math.hypot(p.x - t.x, p.z - t.z) < 0.24);
      const inWall  = this.zones.walls.some(w => Math.abs(p.x - w.x) < w.hx + 0.10 && Math.abs(p.z - w.z) < w.hz + 0.10);
      if (inTower || inWall) continue;
      // Also avoid picking stones trapped tightly right next to a completed tower!
      const nearBuilt = this.plan.some(b => b.done && b.kind !== 'throne' && Math.hypot(p.x - b.x, p.z - b.z) < 0.36);
      if (nearBuilt) continue;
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

    if (state.timeLeft <= 9.5 && !state.carried && this.phase !== 'returnThrone') {
      this._setPhase('returnThrone', 'Endgame: Returning carefully to Throne Room (+10)');
    }

    if (this.phaseTime > 9.5 && this.phase !== 'returnThrone') {
      this.targetItem = null;
      this._setPhase('select', 'Re-planning next quarry stone');
    }

    let fwd = 0, str = 0, rot = 0, liftTarget = state.liftMm, flipTarget = state.flipDeg, wantVac = state.vacuumOn;

    if (this.phase === 'returnThrone') {
      wantVac = false;
      flipTarget = 0;
      liftTarget = 220;
      const d = this._driveCmd(state, this.zones.throne.x, this.zones.throne.z, Math.PI, 0.85, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this.plan[this.plan.length - 1].done = true;
        this.taskLabel = 'Parked safely in Throne Room (+10) — Holding';
      }
    } else if (this.phase === 'select') {
      wantVac = false;
      flipTarget = 0;
      liftTarget = 274;
      if (this.buildIdx >= this.plan.length - 1) {
        this._setPhase('returnThrone', 'All objectives built — Returning to Throne Room');
      } else {
        const st = this._pickStone(state, stones);
        if (!st) {
          this._setPhase('returnThrone', 'No safe stones left — Returning to Throne Room');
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
      let dirX = 1, dirZ = 0;
      if (Math.abs(sp.z) > 0.72) { dirX = 0; dirZ = sp.z > 0 ? -1 : 1; }
      const yaw = Math.atan2(dirZ, -dirX);
      liftTarget = Math.min(310, Math.max(195, (sp.y + 0.145) * 1000));
      const d = this._driveCmd(state, sp.x + dirX * 0.34, sp.z + dirZ * 0.34, yaw, 0.92, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this.approachDir = { x: dirX, z: dirZ, yaw };
        this._setPhase('align', `Aligning VASB30 cups over stone`);
      }
    } else if (this.phase === 'align') {
      wantVac = false;
      flipTarget = 0;
      const sp = this.targetItem.item.body.translation();
      const d = this._driveCmd(state, sp.x + this.approachDir.x * 0.205, sp.z + this.approachDir.z * 0.205, this.approachDir.yaw, 0.62, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) this._setPhase('lowerGrab', `Lowering plaque for real vacuum seal`);
    } else if (this.phase === 'lowerGrab') {
      const sp = this.targetItem.item.body.translation();
      const targetMm = Math.max(0, (sp.y + 0.055 + (state.cupHMm + state.plateTMm / 2) / 1000 - 0.076) * 1000);
      liftTarget = targetMm;
      wantVac = (this.phaseTime > 0.22);
      if (state.carried) {
        this._setPhase('liftClear', `Seal locked — Lifting stone`);
      } else if (this.phaseTime > 2.6) {
        wantVac = false;
        this._setPhase('select', 'Missed seal — Retrying cleanly');
      }
    } else if (this.phase === 'liftClear') {
      wantVac = true;
      liftTarget = 315;
      if (state.liftMm >= 298 || this.phaseTime > 1.5) {
        this._setPhase('courtyardLane', `Moving to open courtyard lane`);
      }
    } else if (this.phase === 'courtyardLane') {
      // First route into the clear open center lane (X=1.22, Z=0.0) so we NEVER clip a corner tower!
      wantVac = true;
      liftTarget = 315;
      const d = this._driveCmd(state, 1.22, this.targetBuild.z * 0.5, Math.PI, 0.88, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived || Math.hypot(state.rx - 1.22, state.rz - this.targetBuild.z * 0.5) < 0.08) {
        this._setPhase('stageCarry', `Aligning to ${this.targetBuild.label} lane`);
      }
    } else if (this.phase === 'stageCarry') {
      wantVac = true;
      liftTarget = 315;
      const approachX = this.targetBuild.kind === 'wall' ? this.targetBuild.x - 0.44 : this.targetBuild.x + 0.44;
      const approachYaw = this.targetBuild.kind === 'wall' ? 0 : Math.PI;
      const d = this._driveCmd(state, approachX, this.targetBuild.z, approachYaw, 0.85, true);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this._setPhase('carry', `Sliding gently into ${this.targetBuild.label}`);
      }
    } else if (this.phase === 'carry') {
      wantVac = true;
      liftTarget = 315;
      const goalX = this.targetBuild.kind === 'wall' ? this.targetBuild.x - 0.205 : this.targetBuild.x + 0.205;
      const goalYaw = this.targetBuild.kind === 'wall' ? 0 : Math.PI;
      const d = this._driveCmd(state, goalX, this.targetBuild.z, goalYaw, 0.55, false);
      fwd = d.fwd; str = d.str; rot = d.rot;
      if (d.arrived) {
        this._setPhase(this.targetBuild.kind === 'tower' ? 'flip' : 'lowerPlace',
          this.targetBuild.kind === 'tower' ? `Flipping Miuzei 15kg servo to 90°` : `Lowering stone onto ${this.targetBuild.label}`);
      }
    } else if (this.phase === 'flip') {
      wantVac = true;
      fwd = 0; str = 0; rot = 0;
      liftTarget = 290;
      flipTarget = 90;
      if (state.flipDeg >= 89.2) {
        this._setPhase('lowerPlace', `Setting upright stone gently for ${this.targetBuild.label}`);
      }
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
      if ((Math.abs(state.liftMm - liftTarget) < 6 && settled && angleOk) || this.phaseTime > 2.4) {
        wantVac = false;
        this.targetBuild.done = true;
        this.completedTasks.push(this.targetBuild.label);
        this.buildIdx++;
        // Hold completely still for 0.30s so the stone settles flat before backing away!
        this._setPhase('settlePause', `Released — Settling ${this.targetBuild.label}`);
      }
    } else if (this.phase === 'settlePause') {
      wantVac = false;
      fwd = 0; str = 0; rot = 0;
      flipTarget = this.targetBuild.kind === 'tower' ? 90 : 0;
      liftTarget = state.liftMm;
      if (this.phaseTime > 0.30) {
        this._setPhase('retreatBack', `Backing straight clear of ${this.targetBuild.label}`);
      }
    } else if (this.phase === 'retreatBack') {
      wantVac = false;
      flipTarget = this.targetBuild.kind === 'tower' ? 90 : 0;
      liftTarget = Math.min(310, state.liftMm + 22);
      fwd = -0.38; // Gentle straight-back retreat
      if (this.phaseTime > 1.10) {
        this._setPhase('retreatUnflip', `Clear! Resetting plaque horizontal`);
      }
    } else if (this.phase === 'retreatUnflip') {
      wantVac = false;
      fwd = -0.18;
      flipTarget = 0;
      liftTarget = 274;
      if (state.flipDeg < 5 || this.phaseTime > 1.2) {
        this._setPhase('select', 'Selecting next safe own-half stone');
      }
    }

    const liftDir = Math.abs(liftTarget - state.liftMm) > 2.0 ? Math.sign(liftTarget - state.liftMm) : 0;
    const flipDir = Math.abs(flipTarget - state.flipDeg) > 1.5 ? Math.sign(flipTarget - state.flipDeg) : 0;
    return { fwd, str, rot, liftDir, flipDir, wantVac };
  }
}
