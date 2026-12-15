// Tiny 2D signed-distance toolkit for emblems (banners, glass motifs,
// book tooling). Shapes are { bb:[x0,y0,x1,y1], f(x,y) -> signed distance }
// in DESIGN units (y up). A Canvas maps design units to texture pixels and
// keeps a per-pixel union distance in PIXELS (negative inside).

const hyp = (x, y) => Math.sqrt(x * x + y * y);

export function Circle(cx, cy, r) { return { bb: [cx - r, cy - r, cx + r, cy + r], f: (x, y) => hyp(x - cx, y - cy) - r }; }
export function Ring(cx, cy, r, t) { return { bb: [cx - r - t, cy - r - t, cx + r + t, cy + r + t], f: (x, y) => Math.abs(hyp(x - cx, y - cy) - r) - t }; }
export function Seg(ax, ay, bx, by, r) {
  const dx = bx - ax, dy = by - ay, ll = dx * dx + dy * dy || 1e-9;
  return {
    bb: [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r],
    f: (x, y) => { const px = x - ax, py = y - ay; let t = (px * dx + py * dy) / ll; t = t < 0 ? 0 : t > 1 ? 1 : t; return hyp(px - dx * t, py - dy * t) - r; },
  };
}
/** Capsule with radius ra at A tapering to rb at B (IQ uneven capsule). */
export function Taper(ax, ay, bx, by, ra, rb) {
  const dx = bx - ax, dy = by - ay, L = hyp(dx, dy), ux = dx / L, uy = dy / L;
  const b = (ra - rb) / L, a = Math.sqrt(Math.max(0, 1 - b * b));
  const R = Math.max(ra, rb);
  return {
    bb: [Math.min(ax, bx) - R, Math.min(ay, by) - R, Math.max(ax, bx) + R, Math.max(ay, by) + R],
    f: (x, y) => {
      const qx = x - ax, qy = y - ay;
      const py = qx * ux + qy * uy;            // along axis
      const px = Math.abs(-qx * uy + qy * ux); // across
      const k = -b * px + a * py;              // note: IQ formulation with (px, py)
      if (k < 0) return hyp(px, py) - ra;
      if (k > a * L) return hyp(px, py - L) - rb;
      return px * a + py * b - ra;
    },
  };
}
export function Box(cx, cy, hx, hy, rr = 0, ang = 0) {
  const c = Math.cos(ang), s = Math.sin(ang), R = hyp(hx, hy) + rr;
  return {
    bb: ang ? [cx - R, cy - R, cx + R, cy + R] : [cx - hx - rr, cy - hy - rr, cx + hx + rr, cy + hy + rr],
    f: (x, y) => {
      let px = x - cx, py = y - cy;
      if (ang) { const t = px * c + py * s; py = -px * s + py * c; px = t; }
      const qx = Math.abs(px) - hx + rr, qy = Math.abs(py) - hy + rr;
      return hyp(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
    },
  };
}
/** Arbitrary simple polygon (IQ sdPolygon). pts = [[x,y],...] */
export function Poly(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const n = pts.length;
  return {
    bb: [x0, y0, x1, y1],
    f: (x, y) => {
      let d = (x - pts[0][0]) ** 2 + (y - pts[0][1]) ** 2, s = 1;
      for (let i = 0, j = n - 1; i < n; j = i, i++) {
        const ex = pts[j][0] - pts[i][0], ey = pts[j][1] - pts[i][1];
        const wx = x - pts[i][0], wy = y - pts[i][1];
        let t = (wx * ex + wy * ey) / (ex * ex + ey * ey); t = t < 0 ? 0 : t > 1 ? 1 : t;
        const bx = wx - ex * t, by = wy - ey * t;
        d = Math.min(d, bx * bx + by * by);
        const c1 = y >= pts[i][1], c2 = y < pts[j][1], c3 = ex * wy > ey * wx;
        if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
      }
      return s * Math.sqrt(d);
    },
  };
}
/** Ring arc from angle a0 to a1 (radians, CCW), half-thickness t, round caps. */
export function Arc(cx, cy, r, a0, a1, t) {
  const R = r + t;
  return {
    bb: [cx - R, cy - R, cx + R, cy + R],
    f: (x, y) => {
      const px = x - cx, py = y - cy;
      let a = Math.atan2(py, px);
      const span = a1 - a0;
      let rel = a - a0; while (rel < 0) rel += Math.PI * 2; while (rel > Math.PI * 2) rel -= Math.PI * 2;
      if (rel <= span) return Math.abs(hyp(px, py) - r) - t;
      const e0x = cx + Math.cos(a0) * r, e0y = cy + Math.sin(a0) * r, e1x = cx + Math.cos(a1) * r, e1y = cy + Math.sin(a1) * r;
      return Math.min(hyp(x - e0x, y - e0y), hyp(x - e1x, y - e1y)) - t;
    },
  };
}
export function Inter(a, b) { return { bb: [Math.max(a.bb[0], b.bb[0]), Math.max(a.bb[1], b.bb[1]), Math.min(a.bb[2], b.bb[2]), Math.min(a.bb[3], b.bb[3])], f: (x, y) => Math.max(a.f(x, y), b.f(x, y)) }; }
export function Sub(a, b) { return { bb: a.bb, f: (x, y) => Math.max(a.f(x, y), -b.f(x, y)) }; }
export function Union(...s) {
  return { bb: [Math.min(...s.map((q) => q.bb[0])), Math.min(...s.map((q) => q.bb[1])), Math.max(...s.map((q) => q.bb[2])), Math.max(...s.map((q) => q.bb[3]))], f: (x, y) => { let d = Infinity; for (const q of s) { const v = q.f(x, y); if (v < d) d = v; } return d; } };
}
/** Almond / vesica (eye) shape: width 2*hw, height 2*hh, centred. */
export function Almond(cx, cy, hw, hh) {
  const r = (hw * hw + hh * hh) / (2 * hh), off = r - hh;
  return Inter(Circle(cx, cy - off, r), Circle(cx, cy + off, r));
}
/** Rotate/translate a shape about the origin of its design space. */
export function Place(sh, tx, ty, ang = 0, sc = 1) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const corners = [[sh.bb[0], sh.bb[1]], [sh.bb[2], sh.bb[1]], [sh.bb[0], sh.bb[3]], [sh.bb[2], sh.bb[3]]].map(([x, y]) => [tx + (x * c - y * s) * sc, ty + (x * s + y * c) * sc]);
  return {
    bb: [Math.min(...corners.map((p) => p[0])), Math.min(...corners.map((p) => p[1])), Math.max(...corners.map((p) => p[0])), Math.max(...corners.map((p) => p[1]))],
    f: (x, y) => { const px = (x - tx) / sc, py = (y - ty) / sc; return sh.f(px * c + py * s, -px * s + py * c) * sc; },
  };
}

/** Canvas: maps design (x,y) -> pixel (ox + x*S, oy + y*S); stores min distance (px). */
export class Canvas {
  constructor(w, h, ox, oy, S) { this.w = w; this.h = h; this.ox = ox; this.oy = oy; this.S = S; this.d = new Float32Array(w * h).fill(1e6); }
  draw(sh, op = 'union', margin = 4) {
    const { w, h, ox, oy, S, d } = this;
    const x0 = Math.max(0, Math.floor(ox + sh.bb[0] * S - margin)), x1 = Math.min(w - 1, Math.ceil(ox + sh.bb[2] * S + margin));
    const y0 = Math.max(0, Math.floor(oy + sh.bb[1] * S - margin)), y1 = Math.min(h - 1, Math.ceil(oy + sh.bb[3] * S + margin));
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - oy) / S;
      for (let x = x0; x <= x1; x++) {
        const v = sh.f((x + 0.5 - ox) / S, dy) * S;
        const o = y * w + x;
        if (op === 'union') { if (v < d[o]) d[o] = v; }
        else if (op === 'sub') { if (-v > d[o]) d[o] = -v; }
      }
    }
    return this;
  }
  /** Anti-aliased coverage 0..1 at pixel o. */
  cov(o) { const v = 0.5 - this.d[o]; return v < 0 ? 0 : v > 1 ? 1 : v; }
}
