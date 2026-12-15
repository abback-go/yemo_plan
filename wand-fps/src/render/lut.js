// OWNER: post. Procedural colour-grading LUT (baked on the CPU at boot).
//
// One 3D LUT holds the WHOLE scene-linear → display transform:
//   log2-encoded exposed HDR (Rec.709 linear)  →  white balance  →  AP1 grade
//   (shadows / midtones / highlights: saturation, contrast, gain, offset)  →
//   blue-highlight correction  →  filmic tone curve (UE4 "FilmToneMap": ACES-
//   style toe/shoulder in AP1 with the RRT glow + red-modifier sweeteners)  →
//   display-space split-tone + saturation trim  →  sRGB OETF.
// The composite shader does   enc = (log2(x) - LOG_MIN) / LOG_RANGE   and a
// single trilinear fetch, so the per-pixel cost is one texture read.
import * as THREE from 'three';

export const LUT_SIZE = 48;
export const LOG_MIN = -12.5;          // 2^-12.5 ≈ 1.7e-4 (exposed scene-linear) → black
export const LOG_MAX = 6.5;            // 2^6.5  ≈ 90  → past the shoulder
export const LOG_RANGE = LOG_MAX - LOG_MIN;

// ------------------------------------------------------------------ colour math
// 3x3 matrices, row-major arrays of 9.
const mul = (a, b) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
};
const apply = (m, v, out) => {
  const x = v[0], y = v[1], z = v[2];
  out[0] = m[0] * x + m[1] * y + m[2] * z;
  out[1] = m[3] * x + m[4] * y + m[5] * z;
  out[2] = m[6] * x + m[7] * y + m[8] * z;
  return out;
};

const sRGB_2_XYZ = [0.4124564, 0.3575761, 0.1804375, 0.2126729, 0.7151522, 0.0721750, 0.0193339, 0.1191920, 0.9503041];
const XYZ_2_sRGB = [3.2409699419, -1.5373831776, -0.4986107603, -0.9692436363, 1.8759675015, 0.0415550574, 0.0556300797, -0.2039769589, 1.0569715142];
const D65_2_D60 = [1.01303, 0.00610531, -0.014971, 0.00769823, 0.998165, -0.00503203, -0.00284131, 0.00468516, 0.924507];
const D60_2_D65 = [0.987224, -0.00611327, 0.0159533, -0.00759836, 1.00186, 0.00533002, 0.00307257, -0.00509595, 1.08168];
const XYZ_2_AP1 = [1.6410233797, -0.3248032942, -0.2364246952, -0.6636628587, 1.6153315917, 0.0167563477, 0.0117218943, -0.0082844420, 0.9883948585];
const AP1_2_XYZ = [0.6624541811, 0.1340042065, 0.1561876870, 0.2722287168, 0.6740817658, 0.0536895174, -0.0055746495, 0.0040607335, 1.0103391003];
const XYZ_2_AP0 = [1.0498110175, 0.0, -0.0000974845, -0.4959030231, 1.3733130458, 0.0982400361, 0.0, 0.0, 0.9912520182];
const AP0_2_XYZ = [0.9525523959, 0.0, 0.0000936786, 0.3439664498, 0.7281660966, -0.0721325464, 0.0, 0.0, 1.0088251844];
const AP1_Y = [0.2722287168, 0.6740817658, 0.0536895174];

const sRGB_2_AP1 = mul(XYZ_2_AP1, mul(D65_2_D60, sRGB_2_XYZ));
const AP1_2_sRGB = mul(XYZ_2_sRGB, mul(D60_2_D65, AP1_2_XYZ));
const AP1_2_AP0 = mul(XYZ_2_AP0, AP1_2_XYZ);
const AP0_2_AP1 = mul(XYZ_2_AP1, AP0_2_XYZ);
// UE4 blue correction (defined in AP0): keeps bright saturated blue (stained glass, arcane
// light) from sliding to purple through the tone curve.
const BLUE = [0.9404372683, -0.0183068787, 0.0778696104, 0.0083786969, 0.8286599939, 0.1629613092, 0.0005471261, -0.0008833746, 1.0003362486];
const BLUE_INV = [1.06318, 0.0233956, -0.0865726, -0.0106337, 1.20632, -0.19569, -0.000590887, 0.00105248, 0.999538];
const BLUE_AP1 = mul(AP0_2_AP1, mul(BLUE, AP1_2_AP0));
const BLUE_INV_AP1 = mul(AP0_2_AP1, mul(BLUE_INV, AP1_2_AP0));

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const dotY = (c) => c[0] * AP1_Y[0] + c[1] * AP1_Y[1] + c[2] * AP1_Y[2];

// ---- ACES RRT sweeteners (as used by UE4's FilmToneMap)
function rgb2sat(c) {
  const mi = Math.min(c[0], c[1], c[2]), ma = Math.max(c[0], c[1], c[2]);
  return (Math.max(ma, 1e-4) - Math.max(mi, 1e-4)) / Math.max(ma, 1e-2);
}
function rgb2yc(c) {
  const r = c[0], g = c[1], b = c[2];
  const chroma = Math.sqrt(Math.max(0, b * (b - g) + g * (g - r) + r * (r - b)));
  return (b + g + r + 1.75 * chroma) / 3;
}
function sigmoidShaper(x) { const t = Math.max(1 - Math.abs(x / 2), 0); const y = 1 + Math.sign(x) * (1 - t * t); return y / 2; }
function glowFwd(yc, gain, mid) {
  if (yc <= (2 / 3) * mid) return gain;
  if (yc >= 2 * mid) return 0;
  return gain * (mid / yc - 0.5);
}
function rgb2hue(c) {
  if (c[0] === c[1] && c[1] === c[2]) return 0;
  let h = (180 / Math.PI) * Math.atan2(Math.sqrt(3) * (c[1] - c[2]), 2 * c[0] - c[1] - c[2]);
  if (h < 0) h += 360;
  return h;
}
function centerHue(h, ch) { let x = h - ch; if (x < -180) x += 360; else if (x > 180) x -= 360; return x; }

/**
 * UE4 FilmToneMap (AP1 in → AP1 out, display-linear). Defaults are UE4's
 * filmic preset (slope 0.88, toe 0.55, shoulder 0.26, black 0, white 0.04).
 */
function makeFilm({ slope = 0.88, toe = 0.55, shoulder = 0.26, black = 0, white = 0.04 } = {}) {
  const toeScale = 1 + black - toe;
  const shoulderScale = 1 + white - shoulder;
  const inMatch = 0.18, outMatch = 0.18;
  let toeMatch;
  if (toe > 0.8) toeMatch = (1 - toe - outMatch) / slope + Math.log10(inMatch);
  else {
    const bt = (outMatch + black) / toeScale - 1;
    toeMatch = Math.log10(inMatch) - 0.5 * Math.log((1 + bt) / (1 - bt)) * (toeScale / slope);
  }
  const straightMatch = (1 - toe) / slope - toeMatch;
  const shoulderMatch = shoulder / slope - straightMatch;
  const ap0 = [0, 0, 0], w = [0, 0, 0];
  return function film(c, out) {
    // glow module + red modifier (AP0)
    apply(AP1_2_AP0, c, ap0);
    const sat = rgb2sat(ap0);
    const ycIn = rgb2yc(ap0);
    const s = sigmoidShaper((sat - 0.4) / 0.2);
    const glow = 1 + glowFwd(ycIn, 0.05 * s, 0.08);
    ap0[0] *= glow; ap0[1] *= glow; ap0[2] *= glow;
    const hue = rgb2hue(ap0);
    const ch = centerHue(hue, 0);
    const hw = smooth(0, 1, 1 - Math.abs((2 * ch) / 135));
    ap0[0] += hw * hw * sat * (0.03 - ap0[0]) * (1 - 0.82);
    apply(AP0_2_AP1, ap0, w);
    for (let i = 0; i < 3; i++) w[i] = Math.max(0, w[i]);
    // pre-desaturate
    let y = dotY(w);
    for (let i = 0; i < 3; i++) w[i] = y + (w[i] - y) * 0.96;
    for (let i = 0; i < 3; i++) {
      const lc = Math.log10(Math.max(w[i], 1e-10));
      const straight = slope * (lc + straightMatch);
      let toeC = -black + (2 * toeScale) / (1 + Math.exp((-2 * slope / toeScale) * (lc - toeMatch)));
      let shC = (1 + white) - (2 * shoulderScale) / (1 + Math.exp((2 * slope / shoulderScale) * (lc - shoulderMatch)));
      toeC = lc < toeMatch ? toeC : straight;
      shC = lc > shoulderMatch ? shC : straight;
      let t = clamp01((lc - toeMatch) / (shoulderMatch - toeMatch));
      t = shoulderMatch < toeMatch ? 1 - t : t;
      t = (3 - 2 * t) * t * t;
      out[i] = toeC + (shC - toeC) * t;
    }
    // post-desaturate
    y = dotY(out);
    for (let i = 0; i < 3; i++) out[i] = Math.max(0, y + (out[i] - y) * 0.93);
    return out;
  };
}

// UE4-style ColorCorrect (AP1, scene-linear): saturation → contrast about 18 % grey → gain → offset
function colorCorrect(c, g, out) {
  const y = dotY(c);
  for (let i = 0; i < 3; i++) {
    let v = Math.max(0, y + (c[i] - y) * g.sat[i]);
    v = Math.pow(v / 0.18, g.contrast[i]) * 0.18;
    out[i] = v * g.gain[i] + g.offset[i];
  }
  return out;
}

/** The look (tuned on the env_* shots). Exposed so NOTES/tests can read it. */
export const GRADE = {
  whiteBalance: [1.0, 1.0, 1.0],
  // three zones blended by AP1 luminance like UE4 (shadowsMax / highlightsMin)
  shadowsMax: 0.09,
  highlightsMin: 0.5,
  // teal-cool, slightly desaturated and lifted shadows (moonlit stone, HL-style blacks)
  shadows: { sat: [0.82, 0.82, 0.82], contrast: [1, 1, 1], gain: [0.9, 1.0, 1.04], offset: [0.0008, 0.0017, 0.0022] },
  // torch-lit stone reads warm-neutral rather than orange
  midtones: { sat: [0.9, 0.9, 0.9], contrast: [1.06, 1.06, 1.06], gain: [1, 1, 1], offset: [0, 0, 0] },
  // warm highlights (flame, candle, gilt)
  highlights: { sat: [1.12, 1.12, 1.12], contrast: [1, 1, 1], gain: [1.06, 1.0, 0.9], offset: [0, 0, 0] },
  blueCorrection: 0.6,
  // UE4 filmic with a softer toe (0.45 vs 0.55): readable moonlit shadows without crushing
  film: { slope: 0.88, toe: 0.45, shoulder: 0.26, black: 0, white: 0.04 },
  // display space (after the curve): gentle split-tone + global saturation trim
  splitShadow: [0.985, 1.0, 1.03],
  splitHighlight: [1.02, 1.0, 0.975],
  displaySat: 1.0,
};

const srgbOETF = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

/** Evaluate the full transform for one exposed scene-linear Rec.709 colour → display sRGB. */
export function makeTransform(grade = GRADE) {
  const film = makeFilm(grade.film);
  const ap1 = [0, 0, 0], cs = [0, 0, 0], cm = [0, 0, 0], chh = [0, 0, 0], tm = [0, 0, 0], tmp = [0, 0, 0], lin = [0, 0, 0];
  return function transform(rgb, out) {
    tmp[0] = rgb[0] * grade.whiteBalance[0]; tmp[1] = rgb[1] * grade.whiteBalance[1]; tmp[2] = rgb[2] * grade.whiteBalance[2];
    apply(sRGB_2_AP1, tmp, ap1);
    for (let i = 0; i < 3; i++) ap1[i] = Math.max(0, ap1[i]);
    // grade (UE4 ColorCorrectAll)
    const y = dotY(ap1);
    const ws = 1 - smooth(0, grade.shadowsMax, y);
    const wh = smooth(grade.highlightsMin, 1, y);
    const wm = 1 - ws - wh;
    colorCorrect(ap1, grade.shadows, cs);
    colorCorrect(ap1, grade.midtones, cm);
    colorCorrect(ap1, grade.highlights, chh);
    for (let i = 0; i < 3; i++) ap1[i] = Math.max(0, cs[i] * ws + cm[i] * wm + chh[i] * wh);
    // blue correction → tone curve → inverse blue correction
    const bc = grade.blueCorrection;
    apply(BLUE_AP1, ap1, tmp);
    for (let i = 0; i < 3; i++) ap1[i] += (tmp[i] - ap1[i]) * bc;
    film(ap1, tm);
    apply(BLUE_INV_AP1, tm, tmp);
    for (let i = 0; i < 3; i++) tm[i] += (tmp[i] - tm[i]) * bc;
    apply(AP1_2_sRGB, tm, lin);
    // display-linear split tone + saturation trim
    const L = 0.2126 * Math.max(0, lin[0]) + 0.7152 * Math.max(0, lin[1]) + 0.0722 * Math.max(0, lin[2]);
    const hw = smooth(0.05, 0.6, L);
    for (let i = 0; i < 3; i++) {
      const tint = grade.splitShadow[i] + (grade.splitHighlight[i] - grade.splitShadow[i]) * hw;
      let v = Math.max(0, lin[i]) * tint;
      v = L + (v - L) * grade.displaySat;
      out[i] = srgbOETF(clamp01(v));
    }
    return out;
  };
}

/** Bake the LUT into a half-float RGBA Data3DTexture (trilinear). */
export function bakeGradeLUT(grade = GRADE, N = LUT_SIZE) {
  const data = new Uint16Array(N * N * N * 4);
  const tf = makeTransform(grade);
  const rgb = [0, 0, 0], out = [0, 0, 0];
  const val = new Float64Array(N);
  for (let i = 0; i < N; i++) val[i] = Math.pow(2, LOG_MIN + (i / (N - 1)) * LOG_RANGE);
  const H = THREE.DataUtils.toHalfFloat;
  const one = H(1);
  let k = 0;
  for (let b = 0; b < N; b++) {
    for (let g = 0; g < N; g++) {
      for (let r = 0; r < N; r++) {
        rgb[0] = val[r]; rgb[1] = val[g]; rgb[2] = val[b];
        tf(rgb, out);
        data[k++] = H(out[0]); data[k++] = H(out[1]); data[k++] = H(out[2]); data[k++] = one;
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, N, N, N);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.HalfFloatType;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}
