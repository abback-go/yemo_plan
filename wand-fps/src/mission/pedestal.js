// OWNER: mission. The courtyard guardian's plinth: an octagonal stone pedestal
// with a binding ring of iron (shackle + four short chains to staples) and a
// band of faint warding runes. Built once at boot from catalogue materials
// (no new programs, R4); the shackles and runes are hidden when the sentinel
// awakens (set piece). One static box collider so the sentinel stands on it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

function lathe(profile, segs, phase = Math.PI / 8) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, segs, phase, TAU);
  return g.toNonIndexed();
}

function prep(g) {
  // keep only position + normal so geometries from different builders merge
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', g.getAttribute('position'));
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  out.setAttribute('normal', g.getAttribute('normal'));
  return out;
}

/**
 * Build the pedestal at `pos` (floor point). Returns
 * { group, top (y of the standing surface), shackles: Object3D, runes: Object3D, collider, position }.
 */
export function buildPedestal(ctx, pos) {
  const M = ctx.materials;
  const group = new THREE.Group();
  group.name = 'mission:pedestal';
  group.position.copy(pos);

  // ---------------------------------------------------------------- stone (octagonal, chamfered)
  const H = 0.44;
  const stoneProfile = [
    [0.0, 0.0], [1.12, 0.0], [1.12, 0.05], [1.08, 0.09], [1.0, 0.11],        // base step + chamfer
    [0.93, 0.12], [0.93, 0.31],                                                // die
    [0.97, 0.33], [1.02, 0.36], [1.02, 0.40], [0.98, H], [0.0, H],             // cap moulding
  ];
  const stone = new THREE.Mesh(prep(lathe(stoneProfile, 8)), M.get('stone_trim'));
  stone.castShadow = true; stone.receiveShadow = true; stone.name = 'mission:pedestal:stone';
  group.add(stone);
  // a darker inset panel band on the die (reads as carved relief under torchlight)
  const inset = new THREE.Mesh(prep(lathe([[0.935, 0.15], [0.945, 0.16], [0.945, 0.28], [0.935, 0.29]], 8)), M.get('stone_ashlar_dark'));
  inset.receiveShadow = true; inset.name = 'mission:pedestal:inset';
  group.add(inset);

  // ---------------------------------------------------------------- brass plaque (south face)
  const plaque = new THREE.Mesh(prep(new THREE.BoxGeometry(0.46, 0.11, 0.025).toNonIndexed()), M.get('metal_brass'));
  plaque.position.set(0, 0.215, 0.93 * Math.cos(Math.PI / 8) + 0.012);
  plaque.name = 'mission:pedestal:plaque';
  group.add(plaque);

  // ---------------------------------------------------------------- iron shackles (hidden on awakening)
  const shackles = new THREE.Group(); shackles.name = 'mission:pedestal:shackles';
  const iron = M.get('metal_iron');
  const parts = [];
  const ring = new THREE.TorusGeometry(0.66, 0.045, 6, 28).toNonIndexed();
  ring.rotateX(Math.PI / 2); ring.translate(0, H + 0.045, 0);
  parts.push(prep(ring));
  const link = new THREE.TorusGeometry(0.05, 0.014, 4, 8).toNonIndexed();
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2;
    const dx = Math.sin(a), dz = Math.cos(a);
    // staple at the cap edge
    const st = new THREE.TorusGeometry(0.06, 0.018, 4, 10, Math.PI).toNonIndexed();
    st.rotateY(a + Math.PI / 2);
    st.translate(dx * 0.95, H - 0.005, dz * 0.95);
    parts.push(prep(st));
    // chain: alternate link orientation from the ring to the staple
    const n = 4;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const r = 0.68 + u * 0.26;
      const g = link.clone();
      g.rotateY(a);
      if (i % 2) { const m = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(dx, 0, dz), Math.PI / 2); g.applyMatrix4(m); }
      g.translate(dx * r, H + 0.04 - u * 0.04, dz * r);
      parts.push(prep(g));
    }
  }
  const shackleMesh = new THREE.Mesh(mergeGeometries(parts, false), iron);
  shackleMesh.castShadow = true; shackleMesh.receiveShadow = true; shackleMesh.name = 'mission:pedestal:iron';
  shackles.add(shackleMesh);
  group.add(shackles);

  // ---------------------------------------------------------------- warding runes (faint arcane band on the cap)
  const runes = new THREE.Group(); runes.name = 'mission:pedestal:runes';
  const rparts = [];
  const R = 1.0 * Math.cos(Math.PI / 8) + 0.026;   // just proud of the cap face
  for (let side = 0; side < 8; side++) {
    const a = side * Math.PI / 4;                     // face normals of the octagon (phase π/8)
    for (let k = 0; k < 5; k++) {
      // little glyph strokes: a vertical bar + a tilted tick, varied per slot
      const off = (k - 2) * 0.13;
      const hgt = 0.022 + ((side * 7 + k * 3) % 4) * 0.004;
      const b = new THREE.BoxGeometry(0.012, hgt, 0.004).toNonIndexed();
      b.translate(off, 0.38, 0);
      const t = new THREE.BoxGeometry(0.034, 0.008, 0.004).toNonIndexed();
      t.rotateZ(((side + k) % 3 - 1) * 0.6);
      t.translate(off + 0.012, 0.38 + (k % 2 ? 0.008 : -0.006), 0);
      for (const g of [b, t]) {
        g.translate(0, 0, R);
        g.rotateY(a);
        rparts.push(prep(g));
      }
    }
  }
  const runeMesh = new THREE.Mesh(mergeGeometries(rparts, false), M.get('emissive_arcane'));
  runeMesh.name = 'mission:pedestal:runes';
  runes.add(runeMesh);
  group.add(runes);

  ctx.render.scene.add(group);
  group.updateMatrixWorld(true);

  const c = 0.93;
  const collider = ctx.physics.addBox(
    new THREE.Vector3(pos.x - c, pos.y, pos.z - c),
    new THREE.Vector3(pos.x + c, pos.y + H, pos.z + c), 'stone');

  return { group, top: pos.y + H, shackles, runes, collider, position: pos.clone() };
}
