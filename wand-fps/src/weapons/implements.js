// OWNER: weapons. Procedural casting implements. Each model is built once at
// boot from lathes, arcs and faceted crystals, merged per material (3-5 draw
// calls per implement). Local frame: implement axis along -Z (tip), +Y up.
//   firefly   — carved walnut wand, braided leather grip, brass pommel / collar /
//               claw setting, amber crystal tip, 8 inlaid charge gems on top
//   starlance — ebony staff with silver filigree inlay, silver bands, crescent
//               head cage around a blue-white crystal lance, crystal lens sight
//               (two silver rings + rods + etched lens), 10 rune charge studs
//   hailstone — gauntlet focus: steel back plate + wrist band with brass rivets,
//               brass cage of ribs around a frost crystal orb, 6 orbiting shards
import * as THREE from 'three';
import { lathe, crystalGeo, faceted, merge, place, torusArc, smoothstep, uvScale } from './geo.js';
import { rngFor } from '../engine/rng.js';

const mesh = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.frustumCulled = false; return m; };
/** Charge pips: one mesh each, with a material clone so each can glow on its own. */
function addPips(g, pips, mat, id) {
  pips.forEach((p, i) => {
    const m = mesh(p.geo, mat.clone(), `vm:${id}:pip${i}`);
    g.add(m);
    p.mesh = m;
  });
}
const anchor = (parent, x, y, z, name) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.name = name; parent.add(o); return o; };

// ===================================================================== wand
/** Firefly wand handle: wrap core radius (braid ridges add ~0.7 mm) and extent along the axis. */
export const WAND_GRIP = { r: 0.0074, rc: 0.0079, z0: 0.05, z1: -0.049 };
export function buildWand(M) {
  const g = new THREE.Group(); g.name = 'vm:firefly';
  const brass = [], wood = [], wrap = [], gem = [];
  const GR = WAND_GRIP.r;
  // pommel: brass knob with a bead, seated against the heel of the hand
  brass.push(lathe([
    { z: 0.0755, r: 0.0005 }, { z: 0.0748, r: 0.0046 }, { z: 0.0728, r: 0.0083 }, { z: 0.0688, r: 0.0099 }, { z: 0.0645, r: 0.01 },
    { z: 0.0608, r: 0.0088 }, { z: 0.0586, r: 0.0081 }, { z: 0.0563, r: 0.0093 }, { z: 0.0538, r: 0.0095 }, { z: 0.0516, r: 0.0086 }, { z: 0.0496, r: 0.0081 },
  ], { radial: 28, uTile: 0.04, vTile: 0.04 }));
  // braided leather grip (helical strap ridges) the whole width of the fist
  {
    const rings = [];
    const N = 84, za = WAND_GRIP.z0, zb = WAND_GRIP.z1;
    for (let i = 0; i <= N; i++) { const z = za + (zb - za) * (i / N); rings.push({ z, r: GR + 0.0003 * Math.sin((i / N) * Math.PI) }); }
    wrap.push(lathe(rings, {
      radial: 28, uTile: 0.06, vTile: 0.06,
      mod: (th, z, r) => { const ph = th / (Math.PI * 2) + z / 0.0105; const s = Math.abs(Math.sin(ph * Math.PI)); return r + 0.0008 * Math.pow(s, 0.45) - 0.0003; },
    }));
  }
  // grip collar (brass, beaded) just past the thumb / index web
  brass.push(lathe([
    { z: -0.0478, r: 0.0079 }, { z: -0.0484, r: 0.0091 }, { z: -0.0506, r: 0.0097 }, { z: -0.0528, r: 0.0092 }, { z: -0.0542, r: 0.0086 },
    { z: -0.0556, r: 0.0091 }, { z: -0.0578, r: 0.0091 }, { z: -0.0592, r: 0.0084 }, { z: -0.0614, r: 0.008 }, { z: -0.0628, r: 0.0075 },
  ], { radial: 28, uTile: 0.04, vTile: 0.04 }));
  // carved shaft: tapering walnut with a three-start spiral groove + leaf band
  const Z0 = -0.062, Z1 = -0.262;
  const shaftR = (z) => 0.0075 - 0.0026 * smoothstep(Z0, Z1, z) + 0.0005 * Math.sin(smoothstep(Z0, Z1, z) * Math.PI);
  {
    const rings = [];
    const N = 96;
    for (let i = 0; i <= N; i++) { const z = Z0 - (i / N) * (Z0 - Z1); rings.push({ z, r: shaftR(z) }); }
    wood.push(lathe(rings, {
      radial: 32, uTile: 0.2, vTile: 0.05,
      mod: (th, z, r) => {
        const ph = th / (Math.PI * 2) * 3 + z / 0.034;
        const f = ph - Math.floor(ph) - 0.5;
        const groove = Math.exp(-f * f * 60);
        const band = smoothstep(Z0 - 0.002, Z0 - 0.008, z) * smoothstep(Z0 - 0.027, Z0 - 0.021, z);
        const leaf = band * Math.pow(Math.abs(Math.sin(th * 4 + z * 300)), 3) * 0.0006;
        return r - 0.0007 * groove * (1 - band) + leaf;
      },
    }));
  }
  // tip collar + claw setting
  brass.push(lathe([
    { z: -0.2595, r: 0.0047 }, { z: -0.26, r: 0.0056 }, { z: -0.2625, r: 0.006 }, { z: -0.2645, r: 0.0055 }, { z: -0.267, r: 0.0061 }, { z: -0.2705, r: 0.0068 }, { z: -0.272, r: 0.0065 }, { z: -0.2725, r: 0.0046 },
  ], { radial: 28, uTile: 0.03, vTile: 0.03 }));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const p = new THREE.BoxGeometry(0.0014, 0.0012, 0.016);
    place(p, { p: [0, 0, -0.008], r: [0, 0, 0] });
    const m = new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeTranslation(0.0055, 0, -0.27)).multiply(new THREE.Matrix4().makeRotationY(0.16));
    p.applyMatrix4(m);
    brass.push(uvScale(p, 0.3));
  }
  // amber crystal
  gem.push(crystalGeo({ sides: 6, r: 0.0056, z0: -0.269, zMid: -0.282, z1: -0.316, back: 0.004, twist: 0.25 }));
  // charge gems along the top of the shaft
  const pips = [];
  for (let i = 0; i < 8; i++) {
    const z = -0.088 - i * 0.0185;
    const r = shaftR(z);
    const s = new THREE.IcosahedronGeometry(0.0019, 0);
    s.scale(1, 0.75, 1.2);
    s.translate(0, r - 0.0002, z);
    pips.push({ geo: faceted(s), pos: new THREE.Vector3(0, r + 0.0011, z) });
    const ring = new THREE.TorusGeometry(0.0022, 0.00045, 5, 14);
    ring.rotateX(Math.PI / 2); ring.translate(0, r - 0.0001, z);
    brass.push(uvScale(ring, 0.2));
  }
  g.add(mesh(merge(wood), M.wandWood, 'vm:firefly:wood'));
  g.add(mesh(merge(wrap), M.wrap, 'vm:firefly:wrap'));
  g.add(mesh(merge(brass), M.brass, 'vm:firefly:brass'));
  const crystal = mesh(merge(gem.map((x) => (x.index ? x.toNonIndexed() : x))), M.crystalGold, 'vm:firefly:crystal');
  g.add(crystal);
  addPips(g, pips, M.pipGold, 'firefly');
  const muzzle = anchor(g, 0, 0, -0.302, 'muzzle');
  const core = anchor(g, 0, 0, -0.289, 'core');
  return { id: 'firefly', group: g, muzzle, core, crystal, pips, length: 0.39 };
}

// ===================================================================== staff
/** Starlance rear grip: wrap radius incl. braid (the right hand closes around this). */
export const STAFF_GRIP = { rc: 0.0159 };
export function buildStaff(M) {
  const g = new THREE.Group(); g.name = 'vm:starlance';
  const ebony = [], silver = [], wrap = [], gem = [];
  const R = (z) => {
    // slight entasis: thicker at the grip, thinner toward the head
    if (z > 0) return 0.0148 - 0.001 * smoothstep(0.05, 0.6, z);
    return 0.0148 - 0.0022 * smoothstep(-0.06, -0.74, z);
  };
  const shaft = (z0, z1, n) => {
    const rings = [];
    for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * (i / n); rings.push({ z, r: R(z) }); }
    return lathe(rings, { radial: 32, uTile: 0.25, vTile: 0.1 });
  };
  ebony.push(shaft(0.62, 0.064, 24), shaft(-0.13, -0.742, 46));
  // grip wrap (long enough for the right hand to choke up 6 cm when aiming, see viewmodel adsSlide)
  {
    const rings = [];
    for (let i = 0; i <= 96; i++) { const z = 0.05 - (i / 96) * 0.166; rings.push({ z, r: 0.0152 }); }
    wrap.push(lathe(rings, {
      radial: 32, uTile: 0.06, vTile: 0.06,
      mod: (th, z, r) => { const ph = th / (Math.PI * 2) + z / 0.014; const s = Math.abs(Math.sin(ph * Math.PI)); return r + 0.0011 * Math.pow(s, 0.45) - 0.0003; },
    }));
  }
  const band = (z, w = 0.012, r0 = 0.0152) => lathe([
    { z: z + w / 2, r: r0 - 0.0008 }, { z: z + w / 2 - 0.001, r: r0 + 0.0012 }, { z: z + w * 0.18, r: r0 + 0.0016 }, { z: z + w * 0.08, r: r0 + 0.0008 },
    { z: z - w * 0.08, r: r0 + 0.0008 }, { z: z - w * 0.18, r: r0 + 0.0016 }, { z: z - w / 2 + 0.001, r: r0 + 0.0012 }, { z: z - w / 2, r: r0 - 0.0008 },
  ], { radial: 32, uTile: 0.04, vTile: 0.04 });
  silver.push(band(0.058, 0.014), band(-0.123, 0.014), band(-0.31, 0.01, 0.0138), band(-0.6, 0.01, 0.0132));
  // butt cap (mostly off-screen)
  silver.push(lathe([{ z: 0.64, r: 0.001 }, { z: 0.638, r: 0.011 }, { z: 0.63, r: 0.0152 }, { z: 0.62, r: 0.0146 }], { radial: 24 }));
  // head collar: stacked silver rings flaring into the crescent cage
  silver.push(lathe([
    { z: -0.738, r: 0.0124 }, { z: -0.742, r: 0.0142 }, { z: -0.748, r: 0.0146 }, { z: -0.752, r: 0.0132 }, { z: -0.758, r: 0.0138 },
    { z: -0.766, r: 0.0168 }, { z: -0.772, r: 0.0176 }, { z: -0.776, r: 0.0158 }, { z: -0.779, r: 0.012 },
  ], { radial: 32, uTile: 0.04, vTile: 0.04 }));
  // crescent cage: four swept prongs bulging out around the lance
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const arc = torusArc(0.058, 0.0022, Math.PI * 0.8, 24, 6);
    arc.rotateZ(Math.PI / 9);
    arc.rotateY(-Math.PI / 2);          // (R cos f, R sin f, 0) -> (0, R sin f, R cos f)
    arc.translate(0, -0.01, -0.83);
    arc.applyMatrix4(new THREE.Matrix4().makeRotationZ(a));
    silver.push(arc);
  }
  // halo ring + four-point star
  { const h = torusArc(0.026, 0.0016, Math.PI * 2, 40, 6); h.translate(0, 0, -0.81); silver.push(h); }
  for (let i = 0; i < 4; i++) {
    const s = new THREE.ConeGeometry(0.004, 0.03, 4, 1);
    s.rotateZ(-Math.PI / 2); s.translate(0.04, 0, 0);
    s.applyMatrix4(new THREE.Matrix4().makeRotationZ((i / 4) * Math.PI * 2 + Math.PI / 4));
    s.translate(0, 0, -0.81);
    silver.push(uvScale(s, 0.3));
  }
  // lance crystal
  gem.push(crystalGeo({ sides: 8, r: 0.0118, z0: -0.768, zMid: -0.81, z1: -0.935, back: 0.006, twist: 0.2 }));
  // lens sight: rear ring, front ring with lens, three rods, bracket
  const sightY = 0.07, zRear = -0.22, zFront = -0.3, rRear = 0.02, rFront = 0.03;
  { const r = torusArc(rRear, 0.0024, Math.PI * 2, 40, 8); r.translate(0, sightY, zRear); silver.push(r); }
  { const r = torusArc(rFront, 0.0031, Math.PI * 2, 56, 8); r.translate(0, sightY, zFront); silver.push(r); }
  { const r = torusArc(rFront, 0.0018, Math.PI * 2, 56, 6); r.translate(0, sightY, zFront - 0.006); silver.push(r); }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const p0 = new THREE.Vector3(Math.cos(a) * rRear, sightY + Math.sin(a) * rRear, zRear);
    const p1 = new THREE.Vector3(Math.cos(a) * rFront, sightY + Math.sin(a) * rFront, zFront);
    const len = p0.distanceTo(p1);
    const rod = new THREE.CylinderGeometry(0.0012, 0.0012, len, 6);
    rod.rotateX(Math.PI / 2);
    rod.lookAt(new THREE.Vector3().subVectors(p1, p0));
    rod.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2);
    silver.push(uvScale(rod, 0.3));
  }
  {
    // bracket: clamp band on the shaft + two slim posts up to the ring bottoms
    const clamp = lathe([{ z: -0.214, r: 0.0146 }, { z: -0.216, r: 0.0158 }, { z: -0.306, r: 0.0158 }, { z: -0.308, r: 0.0146 }], { radial: 32 });
    silver.push(clamp);
    for (const [z, rr] of [[zRear, rRear], [zFront, rFront]]) {
      const h = sightY - rr - 0.014;
      const post = new THREE.CylinderGeometry(0.0022, 0.0034, h, 8);
      post.translate(0, 0.014 + h / 2, z);
      silver.push(uvScale(post, 0.3));
    }
  }
  // rune charge studs (10) along the upper-left of the shaft ahead of the support hand
  const pips = [];
  const ang = Math.PI * 0.68;
  for (let i = 0; i < 10; i++) {
    const z = -0.5 - i * 0.022;
    const r = R(z);
    const s = new THREE.IcosahedronGeometry(0.0022, 0); s.scale(1, 1, 1.4);
    s.translate(Math.cos(ang) * (r - 0.0003), Math.sin(ang) * (r - 0.0003), z);
    const ring = torusArc(0.0027, 0.0006, Math.PI * 2, 14, 5);
    ring.lookAt(new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0));
    ring.translate(Math.cos(ang) * (r - 0.0002), Math.sin(ang) * (r - 0.0002), z);
    silver.push(ring);
    pips.push({ geo: faceted(s), pos: new THREE.Vector3(Math.cos(ang) * (r + 0.0012), Math.sin(ang) * (r + 0.0012), z) });
  }
  g.add(mesh(merge(ebony), M.ebony, 'vm:starlance:ebony'));
  g.add(mesh(merge(wrap), M.wrap, 'vm:starlance:wrap'));
  g.add(mesh(merge(silver), M.silver, 'vm:starlance:silver'));
  const crystal = mesh(merge(gem.map((x) => (x.index ? x.toNonIndexed() : x))), M.crystalBlue, 'vm:starlance:crystal');
  g.add(crystal);
  addPips(g, pips, M.pipBlue, 'starlance');
  // lens: etched crystal disc (transparent) + additive reticle
  const lensGeo = new THREE.CircleGeometry(rFront - 0.0008, 48);
  lensGeo.translate(0, sightY, zFront - 0.002);
  const lens = mesh(lensGeo, M.lens, 'vm:starlance:lens');
  lens.renderOrder = 4;
  g.add(lens);
  const retGeo = new THREE.PlaneGeometry(rFront * 2, rFront * 2);
  retGeo.translate(0, sightY, zFront - 0.0025);
  const reticle = mesh(retGeo, M.reticle, 'vm:starlance:reticle');
  reticle.renderOrder = 5;
  g.add(reticle);
  const muzzle = anchor(g, 0, 0, -0.9, 'muzzle');
  const core = anchor(g, 0, 0, -0.83, 'core');
  const sight = anchor(g, 0, sightY, zFront, 'sight');
  const sightRear = anchor(g, 0, sightY, zRear, 'sightRear');
  return { id: 'starlance', group: g, muzzle, core, crystal, pips, sight, sightRear, lens, reticle, sightY, rFront, length: 1.55 };
}

// ===================================================================== focus
/** Built in the RIGHT HAND frame (fingers -Z, back of hand +Y, thumb -X). */
export function buildFocus(M) {
  const g = new THREE.Group(); g.name = 'vm:hailstone';
  const steel = [], brass = [], gem = [];
  const rng = rngFor('weapons:focus');
  // back-of-hand plate: bent shell over the metacarpals
  {
    const p = new THREE.BoxGeometry(0.068, 0.0035, 0.074, 12, 1, 10);
    const a = p.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
      const w = (z + 0.037) / 0.074;                   // 0 knuckle end, 1 wrist end
      const xs = x * (1 - 0.18 * w);
      a.setXYZ(i, xs, y - (xs * xs) * 9 + 0.004 * Math.sin(w * Math.PI), z);
    }
    p.computeVertexNormals();
    p.translate(0, 0.0185, -0.047);
    steel.push(uvScale(p, 1.5));
    // raised spine ridge
    const ridge = new THREE.CapsuleGeometry(0.0032, 0.06, 3, 8, 1);
    ridge.rotateX(Math.PI / 2); ridge.translate(0, 0.0215, -0.047);
    steel.push(uvScale(ridge, 0.5));
  }
  // wrist band (over the glove cuff) with rivets
  steel.push(lathe([
    { z: 0.04, r: 0.0442 }, { z: 0.038, r: 0.0466 }, { z: 0.033, r: 0.0472 }, { z: 0.02, r: 0.0472 }, { z: 0.0155, r: 0.0462 }, { z: 0.0135, r: 0.0436 },
  ].map((q) => ({ ...q, rx: 1.17, ry: 0.82 })), { radial: 36, uTile: 0.06, vTile: 0.06 }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const rv = new THREE.SphereGeometry(0.0024, 8, 6); rv.scale(1, 1, 0.6);
    rv.translate(Math.cos(a) * 0.0472 * 1.17, Math.sin(a) * 0.0472 * 0.82, 0.0265);
    brass.push(uvScale(rv, 0.2));
  }
  // cage: base ring on the plate, five ribs arching over the orb, finial
  const orbC = new THREE.Vector3(0, 0.058, -0.058);
  const orbR = 0.029;
  {
    const base = torusArc(0.026, 0.0028, Math.PI * 2, 40, 8); base.rotateX(Math.PI / 2); base.translate(orbC.x, 0.026, orbC.z); brass.push(base);
    const mid = torusArc(orbR + 0.0105, 0.0016, Math.PI * 2, 48, 6); mid.rotateX(Math.PI / 2); mid.translate(orbC.x, orbC.y, orbC.z); brass.push(mid);
    for (let i = 0; i < 5; i++) {
      const rib = torusArc(orbR + 0.009, 0.0021, Math.PI * 1.05, 28, 6);
      // arc in XY from angle 0..PI*1.05 -> rotate so it starts at the base and sweeps over the top
      rib.rotateZ(-Math.PI * 0.025);
      rib.rotateY((i / 5) * Math.PI);
      rib.translate(orbC.x, orbC.y, orbC.z);
      // pinch the ends toward the base ring
      brass.push(rib);
    }
    const fin = lathe([{ z: 0.0, r: 0.0005 }, { z: -0.004, r: 0.004 }, { z: -0.008, r: 0.0026 }, { z: -0.014, r: 0.0005 }], { radial: 12 });
    fin.rotateX(-Math.PI / 2); fin.translate(orbC.x, orbC.y + orbR + 0.0085, orbC.z);
    brass.push(fin);
    // claws gripping the orb from the plate
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const c = new THREE.ConeGeometry(0.0035, 0.024, 5);
      c.translate(0, 0.012, 0);
      c.rotateZ(Math.cos(a) * 0.5); c.rotateX(Math.sin(a) * 0.5);
      c.translate(orbC.x + Math.cos(a) * 0.012, 0.022, orbC.z + Math.sin(a) * 0.012);
      steel.push(uvScale(c, 0.4));
    }
  }
  // frost orb (faceted icosphere with a jagged surface)
  {
    const o = new THREE.IcosahedronGeometry(orbR, 2);
    const a = o.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const v = new THREE.Vector3(a.getX(i), a.getY(i), a.getZ(i));
      const k = 1 + 0.06 * Math.sin(v.x * 400 + v.y * 230) * Math.cos(v.z * 310);
      v.multiplyScalar(k);
      a.setXYZ(i, v.x, v.y, v.z);
    }
    o.translate(orbC.x, orbC.y, orbC.z);
    gem.push(faceted(o));
  }
  g.add(mesh(merge(steel), M.steel, 'vm:hailstone:steel'));
  g.add(mesh(merge(brass), M.brass, 'vm:hailstone:brass'));
  const crystal = mesh(merge(gem.map((x) => (x.index ? x.toNonIndexed() : x))), M.crystalIce, 'vm:hailstone:orb');
  g.add(crystal);
  // charge shards (individual meshes, orbit animated by the viewmodel)
  const shardGeo = crystalGeo({ sides: 5, r: 0.0042, z0: 0.006, zMid: 0.0, z1: -0.013, back: 0.004, twist: 0.3, jag: 0.15 }, rng);
  const shards = [];
  for (let i = 0; i < 6; i++) {
    const s = mesh(shardGeo, M.crystalIce, 'vm:hailstone:shard' + i);
    g.add(s);
    shards.push({ mesh: s, phase: (i / 6) * Math.PI * 2, scale: 1 });
  }
  const orbCenter = anchor(g, orbC.x, orbC.y, orbC.z, 'orb');
  const muzzle = anchor(g, orbC.x, orbC.y, orbC.z - orbR - 0.006, 'muzzle');
  return { id: 'hailstone', group: g, muzzle, core: orbCenter, crystal, shards, orbC, orbR, pips: [], length: 0.15 };
}
