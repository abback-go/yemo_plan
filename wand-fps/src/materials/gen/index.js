// Registry: texture-set name -> generator(q). Each returns { w, h, alb, nrm }.
import * as stone from './stone.js';
import * as wood from './wood.js';
import * as metal from './metal.js';
import * as fabric from './fabric.js';
import * as misc from './misc.js';

export const GENERATORS = {
  stone_ashlar: (q) => stone.ashlar(q, { seed: 'ashlar' }),
  stone_ashlar_dark: (q) => stone.ashlar(q, {
    seed: 'ashlar_dark', palette: ['#7f786d', '#6f6a62', '#877e6c', '#66625b', '#78716a'], mortar: '#6f685d',
    grime: 0.5, lichen: 0.2, rough: 0.86, courseMin: 0.3, courseMax: 0.42, clean: 0.25, vary: 0.22,
  }),
  stone_trim: (q) => stone.dressed(q, { seed: 'trim', base: '#a69e8d', b2: '#928a7a', tile: 2, rough: 0.74 }),
  stone_column: (q) => stone.dressed(q, { seed: 'column', size: 1024, base: '#ada594', b2: '#998f7e', tile: 2.2, joints: 0.55, rough: 0.66, tool: 0.3, streak: 0.55 }),
  stone_statue: (q) => stone.dressed(q, { seed: 'statue', size: 512, tile: 1.5, base: '#a7a397', b2: '#8e8b82', streak: 0.85, lichen: 0.6, tool: 0, rough: 0.7, pits: 1.5 }),
  stone_floor_flag: (q) => stone.flagstone(q),
  stone_cobble: (q) => stone.cobble(q),
  stone_marble_checker: (q) => stone.marble(q),
  stone_roof_slate: (q) => stone.slate(q),
  plaster_wall: (q) => stone.plaster(q),
  wood_dark: (q) => wood.boards(q, { seed: 'dark', early: '#5c3f2a', late: '#2c1b10', pore: '#150c07', plankW: [0.14, 0.22], gap: 0.0015, rough: 0.48, knots: 1, ringPx: 0.009 }),
  wood_oak_carved: (q) => wood.boards(q, { seed: 'oak', early: '#7a5636', late: '#4b311c', pore: '#2a1a0e', ray: 1, gouge: 1, plankW: [0.26, 0.36], gap: 0.001, rough: 0.58, knots: 1, ringPx: 0.014 }),
  wood_floor_plank: (q) => wood.boards(q, { seed: 'floor', tileX: 1.5, tileY: 3, early: '#6b4b2f', late: '#3b2616', pore: '#21150c', plankW: [0.17, 0.23], plankL: [0.9, 2.1], gap: 0.003, nails: 1, wear: 1, rough: 0.5, knots: 3 }),
  wood_door: (q) => wood.boards(q, { seed: 'door', early: '#6e523b', late: '#3d2b1e', pore: '#21170f', plankW: [0.17, 0.24], groove: 1, weather: 0.6, rough: 0.68, knots: 2, ringPx: 0.013 }),
  metal_iron: (q) => metal.iron(q),
  metal_brass: (q) => metal.brass(q),
  metal_gold_leaf: (q) => metal.goldLeaf(q),
  fabric_banner_lantern: (q) => fabric.banner(q, 'lantern'),
  fabric_banner_thorn: (q) => fabric.banner(q, 'thorn'),
  fabric_banner_deep: (q) => fabric.banner(q, 'deep'),
  fabric_rug: (q) => fabric.rug(q),
  fabric_velvet: (q) => fabric.velvet(q),
  leather_book: (q) => fabric.leather(q),
  paper_parchment: (q) => fabric.parchment(q),
  glass_stained: (q) => misc.stainedGlass(q),
  glass_clear: (q) => misc.clearGlass(q),
  foliage_ivy: (q) => misc.ivy(q),
  grass: (q) => misc.grass(q),
  moss: (q) => misc.moss(q),
  dirt: (q) => misc.dirt(q),
  water: (q) => misc.water(q),
  candle_wax: (q) => misc.wax(q),
  emissive_flame: (q) => misc.flame(q),
};

export function generate(name, q = 1) {
  const g = GENERATORS[name];
  if (!g) throw new Error(`no generator "${name}"`);
  return g(q);
}
