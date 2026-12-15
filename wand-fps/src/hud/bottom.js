// OWNER: hud. Bottom band: rotating minimap + zone name + health bar
// (bottom-left), weapon panel with mana charges and channelling progress,
// and equipment slots with radial cooldown rings (bottom-right).
import { el, svg, svgIcon, css, txt, attr, fade, keycap, r2 } from './dom.js';
import { C, FONT, STRINGS, EQUIPMENT, clamp, smooth, easeOutCubic } from './theme.js';
import { EQUIP_ICON, FLAME_ICON, MANA_ICON, WEAPON_ICON } from './icons.js';

const MM = 212, MM_R = 18, PPM = 2.75;          // minimap logical size, corner radius, px per metre
const DEG = 180 / Math.PI;

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath();
}

/** Point on the boundary of a centred square of half-size h in screen direction a (clockwise from up). */
function edgePoint(a, h) {
  const s = Math.sin(a), c = -Math.cos(a);
  const t = h / Math.max(Math.abs(s), Math.abs(c), 1e-6);
  return [s * t, c * t];
}

const vx = (v) => v.x;
const vz = (v) => (v.z != null ? v.z : v.y);

export function createBottom(S, A) {
  const { ctx } = S;

  // =================================================================== minimap
  const mm = el('div', 'wh-mm', A.bl);
  const zoneRow = el('div', 'wh-mm-z', mm);
  el('span', 'wh-rule r', zoneRow);
  const zoneText = el('span', '', zoneRow, '');
  const cv = el('canvas', '', mm);
  const g = cv.getContext('2d');
  let cvScale = 0;

  // health
  const hp = el('div', 'wh-hp', mm);
  svgIcon('0 0 16 16', FLAME_ICON, '', hp);
  const hpBar = el('div', 'wh-hp-bar', hp);
  const hpGhost = el('div', 'wh-hp-ghost', hpBar);
  const hpFill = el('div', 'wh-hp-fill', hpBar);
  el('div', 'wh-hp-seg', hpBar);
  const hpNum = el('span', 'wh-hp-n', hp, '100');
  const HPS = { ghost: 1, ghostHoldT: 0, last: 1 };

  function zoneName() {
    const w = ctx.world;
    if (!w) return '';
    let id = S.zoneId;
    if (!id && w.getZone) { try { id = w.getZone(ctx.player.position); } catch (e) { id = null; } }
    const z = (w.zones || []).find((q) => q.id === id);
    return z ? z.name : '';
  }

  function drawMinimap() {
    const k = S.scale * S.dpr;
    if (k !== cvScale) { cvScale = k; cv.width = Math.round(MM * k); cv.height = Math.round(MM * k); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    const cx = MM / 2, cy = MM / 2;
    const pl = ctx.player, yaw = pl.yaw, px = pl.position.x, pz = pl.position.z;
    const map = S.minimap();

    g.save();
    roundRect(g, 1, 1, MM - 2, MM - 2, MM_R);
    g.clip();
    // backdrop
    g.fillStyle = 'rgba(8,11,18,0.72)'; g.fillRect(0, 0, MM, MM);
    const rg = g.createRadialGradient(cx, cy, 10, cx, cy, MM * 0.72);
    rg.addColorStop(0, 'rgba(46,58,84,0.32)'); rg.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = rg; g.fillRect(0, 0, MM, MM);

    // world layer
    g.save();
    g.translate(cx, cy); g.rotate(yaw); g.scale(PPM, PPM); g.translate(-px, -pz);
    // grid (world aligned, 8 m)
    const reach = MM / PPM;
    g.lineWidth = 1 / PPM;
    g.strokeStyle = 'rgba(200,214,240,0.06)';
    g.beginPath();
    const gx0 = Math.floor((px - reach) / 8) * 8, gz0 = Math.floor((pz - reach) / 8) * 8;
    for (let x = gx0; x <= px + reach; x += 8) { g.moveTo(x, pz - reach); g.lineTo(x, pz + reach); }
    for (let z = gz0; z <= pz + reach; z += 8) { g.moveTo(px - reach, z); g.lineTo(px + reach, z); }
    g.stroke();
    // zone floors
    const zones = (map && Array.isArray(map.zones) && map.zones.length ? map.zones : (ctx.world && ctx.world.zones)) || [];
    for (const z of zones) {
      if (!z || !z.min || !z.max) continue;
      const cur = z.id && z.id === S.zoneId;
      g.fillStyle = cur ? 'rgba(239,231,211,0.075)' : 'rgba(239,231,211,0.04)';
      g.fillRect(vx(z.min), vz(z.min), vx(z.max) - vx(z.min), vz(z.max) - vz(z.min));
    }
    // walls
    const walls = map && map.walls;
    if (walls && walls.length) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i < walls.length; i++) { const w = walls[i]; g.moveTo(w[0], w[1]); g.lineTo(w[2], w[3]); }
      g.lineWidth = 4.6 / PPM; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.stroke();
      g.lineWidth = 1.9 / PPM; g.strokeStyle = 'rgba(232,220,192,0.82)'; g.stroke();
    }
    g.restore();

    // view cone
    const vfov = (ctx.render.camera.fov || 72) / DEG;
    const hf = 2 * Math.atan(Math.tan(vfov / 2) * (ctx.render.camera.aspect || 16 / 9));
    const cone = g.createRadialGradient(cx, cy, 4, cx, cy, 96);
    cone.addColorStop(0, 'rgba(239,231,211,0.26)'); cone.addColorStop(1, 'rgba(239,231,211,0)');
    g.fillStyle = cone;
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 96, -Math.PI / 2 - hf / 2, -Math.PI / 2 + hf / 2); g.closePath(); g.fill();

    // local transform helper: world -> minimap px
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const toMap = (wx, wz) => {
      const dx = wx - px, dz = wz - pz;
      return [cx + (dx * cs - dz * sn) * PPM, cy + (dx * sn + dz * cs) * PPM];
    };

    // enemies
    const now = ctx.time.t;
    for (const e of S.enemyList()) {
      const a = Math.max(S.revealAlpha(e, now), S.visibleAlpha(e));
      if (a <= 0.01) continue;
      const [x, y] = toMap(e.position.x, e.position.z);
      if (x < 6 || y < 6 || x > MM - 6 || y > MM - 6) continue;
      g.globalAlpha = a;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.beginPath(); g.arc(x, y, 5.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ff4433'; g.beginPath(); g.arc(x, y, 3.9, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,190,170,0.9)'; g.beginPath(); g.arc(x - 1, y - 1, 1.3, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;

    // objective
    const o = S.objective;
    if (o && o.target) {
      let [x, y] = toMap(o.target.x, o.target.z);
      const dx = x - cx, dy = y - cy, h = MM / 2 - 13;
      const outside = Math.max(Math.abs(dx), Math.abs(dy)) > h;
      if (outside) {
        const a = Math.atan2(dx, -dy);
        const [ex, ey] = edgePoint(a, h);
        x = cx + ex; y = cy + ey;
      }
      const r = outside ? 5.5 : 7;
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
      g.fillStyle = 'rgba(10,12,18,0.7)'; g.fill(); g.strokeStyle = C.goldHi; g.stroke();
      const r2_ = r * 0.45;
      g.beginPath(); g.moveTo(x, y - r2_); g.lineTo(x + r2_, y); g.lineTo(x, y + r2_); g.lineTo(x - r2_, y); g.closePath();
      g.fillStyle = C.goldHi; g.fill();
    }

    // player arrow
    g.save();
    g.translate(cx, cy);
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6.8, 7); g.lineTo(0, 3.4); g.lineTo(-6.8, 7); g.closePath();
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineJoin = 'round'; g.stroke();
    g.fillStyle = '#fbf3df'; g.fill();
    g.restore();
    g.restore(); // clip

    // frame + ornaments
    roundRect(g, 0.5, 0.5, MM - 1, MM - 1, MM_R);
    g.lineWidth = 1; g.strokeStyle = 'rgba(220,188,120,0.5)'; g.stroke();
    roundRect(g, 3.5, 3.5, MM - 7, MM - 7, MM_R - 3);
    g.strokeStyle = 'rgba(239,231,211,0.08)'; g.stroke();
    g.fillStyle = C.goldHi;
    const orn = (x, y) => { g.beginPath(); g.moveTo(x, y - 3); g.lineTo(x + 3, y); g.lineTo(x, y + 3); g.lineTo(x - 3, y); g.closePath(); g.fill(); };
    orn(cx, 0.5); orn(cx, MM - 0.5); orn(0.5, cy); orn(MM - 0.5, cy);

    // north marker on the rim
    const head = S.heading();
    const na = -head / DEG;
    const [nx, ny] = edgePoint(na, MM / 2 - 12);
    const mx = cx + nx, my = cy + ny;
    g.fillStyle = 'rgba(8,10,16,0.85)'; g.beginPath(); g.arc(mx, my, 8.5, 0, Math.PI * 2); g.fill();
    g.lineWidth = 1; g.strokeStyle = 'rgba(243,217,154,0.8)'; g.stroke();
    g.font = `700 10px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = C.goldHi; g.fillText(STRINGS.north, mx, my + 0.5);
  }

  function updateHealth(dt) {
    const pl = ctx.player;
    const f = pl.maxHealth > 0 ? clamp(pl.health / pl.maxHealth, 0, 1) : 0;
    if (f < HPS.last - 1e-4) HPS.ghostHoldT = ctx.time.t + 0.45;
    if (f > HPS.ghost) HPS.ghost = f;
    if (ctx.time.t > HPS.ghostHoldT) HPS.ghost += (f - HPS.ghost) * (1 - Math.exp(-dt * 5));
    HPS.last = f;
    css(hpFill, 'width', `${r2(f * 100)}%`);
    css(hpGhost, 'left', `${r2(f * 100)}%`);
    css(hpGhost, 'width', `${r2(Math.max(0, HPS.ghost - f) * 100)}%`);
    let col;
    if (f > 0.5) col = pl.regenerating ? 'linear-gradient(90deg, #d8e6ff, #f6f1e6)' : 'linear-gradient(90deg, #cfc6b0, #f6f1e6)';
    else if (f > 0.25) col = 'linear-gradient(90deg, #c98a3a, #f0bd68)';
    else col = 'linear-gradient(90deg, #8e130c, #ff4a36)';
    css(hpFill, 'background', col);
    txt(hpNum, String(Math.ceil(f * (pl.maxHealth || 100))));
    css(hpNum, 'color', f > 0.25 ? C.parch : '#ff7a64');
  }

  // =================================================================== weapon panel
  const wp = el('div', 'wh-wpn', A.br);
  const eq = el('div', 'wh-eq', wp);
  const slots = EQUIPMENT.map((d) => {
    const s = el('div', 'wh-eqs', eq);
    const ring = svg('svg', { class: 'ring', viewBox: '0 0 46 46' }, s);
    svg('circle', { cx: 23, cy: 23, r: 19, fill: 'rgba(8,10,16,0.55)' }, ring);
    svg('circle', { cx: 23, cy: 23, r: 20.5, fill: 'none', stroke: 'rgba(239,231,211,0.16)', 'stroke-width': 2 }, ring);
    const CIRC = 2 * Math.PI * 20.5;
    const prog = svg('circle', { cx: 23, cy: 23, r: 20.5, fill: 'none', stroke: C.gold, 'stroke-width': 2.2,
      'stroke-dasharray': `${r2(CIRC)} ${r2(CIRC)}`, 'stroke-dashoffset': 0, transform: 'rotate(-90 23 23)', 'stroke-linecap': 'butt' }, ring);
    const flash = svg('circle', { cx: 23, cy: 23, r: 22, fill: 'none', stroke: C.goldHi, 'stroke-width': 1.4, opacity: 0 }, ring);
    const ic = svgIcon('0 0 48 48', EQUIP_ICON[d.kind], 'ic', s);
    ic.setAttribute('fill', 'none'); ic.setAttribute('stroke', 'currentColor');
    const n = el('span', 'n', s, '');
    const cd = el('span', 'cd', s, '');
    const lb = el('div', 'lb', s);
    keycap(d.key, lb);
    el('span', '', lb, d.label);
    return { d, s, prog, flash, ic, n, cd, CIRC, max: 0, readyT: -99, useT: -99 };
  });
  ctx.events.on(ctx.EV.EQUIP_READY, (p) => { const s = slots.find((q) => q.d.kind === p.kind); if (s) s.readyT = ctx.time.t; });
  ctx.events.on(ctx.EV.EQUIP_USE, (p) => { const s = slots.find((q) => q.d.kind === p.kind); if (s) s.useT = ctx.time.t; });

  function updateEquip() {
    const t = ctx.time.t;
    for (const s of slots) {
      const e = S.equipment(s.d.kind);
      if (!e) { fade(s.s, 0.35); continue; }
      fade(s.s, 1);
      const cd = Math.max(0, +e.cooldown || 0);
      const maxCd = +(e.cooldownMax || e.cooldownTotal || e.maxCooldown || 0);
      if (cd <= 0.0001) s.max = 0; else if (cd > s.max) s.max = cd;
      const total = maxCd > 0 ? maxCd : s.max;
      const charges = e.charges;
      const ready = charges != null ? charges > 0 : (e.ready !== false && cd <= 0);
      const frac = cd > 0 && total > 0 ? clamp(1 - cd / total, 0, 1) : 1;
      const active = !!e.active;
      attr(s.prog, 'stroke-dashoffset', r2(s.CIRC * (1 - (ready && cd <= 0 ? 1 : frac))));
      attr(s.prog, 'stroke', active ? C.arcane : ready ? C.goldHi : 'rgba(239,231,211,0.75)');
      css(s.ic, 'color', active ? C.arcane : ready ? C.parch : 'rgba(239,231,211,0.3)');
      txt(s.n, charges != null && charges > 1 ? String(charges) : '');
      if (!ready && cd > 0) { txt(s.cd, cd >= 10 ? String(Math.ceil(cd)) : (Math.ceil(cd * 10) / 10).toFixed(1)); fade(s.cd, 1); }
      else fade(s.cd, 0);
      const fl = t - s.readyT;
      if (fl >= 0 && fl < 0.55) {
        const u = fl / 0.55;
        attr(s.flash, 'opacity', r2((1 - u) * 0.95));
        attr(s.flash, 'r', r2(21 + u * 6));
      } else attr(s.flash, 'opacity', 0);
      const pu = t - s.useT;
      css(s.s, 'transform', pu >= 0 && pu < 0.25 ? `scale(${r2(1 + 0.14 * (1 - easeOutCubic(pu / 0.25)))})` : 'none');
    }
  }

  const wn = el('div', 'wh-wn', wp);
  const wnClass = el('span', 'c', wn, '');
  const wnName = el('span', 'n', wn, '');
  const wc = el('div', 'wh-wc', wp);
  const wIcon = svgIcon('0 0 96 24', '', 'wic', wc);
  wIcon.setAttribute('fill', 'currentColor');
  let wIconId = '';
  const big = el('span', 'big', wc, '0');
  el('span', 'sep', wc);
  const side = el('div', 'side', wc);
  const maxEl = el('span', 'max', side, '0');
  const lbl = el('span', 'lbl', side);
  svgIcon('0 0 12 16', MANA_ICON, '', lbl);
  el('span', '', lbl, STRINGS.mana);
  const pips = el('div', 'wh-pips', wp);
  let pipList = [], pipKey = '';
  const rl = el('div', 'wh-rl', wp);
  const rlText = el('span', '', rl, STRINGS.reloading);
  const rlBar = el('div', 'wh-rl-bar', rl);
  const rlFill = el('div', 'wh-rl-fill', rlBar);
  let equipT = -99;
  ctx.events.on(ctx.EV.WEAPON_EQUIP, () => { equipT = ctx.time.t; });

  function rebuildPips(w) {
    const per = Math.max(1, Math.ceil(w.max / 40));
    const n = Math.ceil(w.max / per);
    const key = `${w.id}:${n}:${per}`;
    if (key === pipKey) return per;
    pipKey = key;
    pips.textContent = '';
    pips.className = 'wh-pips ' + (w.info.pips || 'slim');
    pipList = [];
    for (let i = 0; i < n; i++) pipList.push(el('i', 'wh-pip', pips));
    return per;
  }

  function updateWeapon() {
    const w = S.weapon();
    if (!w) { fade(wn, 0); fade(wc, 0); fade(pips, 0); css(rl, 'opacity', '0'); return; }
    fade(wn, 1); fade(wc, 1); fade(pips, 1);
    const age = ctx.time.t - equipT;
    txt(wnName, `「${w.info.name}」`);
    if (wIconId !== w.id) { wIconId = w.id; wIcon.innerHTML = WEAPON_ICON[w.id] || ''; }
    txt(wnClass, w.info.cls || '');
    css(wnName, 'textShadow', age < 1.2 ? `0 1px 2px rgba(0,0,0,0.85), 0 0 ${r2(18 * (1 - smooth(0, 1.2, age)))}px rgba(243,217,154,${r2(0.9 * (1 - smooth(0, 1.2, age)))})` : '');
    txt(big, String(Math.max(0, Math.floor(w.charges))));
    txt(maxEl, `/ ${w.max}`);
    const frac = w.max > 0 ? w.charges / w.max : 1;
    const low = frac <= 0.25;
    css(big, 'color', w.charges <= 0 ? C.blood : low ? C.ember : C.parch);
    css(wc, 'transform', age >= 0 && age < 0.3 ? `translateY(${r2(8 * (1 - easeOutCubic(age / 0.3)))}px)` : 'none');
    const per = rebuildPips(w);
    const rel = w.reloading ? w.reload01 : -1;
    const refill = rel >= 0 ? Math.floor((w.max * clamp(rel, 0, 1)) / per) : -1;
    const lit = Math.ceil(w.charges / per);
    for (let i = 0; i < pipList.length; i++) {
      // pips drain right-to-left (index 0 = left)
      const on = i < lit;
      const cls = on ? (low ? 'wh-pip low' : 'wh-pip') : (i < refill ? 'wh-pip fill' : 'wh-pip off');
      if (pipList[i].className !== cls) pipList[i].className = cls;
    }
    // the channelling row keeps its layout slot (no panel jump when a reload starts)
    if (w.reloading) {
      css(rl, 'opacity', '1');
      css(rlFill, 'width', `${r2(clamp(w.reload01, 0, 1) * 100)}%`);
    } else css(rl, 'opacity', '0');
  }

  return {
    update(dt) { updateHealth(dt); updateEquip(); updateWeapon(); txt(zoneText, zoneName()); fade(zoneRow, zoneText.textContent ? 1 : 0); },
    draw() { drawMinimap(); },
  };
}
