// OWNER: world. Gameplay metadata derived from the layout: zones (+reverb),
// triggers, named spawns, shot cameras, player start, minimap outline and
// cover points.
import * as THREE from 'three';
import { FL, LIB, CLOISTER, SCRIPT, GATE } from './layout.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (x0, y0, z0, x1, y1, z1) => ({ min: v3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: v3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)) });
const PI = Math.PI;

/** Zones in priority order (first match wins in getZone). */
export const ZONES = [
  { id: 'gallery', name: '도서관 회랑층', reverb: 'hall', ...box(-LIB.x, 6.5, LIB.z1, LIB.x, 40, LIB.z0) },
  { id: 'library', name: '대도서관', reverb: 'hall', ...box(-LIB.x - 0.2, -5, -100.5, LIB.x + 0.2, 6.5, -42.2) },
  { id: 'scriptorium', name: '필사실 통로', reverb: 'passage', ...box(SCRIPT.roomX0, -5, SCRIPT.z1, -17.2, 20, SCRIPT.z0) },
  { id: 'garth', name: '회랑 정원', reverb: 'open', ...box(-CLOISTER.ax + 0.35, -5, CLOISTER.az1 + 0.35, CLOISTER.ax - 0.35, 30, CLOISTER.az0 - 0.35) },
  { id: 'cloister', name: '회랑', reverb: 'arcade', ...box(-17.2, -5, -42.2, 17.2, 30, -10.0) },
  { id: 'gatehouse', name: '성문', reverb: 'passage', ...box(-6, -5, GATE.z0, 6, 30, GATE.z1) },
  { id: 'bridge', name: '바깥 다리', reverb: 'open', ...box(-12, -40, GATE.z1, 12, 40, GATE.bridgeZ1 + 6) },
  { id: 'courtyard', name: '달빛 안뜰', reverb: 'open', ...box(-22.5, -5, -10.0, 22.5, 40, GATE.z0) },
];

export function defineMeta(W) {
  const zones = ZONES.map((z) => ({ ...z }));
  const getZone = (p) => {
    for (const z of zones) if (p.x >= z.min.x && p.x <= z.max.x && p.y >= z.min.y && p.y <= z.max.y && p.z >= z.min.z && p.z <= z.max.z) return z.id;
    return null;
  };

  const triggers = [
    { id: 'infiltrate_start', ...box(-GATE.x, -1, GATE.z0 + 0.5, GATE.x, 5, GATE.z1) },
    { id: 'courtyard_mid', ...box(-22, -1, 6, 22, 6, 18) },
    { id: 'cloister_enter', ...box(-16, -1, -18.5, 16, 6, -10.4) },
    { id: 'library_door', ...box(-3.2, -1, -42, 3.2, 6, -37.5) },
    { id: 'library_inside', ...box(-LIB.x, -1, -54, LIB.x, 6.5, LIB.z0 - 0.2) },
    { id: 'defend_area', ...box(-LIB.nave, -1, -100, LIB.nave, 6.5, -68) },
    { id: 'escape_passage', ...box(SCRIPT.x0, -1, -58, SCRIPT.x1, 5, -34) },
    { id: 'extraction_gate', ...box(-GATE.x, -1, GATE.z0 + 4.5, GATE.x, 5, GATE.bridgeZ1 - 1) },
  ];

  const S = (x, y, z, yaw) => ({ position: v3(x, y, z), yaw });
  const spawns = {
    player_infiltrate: S(0, 0, 47, 0),
    player_defend: S(0, FL.lib, -84, PI),
    player_escape: S(-3.5, FL.lib, -84, PI / 2),
    courtyard_gate: S(0, 0, 26.5, 0),
    courtyard_patrol_1: S(-12.5, 0, 14.5, PI / 2),
    courtyard_patrol_2: S(12.5, 0, 8.5, -PI / 2),
    courtyard_patrol_3: S(-6.5, 0, -4.5, PI),
    courtyard_patrol_4: S(7.0, 0, 24.0, 0),
    courtyard_loggia: S(20.4, 0, 10.5, PI / 2),
    courtyard_portal: S(0, 0, -6.5, PI),
    cloister_walk_e: S(13.8, FL.walk, -28, 0),
    cloister_walk_w: S(-13.8, FL.walk, -28, PI),
    cloister_walk_n: S(8, FL.walk, -39.8, -PI / 2),
    cloister_walk_s: S(-8, FL.walk, -16.2, PI / 2),
    cloister_garth: S(5, 0, -24, PI),
    library_main_doors: S(0, FL.walk, -39.8, 0),
    library_main_inside: S(0, FL.lib, -47, 0),
    library_gallery_east: S(12.6, FL.gal, -47.5, PI / 2),
    library_gallery_west: S(-12.6, FL.gal, -47.5, -PI / 2),
    library_stairs_east: S(14.2, FL.gal, -83.5, PI),
    library_stairs_west: S(-14.2, FL.gal, -83.5, PI),
    library_west_door: S(-19.4, FL.walk, LIB.westDoorZ, -PI / 2),
    library_west_inside: S(-13.2, FL.lib, LIB.westDoorZ, -PI / 2),
    library_dais: S(0, FL.lib + LIB.dais.step * 4, LIB.dais.z + 2.4, PI),
    escape_passage_ambush: S(-19.4, FL.walk, -38.5, 0),
    escape_passage_north: S(-19.4, FL.walk, -64.0, PI),
    escape_scriptorium: S(-26.0, FL.walk, -52.0, -PI / 2),
    escape_cloister_sw: S(-13.8, FL.walk, -16.5, 0),
    escape_cloister_garth: S(-6.0, 0, -23.0, 0),
    escape_courtyard_nw: S(-15.5, 0, -2.5, 0),
    escape_courtyard_gate_w: S(-13.0, 0, 22.0, 0),
    escape_courtyard_gate_e: S(13.0, 0, 22.0, 0),
    escape_bridge: S(0, 0, 45.5, 0),
  };

  const C = (x, y, z, yaw, pitch) => ({ position: v3(x, y, z), yaw, pitch });
  const cameras = {
    test_overview: C(-6, 1.65, 9, 0, -0.05),
    hud_combat: C(-4.2, 1.65, 17.5, 0.08, 0.06),
    courtyard_hero: C(-3.4, 1.65, 27.2, -0.2, 0.2),
    courtyard_gate: C(5.5, 1.65, 3.0, 2.98, 0.17),
    cloister_walk: C(13.75, FL.walk + 1.65, -15.4, 0.0, 0.1),
    cloister_garth: C(-8.6, 1.65, -20.2, -0.52, 0.3),
    library_nave: C(0.0, FL.lib + 1.65, -46.6, 0.0, 0.16),
    library_gallery: C(-9.2, FL.gal + 1.65, -53.4, -1.05, 0.14),
    library_dais: C(-3.2, FL.lib + 1.65, -79.5, -0.24, 0.12),
    bridge_approach: C(0.8, 1.65, 49.5, 0.02, 0.18),
  };

  const playerStart = { position: v3(-6, 0, 9), yaw: 0, pitch: 0 };

  // ------------------------------------------------------------ minimap
  const walls = [];
  for (const s of W.solids.list) {
    const h = s.max[1] - s.min[1];
    if (h < 1.6 || s.min[1] > 8 || s.max[1] < 1.0) continue;
    const w = s.max[0] - s.min[0], d = s.max[2] - s.min[2];
    if (w > 70 || d > 70) continue;
    const [x0, , z0] = s.min, [x1, , z1] = s.max;
    walls.push([x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]);
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  const minimap = {
    bounds: { minX: -34, maxX: 34, minZ: -102, maxZ: GATE.bridgeZ1 + 6 },
    walls: walls.map((w) => w.map(r2)),
    zones: zones.map((z) => ({ id: z.id, name: z.name, min: { x: z.min.x, z: z.min.z }, max: { x: z.max.x, z: z.max.z } })),
  };

  /** Cover points from tagged solids / prop footprints, validated on the nav graph. */
  function buildCover(nav, navBlocks) {
    const out = [];
    const sources = W.solids.list.filter((s) => s.cover).concat(navBlocks.filter((b) => b.cover));
    const blocked = (x, y, z) => {
      for (const s of W.solids.list) if (s.nav !== false && x > s.min[0] - 0.3 && x < s.max[0] + 0.3 && z > s.min[2] - 0.3 && z < s.max[2] + 0.3 && s.min[1] < y + 1.6 && s.max[1] > y + 0.35) return true;
      for (const s of navBlocks) if (x > s.min[0] - 0.3 && x < s.max[0] + 0.3 && z > s.min[2] - 0.3 && z < s.max[2] + 0.3 && s.min[1] < y + 1.6 && s.max[1] > y + 0.35) return true;
      return false;
    };
    for (const s of sources) {
      const y = s.min[1];
      const floorY = nearestFloor(nav, (s.min[0] + s.max[0]) / 2, y, (s.min[2] + s.max[2]) / 2);
      if (floorY === null) continue;
      const hh = s.max[1] - floorY;
      if (hh < 0.7) continue;
      const height = hh < 1.35 ? 'low' : 'high';
      const cands = [];
      const addSide = (ax, az, bx, bz, nx, nz) => {
        const len = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.floor(len / 1.8));
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          cands.push([ax + (bx - ax) * t + nx * 0.6, az + (bz - az) * t + nz * 0.6, -nx, -nz]);
        }
      };
      const [x0, , z0] = s.min, [x1, , z1] = s.max;
      if (s.round) {
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = s.round + 0.6;
        for (let k = 0; k < 8; k++) { const a = (k / 8) * PI * 2; cands.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, -Math.cos(a), -Math.sin(a)]); }
      } else {
        addSide(x0, z0, x1, z0, 0, -1); addSide(x1, z0, x1, z1, 1, 0); addSide(x1, z1, x0, z1, 0, 1); addSide(x0, z1, x0, z0, -1, 0);
      }
      for (const [x, z, nx, nz] of cands) {
        if (blocked(x, floorY, z)) continue;
        const node = nav.nearestNode(v3(x, floorY, z));
        if (!node || node.position.distanceTo(v3(x, floorY, z)) > 1.6 || Math.abs(node.position.y - floorY) > 0.4) continue;
        const position = v3(x, floorY, z);
        out.push({ position, normal: v3(nx, 0, nz), height, zone: getZone(v3(x, floorY + 0.5, z)) });
      }
    }
    return out;
  }

  return { zones, getZone, triggers, spawns, cameras, playerStart, minimap, buildCover };
}

function nearestFloor(nav, x, y, z) {
  const n = nav.nearestNode(v3(x, y + 0.1, z));
  if (!n) return null;
  if (Math.abs(n.position.y - y) > 0.5) return y;
  return n.position.y;
}
