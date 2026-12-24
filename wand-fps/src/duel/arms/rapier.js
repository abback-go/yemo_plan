// OWNER: duel/arms (stub by core, to be replaced). A plain but proportioned
// rapier, built from code. Sword frame: origin = centre of the grip, -Z = tip,
// +X = edge on the wrist side, -X = edge on the knuckle side (knuckle bow), +-Y = flats
// (+Y carries the sight ring), metres.
import * as THREE from 'three';
import { lathe, merge, place, torusArc, uvScale } from '../../weapons/geo.js';

export const BLADE = {
  length: 0.885,                                  // guard face to tip
  gripToTip: 0.98, guardZ: -0.075,
  scopeCenter: new THREE.Vector3(0, 0.062, -0.1), // centre of the sight ring when unfolded
  scopeRadius: 0.034,
};
const RUNES = 7;

/** Mirror a part in X (keeps the faces pointing outward: a negative scale turns the winding around). */
function mirrorX(g) {
  g.scale(-1, 1, 1);
  const i = g.index;
  for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); }
  return g;
}

/** Blade: flat hexagonal section with a narrow fuller, tapering to the point. */
function bladeGeometry() {
  const z0 = BLADE.guardZ - 0.02, z1 = -BLADE.gripToTip;
  const N = 40, pos = [], uv = [];
  const ring = (u) => {
    const z = z0 + (z1 - z0) * u;
    const taper = Math.pow(1 - u, 0.42);
    const w = 0.0118 * (0.30 + 0.70 * (1 - u)) * Math.min(1, taper * 1.6 + 0.0001);      // half width
    const h = 0.0036 * (0.35 + 0.65 * (1 - u)) * Math.min(1, taper * 1.8 + 0.0001);      // half thickness
    const f = 0.35 * Math.max(0, 1 - Math.pow(Math.max(0, (u - 0.5) / 0.12), 2) * (u > 0.5 ? 1 : 0));  // fuller depth fades past the middle
    return [
      [w, 0], [w * 0.42, h], [w * 0.16, h * (1 - f)], [-w * 0.16, h * (1 - f)], [-w * 0.42, h],
      [-w, 0], [-w * 0.42, -h], [-w * 0.16, -h * (1 - f)], [w * 0.16, -h * (1 - f)], [w * 0.42, -h],
    ].map(([x, y]) => [x, y, z]);
  };
  const quad = (a, b, c, d) => { for (const p of [a, b, c, b, d, c]) { pos.push(...p); uv.push(p[0] * 30, p[2] * 6); } };
  for (let i = 0; i < N; i++) {
    const A = ring(i / N), B = ring((i + 1) / N);
    for (let k = 0; k < 10; k++) { const j = (k + 1) % 10; quad(A[k], A[j], B[k], B[j]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Seven slim lozenges along both fullers; attribute aRune = index 0..6 from the guard out. */
function runeGeometry() {
  const pos = [], idx = [];
  for (let r = 0; r < RUNES; r++) {
    const z = BLADE.guardZ - 0.085 - r * 0.062, hz = 0.016, hx = 0.0019, y = 0.0033 - r * 0.00012;
    for (const s of [1, -1]) {
      const c = [[0, y * s, z + hz], [hx, y * s, z], [0, y * s, z - hz], [-hx, y * s, z]];
      const tri = s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      for (const k of tri) { pos.push(...c[k]); idx.push(r); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRune', new THREE.Float32BufferAttribute(idx, 1));
  return g;
}

/** Hilt furniture: pommel, ferrules, cross bars, knuckle bow, side rings. */
function hiltGeometry() {
  const gz = BLADE.guardZ;
  const parts = [
    // faceted pommel
    lathe([{ z: 0.088, r: 0.0002 }, { z: 0.087, r: 0.007 }, { z: 0.079, r: 0.0132 }, { z: 0.069, r: 0.0128 }, { z: 0.061, r: 0.0082 }, { z: 0.056, r: 0.0096 }, { z: 0.052, r: 0.0092 }], { radial: 10, uTile: 0.05, vTile: 0.05 }),
    // collar between grip and guard, and the block the blade rises from
    lathe([{ z: gz + 0.022, r: 0.0096 }, { z: gz + 0.014, r: 0.0118 }, { z: gz + 0.004, r: 0.0125 }, { z: gz - 0.004, r: 0.0155, ry: 0.72 }, { z: gz - 0.016, r: 0.0125, ry: 0.6 }, { z: gz - 0.028, r: 0.0098, ry: 0.45 }, { z: gz - 0.029, r: 0.0002 }], { radial: 20, uTile: 0.05, vTile: 0.05 }),
  ];
  // crossguard: two slim quillons that curl toward the blade
  for (const s of [1, -1]) {
    const q = place(torusArc(0.05, 0.0036, 1.15, 18, 8), { p: [0.004, 0, gz - 0.054], r: [Math.PI / 2, 0, 0] });
    parts.push(s < 0 ? mirrorX(q) : q);
  }
  // knuckle bow on the -X side: out of the guard block, around the fingers (they reach 49 mm), back into the pommel neck
  const bow = new THREE.CatmullRomCurve3([[-0.008, gz - 0.006], [-0.036, gz - 0.002], [-0.058, gz + 0.026], [-0.061, 0.002], [-0.046, 0.04], [-0.02, 0.06], [-0.006, 0.063]].map(([x, z]) => new THREE.Vector3(x, 0, z)));
  parts.push(uvScale(new THREE.TubeGeometry(bow, 44, 0.0032, 8), 3.6, 0.4));
  // two tilted side rings
  for (const s of [1, -1]) {
    const ring = torusArc(0.03, 0.0027, Math.PI * 2, 36, 7);
    parts.push(place(ring, { p: [0.004, s * 0.029, gz - 0.012], r: [s * 0.62, 0, 0], s: [1, 0.86, 1] }));
  }
  return merge(parts);
}

function gripGeometry() {
  const rings = [];
  for (let i = 0; i <= 46; i++) {
    const u = i / 46, z = 0.053 - u * 0.107;
    rings.push({ z, r: 0.0084 + 0.0009 * Math.sin(Math.PI * u) });
  }
  // twisted wire wrap
  return lathe(rings, { radial: 26, uTile: 0.05, vTile: 0.05, mod: (th, z, r) => r + 0.00045 * Math.sin(th * 2 + z * 900) });
}

export function buildRapier(M) {
  const group = new THREE.Group(); group.name = 'duel:rapier';
  const blade = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0.86, 0.89, 0.93), metalness: 1, roughness: 0.24, envMapIntensity: 1.9,
    emissive: new THREE.Color(0.55, 0.66, 0.8), emissiveIntensity: 0.05,      // never black in the dark nave
    side: THREE.DoubleSide,
  });
  blade.name = 'duel_blade';
  const runeU = { uLit: { value: 0 }, uColor: { value: new THREE.Color(0.75, 0.88, 1) }, uPower: { value: 1 } };
  const runes = new THREE.ShaderMaterial({
    name: 'duel_runes', uniforms: runeU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: 'attribute float aRune; varying float vR; void main(){ vR = aRune; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uLit; uniform vec3 uColor; uniform float uPower; varying float vR;
void main(){ float on = clamp( uLit * ${RUNES}.0 - vR, 0.0, 1.0 ); gl_FragColor = vec4( uColor * uPower * ( 0.10 + 2.6 * on ), 1.0 ); }`,
  });
  const ringLight = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  ringLight.name = 'duel_ring_light';

  const add = (g, m, name) => { const o = new THREE.Mesh(g, m); o.name = 'duel:' + name; o.frustumCulled = false; group.add(o); return o; };
  add(bladeGeometry(), blade, 'blade');
  add(runeGeometry(), runes, 'runes').renderOrder = 2;
  add(hiltGeometry(), M.silver, 'hilt');
  add(gripGeometry(), M.wrap, 'grip');

  // sight ring: folded it frames the root of the blade like part of the guard, aiming swings it up
  const scope = new THREE.Group(); scope.name = 'duel:scope';
  scope.position.set(0, 0.012, BLADE.guardZ - 0.012);
  const rel = BLADE.scopeCenter.clone().sub(scope.position);
  const arm = new THREE.Group(); arm.position.copy(rel);
  const hoop = new THREE.Mesh(merge([
    torusArc(BLADE.scopeRadius, 0.0021, Math.PI * 2, 56, 8),
    place(torusArc(BLADE.scopeRadius + 0.0031, 0.0011, Math.PI * 2, 56, 6), { r: [0.05, 0.05, 0] }),
  ]), M.silver);
  const light = new THREE.Mesh(new THREE.TorusGeometry(BLADE.scopeRadius - 0.0034, 0.00045, 6, 64), ringLight);
  light.renderOrder = 3;
  for (const o of [hoop, light]) { o.frustumCulled = false; arm.add(o); }
  scope.add(arm);
  group.add(scope);

  return {
    group, scope, runeU, ringLight, materials: { blade, runes },
    /** 0 = folded forward, flat along the root of the blade; 1 = upright sight. */
    setScope(k) { scope.rotation.x = -(1 - k) * 1.52; const s = 0.8 + 0.2 * k; arm.scale.set(s, s, 1); },
  };
}
