// OWNER: world (layout, gothic architecture, collision, nav, zones, triggers,
// anchors, doors). ARCHITECTURE §3.world.
//
// Everything is generated at create(): kit templates (src/world/kit/*) are
// stamped by region builders (src/world/regions/*) into per-(material,
// region) buckets, merged into one mesh per bucket, then nav / zones /
// anchors / cameras are derived from the same layout data.
import * as THREE from 'three';
import { Mesher } from './kit/mesher.js';
import { Solids } from './kit/frame.js';
import { clearKitCache } from './kit/gothic.js';
import { buildCourtyard } from './regions/courtyard.js';
import { buildGate } from './regions/gate.js';
import { buildCloister } from './regions/cloister.js';
import { buildLibrary } from './regions/library.js';
import { buildScriptorium } from './regions/scriptorium.js';
import { createDoors } from './doors.js';
import { buildNav } from './nav.js';
import { defineMeta } from './meta.js';
import { DUEL_START, DUEL_BOUNDS, filterArena } from '../duel/arena/boot.js';
import { stage } from '../duel/arena/loading.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Materials that never cast shadows (floors, glass, ground cover). */
const NO_CAST = new Set(['glass_stained', 'glass_clear', 'stone_floor_flag', 'stone_cobble', 'stone_marble_checker', 'wood_floor_plank', 'grass', 'moss', 'dirt', 'water']);

export default async function createWorld(ctx) {
  await stage('world');
  const { scene } = ctx.render;
  const M = ctx.materials;
  const root = new THREE.Group(); root.name = 'world'; scene.add(root);

  const mesh = new Mesher();
  const solids = new Solids(ctx.physics);
  const lightAnchors = [], propAnchors = [], navBlocks = [];
  const counters = {};
  const nextId = (p) => { counters[p] = (counters[p] || 0) + 1; return `${p}_${counters[p]}`; };

  const W = {
    ctx, mesh, solids, root,
    /** Light anchor. f: Frame (local coords; normal = frame +z) or null (world coords + explicit normal). */
    light(type, f, x, y, z, nrm, zone) {
      let position, normal = null;
      if (f) {
        const p = f.p(x, y, z); position = v3(p[0], p[1], p[2]);
        const d = f.d(0, 0, 1); normal = v3(d[0], d[1], d[2]);
      } else {
        position = v3(x, y, z);
        if (nrm) normal = v3(nrm[0], nrm[1], nrm[2]).normalize();
      }
      const a = { id: nextId(type), type, position, zone: zone || null };
      if (normal) a.normal = normal;
      lightAnchors.push(a);
      return a;
    },
    prop(type, x, y, z, rotationY = 0, zone = null, params = undefined, scale = undefined) {
      const a = { id: nextId(type), type, position: v3(x, y, z), rotationY, zone };
      if (scale !== undefined) a.scale = scale;
      if (params) a.params = params;
      propAnchors.push(a);
      return a;
    },
    /** Nav-only obstacle (props footprints, holes). opts: { cover, round, zone } */
    navBlock(x0, z0, x1, z1, y0, y1, opts = {}) {
      navBlocks.push({ min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)], cover: opts.cover || null, zone: opts.zone || null, round: opts.round || 0, nav: true, prop: true });
    },
    windowAnchor: null,
    onButtress: null,
  };

  if (ctx.duelBoot) {
    // duel boot: the great library only, nave floor cleared of furniture
    buildLibrary(W);
    filterArena({ lightAnchors, propAnchors, navBlocks });
  } else {
    buildCourtyard(W);
    buildGate(W);
    buildCloister(W);
    buildLibrary(W);
    buildScriptorium(W);
  }
  const doors = createDoors(W);

  const triangles = mesh.triangles;
  const meshes = mesh.build(M, root, { noCast: NO_CAST });
  clearKitCache();
  root.updateMatrixWorld(true);

  const meta = defineMeta(W, { lightAnchors, propAnchors });
  const nav = buildNav(W, { navBlocks, doors });

  const stats = { triangles, meshes: meshes.length, colliders: solids.list.length, navNodes: nav.nodes.length, lightAnchors: lightAnchors.length, propAnchors: propAnchors.length };

  // ------------------------------------------------------------ runtime
  const EV = ctx.EV;
  let zoneId = null;
  const inside = new Set();
  const api = {
    root,
    playerStart: ctx.duelBoot ? DUEL_START : meta.playerStart,
    zones: meta.zones,
    getZone: meta.getZone,
    triggers: meta.triggers,
    spawns: meta.spawns,
    coverPoints: [],
    lightAnchors,
    propAnchors,
    cameras: meta.cameras,
    nav,
    doors,
    minimap: ctx.duelBoot ? { ...meta.minimap, bounds: { ...DUEL_BOUNDS } } : meta.minimap,
    stats,
    /** Static collision AABBs with tags (nav / cover debugging). */
    solids: solids.list,
    update(dt) {
      doors.update(dt);
      const p = ctx.player;
      if (!p || !p.position) return;
      const pos = p.position;
      const z = meta.getZone(pos);
      if (z !== zoneId) {
        const prev = zoneId; zoneId = z;
        if (z) ctx.events.emit(EV.ZONE_ENTER, { zone: z, previous: prev });
      }
      for (const t of meta.triggers) {
        const inT = pos.x >= t.min.x && pos.x <= t.max.x && pos.y >= t.min.y && pos.y <= t.max.y && pos.z >= t.min.z && pos.z <= t.max.z;
        if (inT && !inside.has(t.id)) { inside.add(t.id); ctx.events.emit(EV.TRIGGER_ENTER, { id: t.id, trigger: t }); }
        else if (!inT && inside.has(t.id)) inside.delete(t.id);
      }
    },
    /** Zone id of the player as of the last update. */
    get currentZone() { return zoneId; },
  };
  api.coverPoints = meta.buildCover(nav, navBlocks);
  return api;
}
