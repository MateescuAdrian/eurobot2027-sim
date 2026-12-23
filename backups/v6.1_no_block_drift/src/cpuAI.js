import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

// Smart 1v1 Autonomous CPU Opponent for Eurobot Junior 2027 ("The Legend of Camelot")
// - 2-stage quarry approach + exact plaque centering
// - Real lower -> vacuum seal -> lift -> carry -> flip 90 deg -> gentle lower -> stand Tower upright!
// - Returns to Throne Room in final 9 seconds for +10 Return of the King bonus
export class CpuOpponent {
  constructor(robotVis, team, difficulty, world, rampartZones) {
    this.vis = robotVis;
    this.team = team;
    this.diff = difficulty; // 'easy' | 'medium' | 'pro'
    this.zones = rampartZones[team];
    this.world = world;

    const dir = team === 'blue' ? 1 : -1;
    this.x = 1.20 * dir;
    this.z = 0.0;
    this.yaw = team === 'blue' ? Math.PI : 0.0;
    this.liftMm = 160;
    this.flipDeg = 0;
    this.vacuumOn = false;
    this.wheelAng = 0;

    this.maxSpeed = difficulty === 'pro' ? 0.56 : (difficulty === 'medium' ? 0.42 : 0.30);
    this.pauseTime = difficulty === 'pro' ? 0.08 : (difficulty === 'medium' ? 0.25 : 0.55);

    this.aiState = 'selectStone';
    this.timer = 0.2;
    this.stateElapsed = 0;
    this.targetStone = null;
    this.targetSpot = null;
    this.spotIdx = 0;
    this.carried = null;

    this.chassisBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.x, 0, this.z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.115, 0.042, 0.098).setTranslation(-0.005, 0.046, 0).setFriction(0.25).setRestitution(0.0), this.chassisBody);
  }

  destroy(scene) {
    this.release();
    scene.remove(this.vis.root);
    this.world.removeRigidBody(this.chassisBody);
  }

  release() {
    if (!this.carried) return;
    const body = this.carried.stone.body;
    body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.wakeUp();
    this.carried = null;
    this.vacuumOn = false;
    this.vis.setVacuumVisual(false);
  }

  _setState(next) {
    this.aiState = next;
    this.stateElapsed = 0;
  }

  // Holonomic Mecanum drive: moves directly to (tx, tz) while smoothly turning to face desiredYaw
  _driveHolonomic(tx, tz, desiredYaw, dt, speedScale = 1.0) {
    const dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    const spd = this.maxSpeed * speedScale;
    if (d > 0.008) {
      const step = Math.min(d, spd * dt);
      this.x = Math.max(-1.35, Math.min(1.35, this.x + (dx / d) * step));
      this.z = Math.max(-0.85, Math.min(0.85, this.z + (dz / d) * step));
      this.wheelAng += step / 0.03;
    }
    let diff = desiredYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const yawStep = Math.max(-3.6 * dt, Math.min(3.6 * dt, diff * 6.0));
    this.yaw += yawStep;
    return d < 0.022 && Math.abs(diff) < 0.08;
  }

  _pickBestStone(stones, playerCarriedItem) {
    let best = null, bestScore = 1e9;
    const mySideSign = this.team === 'blue' ? 1 : -1;
    for (const st of stones) {
      if (playerCarriedItem === st) continue;
      const p = st.body.translation();
      // Skip stones already scored inside our own rampart zones
      const inOwnTower = this.zones.towers.some(t => Math.hypot(p.x - t.x, p.z - t.z) < 0.17);
      const inOwnWall  = this.zones.walls.some(w => Math.abs(p.x - w.x) < w.hx + 0.05 && Math.abs(p.z - w.z) < w.hz + 0.05);
      if (inOwnTower || inOwnWall) continue;
      // Strongly prefer topmost stones (high p.y) on our half or center
      const sidePenalty = (p.x * mySideSign < -0.25) ? 0.8 : 0.0;
      const score = Math.hypot(p.x - this.x, p.z - this.z) + sidePenalty - p.y * 2.2;
      if (score < bestScore) { bestScore = score; best = st; }
    }
    return best;
  }

  step(dt, stones, playerCarriedItem, arcadeCoins, mode, timeLeft = 100) {
    this.stateElapsed += dt;
    this.timer -= dt;

    // Endgame Return to Throne Room in last 8.5s when hands are empty!
    if (mode !== 'free' && timeLeft <= 8.5 && !this.carried && this.aiState !== 'returnThrone') {
      this._setState('returnThrone');
    }

    // Failsafe if stuck in any state > 7s
    if (this.stateElapsed > 7.0 && this.aiState !== 'returnThrone') {
      this.release();
      this.targetStone = null;
      this._setState('selectStone');
    }

    if (this.aiState === 'returnThrone') {
      this.flipDeg += (0 - this.flipDeg) * 6 * dt;
      this.liftMm += (150 - this.liftMm) * 4 * dt;
      const th = this.zones.throne;
      this._driveHolonomic(th.x, th.z, this.team === 'blue' ? Math.PI : 0, dt);
    } else if (this.aiState === 'selectStone') {
      this.flipDeg += (0 - this.flipDeg) * 6 * dt;
      this.liftMm += (272 - this.liftMm) * 5 * dt;
      if (this.timer <= 0) {
        this.targetStone = this._pickBestStone(stones, playerCarriedItem);
        if (this.targetStone) {
          this._setState('stageApproach');
        }
      }
    } else if (this.aiState === 'stageApproach') {
      if (!this.targetStone || playerCarriedItem === this.targetStone) { this._setState('selectStone'); }
      else {
        const sp = this.targetStone.body.translation();
        // Approach from the center-facing side so we never hit table walls
        const dirX = Math.abs(sp.z) > 0.7 ? 0 : (this.x >= sp.x ? 1 : -1);
        const dirZ = Math.abs(sp.z) > 0.7 ? (sp.z > 0 ? -1 : 1) : 0;
        const approachYaw = Math.atan2(dirZ, -dirX); // plaque (+X) faces toward stone
        const stageX = sp.x + dirX * 0.34;
        const stageZ = sp.z + dirZ * 0.34;
        this.liftMm += (Math.min(280, Math.max(180, (sp.y + 0.14) * 1000)) - this.liftMm) * 6 * dt;
        if (this._driveHolonomic(stageX, stageZ, approachYaw, dt)) {
          this.approachDir = { x: dirX, z: dirZ, yaw: approachYaw };
          this._setState('alignOverStone');
        }
      }
    } else if (this.aiState === 'alignOverStone') {
      if (!this.targetStone || playerCarriedItem === this.targetStone) { this._setState('selectStone'); }
      else {
        const sp = this.targetStone.body.translation();
        const tx = sp.x + this.approachDir.x * 0.205;
        const tz = sp.z + this.approachDir.z * 0.205;
        if (this._driveHolonomic(tx, tz, this.approachDir.yaw, dt, 0.75)) {
          this._setState('lowerGrab');
        }
      }
    } else if (this.aiState === 'lowerGrab') {
      if (!this.targetStone || playerCarriedItem === this.targetStone) { this._setState('selectStone'); }
      else {
        const sp = this.targetStone.body.translation();
        const targetLift = Math.max(0, (sp.y + 0.055 + 0.020 - 0.072) * 1000);
        this.liftMm += (targetLift - this.liftMm) * 8 * dt;
        if (Math.abs(this.liftMm - targetLift) < 6 || this.stateElapsed > 0.45) {
          this.vacuumOn = true;
          this.vis.setVacuumVisual(true);
          this.vis.plaqueGroup.updateWorldMatrix(true, false);
          const pq = new THREE.Quaternion(); this.vis.plaqueGroup.getWorldQuaternion(pq);
          const r = this.targetStone.body.rotation();
          const relQuat = pq.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
          this.targetStone.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
          this.carried = { stone: this.targetStone, relQuat };
          // Pick next unoccupied Tower circle
          this.targetSpot = this.zones.towers[this.spotIdx % this.zones.towers.length];
          this._setState('liftClear');
        }
      }
    } else if (this.aiState === 'liftClear') {
      this.liftMm += (276 - this.liftMm) * 6 * dt;
      if (this.liftMm > 260) this._setState('carryToTower');
    } else if (this.aiState === 'carryToTower') {
      this.liftMm += (276 - this.liftMm) * 5 * dt;
      const t = this.targetSpot;
      // Approach tower from inside our own courtyard so we stay clear of center traffic
      const sideX = this.team === 'blue' ? 1 : -1;
      const goalX = t.x + sideX * 0.205;
      const goalZ = t.z;
      const goalYaw = this.team === 'blue' ? Math.PI : 0;
      if (this._driveHolonomic(goalX, goalZ, goalYaw, dt)) {
        this._setState('flipUpright');
      }
    } else if (this.aiState === 'flipUpright') {
      // Flip 90 deg while high so stone stands cleanly upright!
      this.flipDeg = Math.min(90, this.flipDeg + 150 * dt);
      if (this.flipDeg >= 89.5) {
        this._setState('lowerPlace');
      }
    } else if (this.aiState === 'lowerPlace') {
      // Lower gently so upright stone bottom sits 1cm above table before releasing!
      const placeLiftMm = 112;
      this.liftMm += (placeLiftMm - this.liftMm) * 7 * dt;
      if (Math.abs(this.liftMm - placeLiftMm) < 6 || this.stateElapsed > 0.5) {
        // Snap upright orientation cleanly on the tower circle so it stands rock-solid!
        if (this.carried) {
          const st = this.carried.stone;
          const uprightQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
          st.body.setTranslation({ x: this.targetSpot.x, y: 0.162, z: this.targetSpot.z }, true);
          st.body.setRotation({ x: uprightQ.x, y: uprightQ.y, z: uprightQ.z, w: uprightQ.w }, true);
        }
        this.release();
        this.spotIdx++;
        this._setState('retreat');
      }
    } else if (this.aiState === 'retreat') {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      this.x = Math.max(-1.35, Math.min(1.35, this.x - c * 0.28 * dt));
      this.z = Math.max(-0.85, Math.min(0.85, this.z + s * 0.28 * dt));
      this.flipDeg = Math.max(0, this.flipDeg - 160 * dt);
      this.liftMm += (240 - this.liftMm) * 5 * dt;
      if (this.stateElapsed > 0.65) {
        this.timer = this.pauseTime;
        this._setState('selectStone');
      }
    }

    this._syncVisuals();

    // Update carried stone transform smoothly
    if (this.carried) {
      this.vis.plaqueGroup.updateWorldMatrix(true, false);
      const pPos = new THREE.Vector3(), pQuat = new THREE.Quaternion();
      this.vis.plaqueGroup.getWorldPosition(pPos);
      this.vis.plaqueGroup.getWorldQuaternion(pQuat);
      const normal = new THREE.Vector3(0, -1, 0).applyQuaternion(pQuat).normalize();
      const targetPos = pPos.clone().addScaledVector(normal, 0.072);
      targetPos.y = Math.max(0.162, targetPos.y);
      const stQ = pQuat.clone().multiply(this.carried.relQuat);
      this.carried.stone.body.setNextKinematicTranslation({ x: targetPos.x, y: targetPos.y, z: targetPos.z });
      this.carried.stone.body.setNextKinematicRotation({ x: stQ.x, y: stQ.y, z: stQ.z, w: stQ.w });
    }
  }

  _syncVisuals() {
    this.vis.root.position.set(this.x, 0, this.z);
    this.vis.root.rotation.y = this.yaw;
    this.vis.carriageGroup.position.y = 0.072 + this.liftMm / 1000;
    this.vis.plaqueGroup.rotation.x = this.flipDeg * Math.PI / 180;
    for (const wg of this.vis.wheelGroups) wg.rotation.z = -this.wheelAng;

    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    this.chassisBody.setNextKinematicTranslation({ x: this.x, y: 0, z: this.z });
    this.chassisBody.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  }
}
