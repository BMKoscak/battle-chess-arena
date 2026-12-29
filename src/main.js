import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Chess } from 'chess.js';
import {
  createChessPiece,
  getArenaScene,
  getBoardScene,
  getParlorScene,
  loadAllAssets,
  updateShaderTime,
} from './assets.js';
import { getMarbleTextures } from './textures.js';
import { CinematicGradeShader, createClockHands } from './postfx.js';
import {
  isAudioUnlocked,
  isMusicEnabled,
  isMuted,
  playCheck,
  playSelect,
  playSlide,
  playVictory,
  setMusicEnabled,
  setMuted,
  unlockAudio,
} from './audio.js';
import { VFXSystem } from './vfx.js';
import { ArenaBattleDirector } from './arenaBattle.js';

const FILES = 'abcdefgh';
const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const GLYPHS = {
  w: { p: '♙', r: '♖', n: '♘', b: '♗', q: '♕', k: '♔' },
  b: { p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚' },
};

// ---------------------------------------------------------------- DOM refs
const appEl = document.getElementById('app');
const loadingEl = document.getElementById('loading');
const loadStatusEl = document.getElementById('loadStatus');
const turnEl = document.getElementById('turn');
const turnTextEl = document.getElementById('turnText');
const statusEl = document.getElementById('status');
const modeSel = document.getElementById('mode');
const diffSel = document.getElementById('difficulty');
const battlesSel = document.getElementById('battles');
const qualitySel = document.getElementById('quality');
const newGameBtn = document.getElementById('newGame');
const undoBtn = document.getElementById('undo');
const flipBtn = document.getElementById('flipView');
const muteBtn = document.getElementById('muteBtn');
const musicBtn = document.getElementById('musicBtn');
const evalFillEl = document.getElementById('evalFill');
const evalTextEl = document.getElementById('evalText');
const capWEl = document.getElementById('capW');
const capBEl = document.getElementById('capB');
const advWEl = document.getElementById('advW');
const advBEl = document.getElementById('advB');
const logEl = document.getElementById('log');
const promoEl = document.getElementById('promo');
const skipBtn = document.getElementById('skip');
const combatTextLayer = document.getElementById('combatTextLayer');
const audioToastEl = document.getElementById('audioToast');

const hud = {
  battleHud: document.getElementById('battleHud'),
  nameA: document.getElementById('nameA'),
  nameD: document.getElementById('nameD'),
  tagA: document.getElementById('tagA'),
  tagD: document.getElementById('tagD'),
  hpA: document.getElementById('hpA'),
  hpD: document.getElementById('hpD'),
  hpNumA: document.getElementById('hpNumA'),
  hpNumD: document.getElementById('hpNumD'),
  vsBadge: document.getElementById('vsBadge'),
  rightFighter: document.querySelector('#battleHud .fighter.right'),
  banner: document.getElementById('banner'),
  skipBtn,
};

const combatHud = {
  bar: document.getElementById('combatBar'),
  specialSlot: document.getElementById('specialSlot'),
  specialCd: document.getElementById('specialCd'),
  specialName: document.getElementById('specialName'),
  dodgeSlot: document.getElementById('dodgeSlot'),
  dodgeCd: document.getElementById('dodgeCd'),
  guardSlot: document.getElementById('guardSlot'),
  comboPips: [
    document.getElementById('pip1'),
    document.getElementById('pip2'),
    document.getElementById('pip3'),
  ],
};

// ---------------------------------------------------------------- Renderer & Post-Processing
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
appEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = createSkyColorTexture();
scene.fog = new THREE.FogExp2(0x16111e, 0.0175);

const pmrem = new THREE.PMREMGenerator(renderer);
const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.30;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 180);
const DEFAULT_WHITE_CAM = new THREE.Vector3(0, 8.9, 10.6);
const DEFAULT_BLACK_CAM = new THREE.Vector3(0, 8.9, -10.6);
camera.position.copy(DEFAULT_WHITE_CAM);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.20,
  0.35,
  1.38,
);
composer.addPass(bloomPass);

const gradePass = new ShaderPass(CinematicGradeShader);
composer.addPass(gradePass);

composer.addPass(new OutputPass());

const postfx = { chromatic: 0, flash: 0, vignette: 0.34 };

let useComposer = true;

function applyQuality(mode) {
  if (mode === 'perf') {
    renderer.setPixelRatio(1);
    bloomPass.enabled = false;
    gradePass.enabled = false;
    useComposer = false;
  } else if (mode === 'high') {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    bloomPass.enabled = true;
    bloomPass.strength = 0.14;
    bloomPass.threshold = 1.45;
    bloomPass.radius = 0.30;
    gradePass.enabled = true;
    useComposer = true;
  } else {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    bloomPass.enabled = true;
    bloomPass.strength = 0.20;
    bloomPass.threshold = 1.38;
    bloomPass.radius = 0.35;
    gradePass.enabled = true;
    useComposer = true;
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 5.5;
controls.maxDistance = 20;
controls.maxPolarAngle = Math.PI * 0.47;
controls.target.set(0, 0.25, 0);
controls.update();

// ---------------------------------------------------------------- Lighting
const hemi = new THREE.HemisphereLight(0xd9e4ff, 0x3b2516, 0.50);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe6bf, 1.45);
sun.position.set(9, 16, 11);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 48;
const d = 14;
sun.shadow.camera.left = -d;
sun.shadow.camera.right = d;
sun.shadow.camera.top = d;
sun.shadow.camera.bottom = -d;
sun.shadow.bias = -0.0005;
scene.add(sun);

const moonRim = new THREE.DirectionalLight(0x6b9eff, 0.55);
moonRim.position.set(-12, 9, -11);
scene.add(moonRim);

const dustGeom = new THREE.BufferGeometry();
const dustCount = 200;
const dustPos = new Float32Array(dustCount * 3);
for (let i = 0; i < dustCount; i++) {
  dustPos[i * 3] = (Math.random() - 0.5) * 26;
  dustPos[i * 3 + 1] = 0.4 + Math.random() * 11;
  dustPos[i * 3 + 2] = (Math.random() - 0.5) * 26;
}
dustGeom.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dustPoints = new THREE.Points(
  dustGeom,
  new THREE.PointsMaterial({
    color: 0xffd27a,
    size: 0.095,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }),
);
scene.add(dustPoints);

function createSkyColorTexture() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#090b16');
  g.addColorStop(0.45, '#191228');
  g.addColorStop(0.78, '#321d24');
  g.addColorStop(1, '#120c13');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------- Floating Combat Callouts
function spawnCombatText(worldPos, text, kind = 'damage') {
  const p = worldPos.clone();
  p.project(camera);
  if (p.z > 1) return;
  const rect = renderer.domElement.getBoundingClientRect();
  const x = rect.left + (p.x * 0.5 + 0.5) * rect.width;
  const y = rect.top + (-p.y * 0.5 + 0.5) * rect.height;

  const el = document.createElement('div');
  el.className = `combat-pop ${kind}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  combatTextLayer.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

// ---------------------------------------------------------------- Coordinate helpers
function sqToWorld(sq) {
  const f = sq.charCodeAt(0) - 97;
  const r = parseInt(sq[1], 10) - 1;
  return new THREE.Vector3(f - 3.5, 0, 3.5 - r);
}

// ---------------------------------------------------------------- Board + Parlor Stage
const boardStage = new THREE.Group();
boardStage.name = 'boardStage';
scene.add(boardStage);

const boardGroup = new THREE.Group();
boardGroup.name = 'boardGroup';
boardStage.add(boardGroup);

const piecesGroup = new THREE.Group();
piecesGroup.name = 'piecesGroup';
boardGroup.add(piecesGroup);

const overlaysGroup = new THREE.Group();
overlaysGroup.name = 'overlaysGroup';
boardGroup.add(overlaysGroup);

const tileMeshes = [];
const highlightMeshes = {};
let hoverMesh = null;
const candleLights = [];
let tableClockL = null;
let tableClockR = null;

function createCoordLabelTexture(text) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = '700 36px Georgia, serif';
  ctx.fillStyle = 'rgba(235, 194, 102, 0.9)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBoardTiles() {
  const lightM = getMarbleTextures('light');
  const darkM = getMarbleTextures('dark');

  const lightMat = new THREE.MeshPhysicalMaterial({
    map: lightM.map,
    bumpMap: lightM.bumpMap,
    bumpScale: 0.015,
    roughnessMap: lightM.roughnessMap,
    roughness: 0.24,
    metalness: 0.04,
    clearcoat: 0.65,
    clearcoatRoughness: 0.16,
  });
  const darkMat = new THREE.MeshPhysicalMaterial({
    map: darkM.map,
    bumpMap: darkM.bumpMap,
    bumpScale: 0.016,
    roughnessMap: darkM.roughnessMap,
    roughness: 0.22,
    metalness: 0.08,
    clearcoat: 0.68,
    clearcoatRoughness: 0.15,
  });

  const tileGeom = new THREE.BoxGeometry(0.996, 0.1, 0.996);

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = `${FILES[f]}${r + 1}`;
      const isDark = (f + r) % 2 === 0;
      const tile = new THREE.Mesh(tileGeom, isDark ? darkMat : lightMat);
      tile.position.set(f - 3.5, -0.05, 3.5 - r);
      tile.receiveShadow = true;
      tile.userData.square = sq;
      boardGroup.add(tile);
      tileMeshes.push(tile);
    }
  }

  const labelGeom = new THREE.PlaneGeometry(0.45, 0.45);
  for (let i = 0; i < 8; i++) {
    const fTex = createCoordLabelTexture(FILES[i].toUpperCase());
    const fMat = new THREE.MeshBasicMaterial({ map: fTex, transparent: true, depthWrite: false });
    for (const z of [4.42, -4.42]) {
      const m = new THREE.Mesh(labelGeom, fMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(i - 3.5, -0.092, z);
      boardGroup.add(m);
    }

    const rTex = createCoordLabelTexture(String(i + 1));
    const rMat = new THREE.MeshBasicMaterial({ map: rTex, transparent: true, depthWrite: false });
    for (const x of [-4.42, 4.42]) {
      const m = new THREE.Mesh(labelGeom, rMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, -0.092, 3.5 - i);
      boardGroup.add(m);
    }
  }

  hoverMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.49, 4),
    new THREE.MeshBasicMaterial({
      color: 0xffdf99,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  hoverMesh.rotation.x = -Math.PI / 2;
  hoverMesh.rotation.z = Math.PI / 4;
  hoverMesh.position.y = 0.012;
  hoverMesh.visible = false;
  overlaysGroup.add(hoverMesh);
}

// ---------------------------------------------------------------- Game state
const chess = new Chess();
const pieceMeshes = {};
let selectedSq = null;
let legalMoves = [];
let lastMove = null;
let animating = false;
let pendingPromo = null;
let aiThinking = false;
let aiWorker = null;
let aiRequestId = 0;
let sideFlipped = false;

const vfx = new VFXSystem(scene);
let arenaDirector = null;

// ---------------------------------------------------------------- Evaluation & Material Balance
function computeEvaluation() {
  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? -1 : 1;
    return { score: winner * 99, label: 'M', matW: 0, matB: 0 };
  }
  if (chess.isDraw()) {
    return { score: 0, label: '0.0', matW: 0, matB: 0 };
  }
  const b = chess.board();
  let matW = 0;
  let matB = 0;
  let positional = 0;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = b[r][f];
      if (!p) continue;
      const v = PIECE_VAL[p.type];
      const center = (3.5 - Math.abs(f - 3.5)) + (3.5 - Math.abs(r - 3.5));
      let pos = 0;
      if (p.type === 'p') pos = (p.color === 'w' ? 6 - r : r - 1) * 0.08;
      else if (p.type === 'n' || p.type === 'b') pos = center * 0.06;
      if (p.color === 'w') {
        matW += v;
        positional += pos;
      } else {
        matB += v;
        positional -= pos;
      }
    }
  }
  const score = (matW - matB) + positional;
  const label = score > 0 ? `+${score.toFixed(1)}` : score.toFixed(1);
  return { score, label, matW, matB };
}

// ---------------------------------------------------------------- Overlays
function clearOverlays() {
  for (const key of Object.keys(highlightMeshes)) {
    const o = highlightMeshes[key];
    o.traverse((m) => {
      if (m.geometry) m.geometry.dispose();
      if (m.material) m.material.dispose();
    });
    overlaysGroup.remove(o);
    delete highlightMeshes[key];
  }
}

function addSquareFill(key, sq, color, opacity, y = 0.008) {
  const pos = sqToWorld(sq);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.96, 0.96),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(pos.x, y, pos.z);
  overlaysGroup.add(mesh);
  highlightMeshes[key] = mesh;
}

function addMoveMarker(key, sq, isCapture) {
  const pos = sqToWorld(sq);
  let mesh;
  if (isCapture) {
    mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.46, 36),
      new THREE.MeshBasicMaterial({
        color: 0xff4d3b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    mesh.userData.pulse = true;
  } else {
    mesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 24),
      new THREE.MeshBasicMaterial({
        color: 0x2de19f,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      }),
    );
  }
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(pos.x, 0.016, pos.z);
  overlaysGroup.add(mesh);
  highlightMeshes[key] = mesh;
}

function findKingSquare(color) {
  const b = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = b[r][f];
      if (p && p.type === 'k' && p.color === color) return `${FILES[f]}${8 - r}`;
    }
  }
  return null;
}

function refreshOverlays() {
  clearOverlays();
  if (lastMove) {
    addSquareFill('lastFrom', lastMove.from, 0xe9b956, 0.28, 0.006);
    addSquareFill('lastTo', lastMove.to, 0xe9b956, 0.36, 0.006);
  }
  if (selectedSq) {
    addSquareFill('sel', selectedSq, 0xffd166, 0.50, 0.01);
  }
  for (const m of legalMoves) {
    addMoveMarker(`mv_${m.to}`, m.to, Boolean(m.captured));
  }
  if (chess.inCheck()) {
    const kSq = findKingSquare(chess.turn());
    if (kSq) {
      addSquareFill('check', kSq, 0xff3020, 0.56, 0.011);
      highlightMeshes.check.userData.pulse = true;
    }
  }
}

// ---------------------------------------------------------------- Board sync
function syncBoardPieces() {
  for (const sq of Object.keys(pieceMeshes)) {
    piecesGroup.remove(pieceMeshes[sq]);
    delete pieceMeshes[sq];
  }
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (!p) continue;
      const sq = `${FILES[f]}${8 - r}`;
      const mesh = createChessPiece(p.type, p.color);
      mesh.position.copy(sqToWorld(sq));
      mesh.userData.square = sq;
      piecesGroup.add(mesh);
      pieceMeshes[sq] = mesh;
    }
  }
}

function updateUI() {
  const turn = chess.turn();
  turnEl.classList.toggle('black', turn === 'b');
  if (chess.isCheckmate()) {
    turnTextEl.textContent = `${turn === 'w' ? 'Black' : 'White'} wins!`;
    statusEl.textContent = 'Checkmate!';
  } else if (chess.isStalemate()) {
    turnTextEl.textContent = 'Game over';
    statusEl.textContent = 'Stalemate — Draw';
  } else if (chess.isDraw()) {
    turnTextEl.textContent = 'Game over';
    statusEl.textContent = 'Draw';
  } else {
    turnTextEl.textContent = `${turn === 'w' ? 'White' : 'Black'} to move`;
    if (aiThinking) statusEl.textContent = 'Computer thinking…';
    else if (chess.inCheck()) statusEl.textContent = 'Check!';
    else statusEl.textContent = '';
  }

  // Eval bar & material advantage badges
  const ev = computeEvaluation();
  const pct = 50 + Math.max(-46, Math.min(46, Math.tanh(ev.score / 6.0) * 46));
  evalFillEl.style.height = `${pct}%`;
  evalTextEl.textContent = ev.label;

  const diff = ev.matW - ev.matB;
  advWEl.textContent = diff > 0 ? `+${diff}` : '';
  advBEl.textContent = diff < 0 ? `+${-diff}` : '';

  const hist = chess.history({ verbose: true });
  const lostW = [];
  const lostB = [];
  for (const m of hist) {
    if (m.captured) {
      if (m.color === 'w') lostB.push(GLYPHS.b[m.captured]);
      else lostW.push(GLYPHS.w[m.captured]);
    }
  }
  capWEl.textContent = lostW.join('');
  capBEl.textContent = lostB.join('');

  logEl.innerHTML = '';
  for (let i = 0; i < hist.length; i += 2) {
    const li = document.createElement('li');
    const wMove = hist[i]?.san || '';
    const bMove = hist[i + 1]?.san || '';
    li.innerHTML = `${wMove}${bMove ? `<span class="b">${bMove}</span>` : ''}`;
    logEl.appendChild(li);
  }
  logEl.scrollTop = logEl.scrollHeight;
}

// ---------------------------------------------------------------- Slide animation
function animatePieceSlide(mesh, fromPos, toPos, isKnight, duration = 0.28) {
  return new Promise((resolve) => {
    const start = performance.now();
    const arcH = isKnight ? 1.15 : 0.28;
    function step(now) {
      const p = Math.min(1, (now - start) / (duration * 1000));
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      mesh.position.lerpVectors(fromPos, toPos, e);
      mesh.position.y = Math.sin(p * Math.PI) * arcH;
      if (p < 1) requestAnimationFrame(step);
      else {
        mesh.position.copy(toPos);
        resolve();
      }
    }
    requestAnimationFrame(step);
  });
}

function getRookCastleSquares(move) {
  if (!move.flags) return null;
  if (move.flags.includes('k')) {
    return move.color === 'w' ? { from: 'h1', to: 'f1' } : { from: 'h8', to: 'f8' };
  }
  if (move.flags.includes('q')) {
    return move.color === 'w' ? { from: 'a1', to: 'd1' } : { from: 'a8', to: 'd8' };
  }
  return null;
}

function getBattlePlan(move) {
  const pref = battlesSel.value;
  const isHumanMove = modeSel.value === 'pvp' || move.color === 'w';
  if (pref === 'off') return { arena: false, playable: false };
  if (pref === 'cinematic') return { arena: true, playable: false };
  if (pref === 'play_captures') {
    if (move.captured) return { arena: true, playable: true };
    return { arena: false, playable: false };
  }
  // play_all: human fights every move; Black AI captures trigger playable defense; AI quiet moves run fast claim
  if (isHumanMove || move.captured) return { arena: true, playable: true };
  return { arena: true, playable: false };
}

async function slideMoveOnBoard(move, moveInfo) {
  playSlide();
  const movingMesh = pieceMeshes[move.from];
  const fromPos = sqToWorld(move.from);
  const toPos = sqToWorld(move.to);

  if (move.captured) {
    const capSq = move.flags.includes('e') ? `${move.to[0]}${move.from[1]}` : move.to;
    if (pieceMeshes[capSq]) {
      piecesGroup.remove(pieceMeshes[capSq]);
      delete pieceMeshes[capSq];
    }
  }

  const slideJobs = [];
  if (movingMesh) {
    slideJobs.push(animatePieceSlide(movingMesh, fromPos, toPos, move.piece === 'n'));
  }
  const castle = getRookCastleSquares(move);
  if (castle && pieceMeshes[castle.from]) {
    slideJobs.push(animatePieceSlide(pieceMeshes[castle.from], sqToWorld(castle.from), sqToWorld(castle.to), false));
  }
  await Promise.all(slideJobs);
  syncBoardPieces();

  if (moveInfo.isCheckmate) playVictory();
  else if (moveInfo.isCheck) playCheck();
}

async function commitMove(moveSpec) {
  if (animating || chess.isGameOver()) return;

  // Validate on a clone first so losing a playable duel keeps chess.js 100% legal!
  const preview = new Chess(chess.fen());
  const move = preview.move(moveSpec);
  if (!move) return;

  selectedSq = null;
  legalMoves = [];
  refreshOverlays();

  const moveInfo = {
    ...move,
    isCheck: preview.inCheck(),
    isCheckmate: preview.isCheckmate(),
  };

  const plan = getBattlePlan(move);
  const playerSide = modeSel.value === 'ai' ? 'w' : move.color;
  const isHumanAttack = modeSel.value === 'pvp' || move.color === 'w';

  animating = true;
  updateUI();

  let outcome = 'attacker_won';
  if (plan.arena && arenaDirector) {
    const res = await arenaDirector.playMoveBattle(moveInfo, { playable: plan.playable, playerSide });
    outcome = res?.outcome || 'attacker_won';
  } else {
    chess.move(moveSpec);
    lastMove = { from: move.from, to: move.to };
    await slideMoveOnBoard(move, moveInfo);
    animating = false;
    refreshOverlays();
    updateUI();
    if (modeSel.value === 'ai' && !chess.isGameOver() && chess.turn() === 'b') {
      requestAIMove();
    }
    return;
  }

  if (outcome === 'cancelled') {
    animating = false;
    refreshOverlays();
    updateUI();
    return;
  }

  if (outcome === 'attacker_won') {
    chess.move(moveSpec);
    lastMove = { from: move.from, to: move.to };
    syncBoardPieces();
    animating = false;
    refreshOverlays();
    updateUI();
    if (modeSel.value === 'ai' && !chess.isGameOver() && chess.turn() === 'b') {
      requestAIMove();
    }
    return;
  }

  // outcome === 'defender_won'
  if (isHumanAttack) {
    // Player lost their attack duel — do NOT commit move; let them retry or choose another!
    syncBoardPieces();
    animating = false;
    refreshOverlays();
    updateUI();
    statusEl.textContent = 'Attack repelled! Retry or pick another move.';
    return;
  }

  // Player successfully DEFENDED their piece against Black AI capture!
  // Force Black to retreat with a legal non-capture fallback move if one exists.
  const quietMoves = chess.moves({ verbose: true }).filter((m) => !m.captured);
  if (quietMoves.length > 0) {
    const fallback = quietMoves[Math.floor(Math.random() * quietMoves.length)];
    const executed = chess.move({ from: fallback.from, to: fallback.to, promotion: fallback.promotion });
    lastMove = { from: executed.from, to: executed.to };
    await slideMoveOnBoard(executed, {
      ...executed,
      isCheck: chess.inCheck(),
      isCheckmate: chess.isCheckmate(),
    });
    animating = false;
    refreshOverlays();
    updateUI();
    statusEl.textContent = 'Capture deflected! Black forced to retreat.';
  } else {
    // Forced capture (only legal move in check, etc.) — preserve chess legality
    chess.move(moveSpec);
    lastMove = { from: move.from, to: move.to };
    syncBoardPieces();
    animating = false;
    refreshOverlays();
    updateUI();
    statusEl.textContent = 'Defended bravely, but Black had no other legal move!';
  }
}

// ---------------------------------------------------------------- AI Worker
function initAIWorker() {
  if (aiWorker) aiWorker.terminate();
  aiWorker = new Worker(new URL('./ai.worker.js', import.meta.url), { type: 'module' });
  aiWorker.onmessage = (e) => {
    const move = e.data;
    if (!aiThinking) return;
    aiThinking = false;
    updateUI();
    if (move && !chess.isGameOver() && modeSel.value === 'ai' && chess.turn() === 'b') {
      commitMove(move);
    }
  };
}

function cancelAI() {
  aiRequestId += 1;
  aiThinking = false;
  if (aiWorker) {
    aiWorker.terminate();
    initAIWorker();
  }
}

function requestAIMove() {
  if (!aiWorker) initAIWorker();
  const myReq = ++aiRequestId;
  aiThinking = true;
  updateUI();
  const depth = parseInt(diffSel.value, 10) || 2;
  const fen = chess.fen();
  setTimeout(() => {
    if (myReq !== aiRequestId || !aiThinking) return;
    aiWorker.postMessage({ fen, depth });
  }, 160);
}

// ---------------------------------------------------------------- Input & Audio Unlock
function tryUnlockAudio() {
  if (!isAudioUnlocked()) {
    unlockAudio();
    audioToastEl?.classList.add('fade');
    setTimeout(() => audioToastEl?.classList.add('hidden'), 600);
  }
}

window.addEventListener('pointerdown', tryUnlockAudio, { once: true });
window.addEventListener('keydown', tryUnlockAudio, { once: true });

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downX = 0;
let downY = 0;

function hitSquare(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const pieceHits = raycaster.intersectObjects(piecesGroup.children, true);
  if (pieceHits.length > 0) {
    let node = pieceHits[0].object;
    while (node.parent && node.parent !== piecesGroup) {
      node = node.parent;
    }
    const sq = node.userData.square;
    if (sq) {
      const pieceColor = node.userData.color;
      const isLegalDest = legalMoves.some((m) => m.to === sq);
      if (!selectedSq || pieceColor === chess.turn() || isLegalDest) {
        return sq;
      }
    }
  }

  const hits = raycaster.intersectObjects(tileMeshes, false);
  return hits.length > 0 ? hits[0].object.userData.square : null;
}

function handleSquareClick(sq) {
  tryUnlockAudio();
  if (!sq || animating || aiThinking || pendingPromo || chess.isGameOver()) return;
  if (arenaDirector?.isActive) return;
  if (modeSel.value === 'ai' && chess.turn() === 'b') return;

  const matching = legalMoves.filter((m) => m.to === sq);
  if (matching.length > 0) {
    const needsPromo = matching.some((m) => Boolean(m.promotion));
    if (needsPromo) {
      pendingPromo = { from: selectedSq, to: sq };
      promoEl.classList.remove('hidden');
      return;
    }
    commitMove({ from: matching[0].from, to: matching[0].to });
    return;
  }

  const p = chess.get(sq);
  if (p && p.color === chess.turn()) {
    if (selectedSq === sq) {
      selectedSq = null;
      legalMoves = [];
    } else {
      selectedSq = sq;
      legalMoves = chess.moves({ square: sq, verbose: true });
      playSelect();
    }
    refreshOverlays();
    return;
  }

  selectedSq = null;
  legalMoves = [];
  refreshOverlays();
}

renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

renderer.domElement.addEventListener('pointerdown', (e) => {
  downX = e.clientX;
  downY = e.clientY;
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (arenaDirector?.isActive || animating) {
    hoverMesh.visible = false;
    return;
  }
  const sq = hitSquare(e.clientX, e.clientY);
  if (sq) {
    const pos = sqToWorld(sq);
    hoverMesh.position.set(pos.x, 0.012, pos.z);
    hoverMesh.visible = true;
  } else {
    hoverMesh.visible = false;
  }
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
  if (dist < 6) {
    const sq = hitSquare(e.clientX, e.clientY);
    handleSquareClick(sq);
  }
});

promoEl.querySelectorAll('button[data-p]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!pendingPromo) return;
    const promotion = btn.dataset.p;
    const spec = { from: pendingPromo.from, to: pendingPromo.to, promotion };
    pendingPromo = null;
    promoEl.classList.add('hidden');
    commitMove(spec);
  });
});

newGameBtn.addEventListener('click', () => {
  tryUnlockAudio();
  cancelAI();
  arenaDirector?.cancel();
  pendingPromo = null;
  promoEl.classList.add('hidden');
  chess.reset();
  selectedSq = null;
  legalMoves = [];
  lastMove = null;
  animating = false;
  syncBoardPieces();
  refreshOverlays();
  updateUI();
});

undoBtn.addEventListener('click', () => {
  tryUnlockAudio();
  cancelAI();
  arenaDirector?.cancel();
  pendingPromo = null;
  promoEl.classList.add('hidden');
  if (modeSel.value === 'ai' && chess.turn() === 'w' && chess.history().length >= 2) {
    chess.undo();
    chess.undo();
  } else {
    chess.undo();
  }
  const hist = chess.history({ verbose: true });
  lastMove = hist.length > 0 ? { from: hist[hist.length - 1].from, to: hist[hist.length - 1].to } : null;
  selectedSq = null;
  legalMoves = [];
  animating = false;
  syncBoardPieces();
  refreshOverlays();
  updateUI();
});

flipBtn.addEventListener('click', () => {
  sideFlipped = !sideFlipped;
  camera.position.copy(sideFlipped ? DEFAULT_BLACK_CAM : DEFAULT_WHITE_CAM);
  controls.target.set(0, 0.25, 0);
  controls.update();
});

muteBtn.addEventListener('click', () => {
  tryUnlockAudio();
  const next = !isMuted();
  setMuted(next);
  muteBtn.textContent = next ? '🔇 Muted' : '🔊 Sound';
  muteBtn.classList.toggle('muted', next);
});

musicBtn.addEventListener('click', () => {
  tryUnlockAudio();
  const next = !isMusicEnabled();
  setMusicEnabled(next);
  musicBtn.textContent = next ? '🎵 Music On' : '🎵 Music Off';
  musicBtn.classList.toggle('muted', !next);
});

qualitySel.addEventListener('change', () => applyQuality(qualitySel.value));

skipBtn.addEventListener('click', () => arenaDirector?.skip());

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (arenaDirector?.isActive) {
      e.preventDefault();
      arenaDirector.skip();
    } else if (pendingPromo) {
      pendingPromo = null;
      promoEl.classList.add('hidden');
    }
  } else if (e.code === 'Space' && arenaDirector?.isActive && !arenaDirector.isPlayableCombat) {
    // Only allow Space to skip non-playable cinematic duels (Space is Dodge Roll during playable fights!)
    e.preventDefault();
    arenaDirector.skip();
  }
});

modeSel.addEventListener('change', () => {
  if (modeSel.value === 'ai' && !animating && !chess.isGameOver() && chess.turn() === 'b') {
    requestAIMove();
  } else if (modeSel.value === 'pvp') {
    cancelAI();
    updateUI();
  }
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
});

// ---------------------------------------------------------------- Verification helper
window.__battleChess = {
  getState: () => ({
    fen: chess.fen(),
    turn: chess.turn(),
    inBattle: Boolean(arenaDirector?.isActive),
    battlePhase: arenaDirector?.phaseName || 'idle',
    battleMode: arenaDirector?.modeName || 'none',
    moveCount: chess.history().length,
    lastMove,
    mode: modeSel.value,
    battles: battlesSel.value,
    pieceCount: Object.keys(pieceMeshes).length,
    ready: loadingEl.classList.contains('fade'),
  }),
  getSquareScreenPos: (sq) => {
    const p = sqToWorld(sq);
    p.y = 0.05;
    p.project(camera);
    const rect = renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-p.y * 0.5 + 0.5) * rect.height,
    };
  },
  skipBattle: () => arenaDirector?.skip(),
};

// ---------------------------------------------------------------- Main loop
const clock = new THREE.Clock();
let elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  // Custom GLSL flame shaders
  updateShaderTime(elapsed);

  // Pulse capture / check overlays gently
  for (const key of Object.keys(highlightMeshes)) {
    const m = highlightMeshes[key];
    if (m.userData.pulse) {
      m.material.opacity = 0.52 + Math.sin(elapsed * 5.2) * 0.28;
    }
  }

  // Smooth selected-piece levitation anticipation float
  if (!animating && !arenaDirector?.isActive) {
    for (const sq of Object.keys(pieceMeshes)) {
      const m = pieceMeshes[sq];
      if (sq === selectedSq) {
        m.position.y = 0.16 + Math.sin(elapsed * 4.5) * 0.045;
        m.rotation.y = Math.sin(elapsed * 2.2) * 0.12;
      } else {
        m.position.y += (0 - m.position.y) * Math.min(1, dt * 14);
        m.rotation.y += (0 - m.rotation.y) * Math.min(1, dt * 14);
      }
    }
  }

  // Live tabletop chess clock ticks active player's dial
  if (tableClockL && tableClockR && !chess.isGameOver()) {
    if (chess.turn() === 'w') tableClockL.update(dt, 1.0);
    else tableClockR.update(dt, 1.0);
  }

  // Organic tabletop candle flicker
  candleLights.forEach((l, i) => {
    const f = 0.85 + Math.sin(elapsed * 12 + i * 2.1) * 0.1 + Math.sin(elapsed * 23 + i) * 0.06;
    l.intensity = 4.5 * f;
  });

  // Drift golden ambient embers
  dustPoints.rotation.y = elapsed * 0.022;

  if (arenaDirector?.isActive) {
    arenaDirector.update(dt);
  } else {
    controls.update();
  }
  vfx.update(dt);

  // Smooth post-FX grade uniforms (chromatic aberration burst, impact flash, vignette)
  const targetVig = arenaDirector?.isActive ? 0.56 : 0.34;
  postfx.vignette += (targetVig - postfx.vignette) * Math.min(1, dt * 4.0);
  postfx.chromatic = Math.max(0, postfx.chromatic - dt * 0.028);
  postfx.flash = Math.max(0, postfx.flash - dt * 1.1);

  gradePass.uniforms.uTime.value = elapsed;
  gradePass.uniforms.uVignette.value = postfx.vignette;
  gradePass.uniforms.uChromatic.value = postfx.chromatic;
  gradePass.uniforms.uFlash.value = postfx.flash;

  if (useComposer) composer.render();
  else renderer.render(scene, camera);
}

// ---------------------------------------------------------------- Boot
async function boot() {
  try {
    await loadAllAssets((msg) => {
      loadStatusEl.textContent = msg;
    });

    boardGroup.add(getBoardScene());
    buildBoardTiles();

    // Candlelit study parlor inside shared boardStage
    const parlorRoot = getParlorScene();
    const candleCoords = [
      [-5.85, 0.95, -2.35],
      [-4.55, 0.65, -4.15],
      [5.9, 0.85, 1.8],
    ];
    for (const [cx, cy, cz] of candleCoords) {
      const l = new THREE.PointLight(0xff9c42, 4.5, 11, 2);
      l.position.set(cx, cy, cz);
      parlorRoot.add(l);
      candleLights.push(l);
    }

    // Live 3D brass clock hands on the tabletop dual-dial chess clock
    tableClockL = createClockHands(0.55, 10, 10);
    tableClockL.group.position.set(-0.82, 0.18, -5.54);
    parlorRoot.add(tableClockL.group);

    tableClockR = createClockHands(0.55, 10, 10);
    tableClockR.group.position.set(0.82, 0.18, -5.54);
    parlorRoot.add(tableClockR.group);

    boardStage.add(parlorRoot);

    const arenaRoot = getArenaScene();
    scene.add(arenaRoot);

    arenaDirector = new ArenaBattleDirector({
      scene,
      camera,
      controls,
      boardStage,
      arenaRoot,
      vfx,
      hud,
      combatHud,
      postfx,
      onCombatText: spawnCombatText,
    });

    initAIWorker();
    syncBoardPieces();
    refreshOverlays();
    updateUI();

    loadingEl.classList.add('fade');
    setTimeout(() => loadingEl.classList.add('hidden'), 600);
    animate();
  } catch (err) {
    console.error('Failed to initialize Battle Chess Arena:', err);
    loadStatusEl.textContent = `Error loading assets: ${err.message}`;
  }
}

boot();
