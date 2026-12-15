// OWNER: props. Catalogue registry: type -> builder + placement policy.
//   build(kit, params, rng, env)   emits geometry + side data in local space
//   cast    shadow casting of the merged meshes (subject to the zone policy)
//   label   Korean display name (lineup / debug)
import { bookshelf, readingDesk, lectern, chair, bookPile, scrollRack, globe } from './library.js';
import { candles, candelabra, chandelier, sconceTorch, brazier, lanternPost } from './fire.js';
import { fountain, well, bench, crate, barrel, cart, planter, rubble, ironGate, treeYew, ivy, grassPatch } from './court.js';
import { banner, rug, cobweb, statueScholar, gargoyle, orrery } from './deco.js';

export const CATALOGUE = {
  bookshelf_tall: { build: (k, p, r, e) => bookshelf(k, p, r, e, false), cast: true, label: '높은 서가' },
  bookshelf_low: { build: (k, p, r, e) => bookshelf(k, p, r, e, true), cast: true, label: '낮은 서가' },
  reading_desk: { build: readingDesk, cast: true, label: '열람 책상' },
  lectern: { build: lectern, cast: true, label: '독서대' },
  chair: { build: chair, cast: true, label: '의자' },
  candelabra: { build: candelabra, cast: true, label: '촛대' },
  candles: { build: candles, cast: false, label: '양초' },
  chandelier: { build: chandelier, cast: false, label: '샹들리에' },
  sconce_torch: { build: sconceTorch, cast: false, label: '벽 횃불' },
  brazier: { build: brazier, cast: true, label: '화로' },
  banner_lantern: { build: (k, p, r, e) => banner(k, p, r, e, 'fabric_banner_lantern'), cast: false, label: '등불 서약 깃발' },
  banner_thorn: { build: (k, p, r, e) => banner(k, p, r, e, 'fabric_banner_thorn'), cast: false, label: '가시 서약 깃발' },
  banner_deep: { build: (k, p, r, e) => banner(k, p, r, e, 'fabric_banner_deep'), cast: false, label: '심연 서약 깃발' },
  statue_scholar: { build: statueScholar, cast: true, label: '학자 석상' },
  gargoyle: { build: gargoyle, cast: true, label: '가고일' },
  fountain: { build: fountain, cast: true, label: '분수' },
  well: { build: well, cast: true, label: '우물' },
  bench: { build: bench, cast: true, label: '벤치' },
  crate: { build: crate, cast: true, label: '나무 상자' },
  barrel: { build: barrel, cast: true, label: '통' },
  cart: { build: cart, cast: true, label: '수레' },
  book_pile: { build: bookPile, cast: false, label: '책 더미' },
  scroll_rack: { build: scrollRack, cast: true, label: '두루마리 선반' },
  globe: { build: globe, cast: true, label: '천구의' },
  orrery: { build: orrery, cast: true, label: '태양계의' },
  tree_yew: { build: treeYew, cast: true, label: '주목' },
  ivy: { build: ivy, cast: false, label: '담쟁이' },
  cobweb: { build: cobweb, cast: false, label: '거미줄' },
  rug: { build: rug, cast: false, label: '양탄자' },
  lantern_post: { build: lanternPost, cast: true, label: '등주' },
  iron_gate: { build: ironGate, cast: true, label: '철문' },
  planter: { build: planter, cast: false, label: '화단 식물' },
  rubble: { build: rubble, cast: true, label: '잔해' },
  grass: { build: grassPatch, cast: false, label: '풀숲' },
};

/** Small-scale trim materials (nails, candles, pages, cushions, fittings): drawn, but not worth a shadow pass. */
const TRIM = new Set(['candle_wax', 'metal_brass', 'metal_gold_leaf', 'paper_parchment', 'fabric_velvet', 'leather_book', 'glass_stained']);

/** Material keys that never cast (transparent / additive / swaying / alpha cards outside trees / trim). */
export function castable(key, type) {
  if (key === 'glass_clear' || key === 'cobweb' || key === 'water' || key.startsWith('sway:')) return false;
  if (TRIM.has(key)) return false;
  if (key === 'foliage') return type === 'tree_yew';
  if (key === 'foliage_ivy') return false;
  return true;
}
