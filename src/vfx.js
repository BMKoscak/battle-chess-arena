import * as THREE from 'three';
import { getCraterDecalTexture, getLavaTileTexture } from './textures.js';

function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.65, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class VFXSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'vfxGroup';
    scene.add(this.group);

    this.glowTex = createGlowTexture();
    this.effects = [];
    this.shards = [];
    this.sparks = [];
  }

  // ---------------------------------------------------------------- Scorched Molten Crater Decal
  spawnCraterDecal(pos, radius = 2.8, duration = 2.4) {
    const tex = getCraterDecalTexture();
    const geom = new THREE.PlaneGeometry(radius * 2, radius * 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    mesh.position.set(pos.x, 0.028, pos.z);
    this.group.add(mesh);

    this.effects.push({
      age: 0,
      duration,
      obj: mesh,
      update: (p) => {
        mat.opacity = p < 0.65 ? 0.95 : 0.95 * (1 - (p - 0.65) / 0.35);
      },
    });
  }

  // ---------------------------------------------------------------- Horizontal Motion-Blur Speed Streaks
  spawnSpeedStreaks(pos, dirX = 1, color = 0x56f0ff, count = 14) {
    const container = new THREE.Group();
    const items = [];
    for (let i = 0; i < count; i++) {
      const len = 1.6 + Math.random() * 2.2;
      const geom = new THREE.PlaneGeometry(len, 0.08 + Math.random() * 0.08);
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffffff : color,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geom, mat);
      const ox = (Math.random() - 0.5) * 3.4;
      const oy = 0.5 + Math.random() * 2.4;
      const oz = (Math.random() - 0.5) * 1.4;
      m.position.set(pos.x + ox, oy, pos.z + oz);
      container.add(m);
      items.push({ m, mat, startX: m.position.x, spd: (5.5 + Math.random() * 4.5) * -dirX });
    }
    this.group.add(container);
    this.effects.push({
      age: 0,
      duration: 0.36,
      obj: container,
      update: (p) => {
        for (const it of items) {
          it.m.position.x = it.startX + it.spd * p * 0.36;
          it.mat.opacity = (1 - p) * 0.92;
        }
      },
    });
  }

  // ---------------------------------------------------------------- Vertical Golden Royal Lightning Pillar
  spawnLightningPillar(pos, color = 0xffd166, duration = 0.48) {
    const container = new THREE.Group();
    container.position.set(pos.x, 0, pos.z);

    const outerGeom = new THREE.CylinderGeometry(0.95, 1.45, 22, 20, 1, true);
    const outerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outer = new THREE.Mesh(outerGeom, outerMat);
    outer.position.y = 11;
    container.add(outer);

    const coreGeom = new THREE.CylinderGeometry(0.32, 0.48, 22, 12, 1, true);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const core = new THREE.Mesh(coreGeom, coreMat);
    core.position.y = 11;
    container.add(core);

    const light = new THREE.PointLight(color, 34, 16);
    light.position.y = 2.4;
    container.add(light);

    this.group.add(container);
    this.effects.push({
      age: 0,
      duration,
      obj: container,
      update: (p) => {
        const w = (1 - p * 0.65) * (0.85 + Math.sin(p * 42) * 0.15);
        outer.scale.set(w, 1, w);
        core.scale.set(w * 0.85, 1, w * 0.85);
        outerMat.opacity = (1 - p) * 0.78;
        coreMat.opacity = (1 - p) * (1 - p);
        light.intensity = (1 - p) * 36;
      },
    });
  }

  // ---------------------------------------------------------------- Lava Tile Telegraph Decals
  spawnLavaTiles(positions, duration = 0.95) {
    const tex = getLavaTileTexture();
    const container = new THREE.Group();
    const tiles = [];

    for (const pos of positions) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const geom = new THREE.PlaneGeometry(1.95, 1.95);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(pos.x, 0.035, pos.z);
      container.add(mesh);
      tiles.push({ mesh, mat, pos: new THREE.Vector3(pos.x, 0.12, pos.z) });
    }

    this.group.add(container);
    let burstDone = false;
    this.effects.push({
      age: 0,
      duration,
      obj: container,
      update: (p) => {
        const pulse = p < 0.7 ? Math.min(1, p / 0.25) * (0.78 + Math.sin(p * 34) * 0.22) : Math.max(0, 1 - (p - 0.7) / 0.3);
        for (const t of tiles) {
          t.mat.opacity = pulse;
          t.mesh.scale.setScalar(p < 0.2 ? 0.65 + (p / 0.2) * 0.35 : 1.0 + Math.max(0, p - 0.65) * 0.25);
        }
        if (!burstDone && p >= 0.62) {
          burstDone = true;
          for (const t of tiles) {
            this.spawnSparks(t.pos, 0xff5a1f, 8, 4.5);
          }
        }
      },
    });
  }

  // ---------------------------------------------------------------- Floor Attack Laser Lane
  spawnLaserLane(from, to, color = 0xff3b1f, width = 1.2, duration = 0.68) {
    const start = new THREE.Vector3(from.x, 0.045, from.z);
    const end = new THREE.Vector3(to.x, 0.045, to.z);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = Math.max(0.5, dir.length());
    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const yaw = Math.atan2(dir.x, dir.z);

    const container = new THREE.Group();
    container.position.copy(mid);
    container.rotation.y = yaw;

    // Translucent warning floor corridor
    const fillGeom = new THREE.PlaneGeometry(width, len);
    const fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const fill = new THREE.Mesh(fillGeom, fillMat);
    fill.rotation.x = -Math.PI / 2;
    container.add(fill);

    // Molten glowing side rails
    const railGeom = new THREE.PlaneGeometry(0.11, len);
    const railMat = new THREE.MeshBasicMaterial({
      color: 0xffe4b5,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const railL = new THREE.Mesh(railGeom, railMat);
    railL.rotation.x = -Math.PI / 2;
    railL.position.x = -width * 0.5;
    container.add(railL);

    const railR = new THREE.Mesh(railGeom, railMat);
    railR.rotation.x = -Math.PI / 2;
    railR.position.x = width * 0.5;
    container.add(railR);

    // Bright center beam streak
    const coreGeom = new THREE.PlaneGeometry(width * 0.24, len);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const core = new THREE.Mesh(coreGeom, coreMat);
    core.rotation.x = -Math.PI / 2;
    core.position.y = 0.015;
    container.add(core);

    this.group.add(container);
    this.effects.push({
      age: 0,
      duration,
      obj: container,
      update: (p) => {
        const flash = p < 0.2 ? p / 0.2 : p < 0.72 ? 0.85 + Math.sin(p * 42) * 0.15 : 1 - (p - 0.72) / 0.28;
        fillMat.opacity = flash * 0.44;
        railMat.opacity = flash * 0.95;
        coreMat.opacity = p > 0.35 && p < 0.78 ? flash * 0.92 : flash * 0.2;
        const wScale = p < 0.2 ? 0.4 + (p / 0.2) * 0.6 : 1 + (p > 0.72 ? (p - 0.72) * 0.6 : 0);
        container.scale.set(wScale, 1, 1);
      },
    });
  }

  // ---------------------------------------------------------------- Floor AoE Telegraph Ring
  spawnAoeRing(pos, radius = 3.2, color = 0xff3b1f, duration = 0.65) {
    const container = new THREE.Group();
    container.position.set(pos.x, 0.04, pos.z);

    const outerGeom = new THREE.RingGeometry(radius * 0.92, radius, 56);
    const outerMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(outerGeom, outerMat);
    outer.rotation.x = -Math.PI / 2;
    container.add(outer);

    const innerGeom = new THREE.CircleGeometry(radius * 0.92, 56);
    const innerMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const inner = new THREE.Mesh(innerGeom, innerMat);
    inner.rotation.x = -Math.PI / 2;
    container.add(inner);

    this.group.add(container);
    this.effects.push({
      age: 0,
      duration,
      obj: container,
      update: (p) => {
        const fill = Math.min(1, p / 0.78);
        inner.scale.setScalar(Math.max(0.05, fill));
        const fade = p < 0.78 ? 1 : 1 - (p - 0.78) / 0.22;
        outerMat.opacity = fade * 0.95;
        innerMat.opacity = fade * (0.28 + fill * 0.24);
      },
    });
  }

  spawnTransformVortex(pos, color, duration = 0.65) {
    const container = new THREE.Group();
    container.position.set(pos.x, pos.y, pos.z);

    const cylGeom = new THREE.CylinderGeometry(1.18, 0.72, 3.8, 28, 1, true);
    const cylMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const cyl = new THREE.Mesh(cylGeom, cylMat);
    cyl.position.y = 1.9;
    container.add(cyl);

    const rings = [];
    for (let i = 0; i < 3; i++) {
      const rGeom = new THREE.TorusGeometry(0.95 + i * 0.24, 0.06, 8, 36);
      const rMat = new THREE.MeshBasicMaterial({
        color: i === 1 ? 0xffffff : color,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const r = new THREE.Mesh(rGeom, rMat);
      r.rotation.x = Math.PI / 2;
      r.position.y = 0.2 + i * 0.45;
      container.add(r);
      rings.push(r);
    }

    const light = new THREE.PointLight(color, 18, 10);
    light.position.y = 1.6;
    container.add(light);

    this.group.add(container);
    this.effects.push({
      age: 0,
      duration,
      obj: container,
      update: (p) => {
        const inv = 1 - p;
        cyl.scale.set(0.65 + p * 0.9, 0.2 + Math.sin(p * Math.PI) * 1.15, 0.65 + p * 0.9);
        cylMat.opacity = Math.sin(p * Math.PI) * 0.65;
        cyl.rotation.y = p * 9.5;
        rings.forEach((r, idx) => {
          r.position.y = 0.15 + p * (2.6 + idx * 0.55);
          r.scale.setScalar(0.8 + Math.sin(p * Math.PI) * 0.62);
          r.material.opacity = inv * 0.95;
          r.rotation.z = p * (6 + idx * 2) * (idx % 2 === 0 ? 1 : -1);
        });
        light.intensity = Math.sin(p * Math.PI) * 22;
      },
    });
  }

  spawnSparks(pos, color, count = 28, speed = 8.0) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: i % 3 === 0 ? 0xffffff : color,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.copy(pos);
      const s = 0.2 + Math.random() * 0.32;
      sp.scale.set(s, s, 1);
      this.group.add(sp);

      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.15) * Math.PI * 0.8;
      const spd = speed * (0.4 + Math.random() * 0.88);
      this.sparks.push({
        sprite: sp,
        vel: new THREE.Vector3(
          Math.cos(theta) * Math.cos(elev) * spd,
          Math.abs(Math.sin(elev)) * spd + 2.0,
          Math.sin(theta) * Math.cos(elev) * spd,
        ),
        age: 0,
        duration: 0.38 + Math.random() * 0.48,
        baseScale: s,
      });
    }
  }

  spawnShockwave(pos, color, maxRadius = 4.8, duration = 0.5) {
    const geom = new THREE.RingGeometry(0.72, 1.0, 56);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(geom, mat);
    ring.position.set(pos.x, Math.max(0.055, pos.y), pos.z);
    ring.rotation.x = -Math.PI / 2;
    this.group.add(ring);

    this.effects.push({
      age: 0,
      duration,
      obj: ring,
      update: (p) => {
        const ease = 1 - Math.pow(1 - p, 3);
        const r = Math.max(0.1, ease * maxRadius);
        ring.scale.setScalar(r);
        mat.opacity = (1 - p) * 0.92;
      },
    });
  }

  // Enhanced multi-layered blooming crescent slash sweep ribbon
  spawnSlashArc(pos, yaw, color, radius = 2.2, duration = 0.34) {
    const container = new THREE.Group();
    container.position.copy(pos);
    container.rotation.y = yaw;
    container.rotation.x = -0.32;

    const outerGeom = new THREE.RingGeometry(radius * 0.48, radius * 1.18, 32, 1, -Math.PI * 0.62, Math.PI * 1.24);
    const outerMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(outerGeom, outerMat);
    container.add(outer);

    const coreGeom = new THREE.RingGeometry(radius * 0.72, radius * 0.96, 32, 1, -Math.PI * 0.52, Math.PI * 1.04);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(coreGeom, coreMat);
    core.position.z = 0.02;
    container.add(core);

    const light = new THREE.PointLight(color, 14, 7.5);
    container.add(light);

    this.group.add(container);
    this.effects.push({
      age: 0,
      duration,
      obj: container,
      update: (p) => {
        container.scale.setScalar(0.85 + p * 0.72);
        container.rotation.z = -0.6 + p * 2.1;
        const fade = 1 - p;
        outerMat.opacity = fade * 0.88;
        coreMat.opacity = fade * fade;
        light.intensity = fade * 16;
      },
    });
  }

  spawnEnergyBeam(from, to, color, duration = 0.58) {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = Math.max(0.2, dir.length());
    const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);

    const container = new THREE.Group();
    container.position.copy(mid);
    container.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());

    const outerGeom = new THREE.CylinderGeometry(0.36, 0.36, len, 16, 1, true);
    const outerMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outer = new THREE.Mesh(outerGeom, outerMat);
    container.add(outer);

    const coreGeom = new THREE.CylinderGeometry(0.14, 0.14, len, 12, 1, true);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const core = new THREE.Mesh(coreGeom, coreMat);
    container.add(core);

    const light = new THREE.PointLight(color, 20, 12);
    light.position.copy(to);
    this.group.add(container);
    this.group.add(light);

    this.effects.push({
      age: 0,
      duration,
      obj: container,
      extraObj: light,
      update: (p) => {
        const pulse = Math.sin(p * Math.PI);
        const w = (0.35 + pulse * 0.95) * (1 + Math.sin(p * 32) * 0.15);
        outer.scale.set(w, 1, w);
        core.scale.set(w * 0.9, 1, w * 0.9);
        outerMat.opacity = pulse * 0.82;
        coreMat.opacity = pulse;
        light.intensity = pulse * 24;
      },
    });
  }

  spawnShatter(pos, color, shardGeom, count = 26) {
    const geom = shardGeom || new THREE.OctahedronGeometry(0.18, 0);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: i % 2 === 0 ? 1.8 : 0.35,
        roughness: 0.32,
        metalness: 0.55,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 1.0,
        Math.max(0.2, pos.y + Math.random() * 2.0),
        pos.z + (Math.random() - 0.5) * 1.0,
      );
      const s = 0.72 + Math.random() * 1.25;
      mesh.scale.setScalar(s);
      mesh.castShadow = true;
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 6.2;
      this.shards.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 3.4 + Math.random() * 5.8, Math.sin(angle) * spd),
        rotVel: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9),
        age: 0,
        duration: 1.35 + Math.random() * 0.7,
        baseScale: s,
      });
    }
  }

  clear() {
    for (const e of this.effects) {
      this.disposeObject(e.obj);
      this.group.remove(e.obj);
      if (e.extraObj) this.group.remove(e.extraObj);
    }
    for (const s of this.shards) {
      s.mesh.material.dispose();
      this.group.remove(s.mesh);
    }
    for (const sp of this.sparks) {
      sp.sprite.material.dispose();
      this.group.remove(sp.sprite);
    }
    this.effects.length = 0;
    this.shards.length = 0;
    this.sparks.length = 0;
  }

  disposeObject(obj) {
    obj.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
  }

  update(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.age += dt;
      const p = Math.min(1, e.age / e.duration);
      e.update(p);
      if (e.age >= e.duration) {
        this.disposeObject(e.obj);
        this.group.remove(e.obj);
        if (e.extraObj) this.group.remove(e.extraObj);
        this.effects.splice(i, 1);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt;
      sp.vel.y -= 13.5 * dt;
      sp.sprite.position.addScaledVector(sp.vel, dt);
      const p = Math.min(1, sp.age / sp.duration);
      sp.sprite.material.opacity = 1 - p;
      const sc = sp.baseScale * (1 - p * 0.58);
      sp.sprite.scale.set(sc, sc, 1);
      if (sp.age >= sp.duration) {
        sp.sprite.material.dispose();
        this.group.remove(sp.sprite);
        this.sparks.splice(i, 1);
      }
    }

    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.age += dt;
      sh.vel.y -= 15.5 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      if (sh.mesh.position.y < 0.1) {
        sh.mesh.position.y = 0.1;
        sh.vel.y = Math.abs(sh.vel.y) * 0.42;
        sh.vel.x *= 0.72;
        sh.vel.z *= 0.72;
        sh.rotVel.multiplyScalar(0.7);
      }
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      sh.mesh.rotation.z += sh.rotVel.z * dt;

      const p = sh.age / sh.duration;
      if (p > 0.65) {
        const shrink = Math.max(0.01, 1 - (p - 0.65) / 0.35);
        sh.mesh.scale.setScalar(sh.baseScale * shrink);
      }
      if (sh.age >= sh.duration) {
        sh.mesh.material.dispose();
        this.group.remove(sh.mesh);
        this.shards.splice(i, 1);
      }
    }
  }
}
