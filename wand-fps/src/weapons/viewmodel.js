// OWNER: weapons. First-person viewmodel: gloved hands + robe sleeves holding
// the current implement, rendered in ctx.render.viewmodel.scene.
//
// Space: vmCamera copies the world camera transform every frame and `rig`
// sits exactly on it, so everything under `rig` is authored in VIEW space
// (metres, -Z forward). Hierarchy:
//   rig ─ body (bob, sway, breathing, landing: both hands)
//        ├ pivot (hip/ADS blend, sprint, slide, mantle, equip, reload, kick)
//        │   └ implement group (offset so the pivot is the grip) ─ right hand
//        └ left hand (free pose, or computed from an implement attachment)
//   rig ─ sleeves (placed from each hand's wrist toward an elbow hint)
// Lighting: own fixed light set (hemi + key + rim + tip point light), driven
// by ctx.lighting.sampleAt(eye) with readability floors; procedural PMREM
// environment for metal / crystal reflections. Light count never changes.
import * as THREE from 'three';
import { buildHand, buildSleeve, POSES, lerpPose, copyPose, solveGrip, mirrorGrip, measureGrip } from './hands.js';
import { buildWand, buildStaff, buildFocus, WAND_GRIP, STAFF_GRIP } from './implements.js';
import { buildViewmodelTextures } from './textures.js';
import { SpriteBatch, spriteMaterial, SPR } from '../spells/sprites.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sat = (x) => clamp(x, 0, 1);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - sat(t), 3);
const easeIn = (t) => Math.pow(sat(t), 2.2);
const TAU = Math.PI * 2;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

function spring(s, target, k, zeta, dt) {
  const c = 2 * zeta * Math.sqrt(k);
  s.v += (k * (target - s.x) - c * s.v) * dt;
  s.x += s.v * dt;
}
const S1 = () => ({ x: 0, v: 0 });

// ===================================================================== tuning
// pos = pivot (grip) position in view space, rot = [pitch, yaw, roll] (YXZ).
// Hand grips: in implement space, forearm (= hand +Z), back (= hand +Y) and a
// hand-space contact point `channel` that lands on implement point `at`.
/** Shaft direction (toward the implement tip) in right-hand space: across the palm, `deg` toward the fingers. */
function oblique(deg, y = 0) { const a = (deg * Math.PI) / 180; return [-Math.cos(a), y, -Math.sin(a)]; }
const CFG = {
  firefly: {
    grip: [0, 0, 0],
    hip: { pos: [0.135, -0.16, -0.34], rot: [0.27, 0.27, -0.12] },
    ads: { pos: [0.07, -0.105, -0.28], rot: [0.15, 0.16, -0.05] },
    // sprint: wand carried canted across the body, the fist stays in the lower right corner
    sprint: { pos: [-0.03, -0.005, 0.02], rot: [-0.4, 0.35, 0.4] },
    // diagonal power grip: the shaft enters at the thumb / index web, runs through the closed
    // fist (palm above, curled fingers below) and leaves at the pinky heel, pommel against the heel
    right: {
      solve: { rc: WAND_GRIP.rc, dir: oblique(25, 0.08), through: [0, -0.063], cup: 0.25, thumb: { wrap: true, side: 0.9, along: 0.7, shaft: 3, pref: [0.6, 0, 0, 0.65, 0.5], win: [1.2, 1.2, 1.2] } },
      at: [0, 0, 0], forearmView: [0.42, -0.55, 0.72],
    },
    left: {
      free: true, pose: 'ember',
      // off-hand rests low with a mote of light cupped in loosely curled fingers
      hip: { pos: [-0.2, -0.255, -0.38], fingers: [0.35, 0.3, -0.89], back: [-0.85, -0.4, 0.2] },
      ads: { pos: [-0.17, -0.34, -0.3], fingers: [0.3, 0.1, -0.95], back: [-0.92, -0.3, 0.1] },
      sprint: { pos: [-0.17, -0.3, -0.22], fingers: [0.2, -0.3, -0.93], back: [-0.9, 0.1, -0.3] },
    },
    glow: [1.0, 0.62, 0.24], coreSize: 0.028, flashSize: 0.1, runeR: 0.042, pipSize: 0.0075,
  },
  starlance: {
    grip: [0, 0, 0],
    hip: { pos: [0.14, -0.175, -0.26], rot: [0.03, 0.05, -0.04] },
    adsSight: [0, 0, -0.36], adsRot: [0, 0, 0],
    sprint: { pos: [-0.12, -0.02, 0.06], rot: [0.3, 0.95, 0.62] },
    right: {
      solve: { rc: STAFF_GRIP.rc, dir: oblique(25, 0.05), through: [0, -0.07], cup: 0.18, thumb: { pref: [0.6, 0, 0, 0.5, 0.5], win: [0.75, 0.75, 0.6] } },
      at: [0, 0, 0], forearmView: [0.3, -0.7, 0.65],
      // ADS: the hand chokes up the (uniform) wrap toward the head so the top of the fist
      // (thumb / index ring) sits inside the bottom of the sight picture instead of under the lens
      adsSlide: 0.06,
    },
    left: {
      // support hand: the same solved power grip (mirrored) on the thinner fore-shaft
      solve: { rc: 0.0142, dir: oblique(25, 0.05), through: [0, -0.07], cup: 0.18, thumb: { pref: [0.6, 0, 0, 0.5, 0.5], win: [0.75, 0.75, 0.6] } },
      attach: { axis: [0.62, 0, -0.78], channel: [0.004, -0.03, -0.068], at: [0, 0, -0.43], backView: [-0.75, -0.6, 0.2] },
      // ADS: palm-up cradle under the staff so the support sleeve drops out of the sight picture
      attachAds: { axis: [0.62, 0, -0.78], channel: [0.004, -0.03, -0.068], at: [0, 0, -0.43], backView: [-0.35, -0.9, 0.2] },
      stroke: { axis: [-0.7, 0, -0.7], up: [0, 1, 0], channel: [0.0, -0.02, -0.05], at: [0, 0.016, -0.5] },
      pose: 'cradle',
    },
    glow: [0.55, 0.78, 1.0], coreSize: 0.05, flashSize: 0.16, runeR: 0.06, pipSize: 0.008,
  },
  hailstone: {
    grip: [0, 0, 0],
    hip: { pos: [0.15, -0.135, -0.35], rot: [0.16, 0.12, -0.3] },
    ads: { pos: [0.045, -0.095, -0.31], rot: [0.12, 0.03, -0.06] },
    sprint: { pos: [-0.05, -0.08, 0.06], rot: [-0.55, 0.45, 0.6] },
    right: { pose: 'claw' },
    left: {
      attach: { forearm: [-0.75, -0.3, 0.55], back: [0, -1, 0.1], channel: [0.0, -0.02, -0.05], at: [0.0, -0.045, -0.03] },
      feed: { forearm: [-0.6, -0.2, 0.75], back: [-0.2, 0.3, 0.9], channel: [0.0, -0.02, -0.08], at: [-0.035, 0.075, -0.045] },
      pose: 'cup',
    },
    glow: [0.55, 0.86, 1.0], coreSize: 0.075, flashSize: 0.18, runeR: 0.05, pipSize: 0,
  },
};
/** Convert view-space forearm hints into implement space using the hip pose. */
for (const id in CFG) {
  const C = CFG[id];
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(C.hip.rot[0], C.hip.rot[1], C.hip.rot[2], 'YXZ')).invert();
  for (const g of [C.right, C.left.attach, C.left.attachAds]) {
    if (g && g.forearmView) g.forearm = V(...g.forearmView).applyQuaternion(q).toArray();
    if (g && g.backView) g.backHint = V(...g.backView).applyQuaternion(q).toArray();
  }
}
for (const id in CFG) {
  const L = CFG[id].left;
  if (!L.free) continue;
  L.qHip = quatFromBasis(L.hip.fingers, L.hip.back, new THREE.Quaternion());
  L.qAds = quatFromBasis(L.ads.fingers, L.ads.back, new THREE.Quaternion());
  L.qSprint = quatFromBasis(L.sprint.fingers, L.sprint.back, new THREE.Quaternion());
}
const ELBOW = { right: V(0.34, -0.52, 0.12), left: V(-0.34, -0.52, 0.12) };
const ELBOW_ADS_STAFF = V(-0.1, -0.8, 0.02);
const elbowL = V();

// ===================================================================== materials
function makeMaterials(T) {
  const std = (name, set, o = {}) => {
    const m = new THREE.MeshStandardMaterial({ map: set.map, normalMap: set.normalMap, roughnessMap: set.rm, metalnessMap: set.rm, roughness: 1, metalness: 1, ...o });
    m.name = name;
    return m;
  };
  const crystal = (name, color, emissive, ei) => {
    const m = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.1, metalness: 0, map: T.crystal.map, normalMap: T.crystal.normalMap,
      emissive, emissiveMap: T.crystal.emissiveMap, emissiveIntensity: ei,
      clearcoat: 1, clearcoatRoughness: 0.04, ior: 1.65, specularIntensity: 1, envMapIntensity: 1.4,
    });
    m.name = name;
    return m;
  };
  const M = {
    wandWood: std('vm_wand_wood', T.wandWood),
    ebony: std('vm_ebony', T.ebony),
    brass: std('vm_brass', T.brass, { envMapIntensity: 1.2 }),
    silver: std('vm_silver', T.silver, { envMapIntensity: 1.3 }),
    steel: std('vm_steel', T.steel, { envMapIntensity: 1.2 }),
    wrap: std('vm_wrap', T.wrap),
    glove: std('vm_glove', T.glove, { envMapIntensity: 0.8 }),
    sleeve: new THREE.MeshPhysicalMaterial({
      map: T.sleeve.map, normalMap: T.sleeve.normalMap, roughnessMap: T.sleeve.rm, metalnessMap: T.sleeve.rm, roughness: 1, metalness: 1,
      sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.14, 0.16, 0.26), envMapIntensity: 0.5,
    }),
    crystalGold: crystal('vm_crystal_gold', new THREE.Color(1.0, 0.72, 0.38), new THREE.Color(1.0, 0.5, 0.14), 1.6),
    crystalBlue: crystal('vm_crystal_blue', new THREE.Color(0.7, 0.85, 1.0), new THREE.Color(0.35, 0.62, 1.0), 1.6),
    crystalIce: crystal('vm_crystal_ice', new THREE.Color(0.78, 0.92, 1.0), new THREE.Color(0.4, 0.78, 1.0), 1.3),
    lens: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.75, 0.88, 1.0), roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 }),
    reticle: new THREE.MeshBasicMaterial({ map: reticleTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
  };
  M.sleeve.name = 'vm_sleeve'; M.lens.name = 'vm_lens'; M.reticle.name = 'vm_reticle';
  M.pipGold = M.crystalGold.clone(); M.pipGold.name = 'vm_pip_gold';
  M.pipBlue = M.crystalBlue.clone(); M.pipBlue.name = 'vm_pip_blue';
  return M;
}

/** Etched lens reticle: fine ring, four ticks, centre star, lower chevron. */
function reticleTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = S; cv.height = S;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.fillStyle = 'rgba(255,255,255,1)';
  g.lineWidth = 2.2;
  g.beginPath(); g.arc(0, 0, S * 0.34, 0, TAU); g.stroke();
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.beginPath(); g.arc(0, 0, S * 0.4, 0, TAU); g.stroke();
  // tick marks + small rune notches between them
  g.lineWidth = 2.4; g.strokeStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    g.beginPath(); g.moveTo(Math.cos(a) * S * 0.2, Math.sin(a) * S * 0.2); g.lineTo(Math.cos(a) * S * 0.33, Math.sin(a) * S * 0.33); g.stroke();
  }
  g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + TAU / 24;
    g.beginPath(); g.moveTo(Math.cos(a) * S * 0.36, Math.sin(a) * S * 0.36); g.lineTo(Math.cos(a) * S * 0.385, Math.sin(a) * S * 0.385); g.stroke();
  }
  // centre: tiny four-point star
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; const r = i % 2 ? S * 0.008 : S * 0.03; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath(); g.fill();
  // drop chevron
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.beginPath(); g.moveTo(-S * 0.035, S * 0.085); g.lineTo(0, S * 0.06); g.lineTo(S * 0.035, S * 0.085); g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Night environment for viewmodel reflections (equirect -> PMREM). */
export function buildEnvironment(renderer, moonDir) {
  const W = 256, H = 128;
  const data = new Uint16Array(W * H * 4);
  const md = moonDir.clone().normalize();
  const torches = [[0.06, 1.15], [0.02, -2.35], [0.2, 2.9], [-0.05, -0.6]];
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI;
    for (let i = 0; i < W; i++) {
      const phi = ((i + 0.5) / W - 0.5) * TAU;
      const x = Math.cos(phi) * Math.cos(lat), y = Math.sin(lat), z = Math.sin(phi) * Math.cos(lat);
      let r, g, b;
      if (y >= 0) { const k = Math.pow(y, 0.5); r = mix(0.075, 0.035, k); g = mix(0.085, 0.048, k); b = mix(0.115, 0.09, k); }
      else { const k = Math.min(1, -y * 5); r = mix(0.075, 0.03, k); g = mix(0.07, 0.026, k); b = mix(0.075, 0.022, k); }
      // stone arcade silhouettes near the horizon (darker bands)
      const arch = Math.abs(y) < 0.35 ? 0.55 + 0.45 * Math.abs(Math.sin(phi * 6)) : 1;
      r *= arch; g *= arch; b *= arch;
      const dm = Math.acos(clamp(x * md.x + y * md.y + z * md.z, -1, 1));
      const moon = 28 * Math.exp(-dm * dm / 0.0025) + 0.5 * Math.exp(-dm * dm / 0.09);
      r += moon * 0.78; g += moon * 0.84; b += moon * 1.0;
      for (const [tl, tp] of torches) {
        let dp = phi - tp; dp = Math.atan2(Math.sin(dp), Math.cos(dp));
        const d2 = dp * dp * 2 + (lat - tl) * (lat - tl) * 6;
        const k = 2.6 * Math.exp(-d2 / 0.02) + 0.22 * Math.exp(-d2 / 0.25);
        r += k * 1.0; g += k * 0.52; b += k * 0.2;
      }
      // tall window: cool panel
      { let dp = phi - 0.2; dp = Math.atan2(Math.sin(dp), Math.cos(dp)); if (Math.abs(dp) < 0.18 && lat > 0.05 && lat < 0.75) { const f = 0.35 * (1 - Math.abs(dp) / 0.18); r += f * 0.5; g += f * 0.62; b += f * 0.95; } }
      const o = (j * W + i) * 4;
      data[o] = toHalf(r); data[o + 1] = toHalf(g); data[o + 2] = toHalf(b); data[o + 3] = toHalf(1);
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromEquirectangular(tex);
  pm.dispose(); tex.dispose();
  return rt.texture;
}

// ===================================================================== helpers
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
function quatFrom(r, out) { _e.set(r[0] ?? r.x, r[1] ?? r.y, r[2] ?? r.z, 'YXZ'); return out.setFromEuler(_e); }

/**
 * Hand frame expressed in implement space. Two ways to author a grip:
 *  hand-space:      { axis (implement tip direction in hand space), up (implement +Y in hand space),
 *                     channel (hand point on the implement), at (implement-local point) }
 *  implement-space: { forearm (hand +Z), back (hand +Y), channel, at }
 */
function handInImpl(g) {
  if (g.axis) {
    const zi = V(...g.axis).normalize().negate();
    const build = (up) => {
      const yi = up.clone(); yi.addScaledVector(zi, -yi.dot(zi)).normalize();
      const xi = V().crossVectors(yi, zi);
      const m = new THREE.Matrix4().makeBasis(xi, yi, zi);          // implement -> hand
      m.setPosition(V(...g.channel).sub(V(...g.at).applyMatrix4(m)));
      return m.invert();
    };
    if (g.up) return build(V(...g.up));
    // roll about the implement axis chosen so the hand's +Z (toward the
    // forearm) best matches the forearm hint (implement space)
    const f = V(...(g.backHint || g.forearm)).normalize();
    const col = g.backHint ? 1 : 2;
    const y0 = V(0, 1, 0).addScaledVector(zi, -zi.y).normalize();
    const b = V().crossVectors(zi, y0);
    let best = null, bd = -9;
    for (let i = 0; i < 360; i++) {
      const a = (i * Math.PI) / 180;
      const m = build(y0.clone().multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a)));
      const d = V().setFromMatrixColumn(m, col).dot(f);
      if (d > bd) { bd = d; best = m; }
    }
    return best;
  }
  const z = V(...g.forearm).normalize();
  const y = V(...g.back); y.addScaledVector(z, -y.dot(z)).normalize();
  const x = V().crossVectors(y, z);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  const c = V(...g.channel).applyMatrix4(m);
  m.setPosition(V(...g.at).sub(c));
  return m;
}
/** Quaternion of a hand frame from view-space fingers (-Z) and back (+Y) directions. */
function quatFromBasis(fingers, back, out) {
  const z = V(...fingers).normalize().negate();
  const y = V(...back); y.addScaledVector(z, -y.dot(z)).normalize();
  const x = V().crossVectors(y, z);
  return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

const Q_FF_RELOAD = quatFromBasis([0.35, 0.25, -0.9], [-0.6, -0.75, 0.2], new THREE.Quaternion());

function track(keys, u, outP, outR) {
  // keys: [u, px, py, pz, rx, ry, rz]
  if (u <= keys[0][0]) { set6(keys[0], 1, outP, outR); return; }
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) {
      const a = keys[i - 1], b = keys[i];
      const t = ss(a[0], b[0], u);
      outP.set(mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t));
      outR.set(mix(a[4], b[4], t), mix(a[5], b[5], t), mix(a[6], b[6], t));
      return;
    }
  }
  set6(keys[keys.length - 1], 1, outP, outR);
}
function set6(k, w, P, R) { P.set(k[1] * w, k[2] * w, k[3] * w); R.set(k[4] * w, k[5] * w, k[6] * w); }

// reload choreography (pivot offsets in view space)
const RELOAD = {
  firefly: [[0, 0, 0, 0, 0, 0, 0], [0.14, -0.03, 0.012, 0.035, 0.28, 0.3, 0.5], [0.5, -0.032, 0.016, 0.033, 0.31, 0.28, 0.55], [0.72, -0.03, 0.013, 0.035, 0.28, 0.3, 0.5],
    [0.79, -0.028, 0.026, 0.018, 0.44, 0.28, 0.55], [0.9, -0.01, 0.008, 0.01, 0.08, 0.06, 0.12], [1, 0, 0, 0, 0, 0, 0]],
  starlance: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.07, 0.06, 0.05, 0.32, 0.34, -0.5], [0.7, -0.07, 0.065, 0.045, 0.34, 0.32, -0.55], [0.77, -0.07, 0.075, 0.035, 0.42, 0.32, -0.55],
    [0.92, -0.012, 0.012, 0.008, 0.05, 0.05, -0.06], [1, 0, 0, 0, 0, 0, 0]],
  hailstone: [[0, 0, 0, 0, 0, 0, 0], [1, -0.06, 0.04, 0.05, 0.62, 0.32, 0.7]],
};

// ===================================================================== viewmodel
export function createViewmodel(ctx, W) {
  const R = ctx.render;
  const vmScene = R.viewmodel.scene, vmCam = R.viewmodel.camera;
  const rngVm = ctx.rng('weapons:vm');
  const T = buildViewmodelTextures(ctx);
  const M = makeMaterials(T);
  const imps = { firefly: buildWand(M), starlance: buildStaff(M), hailstone: buildFocus(M) };

  const rig = new THREE.Group(); rig.name = 'vm:rig';
  const body = new THREE.Group(); body.name = 'vm:body';
  const pivot = new THREE.Group(); pivot.name = 'vm:pivot';
  rig.add(body); body.add(pivot);
  vmScene.add(rig);
  for (const id in imps) {
    const I = imps[id];
    I.group.visible = false;
    I.group.position.fromArray(CFG[id].grip).negate();
    pivot.add(I.group);
    // one solved grip per implement, used by every animation state (the right hand is parented to the implement)
    const RC = CFG[id].right;
    if (RC.solve) {
      const G = solveGrip(RC.solve);
      I.gripSolve = G;
      POSES['grip_' + id] = G.pose;
      RC.pose = 'grip_' + id;
      RC.axis = G.axis.toArray(); RC.channel = G.point.toArray();
    }
    const LC = CFG[id].left;
    if (LC.solve) {
      const GL = mirrorGrip(solveGrip(LC.solve));
      I.gripSolveL = GL;
      POSES['gripL_' + id] = GL.pose;
      LC.pose = 'gripL_' + id;
      for (const a of [LC.attach, LC.attachAds]) if (a) { a.axis = GL.axis.toArray(); a.channel = GL.point.toArray(); }
    }
    I.gripR = RC.forearm || RC.backHint ? handInImpl(RC) : new THREE.Matrix4();
    if (CFG[id].left.attach) I.attachL = handInImpl(CFG[id].left.attach);
    if (CFG[id].left.attachAds) I.attachLAds = handInImpl(CFG[id].left.attachAds);
    if (CFG[id].left.stroke) I.strokeL = handInImpl(CFG[id].left.stroke);
    if (CFG[id].left.feed) I.feedL = handInImpl(CFG[id].left.feed);
    // ADS pivot position from the sight constraint
    if (CFG[id].adsSight) {
      const q = quatFrom(CFG[id].adsRot, new THREE.Quaternion());
      const off = V(...(I.sight ? [I.sight.position.x, I.sight.position.y, I.sight.position.z] : [0, 0, 0])).sub(V(...CFG[id].grip)).applyQuaternion(q);
      CFG[id].ads = { pos: V(...CFG[id].adsSight).sub(off).toArray(), rot: CFG[id].adsRot };
    }
  }
  const handR = buildHand('right', M.glove), handL = buildHand('left', M.glove);
  const sleeveR = buildSleeve('right', M.sleeve), sleeveL = buildSleeve('left', M.sleeve);
  body.add(handL.mesh);
  rig.add(sleeveR, sleeveL);

  // lights (fixed set; only colours / intensities / directions change)
  const hemi = new THREE.HemisphereLight(0x8899cc, 0x1a1612, 1.0); hemi.position.set(0, 1, 0); hemi.name = 'vm:hemi';
  const key = new THREE.DirectionalLight(0xdfe6ff, 2.0); key.name = 'vm:key';
  const rim = new THREE.DirectionalLight(0x9fb8ff, 1.4); rim.name = 'vm:rim';
  const tip = new THREE.PointLight(0xffaa55, 0, 2.0, 2); tip.name = 'vm:tip';
  vmScene.add(hemi, key, key.target, rim, rim.target);
  rig.add(tip);

  // sprites (glows, runes, muzzle flash) in one draw
  const sprites = new SpriteBatch(160, spriteMaterial('vm_sprites'), 'vm:sprites');
  vmScene.add(sprites.mesh);

  // ------------------------------------------------------------------ state
  const st = {
    id: 'firefly', framed: false,
    fireT: -9, fireRot: 0, fireId: 'firefly', dryT: -9,
    gesture: null,
    kick: { x: S1(), y: S1(), z: S1(), rx: S1(), ry: S1(), rz: S1() },
    sway: { x: S1(), y: S1(), rx: S1(), ry: S1(), rz: S1() },
    land: S1(), landR: S1(), air: 0,
    slideW: 0, mantleW: 0, dashW: 0,
    prevYaw: 0, prevPitch: 0,
    smoothP: V(), smoothR: V(), smoothInit: false,
    shardScale: [0, 0, 0, 0, 0, 0], shardPopT: -9,
    insertT: -9, reloadStartT: -9,
    muzzleView: V(0.12, -0.1, -0.55), handView: { left: V(-0.2, -0.2, -0.35), right: V(0.15, -0.15, -0.3) },
    pipLevel: [],
  };
  const poseR = copyPose(POSES.relaxed), poseL = copyPose(POSES.relaxed);
  const _pa = copyPose(POSES.relaxed), _pb = copyPose(POSES.relaxed);

  ctx.events.on(ctx.EV.PLAYER_LAND, (e) => {
    const s = Math.min(9, (e && e.impactSpeed) || 2);
    st.land.v -= s * 0.035;
    st.landR.v -= s * 0.09;
  });

  // ------------------------------------------------------------------ api
  function setWeapon(id, instant) {
    st.id = id;
    for (const k in imps) imps[k].group.visible = k === id;
    const I = imps[id];
    I.group.add(handR.mesh);
    I.gripR.decompose(handR.mesh.position, handR.mesh.quaternion, handR.mesh.scale);
    if (instant) {
      for (const k in st.kick) { st.kick[k].x = 0; st.kick[k].v = 0; }
      st.smoothInit = false;
    }
    for (let i = 0; i < 6; i++) st.shardScale[i] = 0;
  }
  function onFire(def) {
    st.fireT = ctx.time.t; st.fireId = def.id;
    st.fireRot = rngVm.float(0, TAU);
    const K = def.recoil.kick, ads = W.api.ads;
    const pk = mix(1, 0.6, ads), rk = mix(1, 0.32, ads);
    const wP = Math.sqrt(300) * 1.5, wR = Math.sqrt(260) * 1.5;
    st.kick.z.v += K.back * wP * pk * rngVm.float(0.9, 1.1);
    st.kick.y.v += K.up * wP * pk * rngVm.float(0.8, 1.2);
    st.kick.x.v += K.back * 0.12 * wP * rngVm.float(-1, 1);
    st.kick.rx.v += K.pitch * wR * rk * rngVm.float(0.85, 1.15);
    st.kick.ry.v += K.yaw * wR * rk * rngVm.float(-1, 1);
    st.kick.rz.v += K.roll * wR * rk * rngVm.float(-1, 1);
  }
  function onDry() { st.dryT = ctx.time.t; st.kick.rx.v += 0.4; st.kick.z.v += 0.08; }
  function onReload(phase) {
    const t = ctx.time.t;
    if (phase === 'start') st.reloadStartT = t;
    if (phase === 'insert') { st.insertT = t; if (st.id === 'hailstone') st.shardPopT = t; }
  }
  function onEquipment(kind) { st.gesture = { kind, t0: ctx.time.t }; }

  const _w = V();
  function viewToWorld(v, out) {
    const cam = R.camera;
    const tv = Math.tan((vmCam.fov * Math.PI) / 360), tw = Math.tan((cam.fov * Math.PI) / 360);
    const k = tw / tv;
    return out.set(v.x * k, v.y * k, v.z).applyMatrix4(cam.matrixWorld);
  }
  function muzzleWorld(out = V()) { return viewToWorld(st.muzzleView, out); }
  function handWorld(side = 'left', out = V()) { return viewToWorld(st.handView[side] || st.handView.left, out); }
  function flash01() {
    const dt = ctx.time.t - st.fireT;
    const life = W.defs[st.fireId] ? W.defs[st.fireId].flash.life : 0.06;
    return dt < 0 ? 0 : Math.max(0, 1 - dt / (life * 1.2)) ** 2;
  }

  // ------------------------------------------------------------------ tick (fixed step)
  function tick() { /* animation is evaluated per render frame from tick-time state */ }

  // ------------------------------------------------------------------ frame
  const P = V(), Rr = V(), oP = V(), oR = V(), tP = V(), tR = V();
  const qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
  const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), rigInv = new THREE.Matrix4();
  const pA = V(), pB = V(), sA = V();
  const camRight = V(), camUp = V(), camFwd = V(), camPos = V();
  const wTmp = V(), wTmp2 = V();

  function addOff(p, r, w) { P.addScaledVector(p, w); Rr.addScaledVector(r, w); }

  function gestureState(t) {
    const g = st.gesture;
    if (!g) return null;
    const a = t - g.t0;
    const dur = g.kind === 'shockwave' ? 0.62 : g.kind === 'ward' ? 0.6 : 0.36;
    if (a > dur) { st.gesture = null; return null; }
    return { kind: g.kind, a, u: a / dur, env: ss(0, 0.1, a) * (1 - ss(dur - 0.22, dur, a)) };
  }

  function frame(frameDt) {
    const dt = clamp(frameDt || 1 / 60, 1 / 240, 1 / 30);
    const t = ctx.time.t;
    const pl = ctx.player;
    const cam = R.camera;
    const id = st.id, C = CFG[id], I = imps[id], def = W.defs[id], slot = W.slots[id];
    const ads = W.api.ads;

    // ---- camera
    cam.updateMatrixWorld();
    cam.matrixWorld.decompose(camPos, qA, sA);
    rig.position.copy(camPos); rig.quaternion.copy(qA);
    vmCam.position.copy(camPos); vmCam.quaternion.copy(qA);
    const fov = mix(def.vm.fov, def.vm.adsFov, ads);
    if (Math.abs(vmCam.fov - fov) > 1e-3) { vmCam.fov = fov; vmCam.updateProjectionMatrix(); }
    vmCam.updateMatrixWorld();
    camRight.setFromMatrixColumn(vmCam.matrixWorld, 0);
    camUp.setFromMatrixColumn(vmCam.matrixWorld, 1);
    camFwd.setFromMatrixColumn(vmCam.matrixWorld, 2).negate();

    // ---- look sway (exclude recoil-driven look changes)
    const added = W.consumeLookAdded();
    if (!st.framed) { st.prevYaw = pl.yaw; st.prevPitch = pl.pitch; }
    let dYaw = pl.yaw - st.prevYaw - added.yaw, dPitch = pl.pitch - st.prevPitch - added.pitch;
    st.prevYaw = pl.yaw; st.prevPitch = pl.pitch;
    if (Math.abs(dYaw) > 0.5 || Math.abs(dPitch) > 0.5) { dYaw = 0; dPitch = 0; }
    const swayK = mix(1, 0.25, ads);
    const yawRate = clamp(dYaw / dt, -6, 6), pitchRate = clamp(dPitch / dt, -6, 6);
    spring(st.sway.x, -yawRate * 0.006 * swayK, 120, 0.7, dt);
    spring(st.sway.y, -pitchRate * 0.005 * swayK, 120, 0.7, dt);
    spring(st.sway.ry, yawRate * 0.022 * swayK, 140, 0.65, dt);
    spring(st.sway.rx, pitchRate * 0.02 * swayK, 140, 0.65, dt);
    spring(st.sway.rz, yawRate * 0.03 * swayK, 110, 0.6, dt);

    // ---- movement state weights
    const sprintW = sat(pl.sprintBlend || 0) * (1 - ads);
    st.slideW += ((pl.state === 'slide' ? 1 : 0) - st.slideW) * (1 - Math.exp(-10 * dt));
    st.mantleW = pl.state === 'mantle' ? Math.sin(Math.PI * sat(pl.mantle01 || 0)) : st.mantleW * Math.exp(-12 * dt);
    st.dashW += ((pl.dashing ? 1 : 0) - st.dashW) * (1 - Math.exp(-18 * dt));
    const vy = pl.velocity ? pl.velocity.y : 0;
    st.air += ((pl.state === 'air' ? clamp(-vy * 0.004, -0.025, 0.03) : 0) - st.air) * (1 - Math.exp(-8 * dt));
    spring(st.land, 0, 140, 0.55, dt);
    spring(st.landR, 0, 120, 0.5, dt);

    // ---- pivot pose: hip / ADS
    P.fromArray(C.hip.pos).lerp(tP.fromArray(C.ads.pos), ads);
    Rr.fromArray(C.hip.rot).lerp(tR.fromArray(C.ads.rot), ads);
    // sprint (with a step-synced swing)
    if (sprintW > 0.001) {
      const ph = (pl.bob && pl.bob.phase) || 0;
      addOff(oP.fromArray(C.sprint.pos), oR.fromArray(C.sprint.rot), sprintW);
      P.x += 0.022 * Math.sin(Math.PI * ph) * sprintW; P.y += -0.014 * Math.abs(Math.cos(Math.PI * ph)) * sprintW;
      Rr.z += 0.08 * Math.sin(Math.PI * ph) * sprintW; Rr.y += 0.05 * Math.sin(Math.PI * ph) * sprintW;
    }
    // slide / mantle / dash / air
    addOff(oP.set(-0.03, -0.025, 0.02), oR.set(0.02, 0.04, 0.26), st.slideW * (1 - 0.6 * ads));
    addOff(oP.set(0.02, -0.2, 0.06), oR.set(-0.7, 0.1, -0.2), st.mantleW);
    addOff(oP.set(0, -0.05, 0.07), oR.set(-0.18, 0, 0.18), st.dashW);
    P.y += st.air;

    // equip / holster
    let ek = 0;
    if (W.state === 'equip') ek = 1 - easeOut(W.stateT / Math.max(0.01, W.stateDur));
    else if (W.state === 'holster') ek = easeIn(W.stateT / Math.max(0.01, W.stateDur));
    if (ek > 0) addOff(oP.set(0.03, -0.3, 0.06), oR.set(-1.05, 0.25, -0.4), ek);

    // reload
    const r = W.reload;
    let reloadU = -1, reloadW = 0;
    if (r && W.state === 'reload') {
      if (r.type === 'channel') {
        reloadU = sat(r.t / r.dur);
        track(RELOAD[id], reloadU, oP, oR); addOff(oP, oR, 1);
        reloadW = ss(0.02, 0.15, reloadU) * (1 - ss(0.86, 0.98, reloadU));
      } else {
        const Rd = def.reload;
        let w = 1;
        if (r.phase === 'start') w = ss(0, 1, r.phaseT / Rd.start);
        else if (r.phase === 'end') w = 1 - ss(0, 1, r.phaseT / Rd.end);
        reloadW = w;
        track(RELOAD.hailstone, 1, oP, oR); addOff(oP, oR, w);
        if (r.phase === 'loop') {
          const c = r.phaseT / Rd.per;
          const flick = Math.sin(Math.PI * ss(0.35, 0.75, c));
          P.y += 0.008 * flick; Rr.x += 0.06 * flick; Rr.z -= 0.05 * flick;
        }
        reloadU = r.phase === 'loop' ? sat(r.phaseT / Rd.per) : -1;
      }
    }
    // equipment gesture: implement dips out of the way
    const G = gestureState(t);
    if (G) {
      if (G.kind === 'shockwave') addOff(oP.set(0.03, -0.025, 0.02), oR.set(-0.18, -0.1, -0.2), G.env);
      else if (G.kind === 'ward') addOff(oP.set(0.03, -0.05, 0.03), oR.set(-0.2, -0.1, -0.18), G.env);
      else addOff(oP.set(0, -0.05, 0.06), oR.set(-0.2, 0, 0.2), G.env);
    }
    // dry fire twitch
    const dryA = t - st.dryT;
    if (dryA < 0.3) { const k = Math.sin(Math.PI * dryA / 0.3); Rr.z += 0.05 * k; P.y -= 0.004 * k; }

    // smooth animated targets (protects against cancels / pops); ADS stays crisp
    if (!st.smoothInit) { st.smoothP.copy(P); st.smoothR.copy(Rr); st.smoothInit = true; }
    const ks = 1 - Math.exp(-(ads > 0.5 ? 60 : 30) * dt);
    st.smoothP.lerp(P, ks); st.smoothR.lerp(Rr, ks);

    // kick springs
    const K = st.kick;
    spring(K.z, 0, 300, 0.62, dt); spring(K.y, 0, 300, 0.62, dt); spring(K.x, 0, 300, 0.62, dt);
    spring(K.rx, 0, 260, 0.55, dt); spring(K.ry, 0, 260, 0.55, dt); spring(K.rz, 0, 220, 0.5, dt);
    pivot.position.set(st.smoothP.x + K.x.x, st.smoothP.y + K.y.x, st.smoothP.z + K.z.x);
    pivot.rotation.set(st.smoothR.x + K.rx.x, st.smoothR.y + K.ry.x, st.smoothR.z + K.rz.x, 'YXZ');

    // ---- body: breathing, bob, sway, landing (both arms)
    const breathK = mix(1, def.scope ? 0.4 : 0.25, ads);
    const bt = t * TAU * 0.24;
    const bob = pl.bob || { phase: 0, amount: 0 };
    const bobK = sat(bob.amount || 0) * mix(1, 0.18, ads) * (1 - sprintW * 0.4);
    const bph = bob.phase || 0;
    body.position.set(
      st.sway.x.x + 0.0075 * Math.sin(Math.PI * bph) * bobK + 0.0006 * Math.sin(bt * 0.5) * breathK,
      st.sway.y.x - 0.0055 * Math.abs(Math.sin(Math.PI * bph)) * bobK + 0.0016 * Math.sin(bt) * breathK + st.land.x,
      0.0008 * Math.sin(bt) * breathK);
    body.rotation.set(
      st.sway.rx.x + 0.004 * Math.sin(bt + 0.8) * breathK + st.landR.x + 0.012 * Math.abs(Math.sin(Math.PI * bph)) * bobK,
      st.sway.ry.x + 0.01 * Math.sin(Math.PI * bph) * bobK,
      st.sway.rz.x - 0.018 * Math.sin(Math.PI * bph) * bobK + 0.002 * Math.sin(bt * 0.5) * breathK, 'YXZ');

    rig.updateMatrixWorld(true);
    pivot.updateMatrix(); I.group.updateMatrix();

    // ---- left hand
    leftHand(t, ads, sprintW, G, r, reloadU, reloadW, ek);
    // ---- right hand pose
    copyPose(POSES[C.right.pose], poseR);
    if (r && id === 'hailstone' && reloadW > 0) lerpPose(poseR, POSES.cup, 0.35 * reloadW, poseR);
    if (id === 'hailstone') {
      const fa = t - st.fireT;
      if (fa < 0.22 && st.fireId === 'hailstone') lerpPose(poseR, POSES.release, Math.sin(Math.PI * fa / 0.22) * 0.7, poseR);
    }
    if (st.mantleW > 0.01) lerpPose(poseR, POSES.fist, st.mantleW * 0.5, poseR);
    handR.setPose(poseR);
    handR.mesh.position.setFromMatrixPosition(I.gripR);
    if (C.right.adsSlide) handR.mesh.position.z -= C.right.adsSlide * ads;
    rig.updateMatrixWorld(true);

    // ---- sleeves
    rigInv.copy(rig.matrixWorld).invert();
    placeArm(sleeveR, handR, ELBOW.right);
    // staff ADS: tuck the support elbow down under the staff so the sleeve clears the sight picture
    elbowL.copy(ELBOW.left);
    if (id === 'starlance') elbowL.lerp(ELBOW_ADS_STAFF, ads * (1 - sprintW));
    placeArm(sleeveL, handL, elbowL);
    rig.updateMatrixWorld(true);

    // ---- anchors for gameplay (view space)
    I.muzzle.getWorldPosition(wTmp); st.muzzleView.copy(wTmp).applyMatrix4(rigInv);
    st.handView.left.set(0, -0.025, -0.06).applyMatrix4(handL.mesh.matrixWorld).applyMatrix4(rigInv);
    st.handView.right.set(0, -0.025, -0.06).applyMatrix4(handR.mesh.matrixWorld).applyMatrix4(rigInv);
    st.framed = true;

    // ---- lights
    lights(t, C, I);
    // ---- glows, pips, runes, flash
    effects(t, dt, C, I, def, slot, ads, r, reloadU, reloadW, G);
    // ---- debug: look at the rig from another point (lookdev shots only). space: 'rig' (view
    // space, default) | 'handR' | 'handL' (hand-local: wrist origin, fingers -Z, back +Y).
    // solo: 'right' | 'left' hides the other arm (hand + sleeve) so a close-up reads cleanly
    const solo = out.debugView && out.debugView.solo;
    handL.mesh.visible = sleeveL.visible = solo !== 'right';
    handR.mesh.visible = sleeveR.visible = solo !== 'left';
    if (out.debugView) {
      const d = out.debugView;
      const ref = d.space === 'handR' ? handR.mesh.matrixWorld : d.space === 'handL' ? handL.mesh.matrixWorld : rig.matrixWorld;
      vmCam.position.set(d.eye[0], d.eye[1], d.eye[2]).applyMatrix4(ref);
      if (d.up) vmCam.up.set(d.up[0], d.up[1], d.up[2]).transformDirection(ref);
      else vmCam.up.copy(camUp);
      vmCam.lookAt(wTmp.set(d.target[0], d.target[1], d.target[2]).applyMatrix4(ref));
      if (d.fov && vmCam.fov !== d.fov) { vmCam.fov = d.fov; vmCam.updateProjectionMatrix(); }
      vmCam.updateMatrixWorld();
      if (d.light) lookdevLights(d.light);
      vmCam.up.set(0, 1, 0);
    }
  }

  /** Lookdev: re-aim the existing key / rim lights relative to the debug camera (no new lights). */
  const _dr = V(), _du = V(), _df = V(), _dp = V();
  function lookdevLights(L) {
    _dr.setFromMatrixColumn(vmCam.matrixWorld, 0); _du.setFromMatrixColumn(vmCam.matrixWorld, 1); _df.setFromMatrixColumn(vmCam.matrixWorld, 2).negate();
    _dp.copy(vmCam.position);
    // key: above-left of the camera (or L.dir = [right, up, forward] in camera space), rim: behind
    // the subject from the upper right
    const kd = L.dir || [-1.6, 2.2, 0.8];
    key.position.copy(_dp).addScaledVector(_dr, kd[0]).addScaledVector(_du, kd[1]).addScaledVector(_df, kd[2]);
    key.target.position.copy(_dp).addScaledVector(_df, 0.3);
    key.intensity = L.key ?? 2.6; key.color.setRGB(1.0, 0.96, 0.9);
    rim.position.copy(_dp).addScaledVector(_df, 4).addScaledVector(_du, 1.5).addScaledVector(_dr, 1.2);
    rim.target.position.copy(_dp).addScaledVector(_df, 0.3);
    rim.intensity = L.rim ?? 2.2;
    hemi.color.setRGB(0.42, 0.46, 0.58).multiplyScalar(L.fill ?? 1); hemi.groundColor.setRGB(0.12, 0.1, 0.085).multiplyScalar(L.fill ?? 1);
    key.updateMatrixWorld(); key.target.updateMatrixWorld(); rim.updateMatrixWorld(); rim.target.updateMatrixWorld();
  }

  /**
   * CPU check of the current right-hand grip (and the staff support hand): the shaft is taken from the
   * implement's own axis through the hand's actual transform, then the skinned hand is measured (mm).
   */
  const _gi = new THREE.Matrix4(), _gc = V(), _gd = V();
  function gripReport(which = 'right') {
    const I = imps[st.id];
    const hand = which === 'left' ? handL : handR;
    const solved = which === 'left' ? I.gripSolveL : I.gripSolve;
    if (!solved) return null;
    if (which === 'right') _gi.copy(handR.mesh.matrix).invert();       // implement -> hand
    else {
      // left hand lives under body; express the implement axis in its local frame
      I.group.updateMatrixWorld(true); handL.mesh.updateMatrixWorld(true);
      _gi.copy(handL.mesh.matrixWorld).invert().multiply(I.group.matrixWorld);
    }
    const at = which === 'left' ? CFG[st.id].left.attach.at : CFG[st.id].right.at;
    _gc.fromArray(at).applyMatrix4(_gi);
    _gd.set(0, 0, -1).transformDirection(_gi);
    const m = measureGrip(hand, _gc, _gd, solved.rc);
    m.id = st.id; m.hand = which; m.solver = solved.fit;
    return m;
  }

  // left hand: free pose (wand) or implement attachment, blended with gestures / reload
  const lp = V(), lq = new THREE.Quaternion(), gp = V(), gq = new THREE.Quaternion();
  function leftHand(t, ads, sprintW, G, r, reloadU, reloadW, ek) {
    const id = st.id, C = CFG[id], I = imps[id], L = C.left;
    // base
    if (L.free) {
      lp.fromArray(L.hip.pos).lerp(tP.fromArray(L.ads.pos), ads).lerp(tP.fromArray(L.sprint.pos), sprintW);
      // idle: fingers breathe, hand drifts slightly
      lp.y += 0.003 * Math.sin(t * 1.7); lp.x += 0.002 * Math.sin(t * 1.1);
      lq.copy(L.qHip).slerp(L.qAds, ads).slerp(L.qSprint, sprintW);
      copyPose(POSES[L.pose], poseL);
      lerpPose(poseL, POSES.relaxed, 0.15 + 0.1 * Math.sin(t * 0.9), poseL);
    } else {
      mA.multiplyMatrices(pivot.matrix, I.group.matrix).multiply(I.attachL);
      mA.decompose(lp, lq, sA);
      if (I.attachLAds && ads > 0) {
        mA.multiplyMatrices(pivot.matrix, I.group.matrix).multiply(I.attachLAds);
        mA.decompose(gp, gq, sA);
        lp.lerp(gp, ads); lq.slerp(gq, ads);
      }
      copyPose(POSES[L.pose], poseL);
    }
    // equip: free hand drops with the implement
    if (L.free && ek > 0) { lp.y -= 0.25 * ek; lp.z += 0.05 * ek; }
    // reload choreography
    if (r && reloadW > 0) {
      if (id === 'firefly') {
        // weave over the crystal
        mB.multiplyMatrices(pivot.matrix, I.group.matrix);
        gp.copy(I.core.position).applyMatrix4(mB);
        // palm cupped below-left of the crystal, facing it, small slow circles
        const th = reloadU * TAU * 2.2;
        gp.x += -0.052 + 0.01 * Math.cos(th); gp.y += -0.05 + 0.008 * Math.sin(th); gp.z += 0.045 + 0.008 * Math.sin(th);
        gq.copy(Q_FF_RELOAD);
        lp.lerp(gp, reloadW); lq.slerp(gq, reloadW);
        lerpPose(poseL, POSES.cup, reloadW, poseL);
        lerpPose(poseL, POSES.claw, reloadW * (0.25 + 0.25 * Math.sin(th * 2)), poseL);
      } else if (id === 'starlance') {
        // slide forward along the studs and back
        const s = ss(0.18, 0.62, reloadU) * (1 - ss(0.74, 0.9, reloadU));
        const strokeZ = mix(-0.47, -0.74, ss(0.25, 0.68, reloadU));
        mB.copy(I.strokeL); mB.elements[14] += strokeZ - (-0.5);
        mA.multiplyMatrices(pivot.matrix, I.group.matrix).multiply(mB);
        mA.decompose(gp, gq, sA);
        lp.lerp(gp, s); lq.slerp(gq, s);
        lerpPose(poseL, POSES.flat, s * 0.8, poseL);
      } else if (id === 'hailstone') {
        const c = reloadU >= 0 ? reloadU : 0;
        const k = reloadW * (r.phase === 'loop' ? Math.sin(Math.PI * ss(0.05, 0.85, c)) : 0.3);
        mA.multiplyMatrices(pivot.matrix, I.group.matrix).multiply(I.feedL);
        mA.decompose(gp, gq, sA);
        lp.lerp(gp, k); lq.slerp(gq, k);
        lerpPose(poseL, POSES.cast, k, poseL);
      }
    }
    // gestures (body-space targets)
    if (G) {
      let w = G.env;
      if (G.kind === 'shockwave') {
        const wind = ss(0, 0.13, G.a), rel = ss(0.15, 0.27, G.a);
        gp.set(-0.17, -0.1, -0.34).lerp(tP.set(-0.06, -0.07, -0.55), rel);
        quatFrom(tR.set(0.55, 0.25, 2.1).lerp(oR.set(0.25, -0.1, 0.2), rel), gq);
        copyPose(POSES.cup, _pa); lerpPose(_pa, POSES.release, rel, _pb);
        lerpPose(poseL, _pb, w, poseL);
        w *= Math.max(wind, rel);
      } else if (G.kind === 'ward') {
        const push = ss(0.05, 0.22, G.a);
        gp.set(-0.09, -0.07, -0.3).lerp(tP.set(-0.06, -0.035, -0.43), push);
        quatFrom(tR.set(1.3, -0.12, 0.2), gq);
        lerpPose(poseL, POSES.cast, w, poseL);
      } else {
        gp.set(-0.2, -0.26, -0.24); quatFrom(tR.set(-0.35, 0.2, 1.5), gq);
        lerpPose(poseL, POSES.relaxed, w, poseL);
      }
      lp.lerp(gp, w); lq.slerp(gq, w);
    }
    // mantle: free hand reaches forward and plants
    if (L.free && st.mantleW > 0.01) {
      gp.set(-0.12, -0.22, -0.46); quatFrom(tR.set(-0.25, -0.1, 0.05), gq);
      lp.lerp(gp, st.mantleW); lq.slerp(gq, st.mantleW);
      lerpPose(poseL, POSES.plant, st.mantleW, poseL);
    }
    handL.mesh.position.copy(lp); handL.mesh.quaternion.copy(lq);
    handL.setPose(poseL);
  }

  const _sx = V(), _sy = V(), _sz = V(), _hz = V(), _sm = new THREE.Matrix4(), _up = V(), _hq = new THREE.Quaternion();
  const MAX_BEND = 0.75;
  /** Bend the glove cuff toward the elbow hint and hang the sleeve along that forearm line. */
  function placeArm(sleeve, hand, hint) {
    _sm.multiplyMatrices(rigInv, hand.mesh.matrixWorld);
    pA.setFromMatrixPosition(_sm);                           // wrist (rig space)
    _hz.setFromMatrixColumn(_sm, 2).normalize();             // hand +Z (toward the forearm)
    pB.copy(hint).sub(pA).normalize();
    _sz.copy(_hz).multiplyScalar(0.3).addScaledVector(pB, 0.7).normalize();
    const ang = Math.acos(clamp(_sz.dot(_hz), -1, 1));
    if (ang > MAX_BEND) {
      // rotate _hz toward _sz by MAX_BEND
      _sx.crossVectors(_hz, _sz).normalize();
      _sz.copy(_hz).applyAxisAngle(_sx, MAX_BEND);
    }
    // cuff bone: hand-local direction of the forearm
    _hq.setFromRotationMatrix(_sm).invert();
    _sy.copy(_sz).applyQuaternion(_hq);
    hand.cuff.quaternion.setFromUnitVectors(Z_AXIS, _sy);
    // sleeve frame: +Z along the forearm, +Y as close to world up as possible
    _up.set(0, 1, 0).applyQuaternion(qB.copy(rig.quaternion).invert());
    _sy.copy(_up).addScaledVector(_sz, -_up.dot(_sz)).normalize();
    _sx.crossVectors(_sy, _sz);
    _sm.makeBasis(_sx, _sy, _sz);
    _sm.setPosition(pA.addScaledVector(_sz, 0.05));
    _sm.decompose(sleeve.position, sleeve.quaternion, sleeve.scale);
  }

  // ------------------------------------------------------------------ lighting
  const _kd = V(), _rd = V(), _eye = V();
  const _amb = new THREE.Color(), _kc = new THREE.Color();
  function lights(t, C, I) {
    _eye.copy(camPos);
    const s = ctx.lighting && ctx.lighting.sampleAt ? ctx.lighting.sampleAt(_eye) : null;
    _amb.copy(s ? s.ambient : new THREE.Color(0x3a4a70));
    const ai = s ? s.ambientIntensity : 0.5;
    // readability floor: never let the arms fall into black
    const lum = (_amb.r * 0.3 + _amb.g * 0.59 + _amb.b * 0.11) * ai;
    const lift = lum < 0.16 ? 0.16 / Math.max(lum, 1e-3) : 1;
    hemi.color.copy(_amb).multiplyScalar(Math.min(3, ai * lift * 1.6));
    hemi.groundColor.setRGB(0.09, 0.075, 0.06).multiplyScalar(Math.min(3, lift));
    hemi.intensity = 1;
    _kc.copy(s ? s.key : new THREE.Color(0xb8c8ff));
    key.color.copy(_kc);
    key.intensity = clamp((s ? s.keyIntensity : 1.2) * 1.5, 1.3, 3.2);
    _kd.copy(s && s.keyDirection ? s.keyDirection : V(-0.35, 0.62, -0.7)).normalize();
    // backlit key (light ahead of the view) -> swing toward an over-the-shoulder key
    _rd.copy(camUp).multiplyScalar(0.75).addScaledVector(camRight, -0.35).addScaledVector(camFwd, -0.55).normalize();
    const back = sat(_kd.dot(camFwd) + 0.25);
    _kd.lerp(_rd, back * 0.75).normalize();
    key.position.copy(camPos).addScaledVector(_kd, 3); key.target.position.copy(camPos);
    // rim: from ahead / above / right, cool
    _rd.copy(camFwd).multiplyScalar(0.8).addScaledVector(camUp, 0.55).addScaledVector(camRight, 0.35).normalize();
    rim.position.copy(camPos).addScaledVector(_rd, 3); rim.target.position.copy(camPos);
    rim.color.setRGB(0.62, 0.74, 1.0); rim.intensity = 1.6;
    key.updateMatrixWorld(); key.target.updateMatrixWorld(); rim.updateMatrixWorld(); rim.target.updateMatrixWorld();
    // tip light: crystal idle glow + muzzle flash
    const f = flash01();
    const charged = W.slots[st.id].charges > 0 ? 1 : 0.3;
    tip.position.copy(st.muzzleView).lerp(wTmp.copy(I.core.getWorldPosition(wTmp2)).applyMatrix4(rigInv), 0.5);
    tip.color.setRGB(C.glow[0], C.glow[1], C.glow[2]);
    tip.intensity = (0.05 + 0.02 * Math.sin(t * 3.1)) * charged + f * (st.id === 'starlance' ? 2.2 : 1.4);
    tip.distance = 2.0;
  }

  // ------------------------------------------------------------------ effects
  const sp = V(), sq = V();
  function effects(t, dt, C, I, def, slot, ads, r, reloadU, reloadW, G) {
    sprites.begin();
    const f = flash01();
    const g = C.glow;
    const charged = slot.charges > 0;
    // crystal glow material
    const cm = I.crystal.material;
    cm.emissiveIntensity = (charged ? 1.5 + 0.25 * Math.sin(t * 2.6) : 0.35) + f * 5 + (reloadW > 0 ? 1.2 * reloadW : 0);
    // core halo
    I.core.getWorldPosition(sp);
    const cs = C.coreSize * (1 + 0.6 * f) * (charged ? 1 : 0.6);
    const ci = (charged ? 0.55 + 0.12 * Math.sin(t * 2.6) : 0.15) + f * 2.2 + reloadW * 0.8;
    sprites.billboard(sp, camRight, camUp, cs, cs, t * 0.3, SPR.glow, g[0] * ci, g[1] * ci, g[2] * ci, 1);
    // motes drifting around the core
    for (let i = 0; i < 5; i++) {
      const a = t * (0.7 + i * 0.13) + i * 1.7;
      const rr = C.coreSize * (0.35 + 0.25 * Math.sin(a * 1.3 + i));
      sq.copy(sp).addScaledVector(camRight, Math.cos(a) * rr).addScaledVector(camUp, Math.sin(a * 1.1) * rr * 0.8);
      const k = (charged ? 0.6 : 0.15) * (0.5 + 0.5 * Math.sin(a * 2.3));
      sprites.billboard(sq, camRight, camUp, 0.0022, 0.0022, 0, SPR.mote, g[0] * k * 2, g[1] * k * 2, g[2] * k * 2, 1);
    }
    // charge pips
    pipLevels(def, slot, r, reloadU);
    I.pips.forEach((p, i) => {
      const L = st.pipLevel[i] || 0;
      p.mesh.material.emissiveIntensity = 0.12 + 2.4 * L;
      if (L > 0.02 && C.pipSize > 0) {
        sp.copy(p.pos).applyMatrix4(I.group.matrixWorld);
        const k = L * 0.7;
        sprites.billboard(sp, camRight, camUp, C.pipSize, C.pipSize, 0, SPR.glow, g[0] * k, g[1] * k, g[2] * k, 1);
      }
    });
    // hailstone: orbiting charge shards
    if (st.id === 'hailstone') shards(t, dt, I, slot, g);
    // reload runes orbiting the core
    if (reloadW > 0.01 && st.id !== 'hailstone') {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = t * 2.4 + (i / n) * TAU;
        const rr = C.runeR * (1 + 0.15 * Math.sin(t * 3 + i));
        sq.set(Math.cos(a) * rr, Math.sin(a) * rr, 0).add(I.core.position).applyMatrix4(I.group.matrixWorld);
        const k = reloadW * 1.6;
        sprites.billboard(sq, camRight, camUp, 0.009, 0.009, a, SPR.rune0 + ((i * 3) % 8), g[0] * k, g[1] * k, g[2] * k, 1);
      }
    }
    // reload insert burst
    const ia = t - st.insertT;
    if (ia >= 0 && ia < 0.3) {
      const k = (1 - ia / 0.3);
      I.core.getWorldPosition(sp);
      const s = C.runeR * (0.6 + 2.2 * ia / 0.3);
      sprites.billboard(sp, camRight, camUp, s, s, 0, SPR.ring, g[0] * k * 2, g[1] * k * 2, g[2] * k * 2, 1);
    }
    // muzzle flash
    if (f > 0.001 && st.fireId === st.id) {
      I.muzzle.getWorldPosition(sp);
      const fs = C.flashSize * (0.7 + 0.3 * f) * mix(1, 0.6, ads);
      const k = f * 3.2;
      sprites.billboard(sp, camRight, camUp, fs, fs, st.fireRot, SPR.star, g[0] * k, g[1] * k, g[2] * k, 1);
      sprites.billboard(sp, camRight, camUp, fs * 0.55, fs * 0.55, -st.fireRot, SPR.flare, g[0] * k, g[1] * k, g[2] * k, 1);
      sprites.billboard(sp, camRight, camUp, fs * 0.3, fs * 0.3, 0, SPR.core, k * 1.2, k * 1.15, k * 1.1, 1);
    }
    // dry fire fizzle
    const da = t - st.dryT;
    if (da >= 0 && da < 0.35) {
      I.muzzle.getWorldPosition(sp);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.9 + da * 6;
        sq.copy(sp).addScaledVector(camRight, Math.cos(a) * da * 0.05).addScaledVector(camUp, da * 0.06 + Math.sin(a) * 0.006);
        const k = (1 - da / 0.35) * 0.8;
        sprites.billboard(sq, camRight, camUp, 0.004, 0.004, 0, SPR.spark, g[0] * k, g[1] * k, g[2] * k, 1);
      }
    }
    // left palm: shockwave orb charge / ward sigil
    if (G) {
      sp.copy(st.handView.left).applyMatrix4(rig.matrixWorld);
      if (G.kind === 'shockwave' && G.a < 0.17) {
        const k = ss(0, 0.12, G.a) * 2.4;
        sprites.billboard(sp, camRight, camUp, 0.035, 0.035, t * 4, SPR.glow, 0.75 * k, 0.45 * k, 1.0 * k, 1);
        sprites.billboard(sp, camRight, camUp, 0.022, 0.022, -t * 6, SPR.rune2, 0.9 * k, 0.6 * k, 1.0 * k, 1);
      } else if (G.kind === 'ward') {
        const k = G.env * 1.1 * (1 - 0.6 * ss(0.3, 0.6, G.a));
        sq.copy(sp).addScaledVector(camFwd, 0.05);
        const s = 0.02 + 0.026 * ss(0.05, 0.3, G.a);
        sprites.billboard(sq, camRight, camUp, s, s, t * 1.5, SPR.ring, 0.45 * k, 0.75 * k, 1.0 * k, 1);
        sprites.billboard(sq, camRight, camUp, s * 0.6, s * 0.6, -t * 2, SPR.rune5, 0.5 * k, 0.8 * k, 1.0 * k, 1);
      }
    }
    // wand off-hand: a faint mote cupped in the palm
    if (st.id === 'firefly' && !G) {
      sp.set(0.012, -0.03, -0.075).applyMatrix4(handL.mesh.matrixWorld);
      const k = 0.55 + 0.15 * Math.sin(t * 2.2);
      sprites.billboard(sp, camRight, camUp, 0.03, 0.03, t, SPR.glow, g[0] * k, g[1] * k, g[2] * k, 1);
      sprites.billboard(sp, camRight, camUp, 0.0055, 0.0055, 0, SPR.core, g[0] * 2.2, g[1] * 2.2, g[2] * 2.2, 1);
      for (let i = 0; i < 3; i++) {
        const a = t * (1.3 + i * 0.4) + i * 2.1;
        sq.set(0.012 + 0.011 * Math.cos(a), -0.03 + 0.008 * Math.sin(a * 1.3), -0.075 + 0.011 * Math.sin(a)).applyMatrix4(handL.mesh.matrixWorld);
        sprites.billboard(sq, camRight, camUp, 0.0018, 0.0018, 0, SPR.mote, g[0] * 1.6, g[1] * 1.6, g[2] * 1.6, 1);
      }
    }
    // lens reticle brightness
    if (I.reticle) {
      const k = 0.6 + 2.4 * ads;
      I.reticle.material.color.setRGB(0.55 * k, 0.82 * k, 1.0 * k);
    }
    sprites.end();
  }

  function pipLevels(def, slot, r, reloadU) {
    const n = imps[st.id].pips.length;
    if (!n) return;
    let shown = slot.charges;
    if (r && r.type === 'channel' && W.state === 'reload') {
      const u = sat(r.t / r.dur);
      const ins = def.reload.insert;
      shown = r.inserted ? slot.maxCharges : mix(r.from, slot.maxCharges, ss(0.22, ins, u));
    }
    const per = slot.maxCharges / n;
    for (let i = 0; i < n; i++) st.pipLevel[i] = sat((shown - i * per) / per);
  }

  const _sh = V(), _ax = new THREE.Vector3(0.25, 1, -0.15).normalize();
  const _shq = new THREE.Quaternion(), _shq2 = new THREE.Quaternion();
  function shards(t, dt, I, slot, g) {
    for (let i = 0; i < I.shards.length; i++) {
      const s = I.shards[i];
      const want = i < slot.charges ? 1 : 0;
      st.shardScale[i] += (want - st.shardScale[i]) * (1 - Math.exp(-(want > st.shardScale[i] ? 14 : 22) * dt));
      const sc = st.shardScale[i];
      s.mesh.visible = sc > 0.02;
      const a = t * 1.25 + s.phase;
      const rr = I.orbR + 0.02 + 0.003 * Math.sin(t * 2 + i);
      _sh.set(Math.cos(a) * rr, 0.004 * Math.sin(a * 2 + i), Math.sin(a) * rr);
      _sh.applyQuaternion(_shq.setFromUnitVectors(V(0, 1, 0), _ax));
      s.mesh.position.copy(I.orbC).add(_sh);
      // point the shard along its orbit tangent
      _shq2.setFromUnitVectors(V(0, 0, -1), V(-Math.sin(a), 0, Math.cos(a)).applyQuaternion(_shq));
      s.mesh.quaternion.copy(_shq2);
      s.mesh.scale.setScalar(Math.max(0.001, sc * (1 + 0.15 * Math.sin(t * 5 + i))));
      if (sc > 0.05) {
        s.mesh.getWorldPosition(sp);
        const k = 0.35 * sc;
        sprites.billboard(sp, camRight, camUp, 0.009, 0.009, 0, SPR.glow, g[0] * k, g[1] * k, g[2] * k, 1);
      }
    }
  }

  // ------------------------------------------------------------------ start
  function start() {
    if (!vmScene.environment && R.renderer) {
      vmScene.environment = buildEnvironment(R.renderer, (ctx.sky && ctx.sky.moonDirection) || V(-0.35, 0.62, -0.7));
      vmScene.environmentIntensity = 0.85;
    }
    setWeapon(W.cur, true);
    frame(1 / 60);
  }

  const out = {
    setWeapon, onFire, onDry, onReload, onEquipment,
    muzzleWorld, handWorld, flash01, tick, frame, start, gripReport,
    rig, hands: { right: handR, left: handL }, implements: imps, materials: M, config: CFG,
    /** Lookdev only: { eye, target, up?, fov?, space?: 'rig'|'handR'|'handL', solo?, light?: { key, rim, fill, dir? } }; null = normal. */
    debugView: null,
  };
  return out;
}
