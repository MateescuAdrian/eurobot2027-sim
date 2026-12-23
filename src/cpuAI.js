import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

// Autonomous 1v1 CPU Opponent AI for Eurobot Junior 2027 ("The Legend of Camelot")
// Physically drives, lifts, grabs quarry stones with vacuum, flips 90 deg, and builds Towers/Walls!
export class CpuOpponent {
  constructor(robotVis, team, difficulty, world, rampartZones) {
    this.vis = robotVis;
    this.team = team; // 'yellow' or 'blue'
    this.diff = difficulty; // 'easy' | 'medium' | 'pro'
    this.zones = rampartZones[team];
    this.world = world;

    const dir = team === 'blue' ? 1 : -1;
    this.x = 1.20 * dir;
    this.z = 0.0;
    this.yaw = team === 'blue' ? Math.PI : 0.0;
    this.liftMm = 140;
    this.flipDeg = 0;
    this.vacuumOn = false;
    this.wheelAng = 0;

    // Speed & reaction tuned by difficulty
    this.maxSpeed = difficulty === 'pro' ? 0.50 : (difficulty === 'medium' ? 0.38 : 0.27);
    this.thinkDelay = difficulty === 'pro' ? 0.15 : (difficulty === 'medium' ? 0.45 : 0.90);

    // State machine: 'idle' -> 'seekStone' -> 'lowerGrab' -> 'carryToZone' -> 'placeFlip' -> 'retreat'
    this.aiState = 'idle';
    this.timer = 0.4;
    this.targetStone = null;
    this.targetZoneIdx = 0;
    this.carried = null; // { stone, relQuat }

    // Kinematic Rapier collider so CPU physically interacts with stones & balls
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
    this.carried.stone.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.carried.stone.body.wakeUp();
    this.carried = null;
    this.vacuumOn = false;
    this.vis.setVacuumVisual(false);
  }

  _moveToward(tx, tz, dt) {
    const dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.015) return true;
    const step = Math.min(d, this.maxSpeed * dt);
    this.x = Math.max(-1.35, Math.min(1.35, this.x + (dx / d) * step));
    this.z = Math.max(-0.85, Math.min(0.85, this.z + (dz / d) * step));
    const desiredYaw = Math.atan2(-dz, dx);
    let diff = desiredYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += Math.max(-3.0 * dt, Math.min(3.0 * dt, diff * 4.0));
    this.wheelAng += (step / 0.03);
    return false;
  }

  step(dt, stones, playerCarriedItem, arcadeCoins, mode) {
    this.timer -= dt;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);

    // Pick a stone not already in our ramparts and not held by the player
    if (this.aiState === 'idle') {
      this.flipDeg += (0 - this.flipDeg) * 5 * dt;
      this.liftMm += (260 - this.liftMm) * 4 * dt;
      if (this.timer <= 0) {
        // In Arcade mode, occasionally grab a nearby coin first!
        if (mode === 'arcade' && arcadeCoins && arcadeCoins.length) {
          const nearCoin = arcadeCoins.find(cn => cn.active && Math.hypot(cn.x - this.x, cn.z - this.z) < 0.65);
          if (nearCoin) {
            this._moveToward(nearCoin.x, nearCoin.z, dt);
            this._syncVisuals();
            return;
          }
        }
        let best = null, bestScore = 1e9;
        for (const st of stones) {
          if (playerCarriedItem === st) continue;
          const p = st.body.translation();
          // Skip stones already placed in our own rampart zones
          const alreadyPlaced = this.zones.towers.some(t => Math.hypot(p.x - t.x, p.z - t.z) < 0.16);
          if (alreadyPlaced) continue;
          const d = Math.hypot(p.x - this.x, p.z - this.z) - p.y * 1.4; // prefer top stones in stack
          if (d < bestScore) { bestScore = d; best = st; }
        }
        if (best) {
          this.targetStone = best;
          this.aiState = 'seekStone';
        }
      }
    } else if (this.aiState === 'seekStone') {
      if (!this.targetStone || playerCarriedItem === this.targetStone) { this.aiState = 'idle'; this.timer = 0.2; }
      else {
        const sp = this.targetStone.body.translation();
        // Position robot so plaque (+0.205 m ahead) hovers over stone
        const ang = Math.atan2(-(sp.z - this.z), sp.x - this.x);
        const tx = sp.x - Math.cos(ang) * 0.205;
        const tz = sp.z + Math.sin(ang) * 0.205;
        this.liftMm += (Math.min(278, (sp.y + 0.12) * 1000) - this.liftMm) * 4 * dt;
        const arrived = this._moveToward(tx, tz, dt);
        if (arrived || Math.hypot(sp.x - (this.x + 0.205*c), sp.z - (this.z - 0.205*s)) < 0.08) {
          this.aiState = 'lowerGrab';
          this.timer = 0.35;
        }
      }
    } else if (this.aiState === 'lowerGrab') {
      if (!this.targetStone || playerCarriedItem === this.targetStone) { this.aiState = 'idle'; }
      else {
        const sp = this.targetStone.body.translation();
        const targetLift = Math.max(0, (sp.y + 0.055 + 0.020 - 0.072) * 1000);
        this.liftMm += (targetLift - this.liftMm) * 6 * dt;
        if (this.timer <= 0) {
          this.vacuumOn = true;
          this.vis.setVacuumVisual(true);
          this.vis.plaqueGroup.updateWorldMatrix(true, false);
          const pq = new THREE.Quaternion(); this.vis.plaqueGroup.getWorldQuaternion(pq);
          const r = this.targetStone.body.rotation();
          const relQuat = pq.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
          this.targetStone.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
          this.carried = { stone: this.targetStone, relQuat };
          this.aiState = 'carryToZone';
        }
      }
    } else if (this.aiState === 'carryToZone') {
      this.liftMm += (268 - this.liftMm) * 4 * dt;
      const tz = this.zones.towers[this.targetZoneIdx % this.zones.towers.length];
      const ang = Math.atan2(-(tz.z - this.z), tz.x - this.x);
      const goalX = tz.x - Math.cos(ang) * 0.205;
      const goalZ = tz.z + Math.sin(ang) * 0.205;
      const arrived = this._moveToward(goalX, goalZ, dt);
      if (arrived) {
        this.aiState = 'placeFlip';
        this.timer = 0.85;
      }
    } else if (this.aiState === 'placeFlip') {
      this.flipDeg = Math.min(90, this.flipDeg + 120 * dt);
      if (this.flipDeg >= 89 && this.timer <= 0) {
        this.release();
        this.targetZoneIdx++;
        this.aiState = 'retreat';
        this.timer = this.thinkDelay + 0.5;
      }
    } else if (this.aiState === 'retreat') {
      this.flipDeg = Math.max(0, this.flipDeg - 130 * dt);
      this.x = Math.max(-1.35, Math.min(1.35, this.x - c * 0.24 * dt));
      this.z = Math.max(-0.85, Math.min(0.85, this.z + s * 0.24 * dt));
      if (this.timer <= 0) {
        this.aiState = 'idle';
        this.timer = this.thinkDelay;
      }
    }

    this._syncVisuals();

    // Update carried stone transform
    if (this.carried) {
      this.vis.plaqueGroup.updateWorldMatrix(true, false);
      const pPos = new THREE.Vector3(), pQuat = new THREE.Quaternion();
      this.vis.plaqueGroup.getWorldPosition(pPos);
      this.vis.plaqueGroup.getWorldQuaternion(pQuat);
      const normal = new THREE.Vector3(0, -1, 0).applyQuaternion(pQuat).normalize();
      const targetPos = pPos.clone().addScaledVector(normal, 0.075);
      targetPos.y = Math.max(0.165, targetPos.y);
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
