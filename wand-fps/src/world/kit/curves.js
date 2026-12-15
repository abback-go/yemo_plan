// OWNER: world. 2D curve maths for the gothic kit: two-centred pointed
// arches, the normalised vault profile, foils, moulding profiles.

/** Two-centred pointed arch: centre offset c and radius R for span s, rise r (r >= s/2). */
export function archParams(s, r) {
  r = Math.max(r, s * 0.5 + 1e-4);
  const c = (r * r - s * s / 4) / s;
  return { c, R: s / 2 + c, r, s };
}

/** Height above springing at x (|x| <= s/2). */
export function archY(x, s, r) {
  const { c, R } = archParams(s, r);
  const a = Math.min(Math.abs(x), s / 2) + c;
  return Math.sqrt(Math.max(0, R * R - a * a));
}

/** Points of a pointed arch from left springing (-s/2,0) over apex to right springing. n segments per side. */
export function archPts(s, r, n = 8) {
  const { c, R } = archParams(s, r);
  const p1 = Math.atan2(Math.sqrt(Math.max(0, R * R - c * c)), c);
  const right = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * p1;
    right.push([-c + R * Math.cos(a), R * Math.sin(a)]);
  }
  right[n] = [0, right[n][1]];
  const left = right.slice(0, n).map(([x, y]) => [-x, y]);
  return left.concat(right.reverse());   // left springing → apex → right springing
}

/** Arch outline offset outward by d (radius grows): useful for extrados / hood moulds. */
export function archPtsOffset(s, r, d, n = 8) {
  const { c, R } = archParams(s, r);
  const p1 = Math.atan2(Math.sqrt(Math.max(0, R * R - c * c)), c);
  const Rd = R + d;
  // apex of the offset curve: intersection of both offset circles at x=0
  const yApex = Math.sqrt(Math.max(0, Rd * Rd - c * c));
  const pa = Math.atan2(yApex, c);
  const right = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * pa;
    right.push([-c + Rd * Math.cos(a), Rd * Math.sin(a)]);
  }
  right[n] = [0, yApex];
  void p1;
  const left = right.slice(0, n).map(([x, y]) => [-x, y]);
  return left.concat(right.reverse());
}

// normalised vault profile g(u), u in [-1, 1], g(0) = 1, g(±1) = 0
const VC = 0.6, VR = 1.6, VH = Math.sqrt(VR * VR - VC * VC);
export function vaultG(u) {
  const a = Math.min(1, Math.abs(u)) + VC;
  return Math.sqrt(Math.max(0, VR * VR - a * a)) / VH;
}

/** Star-shaped multi-foil outline (union of `lobes` circles radius a at distance d). */
export function foilPts(cx, cy, a, d, lobes = 4, n = 64, rot = Math.PI / 4) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    let best = 0;
    for (let k = 0; k < lobes; k++) {
      const tk = rot + (k / lobes) * Math.PI * 2;
      const dt = t - tk;
      const sn = d * Math.sin(dt);
      if (Math.abs(sn) > a) continue;
      const rr = d * Math.cos(dt) + Math.sqrt(a * a - sn * sn);
      if (rr > best) best = rr;
    }
    pts.push([cx + Math.cos(t) * best, cy + Math.sin(t) * best]);
  }
  return pts;
}

export function circlePts(cx, cy, r, n = 32) {
  const pts = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); }
  return pts;
}

// ---------------------------------------------------------------- profiles
// Moulding profiles in (a = outward from wall / along N, b = up / along B).
// Closed CCW loops. Units metres.

/** String course: projecting band with a sloped weathering on top and a drip below. */
export function stringCourse(h = 0.22, p = 0.16) {
  return [[0, 0], [p * 0.55, 0], [p, h * 0.25], [p, h * 0.55], [p * 0.35, h], [0, h]];
}
/** Cornice: cavetto-like stepped overhang. */
export function cornice(h = 0.5, p = 0.38) {
  return [[0, 0], [p * 0.2, 0], [p * 0.3, h * 0.25], [p * 0.6, h * 0.45], [p * 0.85, h * 0.6], [p, h * 0.7], [p, h], [0, h]];
}
/** Plinth: chamfered base course. */
export function plinth(h = 0.7, p = 0.22) {
  return [[0, 0], [p, 0], [p, h * 0.55], [p * 0.25, h], [0, h]];
}
/** Hood mould / label: small rounded drip. */
export function hood(w = 0.16, p = 0.12) {
  return [[0, -w * 0.5], [p * 0.6, -w * 0.5], [p, -w * 0.15], [p, w * 0.2], [p * 0.5, w * 0.5], [0, w * 0.5]];
}
/** Vault rib: pear-ish section hanging along N (a >= 0 = into the room). */
export function rib(w = 0.26, d = 0.26) {
  const h = w / 2;
  return [[-0.05, -h], [d * 0.45, -h], [d * 0.8, -h * 0.55], [d, 0], [d * 0.8, h * 0.55], [d * 0.45, h], [-0.05, h]];
}
/** Arch order (archivolt) roll: rounded step. */
export function archRoll(w = 0.3, d = 0.25) {
  const h = w / 2;
  return [[-0.02, -h], [d * 0.5, -h], [d * 0.85, -h * 0.6], [d, -h * 0.1], [d * 0.9, h * 0.45], [d * 0.55, h], [-0.02, h]];
}
/** Handrail: rounded top rail. */
export function rail(w = 0.16, h = 0.12) {
  return [[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.6], [w * 0.3, h], [-w * 0.3, h], [-w / 2, h * 0.6]];
}
