import * as THREE from 'three';
import { getAccentColor, getGlowColor, getShardTemplate } from './assets.js';
import {
  playClash,
  playHeavyImpact,
  playLanceCharge,
  playMagicBeam,
  playSwing,
} from './audio.js';

const ARENA_RADIUS = 11.2;

export const PLAYER_HP = { p: 125, b: 140, n: 145, r: 165, q: 185, k: 210 };
export const BOSS_HP = { p: 95, b: 125, n: 130, r: 165, q: 190, k: 230 };
export const OBELISK_HP = 85;

export const SPECIAL_SKILLS = {
  p: { name: 'Shield Slam', cd: 3.2, dmg: 46 },
  n: { name: 'Lance Charge', cd: 3.6, dmg: 54 },
  b: { name: 'Prism Beam', cd: 3.8, dmg: 56 },
  r: { name: 'Meteor Quake', cd: 4.2, dmg: 62 },
  q: { name: 'Starburst Cleave', cd: 3.6, dmg: 60 },
  k: { name: 'Royal Lightning', cd: 4.0, dmg: 66 },
};

const MOVE_SPEED = { p: 7.4, n: 8.6, b: 7.2, r: 6.2, q: 8.0, k: 6.8 };
const DODGE_CD = 0.75;
const DODGE_IFRAMES = 0.28;
const PARRY_WINDOW = 0.26;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function clampToArena(pos, margin = 0.0) {
  const maxR = ARENA_RADIUS - margin;
  const d = Math.hypot(pos.x, pos.z);
  if (d > maxR) {
    const s = maxR / d;
    pos.x *= s;
    pos.z *= s;
  }
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function distPointToSegment2D(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t = lenSq > 0.0001 ? clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1) : 0;
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function createReticle(color) {
  const grp = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.88, 36),
    new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  grp.add(ring);

  // Forward directional aim chevron (+Z local)
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 1.38);
  arrowShape.lineTo(-0.34, 0.92);
  arrowShape.lineTo(0.34, 0.92);
  arrowShape.closePath();
  const arrow = new THREE.Mesh(
    new THREE.ShapeGeometry(arrowShape),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  arrow.rotation.x = Math.PI / 2;
  arrow.position.y = 0.05;
  grp.add(arrow);
  return grp;
}

function createCursorMarker(color) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.50, 24),
    new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.045;
  return m;
}

/**
 * Real-time playable 3D action-RPG combat session inside the Clockwork Cathedral Arena.
 */
export class PlayableCombatSession {
  constructor({
    stage,
    camera,
    vfx,
    hud,
    combatHud,
    playerWarrior,
    enemyWarrior,
    obelisk,
    playerIsAttacker,
    enemyType,
    onCombatText,
    onPostFx,
    onShake,
    onSlowMo,
    onEnd,
  }) {
    this.stage = stage;
    this.camera = camera;
    this.vfx = vfx;
    this.hud = hud;
    this.combatHud = combatHud;
    this.player = playerWarrior;
    this.enemy = enemyWarrior; // null if obelisk territory claim
    this.obelisk = obelisk;
    this.playerIsAttacker = playerIsAttacker;
    this.enemyType = enemyType || 'p';
    this.onCombatText = onCombatText;
    this.onPostFx = onPostFx;
    this.onShake = onShake;
    this.onSlowMo = onSlowMo;
    this.onEnd = onEnd;

    this.time = 0;
    this.finished = false;
    this.playerGlow = getGlowColor(this.player.color);
    this.playerAccent = getAccentColor(this.player.color);
    this.enemyGlow = this.enemy ? getGlowColor(this.enemy.color) : 0x4cc9f0;
    this.enemyAccent = this.enemy ? getAccentColor(this.enemy.color) : 0x38bdf8;

    this.playerMaxHp = PLAYER_HP[this.player.type] || 135;
    this.playerHp = this.playerMaxHp;
    this.enemyMaxHp = this.obelisk ? OBELISK_HP : (BOSS_HP[this.enemyType] || 120);
    this.enemyHp = this.enemyMaxHp;

    this.playerSpeed = MOVE_SPEED[this.player.type] || 7.2;
    this.specialSpec = SPECIAL_SKILLS[this.player.type] || SPECIAL_SKILLS.p;

    // Player combat state
    this.keys = new Set();
    this.aimWorld = new THREE.Vector3(this.enemy ? this.enemy.root.position.x : this.obelisk.position.x, 0, 0);
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2(0, 0);
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.atkTimer = 0;
    this.atkDuration = 0;
    this.atkCooldown = 0;
    this.atkPose = 'slash';
    this.atkHitDone = false;

    this.specialCd = 0;
    this.specialTimer = 0;
    this.specialVel = new THREE.Vector3();

    this.dodgeCd = 0;
    this.dodgeTimer = 0;
    this.dodgeDir = new THREE.Vector3(1, 0, 0);
    this.iFrameTimer = 0;

    this.guarding = false;
    this.guardStartTime = -99;
    this.playerHitTimer = 0;

    // Enemy AI state
    this.enemyStaggerTimer = 0;
    this.enemyHitTimer = 0;
    this.enemyActionCd = 0.85;
    this.enemyPose = 'idle';
    this.enemyPoseTimer = 0;
    this.enemyChargeVel = new THREE.Vector3();
    this.enemyChargeTimer = 0;

    // Dynamic hazards & projectiles
    this.projectiles = [];
    this.hazards = [];
    this.tempObjects = [];

    // Floor reticles
    this.reticle = createReticle(this.playerGlow);
    this.stage.add(this.reticle);
    this.tempObjects.push(this.reticle);

    this.cursorMarker = createCursorMarker(this.playerAccent);
    this.stage.add(this.cursorMarker);
    this.tempObjects.push(this.cursorMarker);

    // Populate HUD labels
    if (this.combatHud.specialName) {
      this.combatHud.specialName.textContent = this.specialSpec.name;
    }
    this.combatHud.bar.classList.remove('hidden');
    this.updateHud();

    // Bind controls
    this.onKeyDown = (e) => this.handleKeyDown(e);
    this.onKeyUp = (e) => this.handleKeyUp(e);
    this.onPointerMove = (e) => this.handlePointerMove(e);
    this.onPointerDown = (e) => this.handlePointerDown(e);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerdown', this.onPointerDown);
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);

    this.combatHud.bar.classList.add('hidden');
    for (const p of this.projectiles) {
      p.mesh.geometry?.dispose();
      p.mesh.material?.dispose();
      this.stage.remove(p.mesh);
    }
    this.projectiles.length = 0;
    this.hazards.length = 0;

    for (const obj of this.tempObjects) {
      obj.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      this.stage.remove(obj);
    }
    this.tempObjects.length = 0;
  }

  getEnemyPos() {
    return this.enemy ? this.enemy.root.position : this.obelisk.position;
  }

  handleKeyDown(e) {
    if (this.finished) return;
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);

    if (code === 'Space') this.tryDodge();
    else if (code === 'KeyJ') this.tryLightAttack();
    else if (code === 'KeyK') this.trySpecial();
    else if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') {
      if (!this.guarding) {
        this.guarding = true;
        this.guardStartTime = this.time;
      }
    }
  }

  handleKeyUp(e) {
    const code = e.code;
    this.keys.delete(code);
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') {
      if (!this.keys.has('ShiftLeft') && !this.keys.has('ShiftRight') && !this.keys.has('KeyE')) {
        this.guarding = false;
      }
    }
  }

  handlePointerMove(e) {
    const rect = document.querySelector('#app canvas')?.getBoundingClientRect();
    if (!rect) return;
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      clampToArena(hit, 0.2);
      this.aimWorld.copy(hit);
    }
  }

  handlePointerDown(e) {
    if (this.finished) return;
    // Ignore clicks on UI buttons/selects
    if (e.target && e.target.closest && (e.target.closest('button') || e.target.closest('select'))) return;
    if (e.button === 0) this.tryLightAttack();
    else if (e.button === 2) this.trySpecial();
  }

  getAimDir() {
    const pp = this.player.root.position;
    const dx = this.aimWorld.x - pp.x;
    const dz = this.aimWorld.z - pp.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) {
      return new THREE.Vector3(Math.sin(this.player.root.rotation.y), 0, Math.cos(this.player.root.rotation.y));
    }
    return new THREE.Vector3(dx / len, 0, dz / len);
  }

  getMoveInput() {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    const len = Math.hypot(x, z);
    if (len > 0.001) {
      x /= len;
      z /= len;
    }
    return { x, z, len };
  }

  tryDodge() {
    if (this.dodgeCd > 0 || this.dodgeTimer > 0) return;
    const inp = this.getMoveInput();
    if (inp.len > 0.1) {
      this.dodgeDir.set(inp.x, 0, inp.z);
    } else {
      this.dodgeDir.copy(this.getAimDir());
    }
    this.dodgeTimer = 0.24;
    this.dodgeCd = DODGE_CD;
    this.iFrameTimer = DODGE_IFRAMES;
    this.atkTimer = 0;
    this.vfx.spawnSpeedStreaks(this.player.root.position.clone(), this.dodgeDir.x >= 0 ? 1 : -1, this.playerGlow, 10);
    playSwing();
  }

  tryLightAttack() {
    if (this.atkCooldown > 0 || this.specialTimer > 0 || this.dodgeTimer > 0) return;
    this.comboStep = (this.comboStep % 3) + 1;
    this.comboResetTimer = 1.15;
    this.atkDuration = this.comboStep === 3 ? 0.34 : 0.24;
    this.atkTimer = this.atkDuration;
    this.atkCooldown = this.comboStep === 3 ? 0.38 : 0.22;
    this.atkHitDone = false;
    this.atkPose = this.player.type === 'b' ? 'cast' : (this.comboStep === 3 ? 'slam' : 'slash');

    const aim = this.getAimDir();
    this.player.root.rotation.y = Math.atan2(aim.x, aim.z);

    if (this.player.type === 'b') {
      // Aimed arcane bolt
      this.spawnBolt(this.player.root.position, aim, 20, 22 + this.comboStep * 4, this.playerGlow, 'player');
      playMagicBeam();
    } else {
      // Forward lunge + slash arc
      this.player.root.position.addScaledVector(aim, this.comboStep === 3 ? 0.95 : 0.52);
      clampToArena(this.player.root.position, 0.8);
      const slashPos = this.player.root.position.clone().addScaledVector(aim, 1.35);
      slashPos.y = 1.65;
      this.vfx.spawnSlashArc(
        slashPos,
        this.player.root.rotation.y,
        this.comboStep === 3 ? this.playerAccent : this.playerGlow,
        this.comboStep === 3 ? 2.8 : 2.1,
        0.26,
      );
      playSwing();
    }
  }

  trySpecial() {
    if (this.specialCd > 0 || this.specialTimer > 0 || this.dodgeTimer > 0) return;
    const type = this.player.type;
    const aim = this.getAimDir();
    const pp = this.player.root.position;
    this.player.root.rotation.y = Math.atan2(aim.x, aim.z);
    this.specialCd = this.specialSpec.cd;
    this.specialTimer = 0.42;
    this.atkTimer = 0;

    if (type === 'p') {
      // Shield Slam: dash + 360° shockwave
      pp.addScaledVector(aim, 1.8);
      clampToArena(pp, 0.9);
      this.vfx.spawnShockwave(new THREE.Vector3(pp.x, 0.08, pp.z), this.playerAccent, 4.4, 0.48);
      this.vfx.spawnSparks(new THREE.Vector3(pp.x, 0.9, pp.z), this.playerGlow, 28, 9);
      this.onShake(0.35);
      playHeavyImpact();
      if (this.distanceToEnemy() <= 4.2) {
        this.damageEnemy(this.specialSpec.dmg, true, 'SLAM!');
      }
    } else if (type === 'n') {
      // Lance Charge: blazing dash down laser lane
      this.specialVel.copy(aim).multiplyScalar(26);
      const end = pp.clone().addScaledVector(aim, 7.2);
      clampToArena(end, 0.8);
      this.vfx.spawnLaserLane(pp, end, this.playerGlow, 1.4, 0.46);
      this.vfx.spawnSpeedStreaks(pp.clone(), aim.x >= 0 ? 1 : -1, this.playerGlow, 16);
      playLanceCharge();
      const ep = this.getEnemyPos();
      if (distPointToSegment2D(ep.x, ep.z, pp.x, pp.z, end.x, end.z) <= 2.3) {
        this.damageEnemy(this.specialSpec.dmg, true, 'IMPALE!');
      }
    } else if (type === 'b') {
      // Prism Beam: wide piercing energy beam toward cursor
      const end = pp.clone().addScaledVector(aim, 14);
      const from = pp.clone();
      from.y = 1.9;
      const to = end.clone();
      to.y = 1.9;
      this.vfx.spawnEnergyBeam(from, to, this.playerGlow, 0.56);
      this.onShake(0.3);
      playMagicBeam();
      const ep = this.getEnemyPos();
      if (distPointToSegment2D(ep.x, ep.z, pp.x, pp.z, end.x, end.z) <= 2.0) {
        this.damageEnemy(this.specialSpec.dmg, true, 'PRISM!');
      }
    } else if (type === 'r') {
      // Meteor Quake: 5-tile lava eruption + scorched crater
      pp.addScaledVector(aim, 1.4);
      clampToArena(pp, 0.9);
      this.vfx.spawnCraterDecal(pp, 3.2, 2.2);
      this.vfx.spawnLavaTiles(
        [
          { x: pp.x, z: pp.z },
          { x: pp.x + 2.0, z: pp.z },
          { x: pp.x - 2.0, z: pp.z },
          { x: pp.x, z: pp.z + 2.0 },
          { x: pp.x, z: pp.z - 2.0 },
        ],
        0.72,
      );
      this.vfx.spawnShockwave(new THREE.Vector3(pp.x, 0.08, pp.z), 0xff5a1f, 5.2, 0.52);
      this.onShake(0.5);
      playHeavyImpact();
      if (this.distanceToEnemy() <= 4.6) {
        this.damageEnemy(this.specialSpec.dmg, true, 'QUAKE!');
      }
    } else if (type === 'q') {
      // Starburst Cleave: blink-dash + twin 360° crescent energy waves
      pp.addScaledVector(aim, 3.2);
      clampToArena(pp, 0.9);
      this.vfx.spawnSpeedStreaks(pp.clone(), aim.x >= 0 ? 1 : -1, this.playerGlow, 16);
      const sp = new THREE.Vector3(pp.x, 1.85, pp.z);
      this.vfx.spawnSlashArc(sp, 0, this.playerGlow, 3.6, 0.44);
      this.vfx.spawnSlashArc(sp, Math.PI, this.playerAccent, 3.6, 0.44);
      this.onShake(0.38);
      playMagicBeam();
      playSwing();
      if (this.distanceToEnemy() <= 4.6) {
        this.damageEnemy(this.specialSpec.dmg, true, 'STARBURST!');
      }
    } else {
      // King: Royal Lightning pillar at cursor + cleave
      const target = this.aimWorld.clone();
      this.vfx.spawnLightningPillar(target, this.playerAccent, 0.55);
      this.vfx.spawnCraterDecal(target, 2.8, 2.0);
      this.vfx.spawnSparks(new THREE.Vector3(target.x, 1.4, target.z), this.playerAccent, 36, 10);
      this.onShake(0.52);
      playHeavyImpact();
      const ep = this.getEnemyPos();
      if (Math.hypot(ep.x - target.x, ep.z - target.z) <= 3.6 || this.distanceToEnemy() <= 3.8) {
        this.damageEnemy(this.specialSpec.dmg, true, 'SMITE!');
      }
    }
    this.onPostFx(0.006, 0.08);
  }

  spawnBolt(origin, dir, speed, dmg, color, owner) {
    const geom = new THREE.SphereGeometry(0.32, 12, 10);
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(origin.x + dir.x * 1.1, 1.65, origin.z + dir.z * 1.1);
    this.stage.add(mesh);
    this.projectiles.push({
      mesh,
      vel: dir.clone().multiplyScalar(speed),
      dmg,
      color,
      owner,
      life: 1.4,
    });
  }

  distanceToEnemy() {
    const pp = this.player.root.position;
    const ep = this.getEnemyPos();
    return Math.hypot(ep.x - pp.x, ep.z - pp.z);
  }

  damageEnemy(baseDmg, stagger = false, label = null) {
    if (this.finished) return;
    const isCrit = this.enemyStaggerTimer > 0;
    const dmg = Math.round(isCrit ? baseDmg * 2.0 : baseDmg);
    this.enemyHp = Math.max(0, this.enemyHp - dmg);
    this.enemyHitTimer = 0.2;
    if (stagger && this.enemy) {
      this.enemyStaggerTimer = Math.max(this.enemyStaggerTimer, 0.95);
    }

    const ep = this.getEnemyPos();
    const hitPos = new THREE.Vector3(ep.x, 2.0, ep.z);
    this.vfx.spawnSparks(hitPos, isCrit ? 0xffe08a : this.playerGlow, isCrit ? 28 : 16, isCrit ? 10 : 7);
    this.onCombatText(
      new THREE.Vector3(ep.x, 3.1, ep.z),
      isCrit ? `CRIT -${dmg}!` : (label ? `${label} -${dmg}` : `-${dmg}`),
      isCrit ? 'crit' : 'damage',
    );
    if (isCrit) {
      this.onShake(0.32);
      this.onPostFx(0.006, 0.09);
      playHeavyImpact();
    } else {
      playClash();
    }
    this.updateHud();

    if (this.enemyHp <= 0) {
      this.finishFight(this.playerIsAttacker ? 'attacker_won' : 'defender_won');
    }
  }

  damagePlayer(baseDmg, hitOrigin) {
    if (this.finished) return;
    const pp = this.player.root.position;

    // 1. Perfect Dodge (i-frames)
    if (this.iFrameTimer > 0) {
      this.onCombatText(new THREE.Vector3(pp.x, 3.0, pp.z), 'PERFECT DODGE!', 'parry');
      this.specialCd = Math.max(0, this.specialCd * 0.5);
      this.onSlowMo(0.14);
      this.onPostFx(0.005, 0.06);
      return;
    }

    // 2. Shield Guard / Perfect Parry!
    if (this.guarding) {
      if (this.time - this.guardStartTime <= PARRY_WINDOW) {
        this.onCombatText(new THREE.Vector3(pp.x, 3.2, pp.z), 'PERFECT PARRY!', 'parry');
        this.vfx.spawnShockwave(new THREE.Vector3(pp.x, 0.08, pp.z), 0x56f0ff, 3.8, 0.42);
        this.vfx.spawnSparks(new THREE.Vector3(pp.x, 1.8, pp.z), 0x8ceeff, 26, 9);
        if (this.enemy) {
          this.enemyStaggerTimer = 1.45;
          this.enemyActionCd = Math.max(this.enemyActionCd, 1.6);
        }
        this.onSlowMo(0.18);
        this.onShake(0.32);
        this.onPostFx(0.006, 0.08);
        playClash();
        return;
      }
      const reduced = Math.max(4, Math.round(baseDmg * 0.3));
      this.playerHp = Math.max(0, this.playerHp - reduced);
      this.onCombatText(new THREE.Vector3(pp.x, 2.8, pp.z), `BLOCK -${reduced}`, 'parry');
      playClash();
    } else {
      const dmg = Math.round(baseDmg);
      this.playerHp = Math.max(0, this.playerHp - dmg);
      this.playerHitTimer = 0.22;
      this.onCombatText(new THREE.Vector3(pp.x, 3.0, pp.z), `-${dmg}`, 'shatter');
      this.onShake(0.38);
      this.onPostFx(0.007, 0.09);
      playHeavyImpact();
    }

    if (hitOrigin) {
      const push = new THREE.Vector3(pp.x - hitOrigin.x, 0, pp.z - hitOrigin.z).normalize();
      pp.addScaledVector(push, 0.85);
      clampToArena(pp, 0.8);
    }
    this.updateHud();

    if (this.playerHp <= 0) {
      this.finishFight(this.playerIsAttacker ? 'defender_won' : 'attacker_won');
    }
  }

  finishFight(outcome) {
    if (this.finished) return;
    this.finished = true;
    if (this.onEnd) this.onEnd(outcome);
  }

  // ---------------------------------------------------------------- Enemy Telegraph Scheduling
  scheduleEnemyAttack() {
    const pp = this.player.root.position;
    const ep = this.getEnemyPos();
    const dx = pp.x - ep.x;
    const dz = pp.z - ep.z;
    const dist = Math.hypot(dx, dz);
    const dir = dist > 0.05 ? new THREE.Vector3(dx / dist, 0, dz / dist) : new THREE.Vector3(-1, 0, 0);

    if (this.obelisk) {
      // Obelisk alternates between lava tiles near itself and a laser lane aimed at player
      if (Math.random() < 0.5) {
        const end = ep.clone().addScaledVector(dir, 11);
        this.vfx.spawnLaserLane(ep, end, 0x38bdf8, 1.35, 0.78);
        this.hazards.push({
          kind: 'lane',
          ax: ep.x,
          az: ep.z,
          bx: end.x,
          bz: end.z,
          width: 1.0,
          dmg: 18,
          age: 0,
          triggerAt: 0.74,
          done: false,
          color: 0x38bdf8,
        });
      } else {
        const pts = [
          { x: pp.x, z: pp.z },
          { x: ep.x + 2.1, z: ep.z },
          { x: ep.x - 2.1, z: ep.z },
        ];
        this.vfx.spawnLavaTiles(pts, 0.92);
        for (const pt of pts) {
          this.hazards.push({
            kind: 'tile',
            x: pt.x,
            z: pt.z,
            radius: 1.35,
            dmg: 18,
            age: 0,
            triggerAt: 0.72,
            done: false,
            color: 0x38bdf8,
          });
        }
      }
      this.enemyActionCd = 1.95;
      return;
    }

    // Living Boss AI
    const roll = Math.random();
    const dmgScale = { p: 16, n: 22, b: 20, r: 26, q: 25, k: 28 }[this.enemyType] || 20;

    if (dist < 4.3 && roll < 0.52) {
      // Telegraphed Melee AoE Ring Cleave
      this.enemyPose = 'windup';
      this.enemyPoseTimer = 0.65;
      this.enemy.root.rotation.y = Math.atan2(dir.x, dir.z);
      this.vfx.spawnAoeRing(ep, 3.6, this.enemyGlow, 0.62);
      this.hazards.push({
        kind: 'ring',
        x: ep.x,
        z: ep.z,
        radius: 3.65,
        dmg: dmgScale,
        age: 0,
        triggerAt: 0.56,
        done: false,
        color: this.enemyGlow,
        isBossMelee: true,
      });
      this.enemyActionCd = 1.45;
    } else if (['n', 'b', 'q'].includes(this.enemyType) && roll < 0.85) {
      // Telegraphed Laser Lane Charge or Arcane Beam
      this.enemy.root.rotation.y = Math.atan2(dir.x, dir.z);
      const end = ep.clone().addScaledVector(dir, 11.5);
      this.vfx.spawnLaserLane(ep, end, this.enemyGlow, 1.4, 0.76);
      this.enemyPose = this.enemyType === 'b' ? 'cast' : 'thrust';
      this.enemyPoseTimer = 0.82;
      this.hazards.push({
        kind: 'lane',
        ax: ep.x,
        az: ep.z,
        bx: end.x,
        bz: end.z,
        width: 1.05,
        dmg: dmgScale + 6,
        age: 0,
        triggerAt: 0.72,
        done: false,
        color: this.enemyGlow,
        chargeDir: this.enemyType !== 'b' ? dir : null,
      });
      this.enemyActionCd = 1.7;
    } else {
      // Molten Lava Tile Eruption around the player
      const pts = [
        { x: pp.x, z: pp.z },
        { x: pp.x + 2.2, z: pp.z + 1.0 },
        { x: pp.x - 2.2, z: pp.z - 1.0 },
        { x: pp.x + 0.6, z: pp.z - 2.4 },
      ];
      this.vfx.spawnLavaTiles(pts, 0.98);
      this.enemyPose = 'slam';
      this.enemyPoseTimer = 0.85;
      for (const pt of pts) {
        this.hazards.push({
          kind: 'tile',
          x: pt.x,
          z: pt.z,
          radius: 1.38,
          dmg: dmgScale + 4,
          age: 0,
          triggerAt: 0.8,
          done: false,
          color: 0xff5a1f,
        });
      }
      this.enemyActionCd = 1.85;
    }
  }

  // ---------------------------------------------------------------- Per-frame Update
  update(dt) {
    if (this.finished) return;
    this.time += dt;

    // Cooldowns
    this.atkCooldown = Math.max(0, this.atkCooldown - dt);
    this.specialCd = Math.max(0, this.specialCd - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.iFrameTimer = Math.max(0, this.iFrameTimer - dt);
    this.playerHitTimer = Math.max(0, this.playerHitTimer - dt);
    this.enemyHitTimer = Math.max(0, this.enemyHitTimer - dt);
    this.enemyStaggerTimer = Math.max(0, this.enemyStaggerTimer - dt);
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    // Player Movement & Pose
    const pp = this.player.root.position;
    let playerPose = 'idle';
    let poseT = 0;

    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      pp.addScaledVector(this.dodgeDir, 19.5 * dt);
      clampToArena(pp, 0.8);
      this.player.root.rotation.y = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
      playerPose = 'run';
      poseT = 1;
    } else if (this.specialTimer > 0) {
      this.specialTimer -= dt;
      if (this.player.type === 'n') {
        pp.addScaledVector(this.specialVel, dt * 0.45);
        clampToArena(pp, 0.8);
      }
      playerPose = this.player.type === 'b' ? 'cast' : (this.player.type === 'r' ? 'slam' : 'slash');
      poseT = 1 - this.specialTimer / 0.42;
    } else if (this.atkTimer > 0) {
      this.atkTimer -= dt;
      const p = 1 - Math.max(0, this.atkTimer / Math.max(0.05, this.atkDuration));
      playerPose = this.atkPose;
      poseT = p;
      // Melee forward cone hit check mid-swing
      if (!this.atkHitDone && p >= 0.35 && this.player.type !== 'b') {
        this.atkHitDone = true;
        const reach = this.comboStep === 3 ? 3.8 : 3.2;
        if (this.distanceToEnemy() <= reach) {
          const base = this.comboStep === 3 ? 34 : (this.comboStep === 2 ? 23 : 18);
          this.damageEnemy(base, this.comboStep === 3);
        }
      }
    } else {
      const inp = this.getMoveInput();
      const spd = this.playerSpeed * (this.guarding ? 0.46 : 1.0);
      if (inp.len > 0.05) {
        pp.x += inp.x * spd * dt;
        pp.z += inp.z * spd * dt;
        clampToArena(pp, 0.8);
        const moveYaw = Math.atan2(inp.x, inp.z);
        this.player.root.rotation.y = lerpAngle(this.player.root.rotation.y, moveYaw, Math.min(1, dt * 14));
        playerPose = 'run';
        poseT = this.time * 0.9;
      } else {
        const aim = this.getAimDir();
        this.player.root.rotation.y = lerpAngle(this.player.root.rotation.y, Math.atan2(aim.x, aim.z), Math.min(1, dt * 10));
      }
      if (this.guarding) {
        playerPose = 'block';
        poseT = 1;
      }
    }

    if (this.playerHitTimer > 0) {
      playerPose = 'hit';
      poseT = 1 - this.playerHitTimer / 0.22;
    }
    this.player.animatePose(playerPose, poseT, this.time);

    // Update ground reticle & cursor marker
    this.reticle.position.set(pp.x, 0, pp.z);
    this.reticle.rotation.y = Math.atan2(this.getAimDir().x, this.getAimDir().z);
    this.cursorMarker.position.set(this.aimWorld.x, 0.045, this.aimWorld.z);
    this.cursorMarker.rotation.z = this.time * 1.8;

    // Enemy AI Update
    const ep = this.getEnemyPos();
    if (this.obelisk && this.obelisk.visible) {
      this.obelisk.rotation.y = this.time * 1.0;
    }
    if (this.enemy && this.enemy.root.visible) {
      let ePose = 'idle';
      let eT = 0;

      if (this.enemyStaggerTimer > 0) {
        ePose = 'hit';
        eT = 0.55;
      } else if (this.enemyChargeTimer > 0) {
        this.enemyChargeTimer -= dt;
        ep.addScaledVector(this.enemyChargeVel, dt);
        clampToArena(ep, 0.9);
        ePose = 'thrust';
        eT = 1;
      } else if (this.enemyPoseTimer > 0) {
        this.enemyPoseTimer -= dt;
        ePose = this.enemyPose;
        eT = 1 - this.enemyPoseTimer / 0.7;
      } else {
        // Approach player smoothly
        const dx = pp.x - ep.x;
        const dz = pp.z - ep.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          this.enemy.root.rotation.y = lerpAngle(this.enemy.root.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 8));
        }
        const bossSpd = { p: 3.6, n: 4.8, b: 3.2, r: 3.1, q: 4.5, k: 3.5 }[this.enemyType] || 3.6;
        if (dist > 3.2) {
          ep.x += (dx / dist) * bossSpd * dt;
          ep.z += (dz / dist) * bossSpd * dt;
          clampToArena(ep, 0.9);
          ePose = 'run';
          eT = this.time * 0.85;
        }
      }
      if (this.enemyHitTimer > 0) {
        ePose = 'hit';
        eT = 1 - this.enemyHitTimer / 0.2;
      }
      this.enemy.animatePose(ePose, eT, this.time);
    }

    // Trigger Boss / Obelisk attacks on cadence
    if (this.enemyStaggerTimer <= 0) {
      this.enemyActionCd -= dt;
      if (this.enemyActionCd <= 0) {
        this.scheduleEnemyAttack();
      }
    }

    // Resolve Telegraphed Hazards
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.age += dt;
      if (!h.done && h.age >= h.triggerAt) {
        h.done = true;
        if (h.kind === 'ring') {
          this.vfx.spawnSlashArc(new THREE.Vector3(h.x, 1.8, h.z), this.enemy?.root.rotation.y || 0, h.color, 3.2, 0.34);
          this.vfx.spawnShockwave(new THREE.Vector3(h.x, 0.08, h.z), h.color, h.radius, 0.38);
          playSwing();
          if (Math.hypot(pp.x - h.x, pp.z - h.z) <= h.radius) {
            this.damagePlayer(h.dmg, new THREE.Vector3(h.x, 0, h.z));
          }
        } else if (h.kind === 'lane') {
          if (h.chargeDir && this.enemy) {
            this.enemyChargeVel.copy(h.chargeDir).multiplyScalar(22);
            this.enemyChargeTimer = 0.28;
            this.vfx.spawnSpeedStreaks(new THREE.Vector3(h.ax, 0, h.az), h.chargeDir.x >= 0 ? 1 : -1, h.color, 12);
            playLanceCharge();
          } else {
            this.vfx.spawnEnergyBeam(new THREE.Vector3(h.ax, 1.7, h.az), new THREE.Vector3(h.bx, 1.7, h.bz), h.color, 0.36);
            playMagicBeam();
          }
          if (distPointToSegment2D(pp.x, pp.z, h.ax, h.az, h.bx, h.bz) <= h.width) {
            this.damagePlayer(h.dmg, new THREE.Vector3(h.ax, 0, h.az));
          }
        } else if (h.kind === 'tile') {
          this.vfx.spawnSparks(new THREE.Vector3(h.x, 0.6, h.z), 0xff621a, 20, 8.5);
          this.vfx.spawnShockwave(new THREE.Vector3(h.x, 0.08, h.z), h.color, h.radius * 1.4, 0.36);
          playHeavyImpact();
          if (Math.hypot(pp.x - h.x, pp.z - h.z) <= h.radius) {
            this.damagePlayer(h.dmg, new THREE.Vector3(h.x, 0, h.z));
          }
        }
        this.hazards.splice(i, 1);
      }
    }

    // Update Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      let hit = false;
      if (p.owner === 'player') {
        const d = Math.hypot(p.mesh.position.x - ep.x, p.mesh.position.z - ep.z);
        if (d <= 1.35) {
          this.damageEnemy(p.dmg);
          hit = true;
        }
      }
      if (hit || p.life <= 0) {
        p.mesh.geometry?.dispose();
        p.mesh.material?.dispose();
        this.stage.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Elevated Action-RPG Camera tracking 70% player + 30% enemy
    const midX = pp.x * 0.68 + ep.x * 0.32;
    const midZ = pp.z * 0.68 + ep.z * 0.32;
    const targetCamPos = new THREE.Vector3(clamp(midX, -5.5, 5.5), 8.2, clamp(midZ + 10.6, 5.5, 13.8));
    this.camera.position.lerp(targetCamPos, Math.min(1, dt * 6.5));
    this.camera.lookAt(midX, 1.45, midZ - 0.8);

    this.updateHud();
  }

  updateHud() {
    const pPct = (this.playerHp / this.playerMaxHp) * 100;
    const ePct = (this.enemyHp / this.enemyMaxHp) * 100;

    if (this.playerIsAttacker) {
      this.hud.hpA.style.width = `${pPct}%`;
      this.hud.hpD.style.width = `${ePct}%`;
      if (this.hud.hpNumA) this.hud.hpNumA.textContent = `${this.playerHp}/${this.playerMaxHp}`;
      if (this.hud.hpNumD) this.hud.hpNumD.textContent = `${this.enemyHp}/${this.enemyMaxHp}`;
    } else {
      this.hud.hpA.style.width = `${ePct}%`;
      this.hud.hpD.style.width = `${pPct}%`;
      if (this.hud.hpNumA) this.hud.hpNumA.textContent = `${this.enemyHp}/${this.enemyMaxHp}`;
      if (this.hud.hpNumD) this.hud.hpNumD.textContent = `${this.playerHp}/${this.playerMaxHp}`;
    }

    // Skill bar cooldown overlays & combo pips
    if (this.combatHud.specialCd) {
      const spFrac = this.specialCd / this.specialSpec.cd;
      this.combatHud.specialCd.style.height = `${clamp(spFrac * 100, 0, 100)}%`;
      this.combatHud.specialSlot.classList.toggle('ready', this.specialCd <= 0.01);
    }
    if (this.combatHud.dodgeCd) {
      const dFrac = this.dodgeCd / DODGE_CD;
      this.combatHud.dodgeCd.style.height = `${clamp(dFrac * 100, 0, 100)}%`;
      this.combatHud.dodgeSlot.classList.toggle('ready', this.dodgeCd <= 0.01);
    }
    if (this.combatHud.guardSlot) {
      this.combatHud.guardSlot.classList.toggle('active', this.guarding);
    }
    if (this.combatHud.comboPips) {
      this.combatHud.comboPips.forEach((pip, idx) => {
        pip.classList.toggle('lit', idx < this.comboStep);
      });
    }
  }
}
