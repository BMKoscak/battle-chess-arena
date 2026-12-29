import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  getArenaFloorTextures,
  getBannerTexture,
  getCheckerShieldTexture,
  getClockFaceTexture,
  getMagmaObsidianTextures,
  getMarbleTextures,
  getWoodTextures,
} from './textures.js';
import { createAnimatedFlameMaterial } from './postfx.js';

const animatedFlameMats = [];

export function updateShaderTime(t) {
  for (const m of animatedFlameMats) {
    if (m.uniforms?.uTime) m.uniforms.uTime.value = t;
  }
}

const loader = new GLTFLoader();

let pieceTemplates = {};
let warriorTemplates = {};
let boardScene = null;
let parlorScene = null;
let arenaScene = null;

export const PIECE_NAMES = {
  p: 'Pawn',
  r: 'Rook',
  n: 'Knight',
  b: 'Bishop',
  q: 'Queen',
  k: 'King',
};

export const BOSS_TITLES = {
  p: 'Iron Pawn',
  r: 'Siege Rook',
  n: 'Cavalier Knight',
  b: 'Arcane Bishop',
  q: 'Sovereign Queen',
  k: 'The Castled King',
};

const SIDE_PALETTE = {
  w: {
    auraColor: 0xffd166,
    glowColor: 0x56f0ff,
    glowEmit: 0x35d9ff,
    glowStrength: 1.65,
    scarfColor: 0x14b88a,
    scarfEmit: 0x09523d,
    beardColor: 0xf4efe4,
    trimColor: 0xe6bc57,
    capeColor: 0xf5efe0,
  },
  b: {
    auraColor: 0xff5a1f,
    glowColor: 0xff6b2b,
    glowEmit: 0xff420e,
    glowStrength: 1.95,
    scarfColor: 0xa61e24,
    scarfEmit: 0x52090c,
    beardColor: 0xd8d3cc,
    trimColor: 0x7d4528,
    capeColor: 0x5e1214,
  },
};

// Dramatic boss scale contrast matching the 1-Day Build
const WARRIOR_CONFIG = {
  p: { helm: 'helm_pawn', weapon: 'weapon_sword', shield: 'shield_checker', cape: false, halo: false, braziers: false, starburst: false, scale: 0.90 },
  b: { helm: 'helm_bishop', weapon: 'weapon_staff', shield: null, cape: true, halo: true, braziers: false, starburst: false, scale: 1.06 },
  n: { helm: 'helm_knight', weapon: 'weapon_lance', shield: 'shield_checker', cape: true, halo: false, braziers: false, starburst: false, scale: 1.10 },
  q: { helm: 'helm_queen', weapon: 'weapon_greatsword', shield: null, cape: true, halo: true, braziers: false, starburst: true, scale: 1.24 },
  r: { helm: 'helm_rook', weapon: 'weapon_hammer', shield: 'shield_tower', cape: true, halo: false, braziers: true, starburst: false, scale: 1.30 },
  k: { helm: 'helm_king', weapon: 'weapon_royalsword', shield: 'shield_tower', cape: true, halo: false, braziers: true, starburst: true, scale: 1.42 },
};

const sharedMats = {};

function getSideMaterials(color) {
  if (sharedMats[color]) return sharedMats[color];
  const p = SIDE_PALETTE[color];

  if (color === 'w') {
    const oak = getWoodTextures('oak');
    sharedMats.w = {
      piece: new THREE.MeshPhysicalMaterial({
        map: oak.map,
        bumpMap: oak.bumpMap,
        bumpScale: 0.018,
        color: 0xfff5e0,
        roughness: 0.24,
        metalness: 0.04,
        clearcoat: 0.58,
        clearcoatRoughness: 0.16,
      }),
      ArmorMain: new THREE.MeshPhysicalMaterial({
        map: oak.map,
        bumpMap: oak.bumpMap,
        bumpScale: 0.022,
        color: 0xf6ebd4,
        roughness: 0.30,
        metalness: 0.18,
        clearcoat: 0.38,
        clearcoatRoughness: 0.22,
      }),
      ArmorTrim: new THREE.MeshStandardMaterial({
        color: p.trimColor,
        roughness: 0.22,
        metalness: 0.92,
      }),
      ArmorGlow: new THREE.MeshStandardMaterial({
        color: p.glowColor,
        emissive: p.glowEmit,
        emissiveIntensity: p.glowStrength,
        roughness: 0.15,
        metalness: 0.1,
      }),
      ArmorScarf: new THREE.MeshStandardMaterial({
        color: p.scarfColor,
        emissive: p.scarfEmit,
        emissiveIntensity: 0.28,
        roughness: 0.72,
        side: THREE.DoubleSide,
      }),
      ShieldFace: new THREE.MeshPhysicalMaterial({
        map: getCheckerShieldTexture(),
        roughness: 0.28,
        metalness: 0.08,
        clearcoat: 0.45,
      }),
      ArmorBeard: new THREE.MeshStandardMaterial({
        color: p.beardColor,
        roughness: 0.68,
        metalness: 0.0,
      }),
      cape: new THREE.MeshStandardMaterial({
        color: p.capeColor,
        roughness: 0.7,
        metalness: 0.05,
        side: THREE.DoubleSide,
      }),
      palette: p,
    };
  } else {
    const ebony = getWoodTextures('ebony');
    const magma = getMagmaObsidianTextures();
    sharedMats.b = {
      piece: new THREE.MeshPhysicalMaterial({
        map: ebony.map,
        bumpMap: ebony.bumpMap,
        bumpScale: 0.016,
        color: 0x3b3332,
        roughness: 0.19,
        metalness: 0.16,
        clearcoat: 0.74,
        clearcoatRoughness: 0.14,
      }),
      ArmorMain: new THREE.MeshPhysicalMaterial({
        map: magma.map,
        emissiveMap: magma.emissiveMap,
        emissive: 0xff621a,
        emissiveIntensity: 1.45,
        bumpMap: magma.bumpMap,
        bumpScale: 0.032,
        roughnessMap: magma.roughnessMap,
        roughness: 0.42,
        metalness: 0.55,
        clearcoat: 0.25,
      }),
      ArmorTrim: new THREE.MeshStandardMaterial({
        color: p.trimColor,
        roughness: 0.28,
        metalness: 0.88,
      }),
      ArmorGlow: new THREE.MeshStandardMaterial({
        color: p.glowColor,
        emissive: p.glowEmit,
        emissiveIntensity: p.glowStrength,
        roughness: 0.14,
        metalness: 0.05,
      }),
      ArmorScarf: new THREE.MeshStandardMaterial({
        color: p.scarfColor,
        emissive: p.scarfEmit,
        emissiveIntensity: 0.45,
        roughness: 0.74,
        side: THREE.DoubleSide,
      }),
      ShieldFace: new THREE.MeshStandardMaterial({
        map: getCheckerShieldTexture(),
        color: 0xb8a090,
        roughness: 0.32,
        metalness: 0.2,
      }),
      ArmorBeard: new THREE.MeshStandardMaterial({
        color: p.beardColor,
        roughness: 0.65,
        metalness: 0.0,
      }),
      cape: new THREE.MeshStandardMaterial({
        color: p.capeColor,
        roughness: 0.72,
        metalness: 0.08,
        side: THREE.DoubleSide,
      }),
      palette: p,
    };
  }
  return sharedMats[color];
}

export function getAccentColor(color) {
  return SIDE_PALETTE[color].auraColor;
}

export function getGlowColor(color) {
  return SIDE_PALETTE[color].glowColor;
}

function loadGLB(url) {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

function findRootMeshes(gltfScene) {
  const map = {};
  for (const child of gltfScene.children) {
    if (child.name) map[child.name] = child;
  }
  return map;
}

function applyBoardMaterials(root) {
  const walnut = getWoodTextures('walnut');
  const walnutMat = new THREE.MeshPhysicalMaterial({
    map: walnut.map,
    bumpMap: walnut.bumpMap,
    bumpScale: 0.022,
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.42,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe3b652,
    roughness: 0.22,
    metalness: 0.94,
  });
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mn = o.material?.name || '';
    if (mn.includes('Gold') || o.name.includes('Trim') || o.name.includes('Foot')) {
      o.material = brassMat;
    } else {
      o.material = walnutMat;
    }
  });
}

function applyParlorMaterials(root) {
  const walnut = getWoodTextures('walnut');
  const tableMat = new THREE.MeshPhysicalMaterial({
    map: walnut.map,
    bumpMap: walnut.bumpMap,
    bumpScale: 0.024,
    color: 0xc29e80,
    roughness: 0.30,
    metalness: 0.05,
    clearcoat: 0.45,
    clearcoatRoughness: 0.24,
  });
  const clockTex = getClockFaceTexture();
  const dialMat = new THREE.MeshStandardMaterial({
    map: clockTex,
    emissiveMap: clockTex,
    emissive: 0xffd38a,
    emissiveIntensity: 0.32,
    roughness: 0.35,
  });
  const flameMat = createAnimatedFlameMaterial(0xfff0aa, 0xff6214, 1.85);
  animatedFlameMats.push(flameMat);
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9ad4e,
    roughness: 0.24,
    metalness: 0.92,
  });
  const waxMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4ecda,
    roughness: 0.48,
    sheen: 0.4,
    sheenColor: new THREE.Color(0xffbb66),
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: walnut.map,
    color: 0x6e4e38,
    roughness: 0.72,
    metalness: 0.04,
  });

  root.traverse((o) => {
    if (!o.isMesh) return;
    const mn = o.material?.name || '';
    if (mn.includes('CandleFlame')) {
      o.material = flameMat;
      o.castShadow = false;
    } else if (mn.includes('ClockDial')) {
      o.material = dialMat;
      o.castShadow = false;
    } else if (mn.includes('Brass')) {
      o.material = brassMat;
      o.castShadow = true;
      o.receiveShadow = true;
    } else if (mn.includes('Wax')) {
      o.material = waxMat;
      o.castShadow = true;
      o.receiveShadow = true;
    } else if (mn.includes('TableWalnut')) {
      o.material = tableMat;
      o.receiveShadow = true;
    } else if (mn.includes('WallOak')) {
      o.material = wallMat;
      o.receiveShadow = true;
    } else {
      o.receiveShadow = true;
    }
  });
}

function applyArenaMaterials(root) {
  const floorTex = getArenaFloorTextures();
  const marbleLight = getMarbleTextures('light');
  const marbleDark = getMarbleTextures('dark');
  const clockTex = getClockFaceTexture();
  const bannerTex = getBannerTexture();

  const floorMat = new THREE.MeshPhysicalMaterial({
    map: floorTex.map,
    roughnessMap: floorTex.roughnessMap,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.28,
    metalness: 0.14,
    clearcoat: 0.52,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.65,
  });
  const colMat = new THREE.MeshStandardMaterial({
    map: marbleLight.map,
    bumpMap: marbleLight.bumpMap,
    bumpScale: 0.02,
    color: 0xddd6ca,
    roughness: 0.34,
    metalness: 0.06,
  });
  const darkMarbleMat = new THREE.MeshStandardMaterial({
    map: marbleDark.map,
    color: 0x262632,
    roughness: 0.36,
    metalness: 0.22,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x3b353c,
    roughness: 0.85,
    metalness: 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a742,
    roughness: 0.24,
    metalness: 0.94,
  });
  const flameMat = createAnimatedFlameMaterial(0xfff2b2, 0xff5510, 2.05);
  animatedFlameMats.push(flameMat);
  const winGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffdda3,
    emissive: 0xffa64a,
    emissiveIntensity: 1.20,
    roughness: 0.25,
  });
  const dialMat = new THREE.MeshStandardMaterial({
    map: clockTex,
    emissiveMap: clockTex,
    emissive: 0xffcb78,
    emissiveIntensity: 0.72,
    roughness: 0.32,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    roughness: 0.68,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });

  root.traverse((o) => {
    if (!o.isMesh) return;
    const mn = o.material?.name || '';
    o.receiveShadow = true;
    if (mn.includes('ArenaMarble')) {
      o.material = floorMat;
      o.castShadow = false;
    } else if (mn.includes('ColMarble')) {
      o.material = colMat;
      o.castShadow = true;
    } else if (mn.includes('DarkMarble')) {
      o.material = darkMarbleMat;
      o.castShadow = true;
    } else if (mn.includes('CastleStone')) {
      o.material = stoneMat;
      o.castShadow = true;
    } else if (mn.includes('ClockBrass')) {
      o.material = brassMat;
      o.castShadow = true;
    } else if (mn.includes('ArenaFlame')) {
      o.material = flameMat;
      o.castShadow = false;
    } else if (mn.includes('WindowGlow')) {
      o.material = winGlowMat;
      o.castShadow = false;
    } else if (mn.includes('GiantClockDial')) {
      o.material = dialMat;
      o.castShadow = false;
    } else if (mn.includes('RoyalBanner')) {
      o.material = bannerMat;
      o.castShadow = true;
    }
  });
}

export async function loadAllAssets(onProgress) {
  const base = import.meta.env.BASE_URL || './';
  const urls = [
    ['pieces', `${base}assets/pieces.glb`],
    ['board', `${base}assets/board.glb`],
    ['parlor', `${base}assets/parlor.glb`],
    ['arena', `${base}assets/arena.glb`],
    ['warriors', `${base}assets/warriors.glb`],
  ];
  let done = 0;
  const results = await Promise.all(
    urls.map(async ([key, url]) => {
      const gltf = await loadGLB(url);
      done += 1;
      if (onProgress) onProgress(`Loaded ${key} (${done}/${urls.length})`);
      return [key, gltf];
    }),
  );
  const byKey = Object.fromEntries(results);
  pieceTemplates = findRootMeshes(byKey.pieces.scene);
  warriorTemplates = findRootMeshes(byKey.warriors.scene);
  boardScene = byKey.board.scene;
  parlorScene = byKey.parlor.scene;
  arenaScene = byKey.arena.scene;

  applyBoardMaterials(boardScene);
  applyParlorMaterials(parlorScene);
  applyArenaMaterials(arenaScene);
}

export function getBoardScene() {
  return boardScene;
}

export function getParlorScene() {
  return parlorScene;
}

export function getArenaScene() {
  return arenaScene;
}

function applyMaterialMap(node, mats, isCape = false) {
  node.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const matName = obj.material?.name || '';
    if (isCape && matName.includes('Main')) {
      obj.material = mats.cape;
    } else if (matName.includes('Scarf')) {
      obj.material = mats.ArmorScarf;
    } else if (matName.includes('ShieldFace')) {
      obj.material = mats.ShieldFace;
    } else if (matName.includes('Beard')) {
      obj.material = mats.ArmorBeard;
    } else if (matName.includes('Trim')) {
      obj.material = mats.ArmorTrim;
    } else if (matName.includes('Glow')) {
      obj.material = mats.ArmorGlow;
    } else {
      obj.material = mats.ArmorMain;
    }
  });
}

const TYPE_TO_GLB = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' };

export function createChessPiece(type, color) {
  const mats = getSideMaterials(color);
  const wrapper = new THREE.Group();
  const tpl = pieceTemplates[TYPE_TO_GLB[type]];
  if (!tpl) throw new Error(`Missing chess piece template: ${type}`);
  const mesh = tpl.clone(true);
  mesh.traverse((obj) => {
    if (obj.isMesh) {
      obj.material = mats.piece;
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  if (type === 'n' && color === 'w') {
    mesh.rotation.y = Math.PI;
  }
  wrapper.add(mesh);
  wrapper.userData.type = type;
  wrapper.userData.color = color;
  return wrapper;
}

function cloneWarriorPart(name, mats, isCape = false) {
  const tpl = warriorTemplates[name];
  if (!tpl) return new THREE.Group();
  const clone = tpl.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);
  applyMaterialMap(clone, mats, isCape);
  return clone;
}

function makeAuraRing(color) {
  const geom = new THREE.RingGeometry(0.46, 0.62, 48);
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(geom, mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  return ring;
}

export function createWarriorRig(type, color) {
  const cfg = WARRIOR_CONFIG[type] || WARRIOR_CONFIG.p;
  const mats = getSideMaterials(color);

  const root = new THREE.Group();
  root.scale.setScalar(cfg.scale);

  const auraRing = makeAuraRing(mats.palette.auraColor);
  root.add(auraRing);

  const body = new THREE.Group();
  root.add(body);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(0.115, 0.67, 0);
  leftLeg.add(cloneWarriorPart('warrior_leg', mats));
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(-0.115, 0.67, 0);
  rightLeg.add(cloneWarriorPart('warrior_leg', mats));
  body.add(rightLeg);

  const torso = new THREE.Group();
  torso.position.set(0, 0.67, 0);
  torso.add(cloneWarriorPart('warrior_torso', mats));
  body.add(torso);

  const head = new THREE.Group();
  head.position.set(0, 0.60, 0);
  head.add(cloneWarriorPart(cfg.helm, mats));
  torso.add(head);

  // Flowing emerald/ember scarf on EVERY warrior
  const scarf = new THREE.Group();
  scarf.position.set(0, 0.59, 0);
  scarf.add(cloneWarriorPart('warrior_scarf', mats));
  torso.add(scarf);

  // Arms + Pauldrons (flaming brazier turrets for Rook & King bosses!)
  const pauldronName = cfg.braziers ? 'pauldron_brazier' : 'warrior_pauldron';
  const leftArm = new THREE.Group();
  leftArm.position.set(0.30, 0.52, 0);
  leftArm.add(cloneWarriorPart(pauldronName, mats));
  leftArm.add(cloneWarriorPart('warrior_arm', mats));
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(-0.30, 0.52, 0);
  rightArm.add(cloneWarriorPart(pauldronName, mats));
  rightArm.add(cloneWarriorPart('warrior_arm', mats));
  torso.add(rightArm);

  if (cfg.shield) {
    const shield = cloneWarriorPart(cfg.shield, mats);
    if (cfg.shield === 'shield_checker') {
      shield.position.set(0.14, -0.32, 0.14);
      shield.rotation.set(0, Math.PI * 0.44, 0);
    } else {
      shield.position.set(0.12, -0.34, 0.15);
      shield.rotation.set(0, Math.PI * 0.42, 0);
    }
    leftArm.add(shield);
  }

  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0, -0.46, 0.06);
  const weapon = cloneWarriorPart(cfg.weapon, mats);
  weapon.rotation.x = type === 'n' ? Math.PI * 0.5 : Math.PI * 0.36;
  weaponPivot.add(weapon);
  rightArm.add(weaponPivot);

  let cape = null;
  if (cfg.cape) {
    cape = new THREE.Group();
    cape.position.set(0, 0.56, -0.17);
    cape.add(cloneWarriorPart('warrior_cape', mats, true));
    torso.add(cape);
  }

  let halo = null;
  if (cfg.halo) {
    halo = cloneWarriorPart('magic_halo', mats);
    halo.position.set(0, 0.72, -0.35);
    halo.scale.setScalar(type === 'q' ? 0.94 : 0.80);
    torso.add(halo);
  }

  let starburst = null;
  if (cfg.starburst) {
    starburst = cloneWarriorPart('king_starburst', mats);
    starburst.position.set(0, 0.56, -0.26);
    starburst.scale.setScalar(type === 'k' ? 1.05 : 0.86);
    torso.add(starburst);
  }

  function resetPose() {
    body.position.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    leftLeg.rotation.set(0, 0, 0);
    rightLeg.rotation.set(0, 0, 0);
    leftArm.rotation.set(0, 0, 0);
    rightArm.rotation.set(0, 0, 0);
    weaponPivot.rotation.set(0, 0, 0);
    scarf.rotation.set(0, 0, 0);
    if (cape) cape.rotation.set(0.08, 0, 0);
  }

  function animatePose(pose, t, time = 0) {
    resetPose();
    auraRing.rotation.z = time * 1.4;
    scarf.rotation.x = 0.08 + Math.sin(time * 5.2) * 0.09;
    scarf.rotation.y = Math.cos(time * 3.4) * 0.07;

    if (halo) {
      halo.rotation.z = time * (pose === 'cast' ? 2.8 : 0.85);
      halo.scale.setScalar((type === 'q' ? 0.94 : 0.80) * (1 + Math.sin(time * 4) * 0.05));
    }
    if (starburst) {
      const pulse = 1 + Math.sin(time * 3.6) * 0.04;
      starburst.scale.setScalar((type === 'k' ? 1.05 : 0.86) * pulse);
    }

    switch (pose) {
      case 'idle': {
        const b = Math.sin(time * 3.0);
        body.position.y = b * 0.022;
        torso.rotation.x = 0.04 + b * 0.02;
        rightArm.rotation.set(-0.35 + b * 0.05, 0, -0.14);
        leftArm.rotation.set(-0.28 - b * 0.04, 0.18, 0.14);
        if (cape) cape.rotation.x = 0.1 + Math.sin(time * 2.5) * 0.05;
        break;
      }
      case 'run': {
        const s = Math.sin(t * Math.PI * 6);
        body.position.y = Math.abs(s) * 0.095;
        body.rotation.x = 0.24;
        leftLeg.rotation.x = s * 0.65;
        rightLeg.rotation.x = -s * 0.65;
        rightArm.rotation.set(type === 'n' ? -1.18 : -0.65 - s * 0.35, 0, -0.12);
        leftArm.rotation.set(-0.4 + s * 0.35, 0.25, 0.15);
        scarf.rotation.x = 0.42 + Math.abs(s) * 0.15;
        if (cape) cape.rotation.x = 0.56 + Math.abs(s) * 0.18;
        break;
      }
      case 'windup': {
        const e = Math.min(1, t);
        torso.rotation.y = -0.58 * e;
        torso.rotation.x = -0.16 * e;
        rightArm.rotation.set(-2.25 * e, -0.18 * e, -0.25 * e);
        leftArm.rotation.set(-0.55 * e, 0.35 * e, 0.2 * e);
        leftLeg.rotation.x = -0.22 * e;
        rightLeg.rotation.x = 0.25 * e;
        if (cape) cape.rotation.x = 0.35 * e;
        break;
      }
      case 'slash': {
        const e = Math.min(1, t);
        torso.rotation.y = -0.58 + 1.25 * e;
        torso.rotation.x = 0.22 * e;
        rightArm.rotation.set(-2.2 + 2.65 * e, -0.15 + 0.55 * e, -0.3 + 0.25 * e);
        leftArm.rotation.set(-0.45, 0.25, 0.35);
        leftLeg.rotation.x = 0.35 * e;
        rightLeg.rotation.x = -0.3 * e;
        scarf.rotation.x = 0.38;
        if (cape) cape.rotation.x = 0.45;
        break;
      }
      case 'thrust': {
        const e = Math.min(1, t);
        body.rotation.x = 0.22 * e;
        torso.rotation.y = 0.25 * e;
        rightArm.rotation.set(-1.35, 0.06, -0.05);
        weaponPivot.rotation.x = 0.22 * e;
        leftArm.rotation.set(-0.5, 0.35, 0.25);
        leftLeg.rotation.x = 0.42 * e;
        rightLeg.rotation.x = -0.42 * e;
        scarf.rotation.x = 0.52;
        if (cape) cape.rotation.x = 0.62;
        break;
      }
      case 'slam': {
        const arc = Math.sin(Math.min(1, t) * Math.PI);
        if (t < 0.55) {
          const u = t / 0.55;
          body.position.y = Math.sin(u * Math.PI * 0.5) * 1.15;
          torso.rotation.x = -0.25 * u;
          rightArm.rotation.set(-2.6 * u, 0, -0.12);
          leftArm.rotation.set(-1.8 * u, 0.1, 0.2);
        } else {
          const u = Math.min(1, (t - 0.55) / 0.45);
          body.position.y = (1 - u) * 1.15;
          torso.rotation.x = -0.25 + 0.72 * u;
          rightArm.rotation.set(-2.6 + 3.05 * u, 0, -0.08);
          leftArm.rotation.set(-1.8 + 1.45 * u, 0.15, 0.2);
          if (cape) cape.rotation.x = 0.55 + (1 - arc) * 0.2;
        }
        break;
      }
      case 'cast': {
        const hover = 0.30 + Math.sin(time * 5.0) * 0.06;
        body.position.y = hover * Math.min(1, t * 2.0);
        torso.rotation.x = -0.08;
        rightArm.rotation.set(-1.55, 0.08, -0.15);
        leftArm.rotation.set(-1.25, -0.2, 0.35);
        leftLeg.rotation.x = 0.18;
        rightLeg.rotation.x = -0.12;
        scarf.rotation.x = 0.36 + Math.sin(time * 8) * 0.1;
        if (cape) cape.rotation.x = 0.38 + Math.sin(time * 7) * 0.08;
        break;
      }
      case 'block': {
        const e = Math.min(1, t);
        torso.rotation.y = 0.35 * e;
        torso.rotation.x = -0.08 * e;
        leftArm.rotation.set(-1.15, 0.65, 0.22);
        rightArm.rotation.set(-0.85, -0.25, -0.35);
        leftLeg.rotation.x = 0.28;
        rightLeg.rotation.x = -0.32;
        if (cape) cape.rotation.x = 0.28;
        break;
      }
      case 'hit': {
        const k = Math.sin(Math.min(1, t) * Math.PI);
        body.position.z = -0.36 * k;
        torso.rotation.x = -0.44 * k;
        head.rotation.x = -0.25 * k;
        rightArm.rotation.set(-0.5 * k, 0, -0.65 * k);
        leftArm.rotation.set(-0.4 * k, 0, 0.65 * k);
        if (cape) cape.rotation.x = 0.12;
        break;
      }
      case 'victory': {
        const b = Math.sin(time * 4.2);
        body.position.y = Math.abs(b) * 0.05;
        torso.rotation.x = -0.1;
        rightArm.rotation.set(-2.55 + b * 0.08, 0, -0.2);
        leftArm.rotation.set(-0.35, 0.3, 0.28);
        if (cape) cape.rotation.x = 0.22 + b * 0.06;
        break;
      }
      default:
        break;
    }
  }

  function getWeaponTipWorld(target = new THREE.Vector3()) {
    root.updateMatrixWorld(true);
    const tipLocal = new THREE.Vector3(0, type === 'n' ? 1.9 : type === 'b' ? 1.3 : 1.15, 0);
    weapon.localToWorld(tipLocal);
    return target.copy(tipLocal);
  }

  function getChestWorld(target = new THREE.Vector3()) {
    root.updateMatrixWorld(true);
    target.set(0, 0.36, 0.18);
    torso.localToWorld(target);
    return target;
  }

  animatePose('idle', 0, 0);

  return {
    root,
    body,
    torso,
    head,
    auraRing,
    weapon,
    type,
    color,
    scale: cfg.scale,
    animatePose,
    getWeaponTipWorld,
    getChestWorld,
    mats,
  };
}

function createSquareBadgeTexture(label, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 128);

  const hexStr = '#' + new THREE.Color(accentHex).getHexString();
  ctx.fillStyle = 'rgba(14, 14, 22, 0.88)';
  ctx.strokeStyle = hexStr;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(14, 14, 228, 100, 18);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 58px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff5dc';
  ctx.shadowColor = hexStr;
  ctx.shadowBlur = 18;
  ctx.fillText(label.toUpperCase(), 128, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createObelisk(targetSquare, accentColor) {
  const group = new THREE.Group();
  const tpl = warriorTemplates.obelisk;
  if (tpl) {
    const mesh = tpl.clone(true);
    mesh.position.set(0, 0, 0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x363a48, roughness: 0.62, metalness: 0.25 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd6a644, roughness: 0.28, metalness: 0.88 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 1.85,
      roughness: 0.15,
    });
    mesh.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const n = o.material?.name || '';
      if (n.includes('Glow')) o.material = glowMat;
      else if (n.includes('Trim')) o.material = trimMat;
      else o.material = stoneMat;
    });
    mesh.scale.setScalar(1.38);
    group.add(mesh);
  }

  group.add(makeAuraRing(accentColor));

  const tex = createSquareBadgeTexture(targetSquare, accentColor);
  const badgeMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const badge = new THREE.Sprite(badgeMat);
  badge.position.set(0, 3.65, 0);
  badge.scale.set(2.0, 1.0, 1);
  badge.userData.disposeTex = tex;
  group.add(badge);

  const light = new THREE.PointLight(accentColor, 3.5, 7.5, 2);
  light.position.set(0, 2.3, 0);
  group.add(light);

  group.userData.badge = badge;
  group.userData.light = light;
  return group;
}

export function getShardTemplate() {
  const tpl = warriorTemplates.shard;
  if (!tpl) return null;
  let geom = null;
  tpl.traverse((o) => {
    if (o.isMesh && !geom) geom = o.geometry;
  });
  return geom;
}
