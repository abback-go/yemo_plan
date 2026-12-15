// OWNER: materials. STUB — flat-colour placeholders for every catalogue name.
// Contract: ARCHITECTURE.md §3.materials. get(name) returns a SHARED material.
import * as THREE from 'three';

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

export default function createMaterials(ctx) {
  const cache = new Map();
  return {
    names: Object.keys(CATALOGUE),
    get(name) {
      let m = cache.get(name);
      if (m) return m;
      const color = CATALOGUE[name] ?? 0xff00ff;
      if (name.startsWith('emissive_')) m = new THREE.MeshBasicMaterial({ color });
      else m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: name.startsWith('metal_') ? 0.9 : 0 });
      m.name = name;
      cache.set(name, m);
      return m;
    },
    texture() { return null; },
  };
}
