import * as THREE from 'three';
import {
  BOSS_TITLES,
  createChessPiece,
  createObelisk,
  createWarriorRig,
  getAccentColor,
  getGlowColor,
  getShardTemplate,
} from './assets.js';
import { createClockHands, createVolumetricGodRays } from './postfx.js';
import { PlayableCombatSession } from './arenaCombat.js';
import {
  playCheck,
  playClash,
  playCrowdCheer,
  playHeavyImpact,
  playLanceCharge,
  playMagicBeam,
  playShatter,
  playSwing,
  playTransformIn,
  playTransformOut,
  playVictory,
  setMusicMode,
} from './audio.js';

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function easeOutCubic(x) {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(x) {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function seg(t, a, b) {
  return clamp01((t - a) / (b - a));
}

const SIDE_LABEL = { w: 'White', b: 'Black' };

export class ArenaBattleDirector {
  constructor({ scene, camera, controls, boardStage, arenaRoot, vfx, hud, combatHud, postfx, onCombatText }) {
    this.scene = scene;
    this.camera = camera;
    this.controls = controls;
    this.boardStage = boardStage;
    this.arenaRoot = arenaRoot;
    this.vfx = vfx;
    this.hud = hud;
    this.combatHud = combatHud || null;
    this.postfx = postfx || null;
    this.onCombatText = onCombatText || null;

    this.stage = new THREE.Group();
    this.stage.name = 'battleStage';
    scene.add(this.stage);

    this.gears = [];
    this.arenaRoot.traverse((obj) => {
      obj.userData.baseY = obj.position.y;
      if (obj.name === 'ClockGear1') this.gears.push({ obj, speed: 0.28 });
      if (obj.name === 'ClockGear2') this.gears.push({ obj, speed: -0.18 });
      if (obj.name === 'ClockGear3') this.gears.push({ obj, speed: 0.34 });
    });

    this.godRays = createVolumetricGodRays();
    this.arenaRoot.add(this.godRays.group);

    this.giantClockL = createClockHands(3.15, 10, 10);
    this.giantClockL.group.position.set(-5.0, 5.6, -13.72);
    this.arenaRoot.add(this.giantClockL.group);

    this.giantClockR = createClockHands(3.15, 11, 55);
    this.giantClockR.group.position.set(5.0, 5.6, -13.72);
    this.arenaRoot.add(this.giantClockR.group);

    this.candelabraLights = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * (i + 0.5)) / 6;
      const lx = 11.2 * Math.cos(a);
      const lz = -11.2 * Math.sin(a);
      const light = new THREE.PointLight(0xff9438, 0, 15, 2);
      light.position.set(lx, 3.65, lz);
      this.arenaRoot.add(light);
      this.candelabraLights.push(light);
    }

    this.spotLight = new THREE.SpotLight(0xffe1ad, 0, 38, Math.PI * 0.36, 0.6, 1.8);
    this.spotLight.position.set(0, 16, 4);
    this.spotLight.target.position.set(0, 0, 0);
    this.arenaRoot.add(this.spotLight);
    this.arenaRoot.add(this.spotLight.target);

    this.atkLight = new THREE.PointLight(0x56f0ff, 0, 7.5, 2);
    this.defLight = new THREE.PointLight(0xff5a1f, 0, 7.5, 2);
    this.stage.add(this.atkLight);
    this.stage.add(this.defLight);

    this.active = null;
    this.combatSession = null;
    this.savedCamPos = new THREE.Vector3();
    this.savedTarget = new THREE.Vector3();
    this.shake = 0;
    this.slowMoTimer = 0;
    this.bannerTimer = 0;
    this.shaderTime = 0;

    this.arenaRoot.position.y = -18;
    this.arenaRoot.visible = false;
    this.boardStage.position.y = 0;
    this.boardStage.visible = true;
  }

  get isActive() {
    return this.active !== null;
  }

  get isPlayableCombat() {
    return Boolean(this.active && this.active.playable);
  }

  get phaseName() {
    return this.active ? this.active.phase : 'idle';
  }

  get modeName() {
    return this.active ? this.active.kind : 'none';
  }

  emitCombatText(worldPos, text, kind = 'damage') {
    if (this.onCombatText) this.onCombatText(worldPos, text, kind);
  }

  pulsePostFx(chromatic = 0.008, flash = 0.14) {
    if (!this.postfx) return;
    this.postfx.chromatic = Math.max(this.postfx.chromatic, chromatic);
    this.postfx.flash = Math.max(this.postfx.flash, flash);
  }

  showBanner(text, duration = 0.9) {
    this.hud.banner.textContent = text;
    this.hud.banner.classList.add('show');
    this.bannerTimer = duration;
  }

  hideBanner() {
    this.hud.banner.classList.remove('show');
    this.bannerTimer = 0;
  }

  setHp(el, pct) {
    el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }

  triggerOnce(state, key, fn) {
    if (state.fired[key]) return;
    state.fired[key] = true;
    fn();
  }

  disposeStage() {
    if (this.combatSession) {
      this.combatSession.dispose();
      this.combatSession = null;
    }
    const keep = new Set([this.atkLight, this.defLight]);
    for (let i = this.stage.children.length - 1; i >= 0; i--) {
      const c = this.stage.children[i];
      if (keep.has(c)) continue;
      this.stage.remove(c);
      c.traverse((o) => {
        if (o.userData?.disposeTex) o.userData.disposeTex.dispose();
        if (o.isSprite && o.material?.map && o.material.map !== this.vfx.glowTex) {
          o.material.map.dispose();
        }
        if (o.isSprite && o.material) o.material.dispose();
      });
    }
    this.atkLight.intensity = 0;
    this.defLight.intensity = 0;
  }

  playMoveBattle(moveInfo, options = {}) {
    this.cancel();

    const playable = Boolean(options.playable && this.combatHud);
    const playerSide = options.playerSide || moveInfo.color;

    this.savedCamPos.copy(this.camera.position);
    this.savedTarget.copy(this.controls.target);
    this.controls.enabled = false;

    setMusicMode('battle');

    const isCapture = Boolean(moveInfo.captured);
    const isCastle = Boolean(moveInfo.flags && (moveInfo.flags.includes('k') || moveInfo.flags.includes('q')));
    const attackerColor = moveInfo.color;
    const defenderColor = attackerColor === 'w' ? 'b' : 'w';
    const playerIsAttacker = playerSide === attackerColor;

    const atkAccent = getAccentColor(attackerColor);
    const atkGlow = getGlowColor(attackerColor);
    const defAccent = isCapture ? getAccentColor(defenderColor) : atkGlow;
    const defGlow = isCapture ? getGlowColor(defenderColor) : atkGlow;

    const atkType = moveInfo.promotion && !isCapture ? moveInfo.promotion : moveInfo.piece;
    const atkName = `${SIDE_LABEL[attackerColor]} ${BOSS_TITLES[atkType] || atkType}`;
    const defName = isCapture
      ? `${SIDE_LABEL[defenderColor]} ${BOSS_TITLES[moveInfo.captured] || moveInfo.captured}`
      : `Seal of ${moveInfo.to.toUpperCase()}`;

    document.body.classList.add('battle');
    this.hud.battleHud.classList.remove('hidden');
    this.hud.skipBtn.classList.remove('hidden');
    this.hud.nameA.textContent = atkName;
    this.hud.nameD.textContent = defName;
    this.hud.tagA.textContent = playable && playerIsAttacker ? 'YOU' : (isCapture ? 'CHALLENGER' : 'VANGUARD');
    this.hud.tagD.textContent = playable && !playerIsAttacker ? 'YOU (DEFEND)' : (isCapture ? 'GUARDIAN' : 'TERRITORY');
    this.hud.vsBadge.textContent = isCapture ? 'VS' : '⚔';
    this.hud.rightFighter.classList.toggle('seal', !isCapture);
    this.setHp(this.hud.hpA, 100);
    this.setHp(this.hud.hpD, 100);
    if (this.hud.hpNumA) this.hud.hpNumA.textContent = '';
    if (this.hud.hpNumD) this.hud.hpNumD.textContent = '';

    this.atkLight.color.setHex(atkGlow);
    this.defLight.color.setHex(defGlow);

    const atkStartX = isCapture ? -4.1 : -3.5;
    const defStartX = isCapture ? 4.1 : 3.0;

    const atkChess = createChessPiece(moveInfo.piece, attackerColor);
    atkChess.scale.setScalar(2.65);
    atkChess.position.set(atkStartX, 0, 0);
    atkChess.rotation.y = Math.PI / 2;
    this.stage.add(atkChess);

    const atkWarrior = createWarriorRig(atkType, attackerColor);
    atkWarrior.root.scale.multiplyScalar(1.62);
    atkWarrior.root.position.set(atkStartX, 0, 0);
    atkWarrior.root.rotation.y = Math.PI / 2;
    atkWarrior.root.visible = false;
    this.stage.add(atkWarrior.root);

    let extraChess = null;
    let extraWarrior = null;
    if (isCastle) {
      extraChess = createChessPiece('r', attackerColor);
      extraChess.scale.setScalar(2.5);
      extraChess.position.set(atkStartX - 1.5, 0, -2.2);
      extraChess.rotation.y = Math.PI / 2;
      this.stage.add(extraChess);

      extraWarrior = createWarriorRig('r', attackerColor);
      extraWarrior.root.scale.multiplyScalar(1.48);
      extraWarrior.root.position.set(atkStartX - 1.5, 0, -2.2);
      extraWarrior.root.rotation.y = Math.PI / 2;
      extraWarrior.root.visible = false;
      this.stage.add(extraWarrior.root);
    }

    let defChess = null;
    let defWarrior = null;
    let obelisk = null;

    if (isCapture) {
      defChess = createChessPiece(moveInfo.captured, defenderColor);
      defChess.scale.setScalar(2.65);
      defChess.position.set(defStartX, 0, 0);
      defChess.rotation.y = -Math.PI / 2;
      this.stage.add(defChess);

      defWarrior = createWarriorRig(moveInfo.captured, defenderColor);
      defWarrior.root.scale.multiplyScalar(1.62);
      defWarrior.root.position.set(defStartX, 0, 0);
      defWarrior.root.rotation.y = -Math.PI / 2;
      defWarrior.root.visible = false;
      this.stage.add(defWarrior.root);
    } else {
      obelisk = createObelisk(moveInfo.to, atkGlow);
      obelisk.position.set(defStartX, 0, 0);
      obelisk.scale.setScalar(0.01);
      this.stage.add(obelisk);
    }

    this.arenaRoot.visible = true;
    this.arenaRoot.position.y = -18;
    this.boardStage.visible = true;
    this.boardStage.position.y = 0;

    return new Promise((resolve) => {
      this.active = {
        kind: isCapture ? 'duel' : 'claim',
        playable,
        playerIsAttacker,
        outcome: 'attacker_won',
        moveInfo,
        time: 0,
        resolveTime: 0,
        outTime: 0,
        duration: isCapture ? 4.85 : 2.95,
        phase: 'transform_in',
        fired: {},
        atkStartX,
        defStartX,
        atkAccent,
        atkGlow,
        defAccent,
        defGlow,
        atkChess,
        atkWarrior,
        extraChess,
        extraWarrior,
        defChess,
        defWarrior,
        obelisk,
        resolve,
        camTargetLook: new THREE.Vector3(),
      };
    });
  }

  finish(outcome = 'attacker_won', restoreCam = true) {
    if (!this.active) return;
    const { resolve } = this.active;
    this.active = null;

    setMusicMode('parlor');
    this.vfx.clear();
    this.disposeStage();
    this.hideBanner();

    this.arenaRoot.position.y = -18;
    this.arenaRoot.visible = false;
    this.boardStage.position.y = 0;
    this.boardStage.visible = true;
    for (const l of this.candelabraLights) l.intensity = 0;
    this.spotLight.intensity = 0;

    document.body.classList.remove('battle');
    this.hud.battleHud.classList.add('hidden');
    this.hud.skipBtn.classList.add('hidden');
    if (this.combatHud?.bar) this.combatHud.bar.classList.add('hidden');
    this.hud.rightFighter.classList.remove('seal');

    if (restoreCam) {
      this.camera.position.copy(this.savedCamPos);
      this.controls.target.copy(this.savedTarget);
      this.controls.update();
    }
    this.controls.enabled = true;
    this.shake = 0;
    this.slowMoTimer = 0;

    if (resolve) resolve({ outcome });
  }

  skip() {
    if (!this.active) return;
    this.finish('attacker_won', true);
  }

  cancel() {
    if (!this.active) return;
    this.finish('cancelled', true);
  }

  getFinishBanner(moveInfo) {
    if (moveInfo.isCheckmate) return 'CHECKMATE!';
    if (moveInfo.isCheck) return 'CHECK!';
    if (moveInfo.promotion) return 'PROMOTED!';
    if (moveInfo.flags && (moveInfo.flags.includes('k') || moveInfo.flags.includes('q'))) return 'CASTLED!';
    if (moveInfo.captured) return 'VICTORY!';
    return `${moveInfo.to.toUpperCase()} CLAIMED!`;
  }

  update(rawDt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= rawDt;
      if (this.bannerTimer <= 0) this.hud.banner.classList.remove('show');
    }

    const st = this.active;
    if (!st) return;

    let timeScale = 1.0;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
      timeScale = 0.16;
    }

    const dt = Math.min(rawDt, 0.05) * timeScale;
    st.time += dt;
    this.shaderTime += dt;
    const t = st.time;

    for (const g of this.gears) {
      g.obj.rotateY(dt * g.speed);
    }
    this.giantClockL.update(dt, 4.5);
    this.giantClockR.update(dt, -3.2);
    this.godRays.update(this.shaderTime);

    this.atkLight.position.set(st.atkWarrior.root.position.x, 1.5, st.atkWarrior.root.position.z + 0.5);
    this.atkLight.intensity = st.atkWarrior.root.visible ? 5.5 : 0;
    if (st.defWarrior) {
      this.defLight.position.set(st.defWarrior.root.position.x, 1.5, st.defWarrior.root.position.z + 0.5);
      this.defLight.intensity = st.defWarrior.root.visible ? 6.0 : 0;
    } else if (st.obelisk) {
      this.defLight.position.set(st.obelisk.position.x, 1.8, 0.5);
      this.defLight.intensity = st.obelisk.visible ? 4.0 : 0;
    }

    const vis = clamp01((this.arenaRoot.position.y + 18) / 18);
    this.candelabraLights.forEach((l, i) => {
      const flicker = 0.84 + Math.sin(this.shaderTime * 14 + i * 2.1) * 0.12 + Math.sin(this.shaderTime * 27 + i) * 0.06;
      l.intensity = 8.5 * vis * flicker;
    });
    this.spotLight.intensity = 18 * vis;

    if (st.playable) {
      this.updatePlayable(st, dt, t);
    } else if (st.kind === 'duel') {
      this.updateDuel(st, t);
      if (t >= st.duration) this.finish('attacker_won', true);
    } else {
      this.updateClaim(st, t);
      if (t >= st.duration) this.finish('attacker_won', true);
    }

    this.applyCameraShake(rawDt);
  }

  // ---------------------------------------------------------------- Playable Combat Lifecycle
  updatePlayable(st, dt, t) {
    // Phase 1: Transform In (0 -> 0.95s)
    if (st.phase === 'transform_in') {
      this.triggerOnce(st, 'play_in', () => {
        playTransformIn();
        this.pulsePostFx(0.006, 0.06);
        this.showBanner(st.playerIsAttacker ? 'FIGHT!' : 'DEFEND!', 0.85);
      });

      const wIn = seg(t, 0.0, 0.78);
      this.updateWorldTransform(wIn, 0);

      if (t < 0.52) {
        const spin = seg(t, 0.1, 0.52);
        st.atkChess.visible = true;
        st.atkChess.rotation.y = Math.PI / 2 + spin * spin * Math.PI * 5;
        st.atkChess.position.y = Math.sin(spin * Math.PI) * 0.55;
        st.atkChess.scale.setScalar(2.65 * (1 - spin * 0.45));
        if (st.defChess) {
          st.defChess.visible = true;
          st.defChess.rotation.y = -Math.PI / 2 - spin * spin * Math.PI * 5;
          st.defChess.position.y = Math.sin(spin * Math.PI) * 0.55;
          st.defChess.scale.setScalar(2.65 * (1 - spin * 0.45));
        }
      }

      if (t >= 0.3) {
        this.triggerOnce(st, 'play_morph', () => {
          this.vfx.spawnTransformVortex(new THREE.Vector3(st.atkStartX, 0, 0), st.atkGlow, 0.6);
          this.vfx.spawnShockwave(new THREE.Vector3(st.atkStartX, 0.06, 0), st.atkAccent, 3.2, 0.45);
          if (st.defWarrior) {
            this.vfx.spawnTransformVortex(new THREE.Vector3(st.defStartX, 0, 0), st.defGlow, 0.6);
            this.vfx.spawnShockwave(new THREE.Vector3(st.defStartX, 0.06, 0), st.defAccent, 3.2, 0.45);
          }
          if (st.extraWarrior) {
            this.vfx.spawnTransformVortex(st.extraWarrior.root.position.clone(), st.atkGlow, 0.55);
          }
        });
      }

      if (st.obelisk) {
        st.obelisk.scale.setScalar(Math.max(0.01, easeOutCubic(seg(t, 0.28, 0.78))));
      }

      if (t >= 0.52) {
        st.atkChess.visible = false;
        st.atkWarrior.root.visible = true;
        const pop = easeOutCubic(seg(t, 0.52, 0.85));
        st.atkWarrior.root.scale.setScalar(st.atkWarrior.scale * 1.62 * (0.22 + 0.78 * pop));
        st.atkWarrior.animatePose('idle', 0, t);
        if (st.defChess && st.defWarrior) {
          st.defChess.visible = false;
          st.defWarrior.root.visible = true;
          st.defWarrior.root.scale.setScalar(st.defWarrior.scale * 1.62 * (0.22 + 0.78 * pop));
          st.defWarrior.animatePose('idle', 0, t);
        }
        if (st.extraChess && st.extraWarrior) {
          st.extraChess.visible = false;
          st.extraWarrior.root.visible = true;
          st.extraWarrior.root.scale.setScalar(st.extraWarrior.scale * 1.48 * (0.22 + 0.78 * pop));
          st.extraWarrior.animatePose('idle', 0, t);
        }
      }

      const camP = easeInOutCubic(wIn);
      this.camera.position.lerpVectors(this.savedCamPos, new THREE.Vector3(0, 8.2, 10.6), camP);
      st.camTargetLook.lerpVectors(this.savedTarget, new THREE.Vector3(0, 1.45, -0.8), camP);
      this.controls.target.copy(st.camTargetLook);
      this.camera.lookAt(st.camTargetLook);

      if (t >= 0.95) {
        st.atkWarrior.root.scale.setScalar(st.atkWarrior.scale * 1.62);
        if (st.defWarrior) st.defWarrior.root.scale.setScalar(st.defWarrior.scale * 1.62);
        if (st.extraWarrior) st.extraWarrior.root.scale.setScalar(st.extraWarrior.scale * 1.48);
        if (st.obelisk) st.obelisk.scale.setScalar(1);

        st.phase = 'combat';
        const playerWarrior = st.playerIsAttacker ? st.atkWarrior : st.defWarrior;
        const enemyWarrior = st.playerIsAttacker ? st.defWarrior : st.atkWarrior;
        const enemyType = st.playerIsAttacker ? (st.moveInfo.captured || 'p') : st.moveInfo.piece;

        this.combatSession = new PlayableCombatSession({
          stage: this.stage,
          camera: this.camera,
          vfx: this.vfx,
          hud: this.hud,
          combatHud: this.combatHud,
          playerWarrior,
          enemyWarrior,
          obelisk: st.obelisk,
          playerIsAttacker: st.playerIsAttacker,
          enemyType,
          onCombatText: (p, txt, kind) => this.emitCombatText(p, txt, kind),
          onPostFx: (ch, fl) => this.pulsePostFx(ch, fl),
          onShake: (s) => { this.shake = Math.max(this.shake, s); },
          onSlowMo: (s) => { this.slowMoTimer = Math.max(this.slowMoTimer, s); },
          onEnd: (outcome) => {
            if (!this.active || this.active.phase !== 'combat') return;
            st.outcome = outcome;
            st.phase = 'resolve';
            st.resolveTime = 0;

            const loserObj = outcome === 'attacker_won'
              ? (st.defWarrior ? st.defWarrior.root : st.obelisk)
              : st.atkWarrior.root;
            const winnerObj = outcome === 'attacker_won' ? st.atkWarrior : st.defWarrior;
            const loserColor = outcome === 'attacker_won' ? st.defAccent : st.atkAccent;
            const winnerColor = outcome === 'attacker_won' ? st.atkAccent : st.defAccent;

            if (loserObj) {
              const lp = loserObj.position.clone();
              loserObj.visible = false;
              this.vfx.spawnLightningPillar(lp, winnerColor, 0.55);
              this.vfx.spawnCraterDecal(lp, 3.3, 2.2);
              this.vfx.spawnShatter(new THREE.Vector3(lp.x, 0.5, lp.z), loserColor, getShardTemplate(), 38);
              this.vfx.spawnSparks(new THREE.Vector3(lp.x, 1.8, lp.z), winnerColor, 54, 12);
              this.vfx.spawnShockwave(new THREE.Vector3(lp.x, 0.08, lp.z), winnerColor, 6.8, 0.6);
            }
            if (winnerObj) winnerObj.animatePose('victory', 0.5, t);

            this.slowMoTimer = 0.26;
            this.shake = 0.68;
            this.pulsePostFx(0.008, 0.12);
            playShatter();

            if (outcome === 'attacker_won') {
              if (st.moveInfo.isCheckmate) playVictory();
              else if (st.moveInfo.isCheck) {
                playCheck();
                playCrowdCheer();
              } else {
                playCrowdCheer();
              }
              const msg = st.playerIsAttacker ? this.getFinishBanner(st.moveInfo) : 'DEFEATED!';
              this.showBanner(msg, 0.95);
            } else {
              playCrowdCheer();
              this.showBanner(st.playerIsAttacker ? 'REPELLED!' : 'DEFENDED!', 0.95);
            }

            if (this.combatSession) {
              this.combatSession.dispose();
              this.combatSession = null;
            }
          },
        });
      }
      return;
    }

    // Phase 2: Live Player-Controlled Combat
    if (st.phase === 'combat') {
      if (this.combatSession) this.combatSession.update(dt);
      if (st.extraWarrior) st.extraWarrior.animatePose('victory', 0.5, t);
      return;
    }

    // Phase 3: Victory / Defeat Resolution (0 -> 0.95s)
    if (st.phase === 'resolve') {
      st.resolveTime += dt;
      const winner = st.outcome === 'attacker_won' ? st.atkWarrior : st.defWarrior;
      if (winner) winner.animatePose('victory', st.resolveTime, t);
      if (st.extraWarrior) st.extraWarrior.animatePose('victory', st.resolveTime, t);
      if (st.resolveTime >= 0.95) {
        st.phase = 'transform_out';
        st.outTime = 0;
        playTransformOut();
        if (winner) this.vfx.spawnTransformVortex(winner.root.position.clone(), st.atkGlow, 0.52);
      }
      return;
    }

    // Phase 4: Transform Back to Candlelit Parlor (0 -> 0.85s)
    st.outTime += dt;
    const out = seg(st.outTime, 0, 0.85);
    const survivor = st.outcome === 'attacker_won' ? st.atkWarrior : st.defWarrior;
    const survivorChess = st.outcome === 'attacker_won' ? st.atkChess : st.defChess;
    if (survivor && survivorChess) {
      if (out < 0.35) {
        survivor.root.scale.setScalar(survivor.scale * 1.62 * (1 - (out / 0.35) * 0.7));
      } else {
        survivor.root.visible = false;
        survivorChess.visible = true;
        survivorChess.position.copy(survivor.root.position);
        survivorChess.scale.setScalar(2.65 * (1 - seg(out, 0.35, 0.9)));
        survivorChess.rotation.y += 0.25;
      }
    }
    if (st.extraWarrior && out >= 0.35) st.extraWarrior.root.visible = false;

    this.updateWorldTransform(1, out);
    const camEase = easeInOutCubic(out);
    this.camera.position.lerpVectors(this.camera.position.clone(), this.savedCamPos, camEase * 0.18 + out * 0.15);
    this.controls.target.lerp(this.savedTarget, camEase * 0.25);
    this.camera.lookAt(this.controls.target);

    if (out >= 1) {
      this.finish(st.outcome, true);
    }
  }

  // ---------------------------------------------------------------- Existing Cinematic Modes (kept for Auto-Duel & AI non-captures)
  applyCameraShake(dt) {
    if (this.shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.7;
      this.camera.position.z += (Math.random() - 0.5) * this.shake * 0.6;
      this.shake = Math.max(0, this.shake - dt * 2.4);
    }
  }

  updateWorldTransform(inProgress, outProgress) {
    const k = inProgress - outProgress;
    this.boardStage.position.y = -18.0 * easeInOutCubic(k);
    this.arenaRoot.position.y = -18.0 * (1 - easeInOutCubic(k));
    this.boardStage.visible = k < 0.96;
    this.arenaRoot.visible = k > 0.02;
  }

  spawnTelegraphForPiece(piece, fromX, toX, color) {
    if (piece === 'r') {
      this.vfx.spawnAoeRing(new THREE.Vector3(toX, 0, 0), 3.6, color, 0.72);
      this.vfx.spawnLavaTiles(
        [
          { x: toX, z: 0 },
          { x: toX - 1.9, z: 0 },
          { x: toX + 1.9, z: 0 },
          { x: toX, z: -1.9 },
          { x: toX, z: 1.9 },
        ],
        0.95,
      );
    } else if (piece === 'b') {
      this.vfx.spawnLaserLane(new THREE.Vector3(fromX, 0, -1.8), new THREE.Vector3(toX, 0, 0.8), color, 1.0, 0.72);
      this.vfx.spawnLaserLane(new THREE.Vector3(fromX, 0, 1.8), new THREE.Vector3(toX, 0, -0.8), color, 1.0, 0.72);
      this.vfx.spawnLavaTiles([{ x: toX, z: 0 }], 0.85);
    } else {
      this.vfx.spawnLaserLane(new THREE.Vector3(fromX, 0, 0), new THREE.Vector3(toX, 0, 0), color, 1.35, 0.72);
      this.vfx.spawnLavaTiles(
        [
          { x: toX, z: 0 },
          { x: lerp(fromX, toX, 0.55), z: 0 },
        ],
        0.88,
      );
    }
  }

  triggerFinisherEffects(st, impactX) {
    const { moveInfo } = st;
    const hitPos = new THREE.Vector3(impactX, 1.9, 0);
    const piece = moveInfo.piece;

    if (piece === 'k' || moveInfo.isCheckmate) {
      this.vfx.spawnLightningPillar(new THREE.Vector3(impactX, 0, 0), st.atkAccent, 0.58);
      this.vfx.spawnCraterDecal(new THREE.Vector3(impactX, 0, 0), 3.4, 2.5);
      this.vfx.spawnSlashArc(new THREE.Vector3(impactX - 0.3, 2.1, 0.35), Math.PI / 2, st.atkAccent, 3.6, 0.48);
      playHeavyImpact();
    } else if (piece === 'r') {
      this.vfx.spawnCraterDecal(new THREE.Vector3(impactX, 0, 0), 3.2, 2.4);
      this.vfx.spawnShockwave(new THREE.Vector3(impactX, 0.08, 0), st.atkAccent, 7.6, 0.65);
      playHeavyImpact();
    } else if (piece === 'b') {
      this.vfx.spawnEnergyBeam(st.atkWarrior.getWeaponTipWorld(), hitPos, st.atkGlow, 0.6);
      this.vfx.spawnLightningPillar(new THREE.Vector3(impactX, 0, 0), st.atkGlow, 0.42);
      playMagicBeam();
    } else if (piece === 'q') {
      this.vfx.spawnSpeedStreaks(new THREE.Vector3(impactX - 1.5, 0, 0), 1, st.atkGlow, 18);
      this.vfx.spawnSlashArc(new THREE.Vector3(impactX, 2.0, 0.35), Math.PI / 2, st.atkGlow, 3.6, 0.48);
      this.vfx.spawnSlashArc(new THREE.Vector3(impactX, 1.9, -0.35), -Math.PI / 2, st.atkAccent, 3.4, 0.48);
      playMagicBeam();
      playHeavyImpact();
    } else if (piece === 'n') {
      this.vfx.spawnSpeedStreaks(new THREE.Vector3(impactX - 1.8, 0, 0), 1, st.atkGlow, 16);
      this.vfx.spawnSlashArc(new THREE.Vector3(impactX - 0.3, 1.9, 0.3), Math.PI / 2, st.atkGlow, 2.8, 0.38);
      playHeavyImpact();
    } else {
      this.vfx.spawnSlashArc(new THREE.Vector3(impactX - 0.4, 2.0, 0.35), Math.PI / 2, st.atkGlow, 3.1, 0.45);
      playHeavyImpact();
    }

    this.vfx.spawnSparks(hitPos, st.atkGlow, 58, 12.5);
    this.vfx.spawnSparks(hitPos, st.defGlow, 36, 9.8);
    this.vfx.spawnShockwave(new THREE.Vector3(impactX, 0.08, 0), st.atkAccent, 6.8, 0.62);
    this.vfx.spawnShatter(new THREE.Vector3(impactX, 0.4, 0), st.defAccent, getShardTemplate(), 38);

    this.emitCombatText(new THREE.Vector3(impactX, 3.3, 0), moveInfo.isCheckmate ? 'OBLITERATED!' : 'CRIT -88!', 'crit');
    this.emitCombatText(new THREE.Vector3(impactX + 0.5, 2.5, 0.4), 'SHATTERED!', 'shatter');

    this.pulsePostFx(0.008, 0.12);
    this.shake = 0.72;
    this.slowMoTimer = 0.26;
  }

  updateDuel(st, t) {
    const { atkChess, atkWarrior, defChess, defWarrior, moveInfo } = st;
    const isRanged = moveInfo.piece === 'b';
    const defIsRanged = moveInfo.captured === 'b';

    if (t < 1.1) {
      st.phase = 'transform_in';
      this.triggerOnce(st, 'sfx_in', () => {
        playTransformIn();
        this.pulsePostFx(0.006, 0.06);
        this.showBanner('BATTLE!', 0.85);
      });

      const wIn = seg(t, 0.0, 0.82);
      this.updateWorldTransform(wIn, 0);

      if (t < 0.58) {
        const spin = seg(t, 0.12, 0.58);
        atkChess.visible = true;
        defChess.visible = true;
        atkChess.rotation.y = Math.PI / 2 + spin * spin * Math.PI * 6;
        defChess.rotation.y = -Math.PI / 2 - spin * spin * Math.PI * 6;
        atkChess.position.y = Math.sin(spin * Math.PI) * 0.6;
        defChess.position.y = Math.sin(spin * Math.PI) * 0.6;
        atkChess.scale.setScalar(2.65 * (1 - spin * 0.45));
        defChess.scale.setScalar(2.65 * (1 - spin * 0.45));
      }

      if (t >= 0.36) {
        this.triggerOnce(st, 'morph_in', () => {
          this.vfx.spawnTransformVortex(new THREE.Vector3(st.atkStartX, 0, 0), st.atkGlow, 0.65);
          this.vfx.spawnTransformVortex(new THREE.Vector3(st.defStartX, 0, 0), st.defGlow, 0.65);
          this.vfx.spawnShockwave(new THREE.Vector3(st.atkStartX, 0.06, 0), st.atkAccent, 3.4, 0.48);
          this.vfx.spawnShockwave(new THREE.Vector3(st.defStartX, 0.06, 0), st.defAccent, 3.4, 0.48);
          this.pulsePostFx(0.005, 0.06);
        });
      }

      if (t >= 0.58) {
        atkChess.visible = false;
        defChess.visible = false;
        atkWarrior.root.visible = true;
        defWarrior.root.visible = true;
        const pop = easeOutCubic(seg(t, 0.58, 0.9));
        const sc = 0.2 + pop * 0.8;
        atkWarrior.root.scale.setScalar(atkWarrior.scale * 1.62 * sc);
        defWarrior.root.scale.setScalar(defWarrior.scale * 1.62 * sc);
        atkWarrior.animatePose('idle', 0, t);
        defWarrior.animatePose('idle', 0, t);
      }

      const camP = easeInOutCubic(wIn);
      this.camera.position.lerpVectors(this.savedCamPos, new THREE.Vector3(0, 3.3, 11.4), camP);
      st.camTargetLook.lerpVectors(this.savedTarget, new THREE.Vector3(0, 2.35, -1.5), camP);
      this.controls.target.copy(st.camTargetLook);
      this.camera.lookAt(st.camTargetLook);
      return;
    }

    atkWarrior.root.scale.setScalar(atkWarrior.scale * 1.62);
    defWarrior.root.scale.setScalar(defWarrior.scale * 1.62);

    if (t < 2.15) {
      st.phase = 'exchange';
      const u = seg(t, 1.1, 2.15);
      this.triggerOnce(st, 'telegraph_open', () => {
        this.spawnTelegraphForPiece(moveInfo.piece, st.atkStartX, st.defStartX - 1.2, st.atkGlow);
        if (moveInfo.piece === 'n') playLanceCharge();
      });

      if (isRanged) {
        atkWarrior.animatePose('cast', u, t);
        defWarrior.animatePose(u > 0.42 ? 'block' : 'idle', u, t);
        if (u > 0.36) {
          this.triggerOnce(st, 'open_beam', () => {
            this.vfx.spawnEnergyBeam(atkWarrior.getWeaponTipWorld(), defWarrior.getChestWorld(), st.atkGlow, 0.5);
            this.vfx.spawnSparks(defWarrior.getChestWorld(), st.atkGlow, 28, 7);
            this.setHp(this.hud.hpD, 58);
            this.emitCombatText(new THREE.Vector3(defWarrior.root.position.x, 3.0, 0), '-42', 'damage');
            this.pulsePostFx(0.005, 0.06);
            this.shake = 0.28;
            playMagicBeam();
            playClash();
          });
        }
      } else {
        if (u < 0.46) {
          const r = easeInOutCubic(u / 0.46);
          atkWarrior.root.position.x = lerp(st.atkStartX, 1.5, r);
          defWarrior.root.position.x = lerp(st.defStartX, 2.85, r);
          atkWarrior.animatePose(moveInfo.piece === 'n' ? 'thrust' : 'run', r, t);
          defWarrior.animatePose('block', r, t);
        } else if (u < 0.72) {
          const s = (u - 0.46) / 0.26;
          atkWarrior.root.position.x = 1.5;
          defWarrior.root.position.x = 2.85;
          atkWarrior.animatePose('slash', s, t);
          defWarrior.animatePose('block', s, t);
          this.triggerOnce(st, 'open_clash', () => {
            const mid = new THREE.Vector3(2.15, 2.15, 0);
            this.vfx.spawnSparks(mid, 0xffe08a, 34, 9.2);
            this.vfx.spawnSlashArc(new THREE.Vector3(1.65, 1.95, 0.35), Math.PI / 2, st.atkGlow, 2.4);
            this.vfx.spawnShockwave(new THREE.Vector3(2.15, 0.08, 0), st.atkAccent, 3.3, 0.38);
            this.setHp(this.hud.hpD, 56);
            this.emitCombatText(new THREE.Vector3(2.85, 3.1, 0), '-44', 'damage');
            this.pulsePostFx(0.005, 0.06);
            this.shake = 0.34;
            playSwing();
            playClash();
          });
        } else {
          const b = easeOutCubic((u - 0.72) / 0.28);
          atkWarrior.root.position.x = lerp(1.5, -1.7, b);
          defWarrior.root.position.x = lerp(2.85, 2.45, b);
          atkWarrior.animatePose('idle', 0, t);
          defWarrior.animatePose('hit', 1 - b, t);
        }
      }

      const panX = Math.sin(u * Math.PI) * 1.15;
      this.camera.position.set(panX, 3.05, 10.6);
      this.camera.lookAt(panX * 0.4, 2.15, -1.2);
      return;
    }

    if (t < 2.95) {
      st.phase = 'counter';
      const u = seg(t, 2.15, 2.95);
      this.triggerOnce(st, 'telegraph_counter', () => {
        this.vfx.spawnLaserLane(new THREE.Vector3(defWarrior.root.position.x, 0, 0), new THREE.Vector3(-2.0, 0, 0), st.defGlow, 1.1, 0.56);
      });

      if (defIsRanged) {
        defWarrior.animatePose('cast', u, t);
        atkWarrior.animatePose(u > 0.38 ? 'block' : 'idle', u, t);
        if (u > 0.35) {
          this.triggerOnce(st, 'counter_beam', () => {
            this.vfx.spawnEnergyBeam(defWarrior.getWeaponTipWorld(), atkWarrior.getChestWorld(), st.defGlow, 0.45);
            this.vfx.spawnSparks(atkWarrior.getChestWorld(), st.defGlow, 22, 6.5);
            this.setHp(this.hud.hpA, 74);
            this.emitCombatText(new THREE.Vector3(atkWarrior.root.position.x, 2.9, 0), 'PARRY! -26', 'parry');
            this.shake = 0.24;
            playMagicBeam();
            playClash();
          });
        }
      } else {
        if (u < 0.45) {
          const r = easeInOutCubic(u / 0.45);
          defWarrior.root.position.x = lerp(defWarrior.root.position.x, -0.35, r);
          atkWarrior.root.position.x = lerp(atkWarrior.root.position.x, -1.9, r);
          defWarrior.animatePose('run', r, t);
          atkWarrior.animatePose('block', r, t);
        } else {
          const s = (u - 0.45) / 0.55;
          defWarrior.animatePose(s < 0.55 ? 'slash' : 'idle', s * 1.6, t);
          atkWarrior.animatePose(s < 0.65 ? 'hit' : 'windup', s, t);
          this.triggerOnce(st, 'counter_clash', () => {
            const mid = new THREE.Vector3(-1.15, 2.05, 0);
            this.vfx.spawnSparks(mid, st.defGlow, 30, 8.2);
            this.vfx.spawnSlashArc(new THREE.Vector3(-0.7, 1.9, 0.28), -Math.PI / 2, st.defGlow, 2.2);
            this.setHp(this.hud.hpA, 74);
            this.emitCombatText(new THREE.Vector3(-1.9, 2.95, 0), 'PARRY!', 'parry');
            this.pulsePostFx(0.004, 0.05);
            this.shake = 0.3;
            playSwing();
            playClash();
          });
        }
      }
      this.camera.position.set(-0.65, 2.9, 9.8);
      this.camera.lookAt(-0.4, 2.05, -1.0);
      return;
    }

    if (t < 4.0) {
      st.phase = 'finisher';
      const u = seg(t, 2.95, 4.0);
      const impactX = defWarrior.root.position.x;

      this.triggerOnce(st, 'telegraph_finisher', () => {
        this.spawnTelegraphForPiece(moveInfo.piece, atkWarrior.root.position.x, impactX, st.atkAccent);
      });

      if (u < 0.48) {
        const k = easeInOutCubic(u / 0.48);
        if (moveInfo.piece === 'r') {
          atkWarrior.root.position.x = lerp(-1.9, impactX - 1.45, k);
          atkWarrior.animatePose('slam', k, t);
          defWarrior.animatePose('block', k, t);
        } else if (moveInfo.piece === 'b') {
          atkWarrior.animatePose('cast', k, t);
          defWarrior.animatePose('block', k, t);
        } else if (moveInfo.piece === 'n') {
          atkWarrior.root.position.x = lerp(-2.2, impactX - 1.2, k * k);
          atkWarrior.animatePose('thrust', k, t);
          defWarrior.animatePose('idle', 0, t);
        } else {
          atkWarrior.root.position.x = lerp(-1.9, impactX - 1.4, k);
          atkWarrior.animatePose(k < 0.55 ? 'windup' : 'slash', k < 0.55 ? k / 0.55 : (k - 0.55) / 0.45, t);
          defWarrior.animatePose('block', k, t);
        }
      } else {
        this.triggerOnce(st, 'finisher_hit', () => {
          this.triggerFinisherEffects(st, impactX);
          defWarrior.root.visible = false;
          this.setHp(this.hud.hpD, 0);
          playShatter();
          if (moveInfo.isCheckmate) playVictory();
          else if (moveInfo.isCheck) {
            playCheck();
            playCrowdCheer();
          } else {
            playCrowdCheer();
          }
          this.showBanner(this.getFinishBanner(moveInfo), 0.95);
        });
        atkWarrior.animatePose('victory', (u - 0.48) / 0.52, t);
      }

      const camZ = u < 0.48 ? lerp(9.8, 8.75, u / 0.48) : lerp(8.75, 11.4, easeOutCubic((u - 0.48) / 0.52));
      const microOrbit = this.slowMoTimer > 0 ? Math.sin(this.slowMoTimer * 12) * 0.45 : 0;
      this.camera.position.set(lerp(-0.4, impactX * 0.32, u) + microOrbit, lerp(2.85, 3.6, u), camZ);
      this.camera.lookAt(impactX * 0.32, 2.15, -1.2);
      return;
    }

    st.phase = 'transform_out';
    const out = seg(t, 4.0, 4.85);
    this.triggerOnce(st, 'sfx_out', () => {
      playTransformOut();
      this.vfx.spawnTransformVortex(atkWarrior.root.position.clone(), st.atkGlow, 0.55);
    });
    if (out < 0.35) {
      atkWarrior.root.scale.setScalar(atkWarrior.scale * 1.62 * (1 - (out / 0.35) * 0.7));
    } else {
      atkWarrior.root.visible = false;
      atkChess.visible = true;
      atkChess.position.copy(atkWarrior.root.position);
      atkChess.scale.setScalar(2.65 * (1 - seg(out, 0.35, 0.9)));
      atkChess.rotation.y += 0.25;
    }
    this.updateWorldTransform(1, out);
    const camEase = easeInOutCubic(out);
    this.camera.position.lerpVectors(new THREE.Vector3(0.4, 3.6, 11.4), this.savedCamPos, camEase);
    st.camTargetLook.lerpVectors(new THREE.Vector3(0.4, 2.15, -1.2), this.savedTarget, camEase);
    this.controls.target.copy(st.camTargetLook);
    this.camera.lookAt(st.camTargetLook);
  }

  updateClaim(st, t) {
    const { atkChess, atkWarrior, extraChess, extraWarrior, obelisk, moveInfo } = st;
    const isRanged = moveInfo.piece === 'b';

    if (t < 0.92) {
      st.phase = 'transform_in';
      this.triggerOnce(st, 'claim_in', () => {
        playTransformIn();
        this.pulsePostFx(0.005, 0.05);
        this.showBanner(
          moveInfo.flags?.includes('k') || moveInfo.flags?.includes('q')
            ? 'CASTLING!'
            : `${moveInfo.to.toUpperCase()} ARENA`,
          0.75,
        );
      });

      const wIn = seg(t, 0.0, 0.74);
      this.updateWorldTransform(wIn, 0);

      if (t < 0.48) {
        const spin = seg(t, 0.08, 0.48);
        atkChess.visible = true;
        atkChess.rotation.y = Math.PI / 2 + spin * spin * Math.PI * 5;
        atkChess.position.y = Math.sin(spin * Math.PI) * 0.55;
        atkChess.scale.setScalar(2.65 * (1 - spin * 0.4));
        if (extraChess) {
          extraChess.rotation.y = Math.PI / 2 + spin * spin * Math.PI * 5;
          extraChess.position.y = Math.sin(spin * Math.PI) * 0.5;
        }
      }

      if (t >= 0.28) {
        this.triggerOnce(st, 'claim_morph', () => {
          this.vfx.spawnTransformVortex(new THREE.Vector3(st.atkStartX, 0, 0), st.atkGlow, 0.58);
          this.vfx.spawnShockwave(new THREE.Vector3(st.defStartX, 0.06, 0), st.atkGlow, 3.2, 0.44);
          if (extraWarrior) {
            this.vfx.spawnTransformVortex(extraWarrior.root.position.clone(), st.atkGlow, 0.55);
          }
        });
      }

      if (obelisk) {
        obelisk.scale.setScalar(Math.max(0.01, easeOutCubic(seg(t, 0.25, 0.76))));
      }

      if (t >= 0.48) {
        atkChess.visible = false;
        atkWarrior.root.visible = true;
        const pop = easeOutCubic(seg(t, 0.48, 0.82));
        atkWarrior.root.scale.setScalar(atkWarrior.scale * 1.62 * (0.25 + 0.75 * pop));
        atkWarrior.animatePose('idle', 0, t);
        if (extraChess && extraWarrior) {
          extraChess.visible = false;
          extraWarrior.root.visible = true;
          extraWarrior.root.scale.setScalar(extraWarrior.scale * 1.48 * (0.25 + 0.75 * pop));
          extraWarrior.animatePose('idle', 0, t);
        }
      }

      const camP = easeInOutCubic(wIn);
      this.camera.position.lerpVectors(this.savedCamPos, new THREE.Vector3(0, 3.3, 11.2), camP);
      st.camTargetLook.lerpVectors(this.savedTarget, new THREE.Vector3(0, 2.25, -1.4), camP);
      this.controls.target.copy(st.camTargetLook);
      this.camera.lookAt(st.camTargetLook);
      return;
    }

    atkWarrior.root.scale.setScalar(atkWarrior.scale * 1.62);
    if (extraWarrior) extraWarrior.root.scale.setScalar(extraWarrior.scale * 1.48);
    if (obelisk && obelisk.visible) obelisk.scale.setScalar(1);

    if (t < 2.16) {
      st.phase = 'strike';
      const u = seg(t, 0.92, 2.16);
      if (obelisk && obelisk.visible) obelisk.rotation.y = t * 0.9;

      this.triggerOnce(st, 'claim_telegraph', () => {
        this.spawnTelegraphForPiece(moveInfo.piece, st.atkStartX, st.defStartX, st.atkGlow);
        if (moveInfo.piece === 'n') playLanceCharge();
      });

      if (u < 0.46) {
        const k = easeInOutCubic(u / 0.46);
        if (isRanged) {
          atkWarrior.animatePose('cast', k, t);
        } else if (moveInfo.piece === 'r') {
          atkWarrior.root.position.x = lerp(st.atkStartX, st.defStartX - 1.7, k);
          atkWarrior.animatePose('slam', k, t);
        } else if (moveInfo.piece === 'n') {
          atkWarrior.root.position.x = lerp(st.atkStartX, st.defStartX - 1.6, k * k);
          atkWarrior.animatePose('thrust', k, t);
        } else {
          atkWarrior.root.position.x = lerp(st.atkStartX, st.defStartX - 1.7, k);
          atkWarrior.animatePose(k < 0.55 ? 'run' : 'windup', k, t);
        }
        if (extraWarrior) extraWarrior.animatePose('victory', k, t);
      } else {
        this.triggerOnce(st, 'claim_shatter', () => {
          const hitPos = new THREE.Vector3(st.defStartX, 1.55, 0);
          if (isRanged) {
            this.vfx.spawnEnergyBeam(atkWarrior.getWeaponTipWorld(), hitPos, st.atkGlow, 0.54);
            playMagicBeam();
          } else {
            this.vfx.spawnSlashArc(new THREE.Vector3(st.defStartX - 0.65, 1.85, 0.25), Math.PI / 2, st.atkGlow, 2.8, 0.38);
            if (moveInfo.piece === 'k' || moveInfo.isCheckmate) {
              this.vfx.spawnLightningPillar(new THREE.Vector3(st.defStartX, 0, 0), st.atkAccent, 0.48);
            }
            if (moveInfo.piece === 'r') {
              this.vfx.spawnCraterDecal(new THREE.Vector3(st.defStartX, 0, 0), 2.8, 2.0);
            }
            playHeavyImpact();
          }
          this.vfx.spawnSparks(hitPos, st.atkGlow, 46, 10.5);
          this.vfx.spawnShockwave(new THREE.Vector3(st.defStartX, 0.08, 0), st.atkAccent, 5.8, 0.55);
          this.vfx.spawnShatter(new THREE.Vector3(st.defStartX, 0.35, 0), st.atkGlow, getShardTemplate(), 32);
          if (obelisk) obelisk.visible = false;
          this.setHp(this.hud.hpD, 0);
          this.emitCombatText(new THREE.Vector3(st.defStartX, 3.1, 0), 'CLAIMED!', 'shatter');
          this.pulsePostFx(0.006, 0.08);
          this.shake = 0.5;
          this.slowMoTimer = 0.16;
          playShatter();
          if (moveInfo.isCheckmate) playVictory();
          else if (moveInfo.isCheck) playCheck();
          else playCrowdCheer();
          this.showBanner(this.getFinishBanner(moveInfo), 0.85);
        });

        atkWarrior.animatePose('victory', (u - 0.46) / 0.54, t);
        if (extraWarrior) extraWarrior.animatePose('victory', (u - 0.46) / 0.54, t);
      }

      const px = Math.sin(u * Math.PI) * 0.65;
      this.camera.position.set(px, 3.2, 10.6);
      this.camera.lookAt(px * 0.5, 2.15, -1.2);
      return;
    }

    st.phase = 'transform_out';
    const out = seg(t, 2.16, 2.95);
    this.triggerOnce(st, 'claim_out', () => {
      playTransformOut();
      this.vfx.spawnTransformVortex(atkWarrior.root.position.clone(), st.atkGlow, 0.5);
    });
    if (out < 0.35) {
      const s = 1 - (out / 0.35) * 0.7;
      atkWarrior.root.scale.setScalar(atkWarrior.scale * 1.62 * s);
      if (extraWarrior) extraWarrior.root.scale.setScalar(extraWarrior.scale * 1.48 * s);
    } else {
      atkWarrior.root.visible = false;
      atkChess.visible = true;
      atkChess.position.copy(atkWarrior.root.position);
      atkChess.scale.setScalar(2.65 * (1 - seg(out, 0.35, 0.9)));
      atkChess.rotation.y += 0.25;
      if (extraWarrior) extraWarrior.root.visible = false;
    }
    this.updateWorldTransform(1, out);
    const camEase = easeInOutCubic(out);
    this.camera.position.lerpVectors(new THREE.Vector3(0.3, 3.2, 10.6), this.savedCamPos, camEase);
    st.camTargetLook.lerpVectors(new THREE.Vector3(0.3, 2.15, -1.2), this.savedTarget, camEase);
    this.controls.target.copy(st.camTargetLook);
    this.camera.lookAt(st.camTargetLook);
  }
}
