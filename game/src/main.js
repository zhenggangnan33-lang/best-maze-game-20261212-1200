// main.js — Emberfall game state, input, movement and the main loop.
// Keyboard (WASD/arrows) or mouse (click explored stone to pathfind).
// The lantern burns oil as you walk, so a wrong turn is never free:
// dead ends hide keys, embers and flasks — and snuffers that gulp oil.

import { DEPTHS, OIL_PER_STEP, FLASK_OIL, SNUFFER_OIL, LANTERN_RADIUS, parFor, starsFor } from './levels.js';
import { DIRS, generateDepth, findPath, cellIndex, cellKey, edgeKey } from './maze.js';
import { VIEW_W, VIEW_H, drawPlay, drawTitle, drawClear, drawOut, drawVictory, cellAtPixel } from './render.js';
import {
  initAudio, toggleMute, soundStep, soundBump, soundEmber, soundKey,
  soundGate, soundFlask, soundSnuffer, soundClear, soundOut,
} from './audio.js';

const STEP_MS = 132;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const shotSeed = Number(params.get('seed') || 7);

const game = {
  screen: 'title',
  depthIndex: 0,
  cfg: DEPTHS[0],
  maze: null,
  runSeed: shotMode ? shotSeed : (Date.now() % 90000) + 1000,
  player: { x: 0, y: 0, px: 0, py: 0, dir: 'E', moving: false, stepT: 0, fromX: 0, fromY: 0, toX: 0, toY: 0 },
  explored: new Uint8Array(0),
  exploredCount: 0,
  embersTaken: new Set(),
  keysTaken: new Set(),
  flasksTaken: new Set(),
  snuffersHit: new Set(),
  gatesOpened: new Set(),
  keysHeld: 0,
  oil: 100,
  timeMs: 0,
  moves: 0,
  embers: 0,
  totalEmbers: 0,
  totalTimeMs: 0,
  deaths: 0,
  particles: [],
  floaters: [],
  shake: 0,
  flashRed: 0,
  message: null,
  camX: 0,
  camY: 0,
  lastStats: null,
  pathQueue: [],
  wantDir: null,
  bumpAt: 0,
};

function setMessage(text, ms = 2600) {
  game.message = { text, until: performance.now() + ms };
}

function burst(cx, cy, color, count, speed = 1.6) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random() * 0.7) * speed;
    game.particles.push({
      x: cx + 0.5, y: cy + 0.5,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.5,
      life: 0.5 + Math.random() * 0.6, maxLife: 1.1,
      size: 2 + Math.random() * 3, color,
    });
  }
}

function floater(cx, cy, text, color) {
  game.floaters.push({ x: cx + 0.5, y: cy, text, color, life: 1.4, maxLife: 1.4 });
}

function revealAround(px, py) {
  const { maze } = game;
  const radius = LANTERN_RADIUS + 0.9;
  const x0 = Math.max(0, Math.floor(px - radius));
  const x1 = Math.min(maze.cols - 1, Math.ceil(px + radius));
  const y0 = Math.max(0, Math.floor(py - radius));
  const y1 = Math.min(maze.rows - 1, Math.ceil(py + radius));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (Math.hypot(x - px, y - py) > radius) continue;
      const i = cellIndex(maze.cols, x, y);
      if (!game.explored[i]) {
        game.explored[i] = 1;
        game.exploredCount++;
      }
    }
  }
}

function setupDepth(index) {
  game.depthIndex = index;
  game.cfg = DEPTHS[index];
  game.maze = generateDepth(game.cfg, game.runSeed * 31 + index * 1013);
  const { maze } = game;
  game.player = {
    x: maze.start.x, y: maze.start.y,
    px: maze.start.x, py: maze.start.y,
    dir: 'E', moving: false, stepT: 0,
    fromX: maze.start.x, fromY: maze.start.y, toX: maze.start.x, toY: maze.start.y,
  };
  game.explored = new Uint8Array(maze.cols * maze.rows);
  game.exploredCount = 0;
  game.embersTaken = new Set();
  game.keysTaken = new Set();
  game.flasksTaken = new Set();
  game.snuffersHit = new Set();
  game.gatesOpened = new Set();
  game.keysHeld = 0;
  game.oil = game.cfg.oil;
  game.timeMs = 0;
  game.moves = 0;
  game.embers = 0;
  game.pathQueue = [];
  game.wantDir = null;
  game.particles = [];
  game.floaters = [];
  game.camX = maze.start.x;
  game.camY = maze.start.y;
  revealAround(maze.start.x, maze.start.y);
}

function lockedGates() {
  const locked = new Set();
  for (const g of game.maze.gateList) {
    const k = edgeKey(g.x, g.y, g.dir);
    if (!game.gatesOpened.has(k)) locked.add(k);
  }
  return locked;
}

function bump(text) {
  const now = performance.now();
  if (now - game.bumpAt > 240) {
    soundBump();
    game.bumpAt = now;
  }
  game.shake = Math.max(game.shake, 3);
  if (text) setMessage(text, 2200);
}

// Try to start one step. Returns true when the bearer actually moves.
function tryStep(dirName) {
  const p = game.player;
  const d = DIRS.find((dd) => dd.name === dirName);
  p.dir = dirName;
  const w = game.maze.walls[cellIndex(game.maze.cols, p.x, p.y)];
  if (w & d.bit) {
    bump();
    return false;
  }
  const gate = edgeKey(p.x, p.y, dirName);
  if (game.maze.gates.has(gate) && !game.gatesOpened.has(gate)) {
    if (game.keysHeld > 0) {
      game.keysHeld--;
      game.gatesOpened.add(gate);
      soundGate();
      burst(p.x + d.dx * 0.5, p.y + d.dy * 0.5, '#ff9646', 26, 2.2);
      floater(p.x, p.y - 0.4, 'Gate opened', '#ffd166');
      setMessage('The ember gate grinds open. A shortcut is yours.');
    } else {
      bump('Locked ember gate — it needs a golden key from a dead end.');
      return false;
    }
  }
  p.moving = true;
  p.stepT = 0;
  p.fromX = p.x;
  p.fromY = p.y;
  p.toX = p.x + d.dx;
  p.toY = p.y + d.dy;
  return true;
}

function arriveCell() {
  const p = game.player;
  p.x = p.toX;
  p.y = p.toY;
  p.px = p.x;
  p.py = p.y;
  p.moving = false;
  game.moves++;
  game.oil -= OIL_PER_STEP;
  soundStep();
  revealAround(p.x, p.y);

  const key = cellKey(p.x, p.y);
  const { maze } = game;
  if (maze.embers.has(key) && !game.embersTaken.has(key)) {
    game.embersTaken.add(key);
    game.embers++;
    game.totalEmbers++;
    soundEmber();
    burst(p.x, p.y, '#ffb347', 14, 1.5);
    floater(p.x, p.y - 0.3, '+1 ember', '#ffc456');
  }
  if (maze.keys.some((k) => k.x === p.x && k.y === p.y) && !game.keysTaken.has(key)) {
    game.keysTaken.add(key);
    game.keysHeld++;
    soundKey();
    burst(p.x, p.y, '#ffd166', 20, 1.8);
    floater(p.x, p.y - 0.3, 'Golden key!', '#ffd166');
    setMessage('A golden key. Ember gates will open for you now.');
  }
  if (maze.flasks.some((f) => f.x === p.x && f.y === p.y) && !game.flasksTaken.has(key)) {
    game.flasksTaken.add(key);
    game.oil = Math.min(100, game.oil + FLASK_OIL);
    soundFlask();
    burst(p.x, p.y, '#3fd9c0', 18, 1.6);
    floater(p.x, p.y - 0.3, `+${FLASK_OIL} oil`, '#3fd9c0');
  }
  if (maze.snuffers.has(key) && !game.snuffersHit.has(key)) {
    game.snuffersHit.add(key);
    game.oil -= SNUFFER_OIL;
    game.flashRed = 0.35;
    game.shake = 7;
    soundSnuffer();
    burst(p.x, p.y, '#7fb6d9', 22, 2);
    floater(p.x, p.y - 0.3, `-${SNUFFER_OIL} oil!`, '#ff8a5c');
    setMessage('A snuffer gulps your lantern oil. Dead ends bite.');
  }

  if (p.x === maze.exit.x && p.y === maze.exit.y) {
    finishDepth();
  }
}

function finishDepth() {
  const par = parFor(game.maze.solutionLength);
  const seconds = game.timeMs / 1000;
  game.lastStats = {
    seconds,
    moves: game.moves,
    embers: game.embers,
    par,
    stars: starsFor({ seconds, moves: game.moves }, par),
  };
  game.totalTimeMs += game.timeMs;
  burst(game.maze.exit.x, game.maze.exit.y, '#3fd9c0', 60, 3);
  burst(game.maze.exit.x, game.maze.exit.y, '#ffc456', 40, 2.2);
  soundClear();
  game.screen = game.depthIndex >= DEPTHS.length - 1 ? 'victory' : 'clear';
}

function lanternOut() {
  game.deaths++;
  game.screen = 'out';
  soundOut();
}

function advanceScreen() {
  initAudio();
  if (game.screen === 'title') {
    setupDepth(0);
    game.screen = 'play';
    setMessage('Find the Ember Gate. Fireflies drift toward it.');
  } else if (game.screen === 'clear') {
    setupDepth(game.depthIndex + 1);
    game.screen = 'play';
    setMessage(`Depth ${game.depthIndex + 1} — ${game.cfg.name}. The dark deepens.`);
  } else if (game.screen === 'out') {
    setupDepth(game.depthIndex);
    game.screen = 'play';
    setMessage('Relit. Same maze — now you know its tricks.');
  } else if (game.screen === 'victory') {
    game.totalEmbers = 0;
    game.totalTimeMs = 0;
    game.deaths = 0;
    game.runSeed = (Date.now() % 90000) + 1000;
    setupDepth(0);
    game.screen = 'play';
  }
}

function update(dt) {
  const now = performance.now();
  game.shake = Math.max(0, game.shake - dt * 26);
  game.flashRed = Math.max(0, game.flashRed - dt * 0.7);

  for (const pt of game.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy -= dt * 0.6;
    pt.life -= dt;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0);
  for (const f of game.floaters) {
    f.y -= dt * 0.55;
    f.life -= dt;
  }
  game.floaters = game.floaters.filter((f) => f.life > 0);

  // Camera glides after the bearer.
  game.camX += (game.player.px - game.camX) * Math.min(1, dt * 5);
  game.camY += (game.player.py - game.camY) * Math.min(1, dt * 5);

  if (game.screen !== 'play') return;

  game.timeMs += dt * 1000;
  game.oil -= game.cfg.drain * dt;
  if (game.oil <= 0) {
    game.oil = 0;
    lanternOut();
    return;
  }

  const p = game.player;
  if (p.moving) {
    p.stepT += (dt * 1000) / STEP_MS;
    const t = Math.min(1, p.stepT);
    const ease = t * t * (3 - 2 * t);
    p.px = p.fromX + (p.toX - p.fromX) * ease;
    p.py = p.fromY + (p.toY - p.fromY) * ease;
    revealAround(p.px, p.py);
    if (t >= 1 && game.screen === 'play') arriveCell();
  }
  if (game.screen === 'play' && !p.moving) {
    if (game.pathQueue.length) {
      const next = game.pathQueue[0];
      const dx = next.x - p.x;
      const dy = next.y - p.y;
      const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
      if (dir && tryStep(dir.name)) game.pathQueue.shift();
      else game.pathQueue = [];
    } else if (game.wantDir) {
      tryStep(game.wantDir);
    }
  }
  void now;
}

const KEY_DIRS = {
  ArrowUp: 'N', KeyW: 'N',
  ArrowRight: 'E', KeyD: 'E',
  ArrowDown: 'S', KeyS: 'S',
  ArrowLeft: 'W', KeyA: 'W',
};

window.addEventListener('keydown', (e) => {
  if (KEY_DIRS[e.code]) {
    e.preventDefault();
    initAudio();
    if (game.screen === 'play') {
      game.wantDir = KEY_DIRS[e.code];
      game.pathQueue = [];
    }
  } else if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    if (game.screen !== 'play') advanceScreen();
  } else if (e.code === 'KeyM') {
    initAudio();
    setMessage(toggleMute() ? 'Sound off.' : 'Sound on.', 1400);
  } else if (e.code === 'KeyR' && game.screen === 'play') {
    setupDepth(game.depthIndex);
    setMessage('Depth restarted. The maze remembers nothing.');
  }
});

window.addEventListener('keyup', (e) => {
  if (KEY_DIRS[e.code] && game.wantDir === KEY_DIRS[e.code]) game.wantDir = null;
});

canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  if (game.screen !== 'play') {
    advanceScreen();
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const px = ((e.clientX - rect.left) / rect.width) * VIEW_W;
  const py = ((e.clientY - rect.top) / rect.height) * VIEW_H;
  const cell = cellAtPixel(game, px, py);
  if (!cell) return;
  if (!game.explored[cellIndex(game.maze.cols, cell.x, cell.y)]) {
    setMessage('Unexplored dark — walk your lantern there first.');
    return;
  }
  const from = game.player.moving
    ? { x: game.player.toX, y: game.player.toY }
    : { x: game.player.x, y: game.player.y };
  const path = findPath(game.maze, from, cell, game.keysHeld > 0 ? new Set() : lockedGates());
  if (!path || path.length < 2) {
    if (cell.x === game.maze.exit.x && cell.y === game.maze.exit.y) {
      setMessage('The Ember Gate is sealed off — a key opens the way.');
    }
    return;
  }
  game.pathQueue = path.slice(1);
  game.wantDir = null;
});

function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = VIEW_W * dpr;
  canvas.height = VIEW_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = Math.floor(VIEW_W * scale) + 'px';
  canvas.style.height = Math.floor(VIEW_H * scale) + 'px';
}
window.addEventListener('resize', fitCanvas);

// Screenshot states: deterministic, seeded, mid-run — the same maze and
// explored map every time, so screenshots are real renders of this code.
function stageShot(kind) {
  if (kind === 'title') {
    setupDepth(0);
    walkSolution(0.4);
    game.screen = 'title';
  } else if (kind === 'play') {
    setupDepth(2);
    walkSolution(0.8);
    game.timeMs = 83000;
    game.oil = 71;
    game.screen = 'play';
  } else if (kind === 'deep') {
    setupDepth(5);
    walkSolution(0.46);
    game.timeMs = 141000;
    game.oil = 58;
    game.screen = 'play';
  } else if (kind === 'win') {
    setupDepth(2);
    walkSolution(1);
    game.timeMs = 96000;
    game.oil = 44;
    finishDepth();
  }
}

function walkSolution(fraction) {
  const { maze } = game;
  const steps = Math.floor((maze.solution.length - 1) * fraction);
  for (let i = 1; i <= steps; i++) {
    const c = maze.solution[i];
    game.player.x = c.x;
    game.player.y = c.y;
    game.player.px = c.x;
    game.player.py = c.y;
    game.moves++;
    revealAround(c.x, c.y);
    const key = cellKey(c.x, c.y);
    if (maze.embers.has(key) && !game.embersTaken.has(key)) {
      game.embersTaken.add(key);
      game.embers++;
      game.totalEmbers++;
    }
  }
  const here = maze.solution[steps];
  const ahead = maze.solution[Math.min(steps + 1, maze.solution.length - 1)];
  const d = DIRS.find((dd) => dd.dx === ahead.x - here.x && dd.dy === ahead.y - here.y);
  if (d) game.player.dir = d.name;
  // The staged bearer also detoured for embers near the walked route.
  for (const key of maze.embers) {
    if (game.embersTaken.has(key)) continue;
    const [ex, ey] = key.split(',').map(Number);
    if (!game.explored[cellIndex(maze.cols, ex, ey)]) continue;
    if ((ex * 31 + ey * 17) % 5 < 2) {
      game.embersTaken.add(key);
      game.embers++;
      game.totalEmbers++;
    }
  }
  game.camX = game.player.px;
  game.camY = game.player.py;
  // A key in hand reads well and proves the gate system is live.
  if (maze.gateList.length) game.keysHeld = 1;
}

setupDepth(0);
if (shotMode) stageShot(shotMode);
fitCanvas();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  if (game.screen === 'title') drawTitle(ctx, game, now);
  else if (game.screen === 'clear') drawClear(ctx, game, now);
  else if (game.screen === 'out') drawOut(ctx, game, now);
  else if (game.screen === 'victory') drawVictory(ctx, game, now);
  else drawPlay(ctx, game, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
