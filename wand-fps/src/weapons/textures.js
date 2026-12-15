// OWNER: weapons. Procedural PBR texture sets for the viewmodel (implements,
// glove, robe sleeve). Pure JS, deterministic (rngFor + hashed value noise),
// generated once at boot. Each set: map (sRGB albedo), normalMap (from a
// height field), rm (linear: G = roughness, B = metalness) and optionally an
// emissive mask. Sizes drop to 1/4 in playtest mode (nothing is rendered).
import * as THREE from 'three';
import { rngFor } from '../engine/rng.js';

// ---------------------------------------------------------------- noise
function hash3(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
/** Tileable value noise on a period (px, py) lattice. */
function vnoise(x, y, px, py, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash3(x0, y0, s), b = hash3(x1, y0, s), c = hash3(x0, y1, s), d = hash3(x1, y1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** Tileable fbm in [0,1]: u,v in [0,1), base frequency fx,fy (integers). */
function fbm(u, v, fx, fy, oct, s, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0;
  for (let o = 0; o < oct; o++) {
    const m = 1 << o;
    sum += amp * vnoise(u * fx * m, v * fy * m, fx * m, fy * m, s + o * 17);
    norm += amp; amp *= gain;
  }
  return sum / norm;
}
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- builder
/**
 * paint(u, v, out) fills out = { r,g,b (albedo 0..1 linear-ish sRGB), h (height 0..1),
 * rough, metal, e (emissive mask 0..1) } for u,v in [0,1).
 */
function buildSet(name, W, H, paint, { normalStrength = 2.0, emissive = false } = {}) {
  const N = W * H;
  const alb = new Uint8Array(N * 4), rm = new Uint8Array(N * 4), hgt = new Float32Array(N);
  const em = emissive ? new Uint8Array(N * 4) : null;
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 0.5, metal: 0, e: 0 };
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      o.e = 0;
      paint(u, v, o);
      const i = y * W + x;
      alb[i * 4] = clamp(o.r) * 255; alb[i * 4 + 1] = clamp(o.g) * 255; alb[i * 4 + 2] = clamp(o.b) * 255; alb[i * 4 + 3] = 255;
      rm[i * 4] = 255; rm[i * 4 + 1] = clamp(o.rough) * 255; rm[i * 4 + 2] = clamp(o.metal) * 255; rm[i * 4 + 3] = 255;
      hgt[i] = o.h;
      if (em) { const e = clamp(o.e) * 255; em[i * 4] = e; em[i * 4 + 1] = e; em[i * 4 + 2] = e; em[i * 4 + 3] = 255; }
    }
  }
  // normal map from the (tiling) height field
  const nrm = new Uint8Array(N * 4);
  const k = normalStrength * (W / 256);
  for (let y = 0; y < H; y++) {
    const ym = ((y - 1 + H) % H) * W, yp = ((y + 1) % H) * W, y0 = y * W;
    for (let x = 0; x < W; x++) {
      const xm = (x - 1 + W) % W, xp = (x + 1) % W;
      const dx = (hgt[y0 + xp] - hgt[y0 + xm]) * k;
      const dy = (hgt[yp + x] - hgt[ym + x]) * k;
      const l = Math.hypot(dx, dy, 1);
      const i = (y0 + x) * 4;
      nrm[i] = (-dx / l * 0.5 + 0.5) * 255; nrm[i + 1] = (-dy / l * 0.5 + 0.5) * 255; nrm[i + 2] = (1 / l * 0.5 + 0.5) * 255; nrm[i + 3] = 255;
    }
  }
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    t.name = name;
    return t;
  };
  return { name, map: tex(alb, true), normalMap: tex(nrm, false), rm: tex(rm, false), emissiveMap: em ? tex(em, true) : null, W, H };
}

// ---------------------------------------------------------------- painters
// All painters take (u, v, o). Colours are authored in sRGB 0..1.

/** Warm walnut for the wand: fine straight grain along u, varnish. */
function paintWandWood(seed) {
  return (u, v, o) => {
    const warp = fbm(u, v, 2, 6, 3, seed) * 0.35;
    const grain = Math.sin((v * 22 + warp * 6) * Math.PI * 2) * 0.5 + 0.5;
    const fine = fbm(u, v, 24, 96, 2, seed + 3);
    const pores = fbm(u, v, 64, 192, 1, seed + 9);
    const g = 0.55 * grain + 0.45 * fine;
    const dark = smooth(0.62, 0.9, pores) * 0.25;
    o.r = mix(0.20, 0.34, g) * (1 - dark); o.g = mix(0.105, 0.19, g) * (1 - dark); o.b = mix(0.06, 0.1, g) * (1 - dark);
    o.h = g * 0.25 - dark * 0.6;
    o.rough = 0.34 + 0.18 * fine + dark * 0.2;
    o.metal = 0;
  };
}

/** Ebony with silver filigree inlay (staff). u along the staff, v around. */
function paintEbonyFiligree(seed) {
  return (u, v, o) => {
    const warp = fbm(u, v, 3, 4, 3, seed) * 0.4;
    const grain = Math.sin((v * 9 + warp * 4) * Math.PI * 2) * 0.5 + 0.5;
    const fine = fbm(u, v, 12, 48, 3, seed + 5);
    const g = 0.5 * grain + 0.5 * fine;
    let r = mix(0.035, 0.075, g), gg = mix(0.03, 0.06, g), b = mix(0.032, 0.058, g);
    let h = g * 0.2, rough = 0.32 + 0.16 * fine, metal = 0;
    // filigree: interlaced double helix + scrolls, repeat 2 per tile along u
    const U = u * 2, Vv = v;
    const s1 = Math.abs(((U + Vv) % 1 + 1) % 1 - 0.5), s2 = Math.abs(((U - Vv) % 1 + 1) % 1 - 0.5);
    let line = Math.min(Math.abs(s1 - 0.25), Math.abs(s2 - 0.25));
    // small scroll curls at crossings
    const cx = (U * 2 % 1) - 0.5, cy = (Vv * 2 % 1) - 0.5;
    const rr = Math.hypot(cx, cy);
    const curl = Math.abs(rr - 0.16 - 0.04 * Math.sin(Math.atan2(cy, cx) * 3 + rr * 18));
    line = Math.min(line, curl * 0.9);
    // border lines near v edges of each band (two thin rings per tile)
    const ring = Math.abs((U % 0.5) - 0.02);
    line = Math.min(line, ring * 0.7);
    const inlay = smooth(0.016, 0.009, line);
    if (inlay > 0) {
      const tarn = fbm(u, v, 20, 20, 2, seed + 11);
      r = mix(r, 0.78 - 0.18 * tarn, inlay); gg = mix(gg, 0.79 - 0.18 * tarn, inlay); b = mix(b, 0.82 - 0.16 * tarn, inlay);
      metal = inlay; rough = mix(rough, 0.22 + 0.15 * tarn, inlay); h -= inlay * 0.25;
    }
    o.r = r; o.g = gg; o.b = b; o.h = h; o.rough = rough; o.metal = metal;
  };
}

/** Brushed / aged metal (brass, silver, blued steel). */
function paintMetal(seed, base, { tarnish = [0.3, 0.25, 0.15], brushed = 1, rough = 0.28, engrave = 0 } = {}) {
  return (u, v, o) => {
    const brush = fbm(u, v, 2, 160, 2, seed) * brushed;
    const blot = fbm(u, v, 4, 4, 4, seed + 3);
    const scratch = smooth(0.82, 0.95, fbm(u, v, 3, 90, 2, seed + 7));
    let t = smooth(0.55, 0.85, blot) * 0.6;
    let h = brush * 0.12 - scratch * 0.1;
    let e = 0;
    if (engrave > 0) {
      // engraved acanthus-like scroll band
      const U = u * 4, Vv = v * 2;
      const w = Math.sin((U + 0.25 * Math.sin(Vv * Math.PI * 4)) * Math.PI * 2) * 0.5 + 0.5;
      const groove = smooth(0.08, 0.0, Math.abs(w - 0.5) - 0.02) * engrave;
      h -= groove * 0.6; t = Math.max(t, groove * 0.85);
      e = groove;
    }
    o.r = mix(base[0], tarnish[0], t) * (1 - 0.15 * scratch); o.g = mix(base[1], tarnish[1], t) * (1 - 0.15 * scratch); o.b = mix(base[2], tarnish[2], t) * (1 - 0.15 * scratch);
    o.h = h; o.rough = rough + 0.22 * t + 0.08 * brush - 0.06 * scratch + 0.1 * e; o.metal = 1 - 0.25 * t;
  };
}

/** Braided leather wrap (grips): diagonal straps along u. */
function paintWrap(seed) {
  return (u, v, o) => {
    const s = ((u * 8 + v * 2) % 1 + 1) % 1;
    const strap = Math.sin(s * Math.PI);
    const grain = fbm(u, v, 24, 24, 3, seed);
    const edge = smooth(0.0, 0.25, strap);
    o.r = (0.16 + 0.07 * grain) * (0.55 + 0.45 * edge); o.g = (0.09 + 0.04 * grain) * (0.55 + 0.45 * edge); o.b = (0.055 + 0.03 * grain) * (0.55 + 0.45 * edge);
    o.h = strap * 0.7 + grain * 0.1; o.rough = 0.55 + 0.2 * grain - 0.12 * edge; o.metal = 0;
  };
}

/** Glove leather: pebbled grain, creases, worn lighter highs. */
function paintGlove(seed) {
  return (u, v, o) => {
    const cell = fbm(u, v, 48, 48, 2, seed);
    const pebble = smooth(0.35, 0.75, cell);
    const crease = Math.pow(Math.abs(fbm(u, v, 6, 3, 3, seed + 4) * 2 - 1), 0.35);
    const wear = fbm(u, v, 5, 5, 3, seed + 9);
    const c = 0.9 + 0.1 * pebble;
    const worn = smooth(0.6, 0.85, wear) * 0.35;
    o.r = (0.3 + 0.13 * worn) * c; o.g = (0.185 + 0.075 * worn) * c; o.b = (0.11 + 0.04 * worn) * c;
    o.h = pebble * 0.12 + crease * 0.22;
    o.rough = 0.48 + 0.18 * (1 - pebble) - 0.1 * worn; o.metal = 0;
  };
}

/**
 * Robe sleeve: u around (tiles), v along from the hem (0) to the elbow (1, ~0.42 m).
 * Bands: lining (inside), silver piping hem roll, embroidered trim, navy wool.
 */
export const SLEEVE_BANDS = { lining: 0.13, hem: 0.18, trim0: 0.185, trim1: 0.3, length: 0.46 };
function paintSleeve(seed) {
  const B = SLEEVE_BANDS;
  return (u, v, o) => {
    const weave = (Math.sin(u * Math.PI * 2 * 180) * Math.sin(v * Math.PI * 2 * 200) * 0.5 + 0.5);
    const twill = (((u * 160 + v * 200) % 1) + 1) % 1;
    const fiber = fbm(u, v, 40, 80, 3, seed);
    const fold = fbm(u, v, 3, 2, 3, seed + 6);
    let r, g, b, h, rough, metal = 0;
    if (v < B.lining) {
      // satin lining (deep blue-black)
      const sat = fbm(u, v, 8, 6, 2, seed + 13);
      r = 0.03 + 0.02 * sat; g = 0.035 + 0.02 * sat; b = 0.065 + 0.03 * sat; h = sat * 0.1; rough = 0.42;
    } else if (v < B.hem) {
      // rolled hem with twisted silver piping
      const p = (v - B.lining) / (B.hem - B.lining);
      const twist = Math.sin((u * 64 + p * 2) * Math.PI * 2) * 0.5 + 0.5;
      const silver = smooth(0.25, 0.4, p) * smooth(0.95, 0.75, p);
      r = mix(0.05, 0.72, silver * (0.6 + 0.4 * twist)); g = mix(0.06, 0.74, silver * (0.6 + 0.4 * twist)); b = mix(0.12, 0.8, silver * (0.6 + 0.4 * twist));
      h = Math.sin(p * Math.PI) * 0.6 + twist * 0.2 * silver; rough = mix(0.7, 0.3, silver); metal = silver * 0.9;
    } else {
      // navy wool body
      const wool = 0.65 * fiber + 0.2 * weave + 0.15 * twill;
      r = 0.045 + 0.035 * wool; g = 0.06 + 0.04 * wool; b = 0.135 + 0.07 * wool;
      const dusty = smooth(0.62, 0.86, fold) * 0.18;
      r += dusty * 0.08; g += dusty * 0.08; b += dusty * 0.07;
      h = wool * 0.35 + fold * 0.2; rough = 0.86 - 0.08 * fiber;
      if (v >= B.trim0 && v < B.trim1) {
        // embroidered trim: two silver bands framing a running lantern-flame motif (Lantern Oath)
        const w = (v - B.trim0) / (B.trim1 - B.trim0);
        const edge = smooth(0.05, 0.0, Math.abs(w - 0.1)) + smooth(0.05, 0.0, Math.abs(w - 0.9));
        // lozenge chain with a lantern dot in each link
        const cu = (u * 18) % 1, cw = (w - 0.5) / 0.3;
        const fx = (cu - 0.5) * 2, fy = cw;
        const loz = smooth(0.11, 0.035, Math.abs(Math.abs(fx) + Math.abs(fy) * 1.1 - 0.66));
        const dot = smooth(0.17, 0.09, Math.hypot(fx, fy * 1.2));
        const flame = Math.max(loz, dot);
        const dots = 0;
        const thread = Math.max(edge, flame * 0.95, dots);
        const stitch = 0.75 + 0.25 * Math.sin((u * 900 + w * 40) * Math.PI);
        if (thread > 0.01) {
          const gold = flame > edge ? 1 : 0;
          const sr = gold ? 0.82 : 0.74, sg = gold ? 0.66 : 0.76, sb = gold ? 0.36 : 0.82;
          r = mix(r, sr * stitch, thread); g = mix(g, sg * stitch, thread); b = mix(b, sb * stitch, thread);
          h += thread * 0.5 * stitch; rough = mix(rough, 0.38, thread); metal = thread * 0.75;
        } else {
          // deeper navy ground under the embroidery
          r *= 0.75; g *= 0.75; b *= 0.85;
        }
      }
    }
    o.r = r; o.g = g; o.b = b; o.h = h; o.rough = rough; o.metal = metal;
  };
}

/** Crystal facets: subtle internal veils + emissive mask for the glowing core. */
function paintCrystal(seed) {
  return (u, v, o) => {
    const veil = fbm(u, v, 4, 4, 4, seed);
    const sp = smooth(0.7, 0.95, fbm(u, v, 30, 30, 1, seed + 2));
    o.r = 0.85 + 0.15 * veil; o.g = 0.85 + 0.15 * veil; o.b = 0.85 + 0.15 * veil;
    o.h = veil * 0.15; o.rough = 0.04 + 0.1 * veil; o.metal = 0;
    o.e = 0.55 + 0.45 * veil + sp * 0.5;
  };
}

/** All viewmodel texture sets. Sizes scale with q (1 = capture/play). */
export function buildViewmodelTextures(ctx) {
  const q = ctx.mode === 'playtest' ? 0.25 : 1;
  const S = (n) => Math.max(32, Math.round(n * q));
  const seed = (k) => (rngFor('weapons:tex:' + k).int(1, 1e6));
  return {
    wandWood: buildSet('vm_wand_wood', S(256), S(512), paintWandWood(seed('wand')), { normalStrength: 1.6 }),
    ebony: buildSet('vm_ebony', S(512), S(256), paintEbonyFiligree(seed('ebony')), { normalStrength: 1.8 }),
    brass: buildSet('vm_brass', S(256), S(256), paintMetal(seed('brass'), [0.78, 0.58, 0.3], { tarnish: [0.36, 0.27, 0.13], rough: 0.26, engrave: 0.6 })),
    silver: buildSet('vm_silver', S(256), S(256), paintMetal(seed('silver'), [0.86, 0.87, 0.9], { tarnish: [0.42, 0.4, 0.38], rough: 0.2, engrave: 0.7 })),
    steel: buildSet('vm_steel', S(256), S(256), paintMetal(seed('steel'), [0.36, 0.4, 0.47], { tarnish: [0.16, 0.17, 0.2], rough: 0.32, engrave: 1.0 })),
    wrap: buildSet('vm_wrap', S(256), S(256), paintWrap(seed('wrap')), { normalStrength: 3.0 }),
    glove: buildSet('vm_glove', S(512), S(512), paintGlove(seed('glove')), { normalStrength: 1.5 }),
    sleeve: buildSet('vm_sleeve', S(512), S(1024), paintSleeve(seed('sleeve')), { normalStrength: 1.4 }),
    crystal: buildSet('vm_crystal', S(128), S(128), paintCrystal(seed('crystal')), { normalStrength: 1.0, emissive: true }),
  };
}
