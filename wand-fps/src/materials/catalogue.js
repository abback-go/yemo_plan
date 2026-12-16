// Material catalogue (ARCHITECTURE §3.materials). Every name maps to a
// family (shared program) + parameters. Texture sets come from gen/index.js.
//
// Families:
//   tri      MeshStandardMaterial, world-space triplanar (static geometry)
//   triCC    MeshPhysicalMaterial + clearcoat, world triplanar (varnish/polish)
//   uv       MeshStandardMaterial, mesh UVs (map = albedo/AO, normalMap = packed)
//   uvAlpha  uv + alphaTest + DoubleSide (ivy cards)
//   fabric   MeshPhysicalMaterial + sheen + alphaTest + DoubleSide (banners)
//   cloth    MeshPhysicalMaterial + sheen, opaque (rug, velvet)
//   glass    uv, transparent (clear quarry glass)
//   water    triplanar-top, animated ripples
//   glow     MeshBasicMaterial, additive HDR (flame sprite / arcane)

const S = (o) => o;

/** Default fallback colours (also the stub palette, kept for compatibility). */
export const CATALOGUE = {
  stone_ashlar: 0x8a8478, stone_ashlar_dark: 0x5c5850, stone_trim: 0x9a9384,
  stone_column: 0xa49d8e, stone_floor_flag: 0x6f6a61, stone_cobble: 0x5d5952,
  stone_marble_checker: 0x9c968c, stone_roof_slate: 0x3e4148, stone_statue: 0x8f8a80,
  plaster_wall: 0xb3a990,
  wood_dark: 0x3b2a1e, wood_oak_carved: 0x5a3f28, wood_floor_plank: 0x4a3524, wood_door: 0x45301f,
  metal_iron: 0x2c2c2e, metal_brass: 0xa07a3a, metal_gold_leaf: 0xc9a24a,
  glass_stained: 0x3a4f8a, glass_clear: 0x9fb4c0,
  fabric_banner_lantern: 0x1f3d6b, fabric_banner_thorn: 0x6b1f2a, fabric_banner_deep: 0x24553e,
  fabric_rug: 0x5a2230, fabric_velvet: 0x3d1830,
  leather_book: 0x5b2e22, paper_parchment: 0xd8c9a3, candle_wax: 0xe8dcc0,
  foliage_ivy: 0x2d4a25, grass: 0x34472a, moss: 0x3f5530, dirt: 0x4a3c2c, water: 0x1d2c38,
  emissive_flame: 0xffa040, emissive_arcane: 0x7fb6ff,
};

const stone = { detail: 'stone', detailRep: 0.42, str: [1, 0.35, 0.18, 1], pbr: [1, 0, 1, 0.55] };
const wood = { detail: 'wood', detailRep: 0.3, str: [1, 0.25, 0.12, 1], pbr: [1, 0, 1, 0.45] };
const metal = { detail: 'metal', detailRep: 0.25, str: [1, 0.22, 0.1, 1], pbr: [1, 0, 1, 0.35] };
const ground = { detail: 'organic', detailRep: 0.35, str: [1, 0.3, 0.15, 1], pbr: [1, 0, 1, 0.6] };

export const SPECS = {
  // ---------------------------------------------------------------- stone
  stone_ashlar: S({ fam: 'tri', ...stone, tile: [3.2, 3.2], macro: [0.45, 0.12, 0.6, 0.14], tint: [0.74, 0.72, 0.68], macroFreq: 1 / 19, grime: [1, 1, 0.14, 0.15], moss: [0.3, 0.55, 1 / 2.2, 0], pom: [0, 1], spill: [0.8, 0] }),
  stone_ashlar_dark: S({ fam: 'tri', ...stone, tile: [3.2, 3.2], macro: [0.45, 0.12, 0.65, 0.14], tint: [0.74, 0.74, 0.7], macroFreq: 1 / 17, grime: [1, 1, 0.12, 0.15], moss: [0.34, 0.55, 1 / 2.2, 0], pom: [0, 1] }),
  stone_trim: S({ fam: 'tri', ...stone, tile: [2, 2], macro: [0.35, 0.1, 0.5, 0.12], tint: [0.74, 0.72, 0.68], macroFreq: 1 / 15, grime: [0.85, 1, 0.12, 0.4], moss: [0.22, 0.4, 1 / 2, 0], spill: [0.8, 0] }),
  stone_column: S({ fam: 'tri', ...stone, tile: [2.2, 2.2], macro: [0.3, 0.1, 0.4, 0.1], tint: [0.76, 0.74, 0.7], macroFreq: 1 / 13, grime: [0.8, 1, 0.1, 1] }),
  stone_statue: S({ fam: 'tri', ...stone, tile: [1.5, 1.5], macro: [0.4, 0.1, 0.6, 0.12], tint: [0.66, 0.66, 0.62], macroFreq: 1 / 6, grime: [0.7, 0.6, 0.1, 0], moss: [0.22, 0.5, 1 / 1.5, 0] }),
  stone_floor_flag: S({ fam: 'tri', ...stone, tile: [4, 4], macro: [0.3, 0.16, 0, 0.12], tint: [0.8, 0.78, 0.74], macroFreq: 1 / 21, wet: [0.24, 0.12, 1 / 6], ground: [1, -0.1, 0.25, 0.05], moss: [0.3, 0.7, 1 / 3, 0], pom: [0.014, 1], spill: [1, 0] }),
  stone_cobble: S({ fam: 'tri', ...stone, tile: [3, 3], macro: [0.35, 0.15, 0, 0.14], tint: [0.8, 0.77, 0.7], macroFreq: 1 / 17, wet: [0.3, 0.08, 1 / 7], ground: [1, -0.08, 0.2, 0.04], moss: [0.55, 0.45, 1 / 3.5, 0], pom: [0.036, 0], spill: [1, 0] }),
  stone_marble_checker: S({ fam: 'triCC', ...stone, str: [1, 0.08, 0.04, 1], tile: [2, 2], macro: [0.15, 0.12, 0, 0.06], tint: [0.9, 0.88, 0.84], macroFreq: 1 / 13, cc: [0.55, 0.06], ground: [0.8, 0.22, 0.35, 0.03] }),
  stone_roof_slate: S({ fam: 'tri', ...stone, tile: [3, 3], macro: [0.3, 0.12, 0.35, 0.12], tint: [0.8, 0.82, 0.78], macroFreq: 1 / 15, wet: [0, 0.25, 1 / 9], moss: [0.18, 0.5, 1 / 2, 0] }),
  plaster_wall: S({ fam: 'tri', ...ground, tile: [3, 3], macro: [0.4, 0.08, 0.6, 0.1], tint: [0.78, 0.74, 0.66], macroFreq: 1 / 13, grime: [1, 1, 0, 0.2] }),
  // ----------------------------------------------------------------- wood
  wood_dark: S({ fam: 'triCC', ...wood, tile: [1, 2], macro: [0.1, 0.12, 0, 0.08], tint: [0.85, 0.82, 0.78], macroFreq: 1 / 9, cc: [0.5, 0.22], grime: [0.5, 0.5, 0.1, 0.3] }),
  wood_oak_carved: S({ fam: 'triCC', ...wood, tile: [1, 2], macro: [0.1, 0.12, 0, 0.08], tint: [0.85, 0.82, 0.78], macroFreq: 1 / 9, cc: [0.3, 0.32], grime: [0.5, 0.5, 0.14, 0.3] }),
  wood_floor_plank: S({ fam: 'triCC', ...wood, tile: [1.5, 3], macro: [0.25, 0.15, 0, 0.1], tint: [0.8, 0.78, 0.74], macroFreq: 1 / 11, cc: [0.25, 0.3], ground: [0.8, 0.12, 0.25, 0.06] }),
  wood_door: S({ fam: 'tri', ...wood, tile: [1, 2], macro: [0.2, 0.1, 0.3, 0.08], tint: [0.8, 0.8, 0.78], macroFreq: 1 / 7, grime: [0.7, 0.6, 0.1, 0.6] }),
  // ---------------------------------------------------------------- metal
  metal_iron: S({ fam: 'tri', ...metal, tile: [1.2, 1.2], macro: [0.2, 0.12, 0.25, 0.08], tint: [0.7, 0.55, 0.45], macroFreq: 1 / 5, grime: [0.5, 0.4, 0, 0] }),
  metal_brass: S({ fam: 'tri', ...metal, tile: [1, 1], macro: [0.2, 0.1, 0, 0.06], tint: [0.7, 0.62, 0.5], macroFreq: 1 / 4, grime: [0.3, 0.3, 0, 0.6] }),
  metal_gold_leaf: S({ fam: 'tri', ...metal, str: [1, 0.12, 0.05, 1], tile: [0.8, 0.8], macro: [0.1, 0.06, 0, 0.05], tint: [0.85, 0.75, 0.6], macroFreq: 1 / 4 }),
  // ---------------------------------------------------------------- ground
  grass: S({ fam: 'tri', ...ground, tile: [1.4, 1.4], macro: [0.5, 0.1, 0, 0.2], tint: [1.05, 0.88, 0.5], macroFreq: 1 / 7, wet: [0, 0.12, 1 / 9], moss: [0, 0, 0, 0.55], spill: [0, 1] }),
  moss: S({ fam: 'tri', ...ground, tile: [1, 1], macro: [0.4, 0.06, 0, 0.15], tint: [1.05, 0.95, 0.6], macroFreq: 1 / 4, moss: [0, 0, 0, 0.7], spill: [0, 1] }),
  dirt: S({ fam: 'tri', ...ground, tile: [2, 2], macro: [0.35, 0.15, 0, 0.12], tint: [0.8, 0.75, 0.7], macroFreq: 1 / 9, wet: [0.25, 0.2, 1 / 7], ground: [0.5, 0, 0, 0], spill: [1, 0] }),
  water: S({ fam: 'water', tile: [3, 3], detail: 'organic', detailRep: 1, str: [0.75, 0, 0, 1], pbr: [1, 0, 0, 0], emis: [0.03, 0.04, 0.065], macroFreq: 1 / 9 }),
  // --------------------------------------------------------- uv-mapped sets
  leather_book: S({ fam: 'uv', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.4] }),
  paper_parchment: S({ fam: 'uv', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.2] }),
  candle_wax: S({ fam: 'uv', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.2], emis: [0.9, 0.42, 0.14], emisGrad: 0.55 }),
  glass_stained: S({ fam: 'uv', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.3], emis: [1.05, 1.1, 1.3], atlas: [1, 4, 2, 8], vary: [0.2, 0.08, 0.12, 0] }),
  glass_clear: S({ fam: 'glass', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0], opacity: 1 }),
  foliage_ivy: S({ fam: 'uvAlpha', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.3] }),
  fabric_banner_lantern: S({ fam: 'fabric', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.4], sheen: [1, 0.45, '#5a78b0'] }),
  fabric_banner_thorn: S({ fam: 'fabric', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.4], sheen: [1, 0.45, '#b04a52'] }),
  fabric_banner_deep: S({ fam: 'fabric', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.4], sheen: [1, 0.45, '#4a9a92'] }),
  fabric_rug: S({ fam: 'cloth', str: [1, 0.3, 0.1, 1], detail: 'organic', detailUV: 12, pbr: [1, 0, 1, 0.5], sheen: [0.6, 0.6, '#8a5a4a'], atlas: [2, 2, 2, 4], vary: [0.12, 0.22, 0.12, 0] }),
  fabric_velvet: S({ fam: 'cloth', str: [1, 0, 0, 1], pbr: [1, 0, 1, 0.3], sheen: [1, 0.32, '#b0708f'] }),
  // ------------------------------------------------------------------ glow
  emissive_flame: S({ fam: 'glow', color: [2.6, 1.25, 0.45], flame: [1, 1, 1, 0] }),
  emissive_arcane: S({ fam: 'glow', color: [0.05, 0.2, 0.62], flame: [0, 0, 0.6, 1.3] }),
};

/** Texture set used by each material (null = none). */
export const TEXSET = Object.fromEntries(Object.keys(SPECS).map((n) => [n, n === 'emissive_arcane' ? 'emissive_flame' : n]));

/** Suggested per-instance leather tints for books (instanceColor multipliers, linear). */
export const BOOK_TINTS = [
  [1.0, 1.0, 1.0], [1.25, 0.55, 0.45], [0.55, 0.8, 0.6], [0.55, 0.62, 1.0], [0.42, 0.4, 0.4],
  [1.3, 1.15, 0.95], [0.95, 0.45, 0.65], [0.8, 0.95, 0.55], [1.1, 0.8, 0.5],
];
