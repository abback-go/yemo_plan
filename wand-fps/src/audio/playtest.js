// OWNER: audio. Headless scenarios: in playtest mode the audio system must not
// create a realtime AudioContext and must never throw while gameplay events
// fire; cue routing, director state (mood, zone reverb, low health, ward,
// fly-by) and the offline renderer are checked.
import * as THREE from 'three';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Count realtime context constructions from here on (OfflineAudioContext is allowed). */
function watchContexts(ctx) {
  const W = window;
  const box = { created: 0 };
  for (const k of ['AudioContext', 'webkitAudioContext']) {
    const Orig = W[k];
    if (!Orig || Orig.__wandWatched) continue;
    const Wrapped = function (...a) { box.created++; return new Orig(...a); };
    Wrapped.prototype = Orig.prototype; Wrapped.__wandWatched = true;
    try { W[k] = Wrapped; } catch (e) { /* read-only in some engines */ }
  }
  ctx.__audioWatch = box;
  return box;
}

function base(ctx) {
  ctx.flags.ai = false; ctx.flags.mission = false; ctx.flags.hud = false; ctx.flags.menus = false;
  ctx.player.teleport(ctx.world.playerStart.position.clone(), 0, 0);
}

const fakeEnemy = (id, type, pos) => ({ id, type, team: 'enemy', alive: true, health: 100, maxHealth: 100, position: pos, damage: () => ({ applied: 0, killed: false }), getAimPoint: () => pos.clone() });

export default [
  {
    name: 'audio_events_no_context',
    desc: '플레이테스트 모드: 무기 연사·폭발·발소리·피격·적 이벤트를 수 초간 쏟아내도 실시간 AudioContext 0개, 예외 0, 큐 라우팅 정상',
    maxTicks: 720,
    setup(ctx) {
      base(ctx);
      ctx.flags.audio = true;        // even with the flag on, playtest mode must stay silent
      watchContexts(ctx);
      ctx.__en = [fakeEnemy('a1', 'battlemage', v3(4, 0, -12)), fakeEnemy('a2', 'sentinel', v3(-5, 0, -14)), fakeEnemy('a3', 'wraith', v3(2, 1, -8))];
    },
    script(tick, s, ctx) {
      const E = ctx.EV, ev = ctx.events, pl = ctx.player;
      s.hold('forward', tick < 600);
      s.hold('sprint', tick > 240 && tick < 420);
      const ids = ['firefly', 'starlance', 'hailstone'];
      if (tick % 10 === 0 && tick < 600) {
        const id = ids[Math.floor(tick / 200) % 3];
        ev.emit(E.WEAPON_FIRE, { id, origin: pl.eye.clone(), direction: v3(0, 0, -1), ads: tick % 40 === 0, charges: 3, maxCharges: 30 });
      }
      if (tick % 37 === 0) {
        const surf = ['stone', 'wood', 'metal', 'glass', 'ethereal', 'flesh', 'grass', 'water', 'cloth', 'rock'][(tick / 37) % 10 | 0];
        ev.emit(E.SPELL_IMPACT, { projectile: null, kind: 'firefly_bolt', position: v3(0, 1, -10), normal: v3(0, 0, 1), surface: surf });
      }
      if (tick === 100 || tick === 400) ev.emit(E.EXPLOSION, { position: v3(0, 0.5, -6), radius: 5, kind: 'shockwave_orb', team: 'player', owner: pl });
      if (tick === 450) ev.emit(E.EXPLOSION, { position: pl.position.clone().add(v3(1, 0.5, 0)), radius: 4, kind: 'mage_orb', team: 'enemy' });
      if (tick === 60) ev.emit(E.WEAPON_RELOAD, { id: 'firefly', phase: 'start', duration: 1.8 });
      if (tick === 260) ev.emit(E.WEAPON_RELOAD, { id: 'firefly', phase: 'end' });
      if (tick === 300) ev.emit(E.WEAPON_RELOAD, { id: 'firefly', phase: 'start' });
      if (tick === 320) ev.emit(E.WEAPON_RELOAD, { id: 'firefly', phase: 'cancel' });
      if (tick === 20) ev.emit(E.WEAPON_EQUIP, { id: 'starlance', def: {} });
      if (tick === 30) ev.emit(E.WEAPON_ADS, { id: 'starlance', active: true });
      if (tick === 90) ev.emit(E.WEAPON_ADS, { id: 'starlance', active: false });
      if (tick === 140) ev.emit(E.WEAPON_DRY, { id: 'firefly' });
      if (tick === 150) ev.emit(E.EQUIP_USE, { kind: 'shockwave', position: pl.eye.clone(), direction: v3(0, 0, -1) });
      if (tick === 160) ev.emit(E.EQUIP_USE, { kind: 'ward', position: pl.eye.clone(), direction: v3(0, 0, -1) });
      if (tick === 200) ev.emit(E.EQUIP_USE, { kind: 'blink', position: pl.eye.clone(), direction: v3(0, 0, -1) });
      if (tick === 210) ev.emit(E.EQUIP_READY, { kind: 'blink' });
      const en = ctx.__en;
      if (tick === 50) for (const e of en) ev.emit(E.ENEMY_SPAWN, { enemy: e });
      if (tick === 70) for (const e of en) ev.emit(E.ENEMY_ALERT, { enemy: e, position: e.position });
      if (tick % 90 === 15) for (const e of en) ev.emit(E.ENEMY_CAST, { enemy: e, kind: e.type === 'battlemage' ? 'mage_bolt' : e.type === 'wraith' ? 'wraith_bolt' : 'sentinel_shard', origin: e.position.clone(), direction: v3(0, 0, 1) });
      if (tick === 330) {
        const t = en[0];
        ev.emit(E.DAMAGE, { target: t, amount: 20, part: 'body', kind: 'firefly_bolt', position: t.position, killed: false });
        ev.emit(E.HIT_CONFIRM, { target: t, part: 'body', headshot: false, killed: false, amount: 20 });
        ev.emit(E.HIT_CONFIRM, { target: t, part: 'head', headshot: true, killed: false, amount: 40 });
        ev.emit(E.SPELL_IMPACT, { projectile: null, kind: 'starlance_bolt', position: t.position, normal: v3(0, 0, 1), surface: 'flesh', target: t, part: 'head' });
      }
      if (tick === 360) for (const e of en) { e.alive = false; ev.emit(E.KILL, { victim: e, victimType: e.type, killer: pl, weaponId: 'starlance', headshot: e.type === 'battlemage', position: e.position }); ev.emit(E.ENEMY_DEATH, { enemy: e, position: e.position, ragdoll: null }); }
      if (tick === 370) ev.emit('physics:impact', { position: v3(4, 0.2, -12), speed: 6, surface: 'stone', kind: 'ragdoll' });
      if (tick === 380) pl.damage(12, { sourcePosition: v3(pl.position.x + 6, 1.5, pl.position.z), kind: 'mage_bolt' });
      if (tick === 500) ev.emit(E.MISSION_STAGE, { id: 'defend', index: 1, title: '방어', subtitle: '' });
      if (tick === 510) ev.emit(E.OBJECTIVE, { text: '천구의를 지켜라' });
      if (tick === 520) ev.emit(E.SUBTITLE, { speaker: '에블린 바스', text: '버텨라, 등지기.', duration: 3 });
      if (tick === 540) ev.emit(E.SOUND, { name: 'amb_owl', position: v3(10, 8, -20) });
      if (tick === 560) ev.emit(E.SOUND, { name: 'no_such_sound_xyz' });
    },
    assert(ctx) {
      const a = ctx.audio, st = a.stats, by = st.byName, w = ctx.__audioWatch;
      const fs = Object.keys(by).filter((k) => k.startsWith('fs_')).reduce((n, k) => n + by[k], 0);
      const imp = Object.keys(by).filter((k) => k.startsWith('imp_'));
      return [
        { name: '실시간 AudioContext 생성 0', pass: w.created === 0 && a.context === null && a.ready === false, detail: `created=${w.created} ready=${a.ready}` },
        { name: '핸들러 예외 0', pass: st.errors.length === 0, detail: st.errors.join(' | ') || '없음' },
        { name: '무기 3종 발사음 큐', pass: by.wpn_firefly_fire > 0 && by.wpn_starlance_fire > 0 && by.wpn_hailstone_fire > 0, detail: `${by.wpn_firefly_fire}/${by.wpn_starlance_fire}/${by.wpn_hailstone_fire}` },
        { name: '실제 이동 발소리(질주 포함)', pass: fs >= 6 && (by.fs_stone_sprint || 0) + (by.fs_grass_sprint || 0) + (by.fs_wood_sprint || 0) > 0, detail: `footsteps=${fs} ${Object.keys(by).filter((k) => k.startsWith('fs_')).join(',')}` },
        { name: '폭발·이명·충격파 투척', pass: by.exp_shockwave >= 2 && by.exp_orb_small >= 1 && by.pl_tinnitus >= 1 && by.eq_throw === 1, detail: `exp=${by.exp_shockwave}/${by.exp_orb_small} tinnitus=${by.pl_tinnitus}` },
        { name: '표면별 피격음 ≥ 7종', pass: imp.length >= 7, detail: imp.join(',') },
        { name: '재충전 시작·루프·완료·취소', pass: by.wpn_reload_start === 2 && by.wpn_reload_loop === 2 && by.wpn_reload_end === 1 && by.wpn_reload_cancel === 1, detail: `${by.wpn_reload_start}/${by.wpn_reload_loop}/${by.wpn_reload_end}/${by.wpn_reload_cancel}` },
        { name: '적 경보·시전·사망 음성', pass: by.en_mage_alert && by.en_sentinel_roar && by.en_wraith_wail && by.en_mage_cast && by.en_sentinel_slam && by.en_wraith_cast && by.en_mage_death && by.en_sentinel_death && by.en_wraith_death, detail: Object.keys(by).filter((k) => k.startsWith('en_')).join(',') },
        { name: '히트마커·헤드샷·처치 UI', pass: by.ui_hitmarker >= 1 && by.ui_headshot >= 2 && by.ui_kill === 3, detail: `hit=${by.ui_hitmarker} hs=${by.ui_headshot} kill=${by.ui_kill}` },
        { name: '결계 전개 → 유지 루프', pass: by.eq_ward_up === 1 && by.eq_ward_loop === 1, detail: `up=${by.eq_ward_up} loop=${by.eq_ward_loop} down=${by.eq_ward_down || 0}` },
        { name: '단계 전환 → 의식(ritual) 분위기 + 스팅어', pass: a.mood === 'ritual' && by.mus_stinger === 1, detail: `mood=${a.mood}` },
        { name: '자막 → 인장 교신음, 큐 이벤트 재생', pass: by.ui_seal === 1 && by.amb_owl >= 1, detail: '' },
        { name: '알 수 없는 큐는 기록만(예외 없음)', pass: st.unknown.includes('no_such_sound_xyz'), detail: st.unknown.join(',') },
      ];
    },
  },
  {
    name: 'audio_director_state',
    desc: '저체력 심장 박동, 존 잔향 전환, 적 투사체 근접 통과음, 결계 소멸, 분위기 API',
    maxTicks: 1060,
    setup(ctx) {
      base(ctx);
      ctx.flags.godMode = false;
      ctx.__pr = { id: 'p1', kind: 'mage_bolt', position: v3(0.8, 1.6, -30), velocity: v3(0, 0, 30), team: 'enemy', alive: true };
      ctx.__zone0 = ctx.audio.reverb;
    },
    script(tick, s, ctx) {
      const E = ctx.EV, ev = ctx.events, pl = ctx.player;
      if (tick === 10) pl.damage(78, { sourcePosition: v3(pl.position.x, 1.5, pl.position.z - 8), kind: 'mage_bolt' });
      // enemy projectile flying past the player's head along +Z
      if (tick === 20) { const pr = ctx.__pr; pr.position.set(pl.eye.x + 0.9, pl.eye.y, pl.eye.z - 25); ev.emit(E.SPELL_CAST, { projectile: pr, kind: 'mage_bolt', origin: pr.position.clone(), direction: v3(0, 0, 1), team: 'enemy', owner: null }); }
      if (tick > 20 && ctx.__pr.alive) { ctx.__pr.position.z += 30 / 120; if (ctx.__pr.position.z > pl.eye.z + 20) ctx.__pr.alive = false; }
      if (tick === 300) ev.emit(E.ZONE_ENTER, { zone: { id: 'library_test', name: '대도서관', reverb: 'hall' }, previous: null });
      if (tick === 320) ctx.__zone1 = ctx.audio.reverb;
      if (tick === 330) ev.emit(E.ZONE_ENTER, { zone: { id: 'passage_test', name: '필사실 통로', reverb: 'passage' }, previous: 'library_test' });
      if (tick === 340) ctx.__zone2 = ctx.audio.reverb;
      if (tick === 350) ev.emit(E.EQUIP_USE, { kind: 'ward', position: pl.eye.clone(), direction: v3(0, 0, -1) });
      if (tick === 400) { ctx.audio.setMood('combat'); ctx.__m1 = ctx.audio.mood; ctx.audio.setMood('night'); ctx.__m2 = ctx.audio.mood; }
      if (tick === 420) ev.emit(E.MISSION_COMPLETE, { time: 100, kills: 10 });
    },
    assert(ctx) {
      const a = ctx.audio, by = a.stats.byName;
      return [
        { name: '체력 22 → 심장 박동 반복(재생 후 멈춤)', pass: (by.pl_heartbeat || 0) >= 4 && (ctx.player.health < 40 || a.debug().lowHealth === 0), detail: `beats=${by.pl_heartbeat || 0} hp=${ctx.player.health.toFixed(0)}` },
        { name: '피격음 + 방향 패닝', pass: by.pl_hurt >= 1, detail: '' },
        { name: '적 투사체 근접 통과음 1회', pass: by.proj_flyby === 1, detail: `flyby=${by.proj_flyby || 0}` },
        { name: '존 잔향 전환 hall → passage', pass: ctx.__zone1 === 'hall' && ctx.__zone2 === 'passage', detail: `${ctx.__zone0} → ${ctx.__zone1} → ${ctx.__zone2}` },
        { name: '결계 수명 종료 → 소멸음', pass: by.eq_ward_down === 1, detail: `down=${by.eq_ward_down || 0}` },
        { name: 'setMood 별칭(night→explore), 완료 → victory 고정', pass: ctx.__m1 === 'combat' && ctx.__m2 === 'explore' && a.mood === 'victory' && by.mus_complete === 1, detail: `${ctx.__m1}/${ctx.__m2}/${a.mood}` },
        { name: '예외 0', pass: a.stats.errors.length === 0, detail: a.stats.errors.join(' | ') || '없음' },
      ];
    },
  },
  {
    name: 'audio_offline_render',
    desc: '오프라인 렌더(OfflineAudioContext 48 kHz 스테레오): 결정론·피크 ≤ −1 dBFS·DC≈0, 카탈로그 무결성',
    maxTicks: 4,
    setup(ctx) { base(ctx); },
    async assert(ctx) {
      const a = ctx.audio;
      const names = a.listSounds();
      const bad = names.filter((n) => { const d = a.describe(n); return !d || !d.desc || !(d.dur > 0) || !d.bus; });
      const out = [];
      out.push({ name: `카탈로그 ${names.length}종, 설명·버스·길이 완비`, pass: names.length >= 70 && bad.length === 0, detail: bad.join(',') || 'ok' });
      const stat = (r) => {
        let pk = 0, dc = 0, n = 0, pi = 0;
        for (const c of r.channels) for (let i = 0; i < c.length; i++) { const v = c[i]; if (Math.abs(v) > pk) { pk = Math.abs(v); pi = i; } dc += v; n++; }
        return { peakDb: 20 * Math.log10(pk + 1e-12), dc: dc / n, attackMs: pi / r.sampleRate * 1000 };
      };
      for (const name of ['wpn_firefly_fire', 'imp_stone', 'ui_hitmarker']) {
        const r1 = await a.renderOffline(name);
        const r2 = await a.renderOffline(name);
        const s1 = stat(r1);
        // reproducible to float rounding (SIMD paths may differ by 1 ulp between renders)
        let same = r1.channels[0].length === r2.channels[0].length, maxd = 0;
        for (let i = 0; same && i < r1.channels[0].length; i++) maxd = Math.max(maxd, Math.abs(r1.channels[0][i] - r2.channels[0][i]));
        if (maxd > 1e-5) same = false;
        out.push({ name: `${name}: 48k 스테레오, 피크 ${s1.peakDb.toFixed(1)} dBFS, 어택 ${s1.attackMs.toFixed(1)} ms, 결정론`, pass: r1.sampleRate === 48000 && r1.channels.length === 2 && s1.peakDb <= -0.99 && s1.peakDb > -6 && Math.abs(s1.dc) < 1e-3 && s1.attackMs < 15 && same, detail: `dc=${s1.dc.toExponential(1)} Δmax=${maxd.toExponential(1)}` });
      }
      out.push({ name: '실시간 컨텍스트 없음', pass: a.context === null, detail: '' });
      return out;
    },
  },
];
