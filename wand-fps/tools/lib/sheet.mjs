// Labelled contact sheets and motion charts for strip.mjs / record.mjs.
import { blank, blit, resize } from './png.mjs';
import { text, textWidth, box, line, disc, wrap, crop, ramp, CHAR_W } from './draw.mjs';
import { eventLabel } from './clips.mjs';

const BG = [18, 19, 22, 255], BAND = [30, 32, 37], INK = [236, 236, 232], DIM = [150, 153, 160], EVENT = [255, 214, 92];
const PHASE = { windup: [86, 150, 255], active: [255, 92, 60], recover: [120, 124, 132], hold: [90, 210, 130], idle: [58, 61, 68] };
const phaseCol = (a) => (!a || a.id === 'idle' ? PHASE.idle : PHASE[a.phase] || PHASE.idle);
const TRACK = { tip: null, base: [150, 200, 255], guard: [255, 170, 240], palmL: [110, 230, 255], palmR: [255, 190, 120] };
export const SPEED_MAX = 180;                       // px per frame (720-high frame) that maps to red
export const sign = (ms) => `${ms < 0 ? '-' : '+'}${Math.abs(ms).toFixed(1).replace(/\.0$/, '')}`;
const tag = (f) => `f${f < 0 ? '-' : '+'}${String(Math.abs(f)).padStart(2, '0')}`;

/** Px per frame of each track, in a 720-high frame. Adds rec.speed. */
export function addSpeeds(recs) {
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i], q = recs[i - 1], sp = {};
    if (q) for (const k in r.pts) if (r.pts[k] && q.pts[k]) sp[k] = Math.round(Math.hypot(r.pts[k][0] - q.pts[k][0], r.pts[k][1] - q.pts[k][1]) * 10) / 10;
    r.speed = sp;
  }
}

/** Numbers a critic asks for first. All pixels in a 1280x720-equivalent frame. */
export function summarise(recs, aspect, every = 1) {
  const W = 720 * aspect, H = 720, F = 1000 / 60, out = {};
  const f0 = recs.findIndex((r) => r.ms >= 0);
  for (const k of ['tip', 'guard', 'palmL', 'palmR']) {
    if (!recs.some((r) => r.pts[k])) continue;
    let len = 0, peak = 0, peakMs = 0, off = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, near = 0;
    for (const r of recs) {
      const p = r.pts[k], s = r.speed[k] || 0;
      if (r.ms >= 0) { len += s; if (s > peak) { peak = s; peakMs = r.ms; } }
      if (!p || p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H) { off++; continue; }
      x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]);
      const rad = Math.tan(6 * Math.PI / 180) / Math.tan(r.cam.fov * Math.PI / 360) * H / 2;
      if (Math.hypot(p[0] - W / 2, p[1] - H / 2) < rad) near++;
    }
    const idle = recs.slice(0, Math.max(0, f0)).map((r) => r.speed[k] || 0).filter(Boolean);
    out[k] = {
      firstFramePx: f0 >= 0 ? recs[f0].speed[k] ?? null : null, idlePx: idle.length ? +(idle.reduce((a, b) => a + b, 0) / idle.length).toFixed(1) : 0,
      peakPx: peak, peakMs, pathPx: Math.round(len), offScreenMs: Math.round(off * F), within6degMs: Math.round(near * F),
      box: x1 >= x0 ? [x0, y0, x1, y1].map(Math.round) : null,
    };
  }
  if (f0 >= 0) {
    const c0 = recs[Math.max(0, f0 - 1)].cam, best = { yaw: 0, pitch: 0, roll: 0, fov: 0 }, at = {};
    for (const r of recs.slice(f0)) for (const k in best) { const d = r.cam[k] - c0[k]; if (Math.abs(d) > Math.abs(best[k])) { best[k] = +d.toFixed(2); at[k] = r.ms; } }
    out.camera = { from: c0, largest: best, atMs: at };
  }
  return out;
}

const headline = (s) => {
  const o = [], n = (k) => s[k] && `${k}: first ${s[k].firstFramePx ?? '-'}px (idle ${s[k].idlePx}) peak ${s[k].peakPx}px @${sign(s[k].peakMs)}ms path ${s[k].pathPx}px off ${s[k].offScreenMs}ms <6deg ${s[k].within6degMs}ms`;
  for (const k of ['tip', 'guard', 'palmL']) if (n(k)) o.push(n(k));
  if (s.camera) { const c = s.camera.largest; o.push(`camera: yaw ${c.yaw} pitch ${c.pitch} roll ${c.roll} fov ${c.fov} (largest change after press, deg)`); }
  return o;
};

/** Crop rectangle in frame pixels; "@guard,w,h" follows a track and stays inside the picture. */
export function cropRect(spec, rec, W, H) {
  if (!spec) return null;
  if (spec.track) {
    const p = rec.pts[spec.track] || [W * 360 / H, 360], s = H / 720;
    const at = (c, size, full) => Math.round(Math.max(0, Math.min(full - size, c * s - size / 2)));
    return { x: at(p[0], spec.w, W), y: at(p[1], spec.h, H), w: spec.w, h: spec.h };
  }
  return spec;
}

function overlayPath(cell, recs, i, tracks, map, H) {
  const s = H / 720;
  for (const k of tracks) {
    let prev = null;
    for (let j = 0; j <= i; j++) {
      const p = recs[j].pts[k];
      if (!p) { prev = null; continue; }
      const q = map(p[0] * s, p[1] * s), c = TRACK[k] || ramp((recs[j].speed[k] || 0) / SPEED_MAX);
      if (prev) line(cell, prev[0], prev[1], q[0], q[1], c, 1.6, 0.85);
      disc(cell, q[0], q[1], j === i ? 3.2 : 2.2, c);
      if (j === i) disc(cell, q[0], q[1], 7, [255, 255, 255], 1, 5.4);
      prev = q;
    }
  }
}

function centreMark(cell, rec, map, W, H) {
  const c = map(W / 2, H / 2), e = map(W / 2 + Math.tan(6 * Math.PI / 180) / Math.tan(rec.cam.fov * Math.PI / 360) * H / 2, H / 2);
  disc(cell, c[0], c[1], e[0] - c[0] + 0.6, [255, 255, 255], 0.3, e[0] - c[0] - 0.6);
  line(cell, c[0] - 5, c[1], c[0] + 5, c[1], [255, 255, 255], 1, 0.6); line(cell, c[0], c[1] - 5, c[0], c[1] + 5, [255, 255, 255], 1, 0.6);
}

/**
 * Film-strip sheets. recs = every simulated frame of the range; images = Map(record index → PNG).
 * Returns an array of PNG pages. seconds: stamp seconds of clip time instead of frame + ms (video sheets).
 */
export function stripSheets({ title, meta, recs, images, timeline, summary, tracks = null, cropSpec = null, cols = 0, cellW = 0, rows = 0, f0, seconds = null }) {
  const first = images.values().next().value, W = first.width, H = first.height;
  const cw = cropSpec ? cropSpec.w : W, ch = cropSpec ? cropSpec.h : H, GAP = 6, MAXW = 1600;
  if (!cellW) cellW = cols ? Math.floor((MAXW - (cols - 1) * GAP) / cols) : Math.max(260, Math.min(394, cw));
  if (!cols) cols = Math.max(1, Math.floor((MAXW + GAP) / (cellW + GAP)));
  cols = Math.min(cols, images.size);
  const cellH = Math.round(ch * cellW / cw), TOP = 24, BOT = 20, fullH = TOP + cellH + BOT;
  const width = Math.max(cols * cellW + (cols - 1) * GAP, 900), pad = 8;
  if (!rows) rows = Math.max(1, Math.floor(1500 / (fullH + GAP)));
  const idx = [...images.keys()], per = cols * rows, pages = Math.ceil(idx.length / per);

  // header text: events of the page's own time range
  const at = (ms) => (seconds ? seconds(ms).toFixed(2) + 's' : sign(ms));
  const header = (lo, hi) => {
    const L = [], inR = timeline.filter((e) => e.ms > lo && e.ms <= hi);
    const pick = (acts) => inR.filter((e) => (e.type === 'act') === acts).map((e) => `${at(e.ms)} ${eventLabel(e)}`);
    const evs = pick(false), acts = seconds ? [] : pick(true);
    for (const l of wrap(meta, '  ', width - 2 * pad)) L.push([l, DIM]);
    for (const l of wrap(evs.length ? [seconds ? 'events:' : 'events ms:', ...evs] : ['events: none'], '  ', width - 2 * pad).slice(0, 7)) L.push([l, EVENT]);
    if (acts.length) for (const l of wrap(['phases ms:', ...acts], '  ', width - 2 * pad).slice(0, 5)) L.push([l, [150, 200, 255]]);
    if (tracks) for (const h of headline(summary)) for (const l of wrap(h.split(' '), ' ', width - 2 * pad)) L.push([l, INK]);
    return L;
  };

  const out = [];
  for (let pg = 0; pg < pages; pg++) {
    const mine = idx.slice(pg * per, (pg + 1) * per), nRows = Math.ceil(mine.length / cols);
    const L = header(pg ? recs[idx[pg * per - 1]].ms : recs[0].ms - 17, recs[mine[mine.length - 1]].ms);
    const headH = 34 + L.length * 19 + 8;
    const img = blank(width, headH + nRows * (fullH + GAP), BG);
    text(img, title + (pages > 1 ? `  (${pg + 1}/${pages})` : ''), pad, 6, INK, 3);
    L.forEach(([s, c], i) => text(img, s, pad, 34 + i * 19, c, 2));
    mine.forEach((ri, n) => {
      const rec = recs[ri], x = (n % cols) * (cellW + GAP), y = headH + Math.floor(n / cols) * (fullH + GAP);
      const rect = cropRect(cropSpec, rec, W, H) || { x: 0, y: 0, w: W, h: H };
      let src = images.get(ri);
      if (cropSpec) src = crop(src, rect.x, rect.y, rect.w, rect.h);
      const cell = src.width === cellW && src.height === cellH ? src : resize(src, cellW, cellH);
      const k = cellW / rect.w, map = (px, py) => [(px - rect.x) * k, (py - rect.y) * k];
      if (tracks) { centreMark(cell, rec, map, W, H); overlayPath(cell, recs, ri, tracks, map, H); }
      box(img, x, y, cellW, TOP + cellH + BOT, BAND);
      blit(img, cell, x, y + TOP);
      // stamp: frame index and ms since the press, act and phase, time scale
      const f = rec.k - f0;
      const x2 = text(img, seconds ? `${seconds(rec.ms).toFixed(2)}s` : `${tag(f)} ${sign(rec.ms)}ms`, x + 4, y + 4, !seconds && f === 0 ? EVENT : INK, 2);
      let rt = rec.act ? `${rec.act.id}${rec.act.id === 'idle' ? '' : '.' + String(rec.act.phase || '').slice(0, 4)}` : '';
      if (rec.scale !== 1) rt = `x${rec.scale} ${rt}`;
      const room = Math.floor((x + cellW - 6 - x2) / (CHAR_W * 2)) - 1;
      if (rt.length > room) rt = rt.slice(0, Math.max(0, room));
      text(img, rt, x + cellW - 4 - textWidth(rt), y + 4, rec.act ? phaseCol(rec.act).map((v) => Math.min(255, v + 40)) : DIM, 2);
      box(img, x, y + TOP - 3, cellW, 3, phaseCol(rec.act));
      // events since the previous drawn cell
      const prevMs = n || pg ? recs[idx[pg * per + n - 1]].ms : recs[0].ms - 17;
      const here = timeline.filter((e) => e.type !== 'act' && e.ms > prevMs && e.ms <= rec.ms).map(eventLabel);
      const sp = tracks && rec.speed[tracks[0]] != null ? `${Math.round(rec.speed[tracks[0]])}px` : '';
      if (sp) text(img, sp, x + cellW - 4 - textWidth(sp), y + TOP + cellH + 3, ramp(rec.speed[tracks[0]] / SPEED_MAX), 2);
      const s = here.join(', '), max = Math.floor((cellW - 12 - textWidth(sp)) / (CHAR_W * 2));
      text(img, s.length > max ? s.slice(0, max - 1) + '~' : s, x + 4, y + TOP + cellH + 3, EVENT, 2);
    });
    out.push(img);
  }
  return out;
}

/** One picture of the whole move: onion skin + path + speed and camera curves with phases and events. */
export function pathChart({ title, recs, images, timeline, summary, tracks, onion }) {
  const W = 1280, first = images.values().next().value, vw = 960, vh = Math.round(first.height * vw / first.width), H2 = 250, H3 = 140;
  const evs = timeline.filter((e) => e.type !== 'act' && e.ms >= recs[0].ms && e.ms <= recs[recs.length - 1].ms);
  const img = blank(W, 40 + vh + 24 + H2 + 24 + H3 + 40, BG);
  text(img, title + '  path', 8, 8, INK, 3);
  // ---- onion skin (brightest pixel over all drawn frames), or the frame of peak speed
  let pic;
  if (onion) {
    pic = blank(first.width, first.height);
    for (const im of images.values()) for (let o = 0; o < pic.data.length; o += 4) for (let c = 0; c < 3; c++) if (im.data[o + c] > pic.data[o + c]) pic.data[o + c] = im.data[o + c];
  } else {
    let best = null, d = 1e9;
    const at = summary[tracks[0]] ? summary[tracks[0]].peakMs : 0;
    for (const [i, im] of images) if (Math.abs(recs[i].ms - at) < d) { d = Math.abs(recs[i].ms - at); best = im; }
    pic = best;
  }
  const cell = resize(pic, vw, vh), k = vw / (first.width * 720 / first.height);
  for (let o = 0; o < cell.data.length; o += 4) for (let c = 0; c < 3; c++) cell.data[o + c] *= 0.7;
  const map = (x, y) => [x * vw / first.width, y * vw / first.width];
  centreMark(cell, recs[0], map, first.width, first.height);
  overlayPath(cell, recs, recs.length - 1, tracks, map, first.height);
  let last = null;
  recs.forEach((r, i) => {
    const p = r.pts[tracks[0]];
    if (!p) return;
    const q = [p[0] * k, p[1] * k];
    if ((i % 3 === 0 || Math.abs(r.ms) < 9) && (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 26)) { text(cell, String(Math.round(r.ms)), q[0] + 6, q[1] - 5, INK, 1); last = q; }
  });
  blit(img, cell, 0, 40);
  // ---- numbers beside the picture
  let ty = 48;
  const col = (s, c = INK) => { for (const l of wrap(String(s).split(' '), ' ', W - vw - 20)) { text(img, l, vw + 12, ty, c, 2); ty += 19; } };
  for (const key of ['tip', 'guard', 'palmL', 'palmR']) {
    const s = summary[key]; if (!s) continue;
    col(key, EVENT); col(`first ${s.firstFramePx ?? '-'}px idle ${s.idlePx}`); col(`peak ${s.peakPx}px @${sign(s.peakMs)}ms`); col(`path ${s.pathPx}px`); col(`off ${s.offScreenMs}ms <6deg ${s.within6degMs}ms`, s.offScreenMs > 100 ? [255, 130, 100] : INK); ty += 6;
  }
  // ---- curves
  const X0 = 58, X1 = W - 14, lo = recs[0].ms, hi = recs[recs.length - 1].ms, X = (ms) => X0 + (ms - lo) / Math.max(1, hi - lo) * (X1 - X0);
  const frame = (y, h, label) => { box(img, X0, y, X1 - X0, h, [26, 28, 33]); text(img, label, X0 + 6, y + 4, DIM, 1); };
  const yA = 40 + vh + 24, top = Math.max(60, Math.ceil(Math.max(...recs.map((r) => Math.max(0, ...tracks.map((t) => r.speed[t] || 0)))) / 50) * 50);
  frame(yA, H2, `screen speed, px per frame (720-high frame): ${tracks.join(', ')}`);
  recs.forEach((r, i) => { if (r.act) box(img, X(r.ms) - (X1 - X0) / recs.length, yA + H2 - 8, (X1 - X0) / recs.length + 1, 8, phaseCol(r.act)); });
  for (let v = 0; v <= top; v += top / 5) { const y = yA + H2 - 10 - v / top * (H2 - 30); line(img, X0, y, X1, y, [255, 255, 255], 1, 0.08); text(img, String(Math.round(v)), 8, y - 6, DIM, 2); }
  const stepMs = hi - lo > 2400 ? 500 : hi - lo > 900 ? 200 : 100;
  for (let ms = Math.ceil(lo / stepMs) * stepMs; ms <= hi; ms += stepMs) { line(img, X(ms), yA, X(ms), yA + H2, [255, 255, 255], 1, ms === 0 ? 0.5 : 0.1); text(img, String(ms), X(ms) - 8, yA + H2 + 5, DIM, 2); }
  for (const t of tracks) {
    let p = null;
    for (const r of recs) {
      const v = r.speed[t]; if (v == null) { p = null; continue; }
      const q = [X(r.ms), yA + H2 - 10 - v / top * (H2 - 30)], c = TRACK[t] || ramp(v / SPEED_MAX);
      if (p) line(img, p[0], p[1], q[0], q[1], c, 2); disc(img, q[0], q[1], 3, c); p = q;
    }
  }
  evs.slice(0, 40).forEach((e, i) => { const x = X(e.ms), y = yA + 18 + (i % 9) * 18; line(img, x, y, x, yA + H2, EVENT, 1, 0.5); const s = eventLabel(e); text(img, s, Math.min(x + 3, X1 - textWidth(s)), y, EVENT, 2); });
  const yB = yA + H2 + 24 + 8;
  frame(yB, H3, 'camera change since the press, degrees');
  const c0 = recs[Math.max(0, recs.findIndex((r) => r.ms >= 0) - 1)].cam, chans = [['yaw', [90, 210, 255]], ['pitch', [255, 170, 70]], ['roll', [150, 235, 120]], ['fov', [205, 140, 255]]];
  const amp = Math.max(1, ...recs.map((r) => Math.max(...chans.map(([n]) => Math.abs(r.cam[n] - c0[n])))));
  line(img, X0, yB + H3 / 2, X1, yB + H3 / 2, [255, 255, 255], 1, 0.15);
  text(img, `+${amp.toFixed(1)}`, 2, yB + 4, DIM, 1); text(img, `-${amp.toFixed(1)}`, 2, yB + H3 - 12, DIM, 1);
  chans.forEach(([n, c], i) => {
    let p = null;
    for (const r of recs) { const q = [X(r.ms), yB + H3 / 2 - (r.cam[n] - c0[n]) / amp * (H3 / 2 - 10)]; if (p) line(img, p[0], p[1], q[0], q[1], c, 1.8); p = q; }
    text(img, n, X1 - 260 + i * 66, yB + 6, c, 2);
  });
  return img;
}
