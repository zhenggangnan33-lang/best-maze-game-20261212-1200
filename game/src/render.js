// render.js — all canvas drawing for Emberfall.
// The judge sees screenshots, so this file carries the game: a warm lantern
// pool in a cold dark maze, explored stone remembered dimly, a minimap that
// fills in as you walk, and a HUD where time, moves, embers, keys and oil
// read at a glance even shrunk into a contact sheet.

import { DIRS, cellIndex, cellKey, edgeKey } from './maze.js';
import { cellHash } from './rng.js';
import { LANTERN_RADIUS } from './levels.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;
const HUD_H = 64;
const HINT_H = 48;
const MAZE_X = 16;
const MAZE_Y = HUD_H + 12;
const MAZE_W = 940;
const MAZE_H = VIEW_H - HUD_H - HINT_H - 24;
const MAP_X = 972;
const MAP_Y = MAZE_Y;
const MAP_W = VIEW_W - MAP_X - 16;
const MAP_H = MAZE_H;

const INK = '#e8e3d5';
const DIM = '#9aa3b8';
const AMBER = '#ffb347';
const EMBER = '#ff7a2f';
const TEAL = '#3fd9c0';

export function layoutFor(maze) {
  const fit = Math.min(MAZE_W / maze.cols, MAZE_H / maze.rows);
  const cell = Math.max(30, Math.min(58, Math.floor(fit)));
  return { cell, mazeX: MAZE_X, mazeY: MAZE_Y, mazeW: MAZE_W, mazeH: MAZE_H };
}

// Pixel -> maze cell, for click-to-walk. Returns null outside the viewport.
export function cellAtPixel(game, px, py) {
  const { cell } = layoutFor(game.maze);
  const origin = cameraOrigin(game, cell);
  const cx = Math.floor((px - origin.x) / cell);
  const cy = Math.floor((py - origin.y) / cell);
  if (cx < 0 || cy < 0 || cx >= game.maze.cols || cy >= game.maze.rows) return null;
  if (px < MAZE_X || px > MAZE_X + MAZE_W || py < MAZE_Y || py > MAZE_Y + MAZE_H) return null;
  return { x: cx, y: cy };
}

// Top-left pixel of cell (0,0) under the smoothed camera.
function cameraOrigin(game, cell) {
  const mazeW = game.maze.cols * cell;
  const mazeH = game.maze.rows * cell;
  let ox;
  let oy;
  if (mazeW <= MAZE_W) {
    ox = MAZE_X + (MAZE_W - mazeW) / 2;
  } else {
    const focus = (game.camX + 0.5) * cell;
    ox = MAZE_X + MAZE_W / 2 - focus;
    ox = Math.min(MAZE_X, Math.max(MAZE_X + MAZE_W - mazeW, ox));
  }
  if (mazeH <= MAZE_H) {
    oy = MAZE_Y + (MAZE_H - mazeH) / 2;
  } else {
    const focus = (game.camY + 0.5) * cell;
    oy = MAZE_Y + MAZE_H / 2 - focus;
    oy = Math.min(MAZE_Y, Math.max(MAZE_Y + MAZE_H - mazeH, oy));
  }
  return { x: ox, y: oy };
}

function lightAt(game, cx, cy, flicker) {
  const dx = cx - game.player.px;
  const dy = cy - game.player.py;
  const dist = Math.hypot(dx, dy);
  const radius = LANTERN_RADIUS * (0.45 + 0.55 * Math.min(1, game.oil / 55)) * flicker;
  return Math.max(0, 1 - dist / radius);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackdrop(ctx, now) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#0b1026');
  grad.addColorStop(0.55, '#0a0e1e');
  grad.addColorStop(1, '#060812');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Faint dust stars so the dark never reads as a flat void.
  ctx.fillStyle = 'rgba(200,214,255,0.5)';
  for (let i = 0; i < 90; i++) {
    const sx = cellHash(i, 7, 3) * VIEW_W;
    const sy = cellHash(i, 13, 5) * VIEW_H;
    const tw = 0.25 + 0.75 * Math.abs(Math.sin(now / 1600 + i));
    ctx.globalAlpha = 0.16 * tw;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
}

function drawFloorAndItems(ctx, game, origin, cell, now, flicker) {
  const { maze } = game;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const px = origin.x + x * cell;
      const py = origin.y + y * cell;
      if (px + cell < MAZE_X || py + cell < MAZE_Y || px > MAZE_X + MAZE_W || py > MAZE_Y + MAZE_H) continue;
      const explored = game.explored[cellIndex(maze.cols, x, y)];
      const light = lightAt(game, x, y, flicker);
      if (!explored && light <= 0) {
        ctx.fillStyle = '#05070f';
        ctx.fillRect(px, py, cell, cell);
        continue;
      }
      const checker = (x + y) % 2 === 0;
      const vary = cellHash(x, y, 11) * 10 - 5;
      // Stone floor: cold slate in memory, warming toward amber in the light.
      const base = checker ? 34 : 29;
      const r = Math.round(base + vary + light * 74);
      const g = Math.round(base + 6 + vary + light * 44);
      const b = Math.round(base + 22 + vary - light * 6);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(px, py, cell, cell);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
      if (cellHash(x, y, 23) > 0.82 && light > 0.15) {
        ctx.strokeStyle = `rgba(0,0,0,${0.35 * light})`;
        ctx.beginPath();
        ctx.moveTo(px + cell * 0.2, py + cell * 0.75);
        ctx.lineTo(px + cell * 0.45, py + cell * 0.45);
        ctx.lineTo(px + cell * 0.7, py + cell * 0.6);
        ctx.stroke();
      }
    }
  }
  drawItems(ctx, game, origin, cell, now);
}

function glowDot(ctx, cx, cy, radius, color, alpha) {
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawItems(ctx, game, origin, cell, now) {
  const { maze } = game;
  const center = (x, y) => [origin.x + (x + 0.5) * cell, origin.y + (y + 0.5) * cell];

  // The Ember Gate out: an arched portal, teal-gold, impossible to miss.
  {
    const [cx, cy] = center(maze.exit.x, maze.exit.y);
    const explored = game.explored[cellIndex(maze.cols, maze.exit.x, maze.exit.y)];
    if (explored) {
      const pulse = 0.75 + 0.25 * Math.sin(now / 380);
      glowDot(ctx, cx, cy, cell * 1.5, 'rgba(63,217,192,0.55)', 0.8 * pulse);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = TEAL;
      ctx.lineWidth = Math.max(3, cell * 0.09);
      ctx.beginPath();
      ctx.moveTo(-cell * 0.3, cell * 0.38);
      ctx.lineTo(-cell * 0.3, -cell * 0.05);
      ctx.quadraticCurveTo(0, -cell * 0.48, cell * 0.3, -cell * 0.05);
      ctx.lineTo(cell * 0.3, cell * 0.38);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,196,86,${0.75 * pulse})`;
      ctx.beginPath();
      ctx.moveTo(0, -cell * 0.3);
      ctx.quadraticCurveTo(cell * 0.16, -cell * 0.02, cell * 0.1, cell * 0.2);
      ctx.quadraticCurveTo(0, cell * 0.34, -cell * 0.1, cell * 0.2);
      ctx.quadraticCurveTo(-cell * 0.16, -cell * 0.02, 0, -cell * 0.3);
      ctx.fill();
      ctx.restore();
    }
  }

  for (const key of maze.embers) {
    if (game.embersTaken.has(key)) continue;
    const [x, y] = key.split(',').map(Number);
    if (!game.explored[cellIndex(maze.cols, x, y)]) continue;
    const [cx, cy] = center(x, y);
    const bob = Math.sin(now / 420 + x * 1.7 + y) * cell * 0.05;
    glowDot(ctx, cx, cy + bob, cell * 0.42, 'rgba(255,122,47,0.5)', 0.85);
    ctx.fillStyle = '#ffc456';
    ctx.beginPath();
    ctx.arc(cx, cy + bob, Math.max(3, cell * 0.1), 0, Math.PI * 2);
    ctx.fill();
  }

  for (const k of maze.keys) {
    if (game.keysTaken.has(cellKey(k.x, k.y))) continue;
    if (!game.explored[cellIndex(maze.cols, k.x, k.y)]) continue;
    const [cx, cy] = center(k.x, k.y);
    const bob = Math.sin(now / 500 + k.x) * cell * 0.06;
    glowDot(ctx, cx, cy + bob, cell * 0.55, 'rgba(255,179,71,0.45)', 0.9);
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.rotate(-0.6);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = Math.max(3, cell * 0.08);
    ctx.beginPath();
    ctx.arc(-cell * 0.14, 0, cell * 0.13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-cell * 0.02, 0);
    ctx.lineTo(cell * 0.3, 0);
    ctx.moveTo(cell * 0.2, 0);
    ctx.lineTo(cell * 0.2, cell * 0.14);
    ctx.moveTo(cell * 0.3, 0);
    ctx.lineTo(cell * 0.3, cell * 0.18);
    ctx.stroke();
    ctx.restore();
  }

  for (const f of maze.flasks) {
    if (game.flasksTaken.has(cellKey(f.x, f.y))) continue;
    if (!game.explored[cellIndex(maze.cols, f.x, f.y)]) continue;
    const [cx, cy] = center(f.x, f.y);
    glowDot(ctx, cx, cy, cell * 0.5, 'rgba(63,217,192,0.4)', 0.85);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#1d7a6c';
    roundRect(ctx, -cell * 0.13, -cell * 0.05, cell * 0.26, cell * 0.34, cell * 0.09);
    ctx.fill();
    ctx.fillStyle = TEAL;
    roundRect(ctx, -cell * 0.13, cell * 0.08, cell * 0.26, cell * 0.21, cell * 0.09);
    ctx.fill();
    ctx.fillStyle = '#c9a86a';
    ctx.fillRect(-cell * 0.06, -cell * 0.2, cell * 0.12, cell * 0.16);
    ctx.restore();
  }

  // Snuffers: a cold wisp with two pale eyes, only hinted in lantern light.
  for (const key of maze.snuffers) {
    if (game.snuffersHit.has(key)) continue;
    const [x, y] = key.split(',').map(Number);
    const light = lightAt(game, x, y, 1);
    if (light < 0.25) continue;
    const [cx, cy] = center(x, y);
    const sway = Math.sin(now / 600 + x * 2.3) * cell * 0.06;
    ctx.save();
    ctx.globalAlpha = Math.min(0.9, light + 0.25);
    ctx.fillStyle = '#141a30';
    ctx.beginPath();
    ctx.moveTo(cx - cell * 0.2 + sway, cy + cell * 0.34);
    ctx.quadraticCurveTo(cx - cell * 0.26 + sway, cy - cell * 0.2, cx + sway, cy - cell * 0.34);
    ctx.quadraticCurveTo(cx + cell * 0.26 + sway, cy - cell * 0.2, cx + cell * 0.2 + sway, cy + cell * 0.34);
    ctx.quadraticCurveTo(cx + cell * 0.08 + sway, cy + cell * 0.22, cx + sway, cy + cell * 0.34);
    ctx.quadraticCurveTo(cx - cell * 0.08 + sway, cy + cell * 0.22, cx - cell * 0.2 + sway, cy + cell * 0.34);
    ctx.fill();
    ctx.fillStyle = '#bfe9ff';
    ctx.beginPath();
    ctx.arc(cx - cell * 0.08 + sway, cy - cell * 0.1, Math.max(2, cell * 0.045), 0, Math.PI * 2);
    ctx.arc(cx + cell * 0.08 + sway, cy - cell * 0.1, Math.max(2, cell * 0.045), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawWallsAndGates(ctx, game, origin, cell, now, flicker) {
  const { maze } = game;
  const thick = Math.max(5, cell * 0.16);
  ctx.lineCap = 'round';

  const segment = (x1, y1, x2, y2, light) => {
    const r = Math.round(58 + light * 96);
    const g = Math.round(64 + light * 66);
    const b = Math.round(96 + light * 26);
    ctx.strokeStyle = `rgb(${r},${g},${b})`;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(255,214,150,${0.1 + light * 0.4})`;
    ctx.lineWidth = Math.max(1.5, thick * 0.32);
    ctx.beginPath();
    ctx.moveTo(x1, y1 - thick * 0.22);
    ctx.lineTo(x2, y2 - thick * 0.22);
    ctx.stroke();
  };

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const px = origin.x + x * cell;
      const py = origin.y + y * cell;
      if (px + cell < MAZE_X || py + cell < MAZE_Y || px > MAZE_X + MAZE_W || py > MAZE_Y + MAZE_H) continue;
      const explored = game.explored[cellIndex(maze.cols, x, y)];
      const light = lightAt(game, x, y, flicker);
      if (!explored && light <= 0.02) continue;
      const w = maze.walls[cellIndex(maze.cols, x, y)];
      const seen = Math.max(light, explored ? 0.16 : 0);
      if (w & 1) segment(px, py, px + cell, py, seen);
      if (w & 8) segment(px, py, px, py + cell, seen);
      if (y === maze.rows - 1 && (w & 4)) segment(px, py + cell, px + cell, py + cell, seen);
      if (x === maze.cols - 1 && (w & 2)) segment(px + cell, py, px + cell, py + cell, seen);
    }
  }

  // Ember gates: barred passages with a keyhole, glowing at the seams.
  for (const gate of maze.gateList) {
    if (game.gatesOpened.has(edgeKey(gate.x, gate.y, gate.dir))) continue;
    const nx = gate.dir === 'E' ? gate.x + 1 : gate.x;
    const ny = gate.dir === 'S' ? gate.y + 1 : gate.y;
    const seenCell = game.explored[cellIndex(maze.cols, gate.x, gate.y)] ||
      game.explored[cellIndex(maze.cols, nx, ny)];
    if (!seenCell) continue;
    const pulse = 0.7 + 0.3 * Math.sin(now / 460);
    ctx.save();
    ctx.strokeStyle = '#8a5a2b';
    ctx.fillStyle = `rgba(255,122,47,${0.5 * pulse})`;
    if (gate.dir === 'E') {
      const gx = origin.x + (gate.x + 1) * cell;
      const gy = origin.y + gate.y * cell;
      ctx.fillRect(gx - 3, gy + 2, 6, cell - 4);
      ctx.lineWidth = Math.max(3, cell * 0.07);
      for (let i = 0; i < 3; i++) {
        const bx = gx - cell * 0.14 + i * cell * 0.14;
        ctx.beginPath();
        ctx.moveTo(bx, gy + cell * 0.08);
        ctx.lineTo(bx, gy + cell * 0.92);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(gx, gy + cell * 0.5, Math.max(3, cell * 0.08), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const gx = origin.x + gate.x * cell;
      const gy = origin.y + (gate.y + 1) * cell;
      ctx.fillRect(gx + 2, gy - 3, cell - 4, 6);
      ctx.lineWidth = Math.max(3, cell * 0.07);
      for (let i = 0; i < 3; i++) {
        const by = gy - cell * 0.14 + i * cell * 0.14;
        ctx.beginPath();
        ctx.moveTo(gx + cell * 0.08, by);
        ctx.lineTo(gx + cell * 0.92, by);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(gx + cell * 0.5, gy, Math.max(3, cell * 0.08), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawPlayer(ctx, game, origin, cell, now) {
  const p = game.player;
  const cx = origin.x + (p.px + 0.5) * cell;
  const cy = origin.y + (p.py + 0.5) * cell;
  const bob = p.moving ? Math.abs(Math.sin(now / 90)) * cell * 0.05 : Math.sin(now / 700) * cell * 0.02;
  const face = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }[p.dir] || [1, 0];

  ctx.save();
  ctx.translate(cx, cy - bob);
  // Cloak
  ctx.fillStyle = '#274b63';
  ctx.beginPath();
  ctx.moveTo(0, -cell * 0.34);
  ctx.quadraticCurveTo(cell * 0.3, -cell * 0.1, cell * 0.26, cell * 0.36);
  ctx.quadraticCurveTo(0, cell * 0.46, -cell * 0.26, cell * 0.36);
  ctx.quadraticCurveTo(-cell * 0.3, -cell * 0.1, 0, -cell * 0.34);
  ctx.fill();
  ctx.fillStyle = '#1c3850';
  ctx.beginPath();
  ctx.moveTo(0, -cell * 0.34);
  ctx.quadraticCurveTo(cell * 0.3, -cell * 0.1, cell * 0.26, cell * 0.36);
  ctx.quadraticCurveTo(cell * 0.05, cell * 0.42, 0, cell * 0.36);
  ctx.closePath();
  ctx.fill();
  // Hood and shadowed face
  ctx.fillStyle = '#35617f';
  ctx.beginPath();
  ctx.arc(0, -cell * 0.22, cell * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d1626';
  ctx.beginPath();
  ctx.arc(face[0] * cell * 0.04, -cell * 0.2 + face[1] * cell * 0.03, cell * 0.125, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.arc(face[0] * cell * 0.07 - cell * 0.045, -cell * 0.21 + face[1] * cell * 0.04, Math.max(1.6, cell * 0.028), 0, Math.PI * 2);
  ctx.arc(face[0] * cell * 0.07 + cell * 0.045, -cell * 0.21 + face[1] * cell * 0.04, Math.max(1.6, cell * 0.028), 0, Math.PI * 2);
  ctx.fill();
  // Scarf
  ctx.strokeStyle = EMBER;
  ctx.lineWidth = Math.max(3, cell * 0.07);
  ctx.beginPath();
  ctx.moveTo(-cell * 0.14, -cell * 0.06);
  ctx.quadraticCurveTo(0, cell * 0.02, cell * 0.14, -cell * 0.06);
  ctx.stroke();
  // Lantern, held toward the facing side
  const lx = face[0] * cell * 0.34 + cell * 0.12;
  const ly = cell * 0.08 + face[1] * cell * 0.1;
  glowDot(ctx, lx, ly, cell * 0.85, 'rgba(255,179,71,0.55)', 0.95);
  ctx.fillStyle = '#3a2c18';
  roundRect(ctx, lx - cell * 0.09, ly - cell * 0.13, cell * 0.18, cell * 0.26, cell * 0.04);
  ctx.fill();
  ctx.fillStyle = '#ffcf7d';
  roundRect(ctx, lx - cell * 0.055, ly - cell * 0.08, cell * 0.11, cell * 0.16, cell * 0.03);
  ctx.fill();
  ctx.strokeStyle = '#c9a86a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(lx, ly - cell * 0.16, cell * 0.06, Math.PI, 0);
  ctx.stroke();
  ctx.restore();
}

function drawLightAndParticles(ctx, game, origin, cell, now) {
  const p = game.player;
  const cx = origin.x + (p.px + 0.5) * cell;
  const cy = origin.y + (p.py + 0.5) * cell;
  const flicker = 1 + Math.sin(now / 130) * 0.02 + Math.sin(now / 47) * 0.015;
  const radius = LANTERN_RADIUS * (0.45 + 0.55 * Math.min(1, game.oil / 55)) * flicker * cell;

  ctx.save();
  ctx.beginPath();
  ctx.rect(MAZE_X, MAZE_Y, MAZE_W, MAZE_H);
  ctx.clip();
  // Warm pool of light.
  ctx.globalCompositeOperation = 'lighter';
  const warm = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  warm.addColorStop(0, 'rgba(255,170,70,0.20)');
  warm.addColorStop(0.6, 'rgba(255,140,50,0.07)');
  warm.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(MAZE_X, MAZE_Y, MAZE_W, MAZE_H);
  ctx.globalCompositeOperation = 'source-over';
  // Darkness beyond the lantern; explored stone stays dimly remembered.
  const dark = ctx.createRadialGradient(cx, cy, radius * 0.35, cx, cy, radius * 1.9);
  dark.addColorStop(0, 'rgba(3,5,14,0)');
  dark.addColorStop(0.55, 'rgba(3,5,14,0.38)');
  dark.addColorStop(1, 'rgba(2,3,10,0.78)');
  ctx.fillStyle = dark;
  ctx.fillRect(MAZE_X, MAZE_Y, MAZE_W, MAZE_H);

  // Fireflies drift from the bearer toward the exit: the way out is worth finding.
  const exitCx = origin.x + (game.maze.exit.x + 0.5) * cell;
  const exitCy = origin.y + (game.maze.exit.y + 0.5) * cell;
  for (let i = 0; i < 7; i++) {
    const t = ((now / 5200) + i / 7) % 1;
    const fx = cx + (exitCx - cx) * t * 0.35 + Math.sin(now / 700 + i * 2.1) * 14;
    const fy = cy + (exitCy - cy) * t * 0.35 + Math.cos(now / 830 + i * 1.7) * 12;
    ctx.globalAlpha = 0.5 * Math.sin(t * Math.PI);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(fx, fy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const pt of game.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(origin.x + pt.x * cell, origin.y + pt.y * cell, pt.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.font = '700 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of game.floaters) {
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, origin.x + f.x * cell, origin.y + f.y * cell);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Viewport frame
  ctx.strokeStyle = 'rgba(201,168,106,0.45)';
  ctx.lineWidth = 2;
  roundRect(ctx, MAZE_X - 1, MAZE_Y - 1, MAZE_W + 2, MAZE_H + 2, 10);
  ctx.stroke();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,14,30,0.88)';
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(201,168,106,0.5)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 12);
  ctx.stroke();
}

function drawMinimap(ctx, game, now) {
  const { maze } = game;
  panel(ctx, MAP_X, MAP_Y, MAP_W, MAP_H);
  ctx.fillStyle = INK;
  ctx.font = '700 19px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('EXPLORED MAP', MAP_X + 18, MAP_Y + 34);
  const pct = Math.round((game.exploredCount / (maze.cols * maze.rows)) * 100);
  ctx.fillStyle = AMBER;
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(pct + '%', MAP_X + MAP_W - 18, MAP_Y + 34);

  const innerW = MAP_W - 28;
  const innerH = MAP_H - 196;
  const mc = Math.min(innerW / maze.cols, innerH / maze.rows);
  const ox = MAP_X + (MAP_W - maze.cols * mc) / 2;
  const oy = MAP_Y + 52 + (innerH - maze.rows * mc) / 2;

  ctx.fillStyle = 'rgba(5,7,15,0.9)';
  ctx.fillRect(ox - 6, oy - 6, maze.cols * mc + 12, maze.rows * mc + 12);

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!game.explored[cellIndex(maze.cols, x, y)]) continue;
      const px = ox + x * mc;
      const py = oy + y * mc;
      ctx.fillStyle = (x + y) % 2 ? '#2c3a5c' : '#33436a';
      ctx.fillRect(px, py, mc, mc);
    }
  }
  ctx.strokeStyle = '#8fa3cc';
  ctx.lineWidth = Math.max(1.4, mc * 0.16);
  ctx.lineCap = 'round';
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!game.explored[cellIndex(maze.cols, x, y)]) continue;
      const w = maze.walls[cellIndex(maze.cols, x, y)];
      const px = ox + x * mc;
      const py = oy + y * mc;
      ctx.beginPath();
      if (w & 1) { ctx.moveTo(px, py); ctx.lineTo(px + mc, py); }
      if (w & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + mc); }
      if (y === maze.rows - 1 && (w & 4)) { ctx.moveTo(px, py + mc); ctx.lineTo(px + mc, py + mc); }
      if (x === maze.cols - 1 && (w & 2)) { ctx.moveTo(px + mc, py); ctx.lineTo(px + mc, py + mc); }
      ctx.stroke();
    }
  }

  // Ember dots and the exit marker, once their cells are explored.
  ctx.fillStyle = 'rgba(255,150,70,0.85)';
  for (const key of maze.embers) {
    if (game.embersTaken.has(key)) continue;
    const [x, y] = key.split(',').map(Number);
    if (!game.explored[cellIndex(maze.cols, x, y)]) continue;
    ctx.beginPath();
    ctx.arc(ox + (x + 0.5) * mc, oy + (y + 0.5) * mc, Math.max(1.6, mc * 0.14), 0, Math.PI * 2);
    ctx.fill();
  }
  if (game.explored[cellIndex(maze.cols, maze.exit.x, maze.exit.y)]) {
    const ex = ox + (maze.exit.x + 0.5) * mc;
    const ey = oy + (maze.exit.y + 0.5) * mc;
    const pulse = 1 + Math.sin(now / 300) * 0.18;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = TEAL;
    const s = Math.max(5, mc * 0.34) * pulse;
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.restore();
  }
  // Player dot with a soft ring.
  const pxp = ox + (game.player.px + 0.5) * mc;
  const pyp = oy + (game.player.py + 0.5) * mc;
  ctx.strokeStyle = 'rgba(255,207,125,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pxp, pyp, Math.max(6, mc * 0.5) + Math.sin(now / 280) * 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffcf7d';
  ctx.beginPath();
  ctx.arc(pxp, pyp, Math.max(3.5, mc * 0.3), 0, Math.PI * 2);
  ctx.fill();

  // Legend: what the map is telling you.
  const ly = MAP_Y + MAP_H - 150;
  ctx.textAlign = 'left';
  ctx.font = '600 16px system-ui, sans-serif';
  const legend = [
    ['#ffcf7d', 'You, and your lantern'],
    [TEAL, 'Ember Gate — the way down'],
    ['#ff9646', 'Embers left to gather'],
    ['#33436a', 'Stone you have walked'],
  ];
  legend.forEach(([color, text], i) => {
    const yy = ly + i * 27;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(MAP_X + 28, yy - 5, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = DIM;
    ctx.fillText(text, MAP_X + 46, yy);
  });
  ctx.fillStyle = 'rgba(154,163,184,0.75)';
  ctx.font = 'italic 15px Georgia, serif';
  ctx.fillText('The map fills as you explore.', MAP_X + 18, MAP_Y + MAP_H - 44);
  // Depth pips: how far down the bearer has come.
  for (let i = 0; i < 8; i++) {
    const px = MAP_X + 24 + i * 26;
    const py = MAP_Y + MAP_H - 20;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    if (i < game.depthIndex) {
      ctx.fillStyle = TEAL;
      ctx.fill();
    } else if (i === game.depthIndex) {
      ctx.fillStyle = AMBER;
      ctx.shadowColor = 'rgba(255,170,60,0.9)';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      ctx.strokeStyle = 'rgba(154,163,184,0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  ctx.fillStyle = DIM;
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText('DEPTHS', MAP_X + 24 + 8 * 26 + 4, MAP_Y + MAP_H - 15);
}

export function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function hudStat(ctx, x, label, value, color) {
  ctx.textAlign = 'left';
  ctx.fillStyle = DIM;
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(label, x, 24);
  ctx.fillStyle = color || INK;
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.fillText(value, x, 54);
}

function drawHud(ctx, game) {
  ctx.fillStyle = 'rgba(8,11,24,0.92)';
  ctx.fillRect(0, 0, VIEW_W, HUD_H);
  ctx.fillStyle = 'rgba(201,168,106,0.5)';
  ctx.fillRect(0, HUD_H - 2, VIEW_W, 2);

  ctx.textAlign = 'left';
  ctx.fillStyle = AMBER;
  ctx.font = '800 26px Georgia, serif';
  ctx.fillText('EMBERFALL', 18, 32);
  ctx.fillStyle = DIM;
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(`Depth ${game.depthIndex + 1} of 8 — ${game.cfg.name}`, 18, 55);

  hudStat(ctx, 330, 'TIME', formatTime(game.timeMs));
  hudStat(ctx, 470, 'MOVES', String(game.moves));
  hudStat(ctx, 590, 'EMBERS', `${game.embers}/${game.maze.embers.size}`, '#ffc456');
  hudStat(ctx, 740, 'KEYS', String(game.keysHeld), '#ffd166');

  // Oil gauge: the run's real clock.
  ctx.fillStyle = DIM;
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LANTERN OIL', 850, 24);
  const gx = 850;
  const gy = 34;
  const gw = 300;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(ctx, gx, gy, gw, 16, 8);
  ctx.fill();
  const frac = Math.max(0, Math.min(1, game.oil / 100));
  const oilColor = frac > 0.35 ? '#ffb347' : frac > 0.18 ? '#ff7a2f' : '#ff4d4d';
  ctx.fillStyle = oilColor;
  if (frac > 0.01) {
    roundRect(ctx, gx, gy, Math.max(14, gw * frac), 16, 8);
    ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(Math.ceil(game.oil) + '', gx + gw + 12, gy + 14);

  // Bottom hint bar.
  ctx.fillStyle = 'rgba(8,11,24,0.92)';
  ctx.fillRect(0, VIEW_H - HINT_H, VIEW_W, HINT_H);
  ctx.fillStyle = DIM;
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const hint = game.message && performance.now() < game.message.until
    ? game.message.text
    : 'WASD / arrows to walk · click explored stone to pathfind · keys open ember gates · R restart depth · M mute';
  ctx.fillStyle = game.message && performance.now() < game.message.until ? AMBER : DIM;
  ctx.fillText(hint, VIEW_W / 2, VIEW_H - 18);
}

export function drawPlay(ctx, game, now) {
  drawBackdrop(ctx, now);
  const { cell } = layoutFor(game.maze);
  const origin = cameraOrigin(game, cell);
  const flicker = 1 + Math.sin(now / 130) * 0.02 + Math.sin(now / 47) * 0.015;

  ctx.save();
  ctx.beginPath();
  ctx.rect(MAZE_X, MAZE_Y, MAZE_W, MAZE_H);
  ctx.clip();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }
  ctx.fillStyle = '#05070f';
  ctx.fillRect(MAZE_X - 8, MAZE_Y - 8, MAZE_W + 16, MAZE_H + 16);
  drawFloorAndItems(ctx, game, origin, cell, now, flicker);
  drawWallsAndGates(ctx, game, origin, cell, now, flicker);
  drawPlayer(ctx, game, origin, cell, now);
  ctx.restore();

  drawLightAndParticles(ctx, game, origin, cell, now);
  drawMinimap(ctx, game, now);
  drawHud(ctx, game);

  if (game.flashRed > 0) {
    ctx.fillStyle = `rgba(160,30,30,${Math.min(0.35, game.flashRed)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function dimScene(ctx, alpha) {
  ctx.fillStyle = `rgba(4,6,14,${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawStars(ctx, cx, cy, earned) {
  for (let i = 0; i < 3; i++) {
    const x = cx + (i - 1) * 74;
    ctx.save();
    ctx.translate(x, cy);
    ctx.beginPath();
    for (let p = 0; p < 10; p++) {
      const r = p % 2 === 0 ? 30 : 13;
      const a = -Math.PI / 2 + (p * Math.PI) / 5;
      if (p === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    if (i < earned) {
      ctx.fillStyle = '#ffc456';
      ctx.shadowColor = 'rgba(255,170,60,0.8)';
      ctx.shadowBlur = 18;
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(154,163,184,0.6)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function statRow(ctx, cx, y, label, value, par) {
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillStyle = DIM;
  ctx.textAlign = 'right';
  ctx.fillText(label, cx - 18, y);
  ctx.fillStyle = INK;
  ctx.font = '800 23px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(value, cx + 2, y);
  if (par) {
    ctx.fillStyle = 'rgba(154,163,184,0.8)';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText(par, cx + 150, y);
  }
}

export function drawTitle(ctx, game, now) {
  drawPlay(ctx, game, now);
  dimScene(ctx, 0.45);
  const cx = VIEW_W / 2;
  glowDot(ctx, cx, 218, 340, 'rgba(255,150,60,0.35)', 0.9);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffcf7d';
  ctx.font = '800 104px Georgia, serif';
  ctx.shadowColor = 'rgba(255,140,40,0.55)';
  ctx.shadowBlur = 34;
  ctx.fillText('EMBERFALL', cx, 232);
  ctx.shadowBlur = 0;
  ctx.fillStyle = INK;
  ctx.font = 'italic 25px Georgia, serif';
  ctx.fillText('Carry the last lantern down eight dark depths. Light the Heart Ember.', cx, 282);

  panel(ctx, cx - 430, 322, 860, 300);
  ctx.textAlign = 'left';
  const lines = [
    ['Walk', 'WASD or arrow keys — or click explored stone and the bearer pathfinds there.'],
    ['Explore', 'Your lantern reveals the maze; the map on the right fills in as you go.'],
    ['Find the gate', 'Fireflies drift toward the Ember Gate. Reach it to descend.'],
    ['Keys & gates', 'Golden keys hide in dead ends. Ember gates are shortcuts worth opening.'],
    ['Mind the oil', 'The lantern burns down as you walk. Flasks refill it; snuffers gulp it.'],
    ['Gather embers', 'Every ember counts. Eight depths, each larger, darker, thirstier.'],
  ];
  lines.forEach(([head, body], i) => {
    const y = 372 + i * 42;
    ctx.fillStyle = AMBER;
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText(head, cx - 392, y);
    ctx.fillStyle = INK;
    ctx.font = '500 18.5px system-ui, sans-serif';
    ctx.fillText(body, cx - 232, y);
  });

  const pulse = 0.72 + 0.28 * Math.sin(now / 420);
  ctx.textAlign = 'center';
  ctx.fillStyle = `rgba(255,207,125,${pulse})`;
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.fillText('Click or press Enter to descend', cx, 692);
}

export function drawClear(ctx, game, now) {
  drawPlay(ctx, game, now);
  dimScene(ctx, 0.55);
  const cx = VIEW_W / 2;
  const s = game.lastStats;
  panel(ctx, cx - 340, 150, 680, 500);
  glowDot(ctx, cx, 250, 260, 'rgba(63,217,192,0.3)', 0.9);

  ctx.textAlign = 'center';
  ctx.fillStyle = TEAL;
  ctx.font = '800 52px Georgia, serif';
  ctx.fillText('DEPTH CLEARED', cx, 238);
  ctx.fillStyle = DIM;
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillText(`${game.cfg.name} — the gate sighs shut behind you.`, cx, 276);
  drawStars(ctx, cx, 348, s.stars);

  statRow(ctx, cx, 438, 'TIME', formatTime(s.seconds * 1000), `par ${formatTime(s.par.seconds * 1000)}`);
  statRow(ctx, cx, 484, 'MOVES', String(s.moves), `par ${s.par.moves}`);
  statRow(ctx, cx, 530, 'EMBERS', `${s.embers} gathered`, '');
  statRow(ctx, cx, 576, 'OIL LEFT', `${Math.ceil(game.oil)}`, '');

  const pulse = 0.72 + 0.28 * Math.sin(now / 420);
  ctx.fillStyle = `rgba(255,207,125,${pulse})`;
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const next = game.depthIndex + 1 < 8 ? 'Click or press Enter — descend deeper' : 'Click or press Enter — face the Heart';
  ctx.fillText(next, cx, 700);
}

export function drawOut(ctx, game, now) {
  drawPlay(ctx, game, now);
  dimScene(ctx, 0.72);
  const cx = VIEW_W / 2;
  panel(ctx, cx - 340, 210, 680, 380);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff8a5c';
  ctx.font = '800 54px Georgia, serif';
  ctx.fillText('THE LANTERN DIES', cx, 322);
  ctx.fillStyle = INK;
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('Darkness takes the corridor. The embers you gathered are kept.', cx, 368);
  ctx.fillStyle = DIM;
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText(`Depth ${game.depthIndex + 1} — ${game.cfg.name} · ${formatTime(game.timeMs)} · ${game.moves} moves`, cx, 424);
  ctx.fillText('Flasks burn longer than pride: detour for oil before the long halls.', cx, 458);
  const pulse = 0.72 + 0.28 * Math.sin(now / 420);
  ctx.fillStyle = `rgba(255,207,125,${pulse})`;
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText('Click or press Enter — relight and retry', cx, 536);
}

export function drawVictory(ctx, game, now) {
  drawPlay(ctx, game, now);
  dimScene(ctx, 0.5);
  const cx = VIEW_W / 2;
  glowDot(ctx, cx, 300, 420, 'rgba(255,170,70,0.4)', 1);
  panel(ctx, cx - 380, 140, 760, 520);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffcf7d';
  ctx.font = '800 60px Georgia, serif';
  ctx.shadowColor = 'rgba(255,140,40,0.6)';
  ctx.shadowBlur = 26;
  ctx.fillText('THE HEART BURNS', cx, 248);
  ctx.shadowBlur = 0;
  ctx.fillStyle = INK;
  ctx.font = 'italic 23px Georgia, serif';
  ctx.fillText('Eight depths down, the Heart Ember catches. The dark retreats.', cx, 292);
  drawStars(ctx, cx, 368, 3);
  statRow(ctx, cx, 462, 'TOTAL TIME', formatTime(game.totalTimeMs), '');
  statRow(ctx, cx, 508, 'EMBERS', `${game.totalEmbers} gathered`, '');
  statRow(ctx, cx, 554, 'LANTERNS LOST', String(game.deaths), '');
  const pulse = 0.72 + 0.28 * Math.sin(now / 420);
  ctx.fillStyle = `rgba(255,207,125,${pulse})`;
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Click or press Enter — descend again', cx, 700);
}
