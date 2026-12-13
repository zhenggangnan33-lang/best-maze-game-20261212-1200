// levels.js — the eight depths of Emberfall.
// Each depth is a bigger maze with more ember gates (locked shortcuts that
// need keys), more snuffers in the dead ends, and a thirstier lantern, so
// the maze gets harder for reasons the player can feel: route choice,
// key hunting, and oil budgeting on top of plain navigation.

export const DEPTHS = [
  { name: 'The Shallows',    cols: 15, rows: 11, gates: 0, snuffers: 0, flasks: 2, embers: 14, oil: 100, drain: 0.55, braid: 0.35 },
  { name: 'Cinder Steps',    cols: 17, rows: 13, gates: 1, snuffers: 1, flasks: 2, embers: 18, oil: 100, drain: 0.65, braid: 0.32 },
  { name: 'The Long Dark',   cols: 19, rows: 13, gates: 1, snuffers: 2, flasks: 3, embers: 22, oil: 100, drain: 0.75, braid: 0.30 },
  { name: 'Gatehouse',       cols: 21, rows: 15, gates: 2, snuffers: 3, flasks: 3, embers: 26, oil: 100, drain: 0.85, braid: 0.28 },
  { name: 'Ashen Vaults',    cols: 25, rows: 17, gates: 2, snuffers: 4, flasks: 4, embers: 32, oil: 100, drain: 0.95, braid: 0.26 },
  { name: 'The Drowned Deep', cols: 27, rows: 19, gates: 3, snuffers: 5, flasks: 4, embers: 38, oil: 100, drain: 1.05, braid: 0.24 },
  { name: 'Ember Throat',    cols: 31, rows: 21, gates: 3, snuffers: 6, flasks: 5, embers: 44, oil: 100, drain: 1.05, braid: 0.22 },
  { name: 'Heart of the Deep', cols: 35, rows: 23, gates: 4, snuffers: 8, flasks: 6, embers: 52, oil: 100, drain: 1.12, braid: 0.20 },
];

export const OIL_PER_STEP = 0.22;   // extra oil burned per cell walked
export const FLASK_OIL = 38;        // oil restored by one flask
export const SNUFFER_OIL = 18;      // oil a snuffer gulps when you blunder in
export const LANTERN_RADIUS = 3.4;  // cells of warm light around the bearer

// Par for the star rating, derived from the solution length so it scales
// with the maze the generator actually made.
export function parFor(solutionLength) {
  return {
    moves: Math.round(solutionLength * 1.7),
    seconds: Math.round(solutionLength * 0.85) + 20,
  };
}

export function starsFor(stats, par) {
  let stars = 1;
  if (stats.seconds <= par.seconds * 1.5 && stats.moves <= par.moves * 1.5) stars = 2;
  if (stats.seconds <= par.seconds && stats.moves <= par.moves) stars = 3;
  return stars;
}
