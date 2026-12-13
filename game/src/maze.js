// maze.js — procedural maze generation for Emberfall.
// Recursive-backtracker carving, then braiding (knocking extra walls out of
// dead ends) so there is rarely one true path: route choice matters.
// Ember gates are locked passages placed where blocking them measurably
// lengthens the walk to the exit, so a key genuinely changes your route;
// the exit is always reachable without any key, never soft-locked.

import { makeRng, shuffle } from './rng.js';

export const DIRS = [
  { name: 'N', dx: 0, dy: -1, bit: 1, opp: 4 },
  { name: 'E', dx: 1, dy: 0, bit: 2, opp: 8 },
  { name: 'S', dx: 0, dy: 1, bit: 4, opp: 1 },
  { name: 'W', dx: -1, dy: 0, bit: 8, opp: 2 },
];

export function cellIndex(cols, x, y) {
  return y * cols + x;
}

export function cellKey(x, y) {
  return x + ',' + y;
}

// Canonical key for the passage between (x,y) and its neighbour in `dir`.
export function edgeKey(x, y, dirName) {
  if (dirName === 'E') return x + ',' + y + ',E';
  if (dirName === 'W') return (x - 1) + ',' + y + ',E';
  if (dirName === 'S') return x + ',' + y + ',S';
  return x + ',' + (y - 1) + ',S';
}

function carveMaze(cols, rows, rng) {
  const walls = new Array(cols * rows).fill(15);
  const seen = new Array(cols * rows).fill(false);
  const stack = [[0, rows - 1]];
  seen[cellIndex(cols, 0, rows - 1)] = true;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = x + d.dx;
      const ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen[cellIndex(cols, nx, ny)];
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const d = options[Math.floor(rng() * options.length)];
    const nx = x + d.dx;
    const ny = y + d.dy;
    walls[cellIndex(cols, x, y)] &= ~d.bit;
    walls[cellIndex(cols, nx, ny)] &= ~d.opp;
    seen[cellIndex(cols, nx, ny)] = true;
    stack.push([nx, ny]);
  }
  return walls;
}

function braidMaze(walls, cols, rows, rng, braidChance) {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const w = walls[cellIndex(cols, x, y)];
      const open = DIRS.filter((d) => !(w & d.bit)).length;
      if (open !== 1 || rng() > braidChance) continue;
      const closed = DIRS.filter((d) => {
        const nx = x + d.dx;
        const ny = y + d.dy;
        return (w & d.bit) && nx >= 0 && ny >= 0 && nx < cols && ny < rows;
      });
      if (!closed.length) continue;
      const d = closed[Math.floor(rng() * closed.length)];
      walls[cellIndex(cols, x, y)] &= ~d.bit;
      walls[cellIndex(cols, x + d.dx, y + d.dy)] &= ~d.opp;
    }
  }
}

// Breadth-first distances (and parents) from a cell. `blocked` is a Set of
// edgeKeys treated as impassable (locked ember gates).
export function bfs(maze, from, blocked) {
  const { cols, rows, walls } = maze;
  const dist = new Array(cols * rows).fill(-1);
  const parent = new Array(cols * rows).fill(-1);
  const queue = [from];
  dist[cellIndex(cols, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    const w = walls[cellIndex(cols, x, y)];
    for (const d of DIRS) {
      if (w & d.bit) continue;
      if (blocked && blocked.has(edgeKey(x, y, d.name))) continue;
      const nx = x + d.dx;
      const ny = y + d.dy;
      const ni = cellIndex(cols, nx, ny);
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[cellIndex(cols, x, y)] + 1;
      parent[ni] = cellIndex(cols, x, y);
      queue.push({ x: nx, y: ny });
    }
  }
  return { dist, parent };
}

export function pathFromParents(maze, parent, to) {
  const path = [];
  let cur = cellIndex(maze.cols, to.x, to.y);
  while (cur !== -1) {
    path.push({ x: cur % maze.cols, y: Math.floor(cur / maze.cols) });
    cur = parent[cur];
  }
  return path.reverse();
}

// Click-to-walk pathfinding over passages the player may use right now.
export function findPath(maze, from, to, lockedGates) {
  const { dist, parent } = bfs(maze, from, lockedGates);
  if (dist[cellIndex(maze.cols, to.x, to.y)] === -1) return null;
  return pathFromParents(maze, parent, to);
}

function deadEnds(maze) {
  const out = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const w = maze.walls[cellIndex(maze.cols, x, y)];
      if (DIRS.filter((d) => !(w & d.bit)).length === 1) out.push({ x, y });
    }
  }
  return out;
}

// Choose gate passages whose blocking lengthens the solution the most.
function chooseGates(maze, cfg, rng, solutionLength) {
  if (!cfg.gates) return [];
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const w = maze.walls[cellIndex(maze.cols, x, y)];
      for (const dirName of ['E', 'S']) {
        const d = DIRS.find((dd) => dd.name === dirName);
        if (w & d.bit) continue;
        const nx = x + d.dx;
        const ny = y + d.dy;
        if (nx >= maze.cols || ny >= maze.rows) continue;
        if ((x === maze.start.x && y === maze.start.y) || (nx === maze.exit.x && ny === maze.exit.y)) continue;
        const blocked = new Set([edgeKey(x, y, dirName)]);
        const { dist } = bfs(maze, maze.start, blocked);
        const detour = dist[cellIndex(maze.cols, maze.exit.x, maze.exit.y)];
        if (detour > solutionLength + 3) {
          candidates.push({ x, y, dir: dirName, gain: detour - solutionLength, jitter: rng() });
        }
      }
    }
  }
  candidates.sort((a, b) => b.gain + b.jitter * 4 - (a.gain + a.jitter * 4));
  const chosen = [];
  for (const c of candidates) {
    if (chosen.length >= cfg.gates) break;
    if (chosen.some((g) => Math.abs(g.x - c.x) + Math.abs(g.y - c.y) < 5)) continue;
    const trial = new Set(chosen.map((g) => edgeKey(g.x, g.y, g.dir)));
    trial.add(edgeKey(c.x, c.y, c.dir));
    const { dist } = bfs(maze, maze.start, trial);
    if (dist[cellIndex(maze.cols, maze.exit.x, maze.exit.y)] === -1) continue;
    chosen.push(c);
  }
  return chosen;
}

function spreadPick(rng, pool, count, minGap) {
  const shuffled = shuffle(rng, pool);
  const out = [];
  for (const cell of shuffled) {
    if (out.length >= count) break;
    if (out.some((c) => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) < minGap)) continue;
    out.push(cell);
  }
  for (const cell of shuffled) {
    if (out.length >= count) break;
    if (!out.includes(cell)) out.push(cell);
  }
  return out;
}

export function generateDepth(cfg, seed) {
  const rng = makeRng(seed);
  const { cols, rows } = cfg;
  const walls = carveMaze(cols, rows, rng);
  braidMaze(walls, cols, rows, rng, cfg.braid);

  const start = { x: 0, y: rows - 1 };
  const maze = { cols, rows, walls, start, exit: start };
  const { dist, parent } = bfs(maze, start, null);
  let exit = start;
  let best = -1;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = dist[cellIndex(cols, x, y)];
      if (d > best) {
        best = d;
        exit = { x, y };
      }
    }
  }
  maze.exit = exit;
  const solution = pathFromParents(maze, parent, exit);
  const onSolution = new Set(solution.map((c) => cellKey(c.x, c.y)));

  const gateList = chooseGates(maze, cfg, rng, solution.length - 1);
  const gates = new Set(gateList.map((g) => edgeKey(g.x, g.y, g.dir)));
  const noGate = bfs(maze, start, gates).dist;
  const reachableNoKey = (c) => noGate[cellIndex(cols, c.x, c.y)] !== -1;

  const taken = new Set([cellKey(start.x, start.y), cellKey(exit.x, exit.y)]);
  const ends = deadEnds(maze).filter((c) => !taken.has(cellKey(c.x, c.y)));

  // Keys live in dead ends you can reach without opening any gate, so a
  // key hunt is a detour that pays, never a soft-lock.
  const keyPool = ends.filter((c) => reachableNoKey(c) && !onSolution.has(cellKey(c.x, c.y)));
  const keys = spreadPick(rng, keyPool.length ? keyPool : ends.filter(reachableNoKey), gateList.length ? gateList.length + 1 : 0, 6);
  keys.forEach((c) => taken.add(cellKey(c.x, c.y)));

  const flaskPool = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = dist[cellIndex(cols, x, y)];
      if (!taken.has(cellKey(x, y)) && d > solution.length * 0.25) flaskPool.push({ x, y });
    }
  }
  const flasks = spreadPick(rng, flaskPool, cfg.flasks, 7);
  flasks.forEach((c) => taken.add(cellKey(c.x, c.y)));

  // Snuffers haunt dead ends near the true path: the tempting wrong turn.
  const snufferPool = ends.filter((c) => !taken.has(cellKey(c.x, c.y)));
  const snuffers = new Set(spreadPick(rng, snufferPool, cfg.snuffers, 5).map((c) => cellKey(c.x, c.y)));
  snuffers.forEach((k) => taken.add(k));

  const emberPool = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!taken.has(cellKey(x, y))) emberPool.push({ x, y, dead: ends.some((e) => e.x === x && e.y === y) });
    }
  }
  emberPool.sort((a, b) => (b.dead ? 1 : 0) - (a.dead ? 1 : 0) + (rng() - 0.5));
  const embers = new Set(emberPool.slice(0, cfg.embers).map((c) => cellKey(c.x, c.y)));

  return {
    cols, rows, walls, start, exit, solution,
    gates, gateList, keys, flasks, snuffers, embers,
    solutionLength: solution.length - 1,
  };
}
