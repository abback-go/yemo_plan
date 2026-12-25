// OWNER: world. Layout / navigation playtests on the real castle.
//  - world_nav_routes: A* infiltration path (bridge → dais) and the escape
//    route (dais → extraction) through the scriptorium; door gating.
//  - world_triggers_reachable: every trigger box has nav coverage reachable
//    from the player start; player start stands on solid ground.
//  - world_walk_to_dais / world_walk_escape: the real player capsule follows
//    the nav path with plain forward input (no teleports) and arrives.
import * as THREE from 'three';

const f1 = (x) => (typeof x === 'number' ? x.toFixed(1) : String(x));
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const center = (t) => v3((t.min.x + t.max.x) / 2, t.min.y + 0.4, (t.min.z + t.max.z) / 2);

function setDoors(ctx, open) {
  for (const [id, v] of Object.entries(open)) ctx.world.doors[id].setOpen(v, true);
}
function pathZones(ctx, pts) {
  const zs = new Set();
  for (const p of pts) { const z = ctx.world.getZone(v3(p.x, p.y + 0.5, p.z)); if (z) zs.add(z); }
  return zs;
}
function pathLen(pts) { let l = 0; for (let i = 1; i < pts.length; i++) l += pts[i].distanceTo(pts[i - 1]); return l; }

/** Scripted walker: steer the player along nav waypoints with forward input. */
function walker(name, desc, { from, to, doors, maxTicks, expectTriggers }) {
  const st = { path: [], i: 0, reached: false, best: Infinity, lastProgress: 0, stuck: false, maxStall: 0, triggers: new Set(), zones: new Set(), endDist: null };
  return {
    name, desc, maxTicks,
    setup(ctx) {
      ctx.flags.ai = false;
      setDoors(ctx, doors);
      const a = from(ctx), b = to(ctx);
      st.goal = b.position.clone();
      st.path = ctx.world.nav.findPath(a.position, b.position, { smooth: true });
      ctx.player.teleport(a.position.clone(), a.yaw, 0);
      ctx.events.on(ctx.EV.TRIGGER_ENTER, (p) => st.triggers.add(p.id));
      ctx.events.on(ctx.EV.ZONE_ENTER, (p) => st.zones.add(p.zone));
    },
    script(tick, s, ctx) {
      s.clear();
      if (st.reached || st.stuck || !st.path.length) return;
      const p = ctx.player.position;
      // advance past waypoints we are close to (2D) and roughly level with
      while (st.i < st.path.length) {
        const w = st.path[st.i];
        if (Math.hypot(w.x - p.x, w.z - p.z) < 0.55 && Math.abs(w.y - p.y) < 1.3) st.i++;
        else break;
      }
      const d = p.distanceTo(st.goal);
      if (d < st.best - 0.25) { st.best = d; st.lastProgress = tick; }
      st.maxStall = Math.max(st.maxStall, tick - st.lastProgress);
      if (tick - st.lastProgress > 360) { st.stuck = true; st.stuckAt = p.clone(); return; }
      if (d < 1.0 || st.i >= st.path.length) { st.reached = d < 1.6; return; }
      const w = st.path[st.i];
      const yaw = Math.atan2(-(w.x - p.x), -(w.z - p.z));
      ctx.player.setLook(yaw, 0);
      s.hold('forward');
    },
    until(ctx) { return st.reached || st.stuck; },
    assert(ctx, ticks) {
      const p = ctx.player.position;
      st.endDist = p.distanceTo(st.goal);
      const out = [
        { name: '내비 경로 존재', pass: st.path.length > 1, detail: `${st.path.length} pts, ${f1(pathLen(st.path))} m` },
        { name: '목표 도달 (1.6 m 이내)', pass: st.reached, detail: `end ${f1(p.x)},${f1(p.y)},${f1(p.z)} dist ${f1(st.endDist)} m, ${ticks} ticks` },
        { name: '끼임 없음 (6 s 이상 정체 없음)', pass: !st.stuck, detail: st.stuck ? `stuck at ${f1(st.stuckAt.x)},${f1(st.stuckAt.y)},${f1(st.stuckAt.z)} wp ${st.i}/${st.path.length}` : `max stall ${f1(st.maxStall / 120)} s` },
        { name: '착지 상태로 종료', pass: ctx.player.grounded, detail: `y=${f1(p.y)}` },
      ];
      for (const t of expectTriggers || []) out.push({ name: `트리거 ${t} 통과`, pass: st.triggers.has(t), detail: [...st.triggers].join(',') });
      return out;
    },
  };
}

export default [
  {
    name: 'world_nav_routes',
    desc: '내비 A*: 다리→제단(정문 열림), 제단→성문(정문 닫힘·서측문 열림, 필사실 통로 경유), 닫힌 문 차단',
    maxTicks: 2,
    setup(ctx) { ctx.flags.ai = false; },
    assert(ctx) {
      const W = ctx.world, S = W.spawns, nav = W.nav;
      setDoors(ctx, { library_main: 1, library_west: 0, gate_portcullis: 1 });
      const inPath = nav.findPath(S.player_infiltrate.position, S.library_dais.position);
      const inZones = pathZones(ctx, inPath);
      setDoors(ctx, { library_main: 0, library_west: 1 });
      const ext = center(W.triggers.find((t) => t.id === 'extraction_gate'));
      const outPath = nav.findPath(S.library_dais.position, ext);
      const outZones = pathZones(ctx, outPath);
      setDoors(ctx, { library_main: 0, library_west: 0 });
      const blocked = nav.findPath(S.library_dais.position, ext);
      const blockedIgnore = nav.findPath(S.library_dais.position, ext, { ignoreDoors: true });
      setDoors(ctx, { library_main: 1, library_west: 1 });
      const gal = nav.findPath(S.library_main_inside.position, S.library_gallery_west.position);
      const galTop = gal.length ? gal[gal.length - 2] : null;
      const end = inPath[inPath.length - 2];
      return [
        { name: '침투 경로 다리→제단', pass: inPath.length > 2 && end && end.distanceTo(S.library_dais.position) < 2.0, detail: `${inPath.length} pts, ${f1(pathLen(inPath))} m, zones ${[...inZones].join('>')}` },
        { name: '침투 경로가 안뜰·회랑·도서관 경유', pass: ['courtyard', 'cloister', 'library'].every((z) => inZones.has(z)) },
        { name: '탈출 경로 제단→성문 (필사실 통로 경유)', pass: outPath.length > 2 && outZones.has('scriptorium') && outZones.has('courtyard') && outZones.has('gatehouse'), detail: `${outPath.length} pts, ${f1(pathLen(outPath))} m, zones ${[...outZones].join('>')}` },
        { name: '두 문이 닫히면 경로 없음 (문 게이팅)', pass: blocked.length === 0 && blockedIgnore.length > 2, detail: `closed=${blocked.length}, ignoreDoors=${blockedIgnore.length}` },
        { name: '회랑층(갤러리) 계단 경로', pass: !!galTop && galTop.y > 6.5, detail: galTop ? `top y=${f1(galTop.y)}` : 'none' },
        { name: '내비 노드 수 > 1500', pass: nav.nodes.length > 1500, detail: String(nav.nodes.length) },
      ];
    },
  },
  {
    name: 'world_triggers_reachable',
    desc: '모든 트리거에 내비 노드가 있고 플레이어 시작점에서 도달 가능, 시작점은 지면 위',
    maxTicks: 2,
    setup(ctx) { ctx.flags.ai = false; },
    assert(ctx) {
      const W = ctx.world, nav = W.nav, phys = ctx.physics;
      setDoors(ctx, { library_main: 1, library_west: 1, gate_portcullis: 1 });
      const out = [];
      const ps = W.playerStart.position;
      const g = phys.groundAt(v3(ps.x, ps.y + 1, ps.z), 3);
      const blocked = phys.testCapsule(v3(ps.x, ps.y + 0.05, ps.z), 0.34, 1.8);
      out.push({ name: '시작점 지면 위', pass: !!g && Math.abs(g.point.y - ps.y) < 0.1 && !blocked, detail: g ? `ground y=${f1(g.point.y)} start y=${f1(ps.y)} capsuleFree=${!blocked}` : 'no ground' });
      for (const t of W.triggers) {
        const inside = nav.nodes.filter((n) => n.position.x >= t.min.x && n.position.x <= t.max.x && n.position.z >= t.min.z && n.position.z <= t.max.z && n.position.y >= t.min.y - 0.1 && n.position.y <= t.max.y);
        let ok = false, len = 0;
        if (inside.length) {
          const p = nav.findPath(ps, inside[Math.floor(inside.length / 2)].position, { raw: true });
          ok = p.length > 0; len = pathLen(p);
        }
        out.push({ name: `트리거 ${t.id} 도달`, pass: ok, detail: `${inside.length} nodes, path ${f1(len)} m` });
      }
      for (const [name, s] of Object.entries(W.spawns)) {
        const n = nav.nearestNode(s.position, 6);
        if (!n || n.position.distanceTo(s.position) > 2.5) out.push({ name: `스폰 ${name} 내비 근접`, pass: false, detail: n ? f1(n.position.distanceTo(s.position)) : 'none' });
      }
      out.push({ name: '모든 스폰이 내비 2.5 m 이내', pass: out.every((c) => !c.name.startsWith('스폰')) });
      return out;
    },
  },
  walker('world_walk_to_dais', '플레이어 캡슐이 내비 경로를 따라 다리에서 천구의 제단까지 걸어서 도달',
    {
      from: (ctx) => ctx.world.spawns.player_infiltrate,
      to: (ctx) => ctx.world.spawns.library_dais,
      doors: { library_main: 1, library_west: 0, gate_portcullis: 1 },
      maxTicks: 120 * 75,
      expectTriggers: ['infiltrate_start', 'courtyard_mid', 'cloister_enter', 'library_door', 'library_inside', 'defend_area'],
    }),
  walker('world_walk_escape', '정문이 닫힌 상태로 제단에서 서측문→필사실 통로→회랑→안뜰→성문 탈출 지점까지 도보 도달',
    {
      from: (ctx) => ctx.world.spawns.library_dais,
      to: (ctx) => ({ position: center(ctx.world.triggers.find((t) => t.id === 'extraction_gate')), yaw: 0 }),
      doors: { library_main: 0, library_west: 1, gate_portcullis: 1 },
      maxTicks: 120 * 80,
      expectTriggers: ['escape_passage', 'extraction_gate'],
    }),
  {
    name: 'world_gallery_stairs',
    desc: '도서관 동쪽 계단을 걸어 올라 회랑층(y≈7)에 도달',
    maxTicks: 120 * 12,
    setup(ctx) {
      ctx.flags.ai = false;
      ctx.player.teleport(v3(14.2, 0.6, -67.5), 0, 0);
      this._st = { maxY: 0 };
    },
    script(tick, s, ctx) {
      s.clear();
      const p = ctx.player.position;
      this._st.maxY = Math.max(this._st.maxY, p.y);
      const target = p.z > -70 ? v3(14.2, 0, -71) : v3(14.2, 0, -84);
      ctx.player.setLook(Math.atan2(-(target.x - p.x), -(target.z - p.z)), 0);
      s.hold('forward');
    },
    until(ctx) { return ctx.player.position.z < -83; },
    assert(ctx) {
      const p = ctx.player.position;
      return [
        { name: '계단 꼭대기 도달 (z < -83)', pass: p.z < -83, detail: `${f1(p.x)},${f1(p.y)},${f1(p.z)}` },
        { name: '회랑층 높이 (y ≈ 7.0)', pass: Math.abs(p.y - 7.0) < 0.15 && ctx.player.grounded, detail: `y=${p.y.toFixed(2)}` },
        { name: '구역 = gallery', pass: ctx.world.getZone(p) === 'gallery', detail: String(ctx.world.getZone(p)) },
      ];
    },
  },
];
