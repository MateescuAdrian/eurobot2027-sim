import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

// Smart, Fair 1v1 Autonomous CPU Opponent for Eurobot Junior 2027 ("The Legend of Camelot")
// - Strictly stays on its own half + neutral center quarries (NEVER crosses to sabotage player!)
// - Builds 4 upright Towers (+6 each), then stacks 3-Stone horizontal Walls (+8 each)
// - On Medium/Pro, lifts its own Golden Grail onto a stone in its courtyard (+20 pts!)
// - Returns to its Throne Room in the final 8.5s (+10 pts)
export class CpuOpponent {
  constructor(robotVis, team, difficulty, world, rampartZones) {
    this.vis = robotVis;
    this.team = team; // 'yellow' (X <= 0) or 'blue' (X >= 0)
    this.diff = difficulty; // 'easy' | 'medium' | 'pro'
    this.zones = rampartZones[team];
    this.world = world;
    this.sideSign = team === 'blue' ? 1 : -1;

    this.x = 1.20 * this.sideSign;
    this.z = 0.0;
    this.yaw = team === 'blue' ? Math.PI : 0.0;
    this.liftMm = 180;
    this.flipDeg = 0;
    this.vacuumOn = false;
    this.wheelAng = 0;

    this.maxSpeed = difficulty === 'pro' ? 0.56 : (difficulty === 'medium' ? 0.44 : 0.31);
    this.pauseTime = difficulty === 'pro' ? 0.06 : (difficulty === 'medium' ? 0.22 : 0.50);

    // Build plan: 4 Towers -> 3-stone Wall #0 -> 3-stone Wall #1
    this.buildQueue = [
      ...this.zones.towers.map(t => ({ kind: 'tower', x: t.x, z: t.z, layer: 0 })),
      { kind: 'wall', x: this.zones.walls[0].x, z: this.zones.walls[0].z, layer: 0 },
      { kind: 'wall', x: this.zones.walls[0].x, z: this.zones.walls[0].z, layer: 1 },
      { kind: 'wall', x: this.zones.walls[0].x, z: this.zones.walls[0].z, layer: 2 },
      { kind: 'wall', x: this.zones.walls[1].x, z: this.zones.walls[1].z, layer: 0 },
      { kind: 'wall', x: this.zones.walls[1].x, z: this.zones.walls[1].z, layer: 1 },
      { kind: 'wall', x: this.zones.walls[1].x, z: this.zones.walls[1].z, layer: 2 }
    ];
    this.buildIdx = 0;
    this.grailDone = (difficulty === 'easy'); // Medium & Pro elevate their Grail!

    this.aiState = 'selectTask';
    this.timer = 0.25;
    this.stateElapsed = 0;
    this.targetItem = null; // stone or grail
    this.targetKind = 'stone'; // 'stone' | 'grail'
    this.currentBuild = null;
    this.approachDir = { x: this.sideSign, z: 0, yaw: this.yaw };
    this.carried = null; // { kind, stone, item, relQuat }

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
    const body = this.carried.item.body;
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

  // Clamp robot strictly to its OWN half of the arena (never crosses to player's side!)
  _clampToOwnHalf(x, z) {
    const clampedZ = Math.max(-0.85, Math.min(0.85, z));
    let clampedX = Math.max(-1.35, Math.min(1.35, x));
    if (this.team === 'yellow') clampedX = Math.min(0.14, clampedX); // Yellow stays X <= +0.14
    else clampedX = Math.max(-0.14, clampedX);                       // Blue stays X >= -0.14
    return { x: clampedX, z: clampedZ };
  }

  _driveHolonomic(tx, tz, desiredYaw, dt, speedScale = 1.0, playerPos = null) {
    const tgt = this._clampToOwnHalf(tx, tz);
    let dx = tgt.x - this.x, dz = tgt.z - this.z;
    const d = Math.hypot(dx, dz);

    // Gentle player avoidance near center so CPU never rams or sabotages player
    if (playerPos) {
      const px = this.x - playerPos.x, pz = this.z - playerPos.z;
      const pd = Math.hypot(px, pz);
      if (pd < 0.34 && pd > 0.01) {
        dx += (px / pd) * 0.25;
        dz += (pz / pd) * 0.25;
      }
    }

    const moveD = Math.hypot(dx, dz);
    const spd = this.maxSpeed * speedScale;
    if (moveD > 0.008) {
      const step = Math.min(moveD, spd * dt);
      const next = this._clampToOwnHalf(this.x + (dx / moveD) * step, this.z + (dz / moveD) * step);
      this.x = next.x;
      this.z = next.z;
      this.wheelAng += step / 0.03;
    }

    let diff = desiredYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += Math.max(-4.0 * dt, Math.min(4.0 * dt, diff * 6.5));
    return d < 0.022 && Math.abs(diff) < 0.08;
  }

  // Strictly pick stones ONLY on CPU's own half or neutral center quarries (NEVER player's side!)
  _pickOwnSideStone(stones, playerCarriedItem) {
    let best = null, bestScore = 1e9;
    for (const st of stones) {
      if (playerCarriedItem === st) continue;
      const p = st.body.translation();
      // Hard rule: ignore any stone on the opponent's half!
      if (p.x * this.sideSign < -0.06) continue;
      // Ignore stones already placed in our own towers or walls
      const inOwnTower = this.zones.towers.some(t => Math.hypot(p.x - t.x, p.z - t.z) < 0.17);
      const inOwnWall  = this.zones.walls.some(w => Math.abs(p.x - w.x) < w.hx + 0.06 && Math.abs(p.z - w.z) < w.hz + 0.06);
      if (inOwnTower || inOwnWall) continue;
      // Prefer topmost stones (highest p.y) closest to CPU
      const score = Math.hypot(p.x - this.x, p.z - this.z) - p.y * 2.4;
      if (score < bestScore) { bestScore = score; best = st; }
    }
    return best;
  }

  step(dt, stones, playerCarriedItem, arcadeCoins, mode, timeLeft = 100, grails = [], playerPos = null) {
    this.stateElapsed += dt;
    this.timer -= dt;

    // Endgame Return to Throne Room in last 8.5s
    if (mode !== 'free' && timeLeft <= 8.5 && !this.carried && this.aiState !== 'returnThrone') {
      this._setState('returnThrone');
    }

    // Failsafe if stuck > 7.5s
    if (this.stateElapsed > 7.5 && this.aiState !== 'returnThrone') {
      this.release();
      this.targetItem = null;
      this._setState('selectTask');
    }

    if (this.aiState === 'returnThrone') {
      this.flipDeg += (0 - this.flipDeg) * 6 * dt;
      this.liftMm += (150 - this.liftMm) * 4 * dt;
      const th = this.zones.throne;
      this._driveHolonomic(th.x, th.z, this.team === 'blue' ? Math.PI : 0, dt, 1.0, playerPos);
    } else if (this.aiState === 'selectTask') {
      this.flipDeg += (0 - this.flipDeg) * 6 * dt;
      this.liftMm += (274 - this.liftMm) * 5 * dt;
      if (this.timer <= 0) {
        // After building 2 Towers, Medium/Pro CPU elevates its own Golden Grail onto Tower #0 for +20 pts!
        if (!this.grailDone && this.buildIdx >= 2 && grails.length) {
          const myGrail = grails.find(g => g.team === this.team);
          if (myGrail && playerCarriedItem !== myGrail) {
            this.targetItem = myGrail;
            this.targetKind = 'grail';
            this.currentBuild = { kind: 'grailPedestal', x: this.zones.towers[0].x, z: this.zones.towers[0].z, layer: 0 };
            this._setState('stageApproach');
            this._syncVisuals();
            return;
          }
        }
        const st = this._pickOwnSideStone(stones, playerCarriedItem);
        if (st && this.buildIdx < this.buildQueue.length) {
          this.targetItem = st;
          this.targetKind = 'stone';
          this.currentBuild = this.buildQueue[this.buildIdx];
          this._setState('stageApproach');
        } else {
          // All own-side tasks done -> park cleanly in Throne Room!
          this._setState('returnThrone');
        }
      }
    } else if (this.aiState === 'stageApproach') {
      if (!this.targetItem || playerCarriedItem === this.targetItem) { this._setState('selectTask'); }
      else {
        const sp = this.targetItem.body.translation();
        // Always approach from OUR OWN SIDE so we never cross into enemy half!
        let dirX = this.sideSign, dirZ = 0;
        if (Math.abs(sp.z) > 0.72) { dirX = 0; dirZ = sp.z > 0 ? -1 : 1; }
        else if (this.targetKind === 'grail') { dirX = -this.sideSign; dirZ = 0; }
        const approachYaw = Math.atan2(dirZ, -dirX);
        const stageX = sp.x + dirX * 0.34;
        const stageZ = sp.z + dirZ * 0.34;
        this.liftMm += (Math.min(280, Math.max(190, (sp.y + 0.14) * 1000)) - this.liftMm) * 6 * dt;
        if (this._driveHolonomic(stageX, stageZ, approachYaw, dt, 1.0, playerPos)) {
          this.approachDir = { x: dirX, z: dirZ, yaw: approachYaw };
          this._setState('alignOverTarget');
        }
      }
    } else if (this.aiState === 'alignOverTarget') {
      if (!this.targetItem || playerCarriedItem === this.targetItem) { this._setState('selectTask'); }
      else {
        const sp = this.targetItem.body.translation();
        const tx = sp.x + this.approachDir.x * 0.205;
        const tz = sp.z + this.approachDir.z * 0.205;
        if (this._driveHolonomic(tx, tz, this.approachDir.yaw, dt, 0.75, playerPos)) {
          this._setState('lowerGrab');
        }
      }
    } else if (this.aiState === 'lowerGrab') {
      if (!this.targetItem || playerCarriedItem === this.targetItem) { this._setState('selectTask'); }
      else {
        const sp = this.targetItem.body.translation();
        const halfH = this.targetKind === 'grail' ? 0.050 : 0.055;
        const targetLift = Math.max(0, (sp.y + halfH + 0.020 - 0.072) * 1000);
        this.liftMm += (targetLift - this.liftMm) * 8 * dt;
        if (Math.abs(this.liftMm - targetLift) < 6 || this.stateElapsed > 0.45) {
          this.vacuumOn = true;
          this.vis.setVacuumVisual(true);
          this.vis.plaqueGroup.updateWorldMatrix(true, false);
          const pq = new THREE.Quaternion(); this.vis.plaqueGroup.getWorldQuaternion(pq);
          const r = this.targetItem.body.rotation();
          const relQuat = pq.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
          this.targetItem.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
          this.carried = {
            kind: this.targetKind,
            stone: this.targetKind === 'stone' ? this.targetItem : null,
            item: this.targetItem,
            relQuat
          };
          this._setState('liftClear');
        }
      }
    } else if (this.aiState === 'liftClear') {
      this.liftMm += (278 - this.liftMm) * 6 * dt;
      if (this.liftMm > 262) this._setState('carryToBuild');
    } else if (this.aiState === 'carryToBuild') {
      this.liftMm += (278 - this.liftMm) * 5 * dt;
      const b = this.currentBuild;
      const goalX = b.x + this.sideSign * 0.205;
      const goalZ = b.z;
      const goalYaw = this.team === 'blue' ? Math.PI : 0;
      if (this._driveHolonomic(goalX, goalZ, goalYaw, dt, 1.0, playerPos)) {
        this._setState(b.kind === 'tower' ? 'flipUpright' : 'lowerPlace');
      }
    } else if (this.aiState === 'flipUpright') {
      this.flipDeg = Math.min(90, this.flipDeg + 160 * dt);
      if (this.flipDeg >= 89.5) this._setState('lowerPlace');
    } else if (this.aiState === 'lowerPlace') {
      const b = this.currentBuild;
      const targetLiftMm = b.kind === 'tower'
        ? 112
        : (b.kind === 'grailPedestal' ? 275 : Math.min(278, 30 + b.layer * 112));
      this.liftMm += (targetLiftMm - this.liftMm) * 7 * dt;
      if (Math.abs(this.liftMm - targetLiftMm) < 7 || this.stateElapsed > 0.55) {
        if (this.carried) {
          const item = this.carried.item;
          if (b.kind === 'tower') {
            const qUp = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
            item.body.setTranslation({ x: b.x, y: 0.162, z: b.z }, true);
            item.body.setRotation({ x: qUp.x, y: qUp.y, z: qUp.z, w: qUp.w }, true);
          } else if (b.kind === 'wall') {
            const qFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
            item.body.setTranslation({ x: b.x, y: 0.056 + b.layer * 0.111, z: b.z }, true);
            item.body.setRotation({ x: qFlat.x, y: qFlat.y, z: qFlat.z, w: qFlat.w }, true);
          } else if (b.kind === 'grailPedestal') {
            // Place Golden Grail cleanly on top of Tower #0 (y = 0.32 + 0.052 = 0.372 m!)
            item.body.setTranslation({ x: b.x, y: 0.372, z: b.z }, true);
            item.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
            this.grailDone = true;
          }
        }
        this.release();
        if (b.kind !== 'grailPedestal') this.buildIdx++;
        this._setState('retreat');
      }
    } else if (this.aiState === 'retreat') {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      const next = this._clampToOwnHalf(this.x - c * 0.28 * dt, this.z + s * 0.28 * dt);
      this.x = next.x; this.z = next.z;
      this.flipDeg = Math.max(0, this.flipDeg - 160 * dt);
      this.liftMm += (250 - this.liftMm) * 5 * dt;
      if (this.stateElapsed > 0.6) {
        this.timer = this.pauseTime;
        this._setState('selectTask');
      }
    }

    this._syncVisuals();

    // Sync carried item cleanly
    if (this.carried) {
      this.vis.plaqueGroup.updateWorldMatrix(true, false);
      const pPos = new THREE.Vector3(), pQuat = new THREE.Quaternion();
      this.vis.plaqueGroup.getWorldPosition(pPos);
      this.vis.plaqueGroup.getWorldQuaternion(pQuat);
      const normal = new THREE.Vector3(0, -1, 0).applyQuaternion(pQuat).normalize();
      const targetPos = pPos.clone().addScaledVector(normal, 0.072);
      targetPos.y = Math.max(this.carried.kind === 'grail' ? 0.06 : 0.162, targetPos.y);
      const stQ = pQuat.clone().multiply(this.carried.relQuat);
      this.carried.item.body.setNextKinematicTranslation({ x: targetPos.x, y: targetPos.y, z: targetPos.z });
      this.carried.item.body.setNextKinematicRotation({ x: stQ.x, y: stQ.y, z: stQ.z, w: stQ.w });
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
