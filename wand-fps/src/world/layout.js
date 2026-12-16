// OWNER: world. Master layout constants (metres, Y-up, north = -Z).
// South gate (z≈+37) → courtyard (z +29.5 … -10) → gate tower portal →
// cloister (z -10 … -42) → great doors → library (z -44 … -100, apse).

export const FL = { court: 0, walk: 0.3, lib: 0.6, gal: 7.0 };

export const COURT = {
  xW: -22, xE: 22, loggiaX: 18, zN: -10, zS: 29.5,
  towerFront: -8.6,              // gate tower front face (projects into the courtyard)
  fountain: [0, 12],
};

export const GATE = { x: 2.75, z0: 29.5, z1: 37.5, spring: 4.8, rise: 3.0, bridgeZ1: 52, towerX: 7.6, towerZ: 34, towerR: 3.8 };

export const CLOISTER = {
  x0: -16, x1: 16, z0: -14, z1: -42,       // inner faces of the outer walls
  ax: 11.5, az0: -18.5, az1: -37.5,        // arcade centre lines
  walk: 4.5, spring: 4.6, rise: 2.0,       // walk vault (absolute spring y)
  arcadeT: 0.7, arcadeH: 7.0,
  westDoorZ: -30.4,
};

export const LIB = {
  x: 15.4,             // inner face of outer walls (±)
  wallT: 1.8,
  nave: 7.7,           // inner face of nave arcade walls (±)
  pierX: 8.2,          // pier centre line (±)
  z0: -44, z1: -92,    // nave bays (south wall inner face → apse chord)
  bay: 6,
  apseR: 7.7, apseZ: -92,
  arcSpring: 4.0, arcRise: 2.4,             // ground arcade (absolute spring y)
  galSpring: 11.8, galRise: 2.2,            // gallery arcade
  vaultSpring: 20, vaultRise: 6,            // nave vault
  aisleSpring: 4.0, aisleRise: 2.4,         // aisle vaults (apex 6.4 under gallery floor)
  galCeil: 14.2,
  wallTop: 27.2,
  westDoorZ: -59,
  stairZ0: -70.4, stairZ1: -80, stairX0: 13.0,   // gallery stairs (|x| from 13.0 to 15.4)
  dais: { z: -92.6, r: [4.6, 4.05, 3.5, 2.95], step: 0.3 },
};

export const SCRIPT = { x0: -21.6, x1: -17.2, z0: -28, z1: -66, roomX0: -30, roomZ0: -44, roomZ1: -62 };
