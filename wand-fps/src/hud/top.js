// OWNER: hud. Top band: objective panel (top-left), compass strip with
// objective/enemy markers (top-centre), notifications (under the compass)
// and the kill feed (top-right).
import { el, svgIcon, css, txt, fade, r2 } from './dom.js';
import { C, FONT, STRINGS, WEAPONS, ENEMIES, PLAYER_NAME, clamp, smooth, easeOutCubic, wrapDeg } from './theme.js';
import { WEAPON_ICON, HEADSHOT_ICON, OBJECTIVE_ICON } from './icons.js';

const CMP_W = 600, CMP_H = 74, CMP_RANGE = 80;           // ±degrees visible
const PX_PER_DEG = (CMP_W / 2 - 20) / CMP_RANGE;

const CARDINAL = { 0: STRINGS.north, 90: STRINGS.east, 180: STRINGS.south, 270: STRINGS.west };
const INTER = { 45: STRINGS.northEast, 135: STRINGS.southEast, 225: STRINGS.southWest, 315: STRINGS.northWest };

export function createTop(S, A) {
  const { ctx } = S;

  // =================================================================== objective
  const tlCol = el('div', 'wh-tlcol', A.tl);
  const obj = el('div', 'wh-obj', tlCol);
  const objK = el('div', 'wh-obj-k', obj);
  el('span', 'wh-rule', objK);
  const objKText = el('span', '', objK, '');
  const objTag = el('span', 'tag', objK, STRINGS.newObjective);
  const objRow = el('div', 'wh-obj-row', obj);
  const objGlow = el('div', 'wh-obj-glow', objRow);
  svgIcon('0 0 24 24', OBJECTIVE_ICON, '', objRow);
  const objText = el('div', 'wh-obj-t', objRow, '');
  const objP = el('div', 'wh-obj-p', obj);
  const objBar = el('div', 'wh-obj-bar', objP);
  const objFill = el('div', 'wh-obj-fill', objBar);
  const objPct = el('span', 'wh-obj-pct', objP, '');

  function updateObjective() {
    const o = S.objective;
    if (!o || !o.text) { fade(obj, 0); return; }
    const age = ctx.time.t - o.t0;
    fade(obj, smooth(0, 0.25, age));
    txt(objKText, S.stageLabel || '임무');
    txt(objText, o.text);
    css(objRow, 'transform', `translateX(${r2(-14 * (1 - easeOutCubic(age / 0.35)))}px)`);
    fade(objGlow, 1 - smooth(0.2, 2.4, age));
    fade(objTag, age < 3.2 ? 1 - smooth(2.6, 3.2, age) : 0);
    if (o.progress == null) fade(objP, 0);
    else {
      fade(objP, 1);
      const p = clamp(o.progress, 0, 1);
      css(objFill, 'width', `${r2(p * 100)}%`);
      txt(objPct, `${Math.round(p * 100)}%`);
    }
  }

  // =================================================================== compass
  const cmp = el('div', 'wh-cmp', A.tc);
  const cv = el('canvas', '', cmp);
  const g = cv.getContext('2d');
  let cvScale = 0;

  function drawDiamond(x, y, r, fill, stroke) {
    g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.stroke(); }
  }

  function drawCompass() {
    const k = S.scale * S.dpr;
    if (k !== cvScale) { cvScale = k; cv.width = Math.round(CMP_W * k); cv.height = Math.round(CMP_H * k); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    const cx = CMP_W / 2;
    const head = S.heading();
    const TOP = 22, BASE = 46;

    // band
    const band = g.createLinearGradient(0, 0, CMP_W, 0);
    band.addColorStop(0, 'rgba(8,10,16,0)'); band.addColorStop(0.18, 'rgba(8,10,16,0.42)');
    band.addColorStop(0.82, 'rgba(8,10,16,0.42)'); band.addColorStop(1, 'rgba(8,10,16,0)');
    g.fillStyle = band; g.fillRect(0, TOP, CMP_W, BASE - TOP);
    const line = g.createLinearGradient(0, 0, CMP_W, 0);
    line.addColorStop(0, 'rgba(220,188,120,0)'); line.addColorStop(0.5, 'rgba(220,188,120,0.75)'); line.addColorStop(1, 'rgba(220,188,120,0)');
    g.fillStyle = line; g.fillRect(0, BASE, CMP_W, 1);

    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 3; g.shadowOffsetY = 1;
    const start = Math.ceil((head - CMP_RANGE) / 5) * 5;
    for (let b = start; b <= head + CMP_RANGE; b += 5) {
      const off = b - head;
      const x = cx + off * PX_PER_DEG;
      const bb = ((b % 360) + 360) % 360;
      const edge = 1 - smooth(CMP_RANGE * 0.62, CMP_RANGE, Math.abs(off));
      if (edge <= 0.01) continue;
      const centerDim = 1 - 0.55 * (1 - smooth(4, 14, Math.abs(off)));    // keep the centre clear for the pointer
      if (CARDINAL[bb] != null) {
        const isN = bb === 0;
        g.globalAlpha = edge;
        g.font = `700 ${isN ? 15 : 13.5}px ${FONT}`;
        g.fillStyle = isN ? C.goldHi : C.parch;
        g.fillText(CARDINAL[bb], x, 31);
        g.fillStyle = isN ? C.goldHi : 'rgba(239,231,211,0.95)';
        g.fillRect(Math.round(x) - 1, BASE - 7, 2, 7);
      } else if (INTER[bb] != null) {
        g.globalAlpha = edge * 0.85;
        g.font = `600 10.5px ${FONT}`;
        g.fillStyle = C.parchDim;
        g.fillText(INTER[bb], x, 31.5);
        g.fillStyle = 'rgba(239,231,211,0.75)';
        g.fillRect(Math.round(x - 0.5), BASE - 6, 1, 6);
      } else if (bb % 15 === 0) {
        g.globalAlpha = edge * 0.75 * centerDim;
        g.font = `500 10px ${FONT}`;
        g.fillStyle = 'rgba(239,231,211,0.78)';
        g.fillText(String(bb), x, 31.5);
        g.fillStyle = 'rgba(239,231,211,0.6)';
        g.fillRect(Math.round(x - 0.5), BASE - 5, 1, 5);
      } else {
        g.globalAlpha = edge * 0.55;
        g.fillStyle = 'rgba(239,231,211,0.55)';
        g.fillRect(Math.round(x - 0.5), BASE - 3, 1, 3);
      }
    }
    g.globalAlpha = 1;

    // enemy reveal marks (red) — revealed by casting
    const now = ctx.time.t;
    for (const e of S.enemyList()) {
      const rv = S.revealAlpha(e, now);
      if (rv <= 0.01) continue;
      const off = wrapDeg(S.bearing(e.position) - head);
      if (Math.abs(off) > CMP_RANGE - 4) continue;
      const x = cx + off * PX_PER_DEG;
      g.globalAlpha = rv * (1 - smooth(CMP_RANGE * 0.7, CMP_RANGE, Math.abs(off)));
      g.fillStyle = '#ff4a34';
      g.beginPath(); g.moveTo(x - 5, TOP + 1); g.lineTo(x + 5, TOP + 1); g.lineTo(x, TOP + 8); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;

    // objective marker
    const o = S.objective;
    if (o && o.target) {
      const off = wrapDeg(S.bearing(o.target) - head);
      const clamped = Math.abs(off) > CMP_RANGE - 6;
      const x = cx + clamp(off, -(CMP_RANGE - 6), CMP_RANGE - 6) * PX_PER_DEG;
      const dist = S.distanceTo(o.target);
      g.lineWidth = 1.6;
      drawDiamond(x, 56, 7, 'rgba(10,12,18,0.6)', C.goldHi);
      drawDiamond(x, 56, 3.2, C.goldHi, null);
      if (clamped) {
        const s = Math.sign(off);
        g.fillStyle = C.goldHi;
        g.beginPath(); g.moveTo(x + s * 15, 56); g.lineTo(x + s * 10, 51.5); g.lineTo(x + s * 10, 60.5); g.closePath(); g.fill();
      }
      g.font = `600 10.5px ${FONT}`; g.fillStyle = C.parch;
      g.fillText(`${Math.round(dist)}${STRINGS.metres}`, x, 70);
    }

    // centre pointer + heading readout
    g.fillStyle = C.goldHi;
    g.beginPath(); g.moveTo(cx - 5, 13); g.lineTo(cx + 5, 13); g.lineTo(cx, 19); g.closePath(); g.fill();
    g.font = `700 11px ${FONT}`; g.fillStyle = C.parch;
    g.fillText(String(Math.round(((head % 360) + 360) % 360) % 360).padStart(3, '0'), cx, 6);
    g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
  }

  // =================================================================== notifications
  const notesBox = el('div', 'wh-notes', tlCol);
  const notes = [];
  function addNote(text) {
    const n = el('div', 'wh-note', notesBox);
    el('i', '', n);
    el('span', '', n, text);
    el('span', 'wh-rule r', n);
    notes.push({ n, t0: ctx.time.t });
    while (notes.length > 3) notes.shift().n.remove();
  }
  function updateNotes() {
    const t = ctx.time.t;
    for (let i = notes.length - 1; i >= 0; i--) {
      const it = notes[i], age = t - it.t0;
      if (age > 3.6) { it.n.remove(); notes.splice(i, 1); continue; }
      fade(it.n, smooth(0, 0.15, age) * (1 - smooth(3.0, 3.6, age)));
      css(it.n, 'transform', `translateX(${r2(-16 * (1 - easeOutCubic(age / 0.3)))}px)`);
    }
  }

  // =================================================================== kill feed
  const feed = el('div', 'wh-feed', A.tr);
  const rows = [];
  const ROW_H = 30, LIFE = 5.5;

  function nameOf(actor, typeHint) {
    if (S.isPlayer(actor)) return PLAYER_NAME;
    const type = typeHint || (actor && actor.type);
    return ENEMIES[type] || (actor && actor.name) || '알 수 없음';
  }

  function addKill(p) {
    const playerKill = S.isPlayer(p.killer);
    const playerDied = S.isPlayer(p.victim);
    const row = el('div', 'wh-kf' + (playerKill ? '' : ' enemy'), feed);
    if (p.killer) el('span', 'a' + (playerKill ? '' : ' enemy'), row, nameOf(p.killer));
    const wid = p.weaponId || (p.killer && p.killer.weaponId);
    const w = el('span', 'w', row);
    if (wid && WEAPON_ICON[wid]) svgIcon('0 0 96 24', WEAPON_ICON[wid], '', w).setAttribute('fill', 'currentColor');
    const wname = (WEAPONS[wid] && WEAPONS[wid].name) || (wid ? '' : (p.kind === 'explosion' || p.kind === 'shockwave_orb' ? '충격파' : '주문'));
    if (wname) el('span', '', w, wname);
    if (p.headshot) svgIcon('0 0 24 24', HEADSHOT_ICON, 'hs', row);
    el('span', 'v' + (playerDied ? ' ally' : ''), row, nameOf(p.victim, p.victimType));
    rows.unshift({ n: row, t0: ctx.time.t, y: -ROW_H * 0.6 });
    while (rows.length > 6) rows.pop().n.remove();
  }

  function updateFeed(dt) {
    const t = ctx.time.t;
    const k = 1 - Math.exp(-dt * 16);
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i], age = t - r.t0;
      if (age > LIFE || i >= 5) {
        if (age > LIFE) { r.n.remove(); rows.splice(i, 1); continue; }
      }
      r.y += (i * ROW_H - r.y) * k;
      const slide = 34 * (1 - easeOutCubic(age / 0.2));
      css(r.n, 'transform', `translate(${r2(slide)}px, ${r2(r.y)}px)`);
      let a = smooth(0, 0.12, age) * (1 - smooth(LIFE - 0.6, LIFE, age));
      if (i >= 5) a *= 0;
      fade(r.n, a);
    }
  }

  return {
    addNote, addKill,
    update(dt) { updateObjective(); updateNotes(); updateFeed(dt); },
    draw() { drawCompass(); },
    debug() {
      return {
        killfeed: rows.map((r) => r.n.textContent.replace(/\s+/g, ' ').trim()),
        notes: notes.map((n) => n.n.textContent.replace(/\s+/g, ' ').trim()),
        objective: S.objective ? { text: S.objective.text, progress: S.objective.progress } : null,
      };
    },
  };
}
