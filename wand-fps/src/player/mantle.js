// OWNER: core (player). Ledge / low-obstacle detection for mantling and
// vaulting, and the eased traversal path. Pure functions over ctx.physics.
import * as THREE from 'three';
import { TUNING as T } from './tuning.js';

const V = () => new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
const _o = V(), _e = V(), _l = V();

/**
 * detectLedge(physics, feet, forward(unit, horizontal), {airborne, lastGroundY})
 * -> null | { kind:'mantle'|'vault', height, ledgeY, end:Vector3, crouch:boolean, wallDist }
 */
export function detectLedge(phys, feet, f, opts = {}) {
  const r = T.radius, M = T.mantle;
  const q = { hitboxes: false };
  // floor reference: ground under the player (airborne) or the feet
  let floorY = feet.y;
  if (opts.airborne) {
    const g = phys.groundAt(_o.set(feet.x, feet.y + 0.05, feet.z), 6);
    floorY = g ? g.point.y : (opts.lastGroundY ?? feet.y);
  }
  // 1) obstacle face in front
  let wallDist = Infinity, wn = null;
  for (const h of [0.15, 0.45, 0.8, 1.2, 1.6, 1.95]) {
    _o.set(feet.x, feet.y + h, feet.z);
    const hit = phys.raycast(_o, f, r + M.reach, q);
    if (hit && Math.abs(hit.normal.y) < 0.45 && hit.distance < wallDist) { wallDist = hit.distance; wn = hit.normal; }
  }
  if (!wn) return null;
  const nh = Math.hypot(wn.x, wn.z);
  if (nh < 1e-3 || -(wn.x * f.x + wn.z * f.z) / nh < M.facing) return null;

  // headroom above the player (low rooms)
  let ceilY = Infinity;
  {
    _o.set(feet.x, feet.y + 1.0, feet.z);
    const c = phys.raycast(_o, UP, 3, q);
    if (c) ceilY = c.point.y;
  }
  // 2) top of the obstacle just past the face
  const startY = Math.min(floorY + M.max + 0.4, ceilY - 0.12);
  if (startY < feet.y + 0.3) return null;
  _o.set(feet.x + f.x * (wallDist + 0.2), startY, feet.z + f.z * (wallDist + 0.2));
  const top = phys.sphereCast(_o, DOWN, 0.1, startY - feet.y + 0.3, q);
  if (!top || top.normal.y < phys.WALKABLE_Y) return null;
  const ledgeY = top.point.y;
  const height = ledgeY - floorY;
  const rel = ledgeY - feet.y;
  if (rel < -0.25 || rel > M.max + 0.05) return null;

  // 3) vault: low and thin obstacle with floor on the far side
  if (height >= M.vaultMin && height <= M.vaultMax && !opts.airborne) {
    let depth = null;
    for (const d of [0.3, 0.55, 0.8, 1.05]) {
      _o.set(feet.x + f.x * (wallDist + d), ledgeY + 0.4, feet.z + f.z * (wallDist + d));
      const h = phys.sphereCast(_o, DOWN, 0.08, 3.5, q);
      if (!h || h.point.y < ledgeY - 0.3) { depth = d - 0.12; break; }
    }
    if (depth !== null && depth <= M.vaultDepth) {
      const land = wallDist + depth + r + 0.4;
      _o.set(feet.x + f.x * land, ledgeY + 0.3, feet.z + f.z * land);
      const g = phys.groundAt(_o, 3.5, 0.12);
      if (g && Math.abs(g.point.y - floorY) < 0.6 && g.normal.y >= phys.WALKABLE_Y) {
        _e.set(_o.x, g.point.y + 0.005, _o.z);
        _l.set(feet.x + f.x * (wallDist + depth * 0.5), ledgeY + 0.05, feet.z + f.z * (wallDist + depth * 0.5));
        if (!phys.testCapsule(_e, r, T.standHeight) && !phys.testCapsule(_l, r * 0.85, T.crouchHeight * 0.8)) {
          return { kind: 'vault', height, ledgeY, end: _e.clone(), apex: ledgeY + 0.14, crouch: false, wallDist };
        }
      }
    }
  }
  // 4) mantle onto the top
  if (height < M.min || height > M.max) return null;
  for (const inset of [r + 0.12, r + 0.02, r - 0.08]) {
    const d = wallDist + inset;
    _o.set(feet.x + f.x * d, ledgeY + 0.45, feet.z + f.z * d);
    const g = phys.groundAt(_o, 0.8, 0.12);
    if (!g || Math.abs(g.point.y - ledgeY) > 0.15 || g.normal.y < phys.WALKABLE_Y) continue;
    _e.set(_o.x, g.point.y + 0.005, _o.z);
    // room to rise above the start position
    _l.set(feet.x, ledgeY + 0.03, feet.z);
    if (phys.testCapsule(_l, r * 0.9, T.crouchHeight * 0.9)) return null;
    if (!phys.testCapsule(_e, r, T.standHeight)) return { kind: 'mantle', height, ledgeY, end: _e.clone(), crouch: false, wallDist };
    if (!phys.testCapsule(_e, r, T.crouchHeight)) return { kind: 'mantle', height, ledgeY, end: _e.clone(), crouch: true, wallDist };
  }
  return null;
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);
const easeOutCubic = (x) => 1 - (1 - x) ** 3;
const easeOutQuad = (x) => 1 - (1 - x) * (1 - x);
const easeInQuad = (x) => x * x;

/** Feet position along the traversal at normalised time u in [0,1]. */
export function mantlePath(m, u, out) {
  const s = m.start, e = m.end;
  if (m.kind === 'vault') {
    const h = u * 0.55 + smoother(u) * 0.45;
    out.x = s.x + (e.x - s.x) * h;
    out.z = s.z + (e.z - s.z) * h;
    const apex = m.apex;
    if (u < 0.45) out.y = s.y + (apex - s.y) * easeOutQuad(u / 0.45);
    else out.y = apex + (e.y - apex) * easeInQuad((u - 0.45) / 0.55);
    return out;
  }
  const top = m.ledgeY + 0.06;
  const rise = easeOutCubic(clamp01(u / 0.68));
  out.y = u < 0.68 ? s.y + (top - s.y) * rise : top + (e.y - top) * smoother((u - 0.68) / 0.32);
  const h = smoother(clamp01((u - 0.28) / 0.72));
  out.x = s.x + (e.x - s.x) * h;
  out.z = s.z + (e.z - s.z) * h;
  return out;
}

export function mantleDuration(info) {
  const M = T.mantle;
  if (info.kind === 'vault') return M.vaultDur + 0.05 * Math.max(0, info.height - M.vaultMin);
  return M.dur + M.durPerM * Math.max(0, info.height);
}
