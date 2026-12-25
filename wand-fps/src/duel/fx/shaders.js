// OWNER: duel/fx. GLSL of the two duel effect programs. Raw GLSL3 like the vfx pools: a raw
// program is compiled once and serves the world pass and the viewmodel pass alike.
//
//   duel:sheet  every shape made of light: swept blade sheet, sparks, crescents, beams, flashes,
//               rings, tether strands. One vertex format, one draw call per scene; the look is
//               picked per quad by KIND.
//   duel:mark   cuts, punctures and scratches: a small box whose pixels are projected onto
//               whatever stone the depth copy shows inside it, so a mark follows the real
//               (animated, rough) surface instead of floating as a card.

/** Quad looks. uv ranges in the comment: u, v. */
export const KIND = {
  BLADE: 0,    // age 0 now .. 1 oldest,  0 hilt .. 1.04 just past the tip   p = body 0 (only the line the tip draws) .. 1 (crescent)
  SPARK: 1,    // 0 tail .. 1 head,       -1..1 across       p = keep the colour at the head 0..1
  CRESCENT: 2, // 0..1 along the arc,     0 back .. 1 cutting edge
  WAKE: 3,     // 0 at the edge .. 1 far behind, 0..1 along the arc
  BEAM: 4,     // 0..1 along,             -1..1 across       p = core share
  LINGER: 5,   // metres along,           -1..1 across       p = erosion 0..1
  STAR: 6,     // -1..1, -1..1            p = 0 one long ray (cut) .. 1 four rays + diagonals
  RING: 7,     // -1..1, -1..1            p = age 0..1: the line thins, then tears into arcs
  GLOW: 8,     // -1..1, -1..1
  STRAND: 9,   // metres along,           -1..1 across       p = tension 0..1
  STREAK: 10,  // 0..1 along,             -1..1 across       speed line, soft at both ends
  STONE: 11,   // age 0 now .. 1 oldest,  0 root .. 1.03 tip of the statue's sword   p = body: molten edge, dark dust behind it
  SHELL: 12,   // 0..1 along,             -1..1 across       afterimage of a limb or a blade: its two outlines, almost no filling
};

const HASH = /* glsl */`
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

export const SHEET_VERT = /* glsl */`
precision highp float;
precision highp int;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec2 aUv;
in vec4 aMisc;      // kind, p, seed, soft distance (m, 0 = hard)
in vec4 aCol;       // linear HDR colour, strength
out vec2 vUv;
out vec4 vCol;
out vec3 vMisc;     // p, seed, soft
out float vDepth;
flat out int vKind;
void main() {
  vUv = aUv; vCol = aCol; vMisc = aMisc.yzw; vKind = int(aMisc.x + 0.5);
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const SHEET_FRAG = /* glsl */`
precision highp float;
precision highp int;
uniform float uTime;
uniform int uSoft;
uniform sampler2D uDepth;
uniform vec4 uDepthInfo;   // near, far, 1/width, 1/height
in vec2 vUv;
in vec4 vCol;
in vec3 vMisc;
in float vDepth;
flat in int vKind;
out vec4 fragColor;
${HASH}
float sq(float x) { return x * x; }
float ray(float x, float y, float L, float W) {
  float l = abs(x) / L;
  if (l >= 1.0) return 0.0;
  float t = 1.0 - l;
  return t * t * exp(-abs(y) / (W * t + 0.0015));
}
void main() {
  float u = vUv.x, v = vUv.y, p = vMisc.x, seed = vMisc.y;
  float I = 0.0, white = 0.0;
  float veil = 0.0;                                            // how much of what is behind it a kind hides (dark dust)
  if (vKind == 0) {
    // a crescent the point leaves in the air: a sharp outer line, light that is gone 40 % of the blade further
    // in, pointed at the old end, at the young end and wherever the stroke was slow (strength carries the width)
    float a = clamp(vCol.a, 0.0, 1.0), d = 1.0 - v;
    float fade = pow(max(0.0, 1.0 - u), 1.15);
    float lens = pow(max(0.0, sin(3.14159 * pow(clamp(u, 0.0, 1.0), 0.62))), 0.7);
    float W = 0.012 + 0.40 * p * sqrt(a) * lens;
    float x = clamp(d / W, 0.0, 1.0);
    float n = noise2(vec2(v * 34.0 + seed, u * 1.3 + seed));
    float body = (1.0 - x) * (1.0 - x) * (1.0 - x) * step(0.0, d) * p * mix(1.0, 0.55 + 0.9 * n, 0.5);
    float line = exp(-abs(d) * (d < 0.0 ? 260.0 : 120.0));
    I = fade * (line * 1.7 + body * 0.62);
    white = fade * line * (0.35 + 0.45 * p);
  } else if (vKind == 1) {
    float a = 1.0 - v * v;
    I = a * a * pow(clamp(u, 0.0, 1.0), 1.4);
    white = smoothstep(0.55, 1.0, u) * a * (1.0 - p);
  } else if (vKind == 2) {
    float taper = pow(sin(3.14159 * clamp(u, 0.0, 1.0)), 0.55);
    float d = 1.0 - v;
    float n = noise2(vec2(u * 40.0 + seed, v * 2.0));
    I = taper * (exp(-d * 16.0) * 1.7 * smoothstep(0.0, 0.05, d) + v * v * v * mix(0.18, 0.5, n));
    white = exp(-d * 26.0) * taper;
  } else if (vKind == 3) {
    // faint torn veil behind the edge: a continuous film, a little streaked
    float n = noise2(vec2(v * 22.0 + seed, u * 0.9)) * 0.6 + noise2(vec2(v * 57.0 - seed, u * 0.7)) * 0.4;
    float mid = sin(3.14159 * clamp(v, 0.0, 1.0));
    I = sq(max(0.0, 1.0 - u / (0.25 + 0.75 * mid * mix(0.55, 1.0, n)))) * mid * (0.35 + 0.65 * n);
  } else if (vKind == 4) {
    float a = abs(v);
    I = exp(-sq(a / max(p, 0.02)) * 2.0) * 1.6 + exp(-a * 4.5) * (1.0 - a) * 0.28;
    white = exp(-sq(a / max(p, 0.02)) * 3.0);
  } else if (vKind == 5) {
    // two filaments that drift apart while noise eats them
    float s1 = (noise2(vec2(u * 1.3 + seed, 3.0)) - 0.5) * 1.1 * p, s2 = (noise2(vec2(u * 1.1 - seed, 9.0)) - 0.5) * 1.5 * p;
    float w = 0.10 + 0.16 * p;
    float f = exp(-sq((v - s1) / w)) + 0.7 * exp(-sq((v + 0.22 * p - s2) / (w * 0.7)));
    float n = noise2(vec2(u * 5.0 + seed, v * 1.6 + 5.0)) * 0.6 + noise2(vec2(u * 17.0 - seed, v * 3.0)) * 0.4;
    I = f * smoothstep(p * 1.05 - 0.12, p * 1.05 + 0.16, n) * (1.0 - sq(v));
    white = f * 0.25 * (1.0 - p);
  } else if (vKind == 6) {
    float r2 = u * u + v * v;
    float main = ray(u, v, 1.0, mix(0.055, 0.034, p)) * 1.6;
    float cross_ = ray(v, u, mix(0.30, 0.92, p), mix(0.045, 0.03, p)) * mix(0.55, 1.35, p);
    vec2 q = vec2(u + v, u - v) * 0.7071;
    float diag = (ray(q.x, q.y, 0.52, 0.035) + ray(q.y, q.x, 0.46, 0.035)) * p * 0.8;
    float core = exp(-r2 * mix(70.0, 130.0, p)) * 1.2;
    I = (main + cross_ + diag + core + exp(-r2 * 7.0) * 0.07) * smoothstep(1.0, 0.8, r2);
    white = clamp(core + main * 0.7 + cross_ * 0.5, 0.0, 1.0);
  } else if (vKind == 7) {
    float r = max(1e-3, sqrt(u * u + v * v)), w = mix(0.045, 0.007, sqrt(p));
    vec2 e = vec2(u, v) / r;
    float n = noise2(e * 2.6 + seed) * 0.6 + noise2(e * 9.0 - seed) * 0.4;
    r += (n - 0.5) * 0.05 * p;                                 // it frays outward, never a compass circle
    float torn = smoothstep(p * 0.85 - 0.12, p * 0.85 + 0.12, n);
    I = exp(-sq((r - 0.88) / w)) * (0.4 + 0.9 * n) * torn + exp(-max(0.88 - r, 0.0) * 9.0) * step(r, 0.88) * 0.12 * (1.0 - p);
    white = exp(-sq((r - 0.88) / (w * 0.5))) * 0.35 * torn;
  } else if (vKind == 8) {
    float r2 = u * u + v * v;
    I = exp(-r2 * 4.6) * sq(max(0.0, 1.0 - r2));
  } else if (vKind == 9) {
    float a = abs(v);
    float flow = noise2(vec2(u * 7.0 - uTime * 16.0 + seed, v * 1.2)) * 0.6 + noise2(vec2(u * 19.0 - uTime * 31.0, seed)) * 0.4;
    float core = exp(-sq(a / (0.16 + 0.10 * flow)));
    I = core * (0.9 + 0.8 * flow) + exp(-a * 3.6) * (1.0 - a) * (0.30 + 0.35 * flow);
    white = core * (0.35 + 0.4 * p);
  } else if (vKind == 11) {
    // two tonnes of stone going past: a broad molten edge, torn streaks, and the dust it drags along
    float a = clamp(vCol.a, 0.0, 1.0), d = 1.0 - v, fade = pow(max(0.0, 1.0 - u), 0.9);
    float n = noise2(vec2(v * 19.0 + seed, u * 1.6)) * 0.6 + noise2(vec2(v * 53.0 - seed, u * 3.1)) * 0.4;
    float inner = 1.0 - (0.25 + 0.75 * p) * sqrt(a);
    float body = smoothstep(inner - 0.02, inner + 0.42, v) * smoothstep(-0.03, 0.01, d);
    float edge = exp(-abs(d) * (d < 0.0 ? 70.0 : mix(26.0, 11.0, p)));
    float torn = smoothstep(0.52, 0.74, n);
    I = fade * (edge * 1.5 + torn * body * 0.75);
    white = fade * edge * edge * 0.30;
    veil = fade * body * a * (0.30 + 0.45 * n) * (1.0 - 0.6 * edge);
  } else if (vKind == 12) {
    float e = 1.0 - abs(v), ends = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.86, u);
    I = (exp(-sq((e - 0.10) / 0.075)) + 0.16 * smoothstep(0.0, 0.2, e)) * mix(1.0, ends, p);
  } else {
    float a = 1.0 - v * v;
    I = a * a * a * sq(sin(3.14159 * clamp(u, 0.0, 1.0)));
  }
  I *= vCol.a;
  if (uSoft == 1 && vMisc.z > 0.0) {
    float z = texture(uDepth, gl_FragCoord.xy * uDepthInfo.zw).r * 2.0 - 1.0;
    float n = uDepthInfo.x, f = uDepthInfo.y;
    float sceneD = 2.0 * n * f / (f + n - z * (f - n));
    float soft = clamp((sceneD - vDepth) / vMisc.z, 0.0, 1.0);
    I *= soft; veil *= soft;
  }
  if (I + veil <= 0.0015) discard;
  float peak = max(vCol.r, max(vCol.g, vCol.b));
  fragColor = vec4(mix(vCol.rgb, vec3(peak), clamp(white, 0.0, 1.0) * 0.75) * I, clamp(veil, 0.0, 0.85));
}
`;

/** Mark looks. */
export const MARK = { CUT: 0, PIERCE: 1, SCRATCH: 2, CRATER: 3 };

export const MARK_VERT = /* glsl */`
precision highp float;
precision highp int;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;    // unit cube -1..1
in vec4 aC;          // centre, kind
in vec4 aX;          // half axis along the cut, heat 0..1
in vec4 aY;          // half axis across, seed
in vec4 aN;          // half axis into the stone, dark cover 0..1
in vec3 aTint;
out vec3 vWorld;
flat out vec4 vC;
flat out vec4 vX;
flat out vec4 vY;
flat out vec4 vN;
flat out vec3 vTint;
void main() {
  vec3 w = aC.xyz + aX.xyz * position.x + aY.xyz * position.y + aN.xyz * position.z;
  vWorld = w; vC = aC; vX = aX; vY = aY; vN = aN; vTint = aTint;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

export const MARK_FRAG = /* glsl */`
precision highp float;
precision highp int;
uniform vec3 cameraPosition;
uniform mat4 viewMatrix;
uniform int uSoft;
uniform sampler2D uDepth;
uniform vec4 uDepthInfo;
in vec3 vWorld;
flat in vec4 vC;
flat in vec4 vX;
flat in vec4 vY;
flat in vec4 vN;
flat in vec3 vTint;
out vec4 fragColor;
${HASH}
void main() {
  if (uSoft == 0) discard;
  float z = texture(uDepth, gl_FragCoord.xy * uDepthInfo.zw).r * 2.0 - 1.0;
  float n = uDepthInfo.x, f = uDepthInfo.y;
  float sceneD = 2.0 * n * f / (f + n - z * (f - n));
  vec3 dir = vWorld - cameraPosition;
  float dz = -(viewMatrix * vec4(dir, 0.0)).z;
  vec3 q = cameraPosition + dir * (sceneD / max(dz, 1e-4)) - vC.xyz;
  vec3 l = vec3(dot(q, vX.xyz) / dot(vX.xyz, vX.xyz), dot(q, vY.xyz) / dot(vY.xyz, vY.xyz), dot(q, vN.xyz) / dot(vN.xyz, vN.xyz));
  if (any(greaterThan(abs(l), vec3(1.0)))) discard;
  int kind = int(vC.w + 0.5);
  float heat = vX.w, seed = vY.w, cover = vN.w * smoothstep(1.0, 0.7, abs(l.z));
  float x = l.x, y = l.y;
  float ax = length(vX.xyz), ay = length(vY.xyz);
  float grit = noise2(vec2(x * ax, y * ay) * 90.0 + seed * 17.0), chip = noise2(vec2(x * ax * 26.0 + seed * 31.0, seed * 7.0));
  float dark = 0.0, glow = 0.0, core = 0.0;
  if (kind == 0) {
    // a slit: deepest just past the entry, ragged lips
    float t = clamp(x * 0.5 + 0.5, 0.0, 1.0);
    float w = 0.24 * pow(sin(3.14159 * pow(t, 0.62)), 1.3) * (0.35 + 1.1 * chip);
    float jag = 0.34 * (noise2(vec2(x * ax * 11.0 + seed * 19.0, 2.0)) - 0.5) + 0.12 * (noise2(vec2(x * ax * 47.0 - seed * 5.0, 7.0)) - 0.5);
    float d = abs(y - 0.12 * (1.0 - x * x) - jag) - w * 0.5;
    float ends = smoothstep(1.0, 0.72, abs(x));
    dark = smoothstep(0.20, -0.02, d + 0.14 * (grit - 0.5)) * ends;
    core = smoothstep(0.035, -0.05, d) * ends;
    glow = core + 0.16 * exp(-max(d, 0.0) * 7.0) * ends * ends;
  } else if (kind == 1 || kind == 3) {
    float r = length(vec2(x, y)), a = atan(y, x);
    float k = 7.0 + floor(seed * 4.0);
    float sect = a / 6.28318 * k + seed;
    float cell = floor(sect), fr = abs(fract(sect) - 0.5 + 0.22 * (noise2(vec2(r * 7.0, cell)) - 0.5));
    float len = 0.45 + 0.5 * hash11(cell + seed * 13.0);
    float crack = smoothstep(0.050 / max(r, 0.12), 0.0, fr * 1.0) * smoothstep(len, len * 0.35, r);
    float hole = smoothstep(0.24, 0.13, r + 0.07 * (chip - 0.5) + 0.05 * (grit - 0.5));
    dark = max(hole, crack * 0.85) * (0.75 + 0.25 * grit);
    if (kind == 3) dark = max(dark, smoothstep(0.75, 0.2, r + 0.25 * (grit - 0.5)) * 0.55);
    core = max(hole, crack * 0.8);
    glow = core + 0.30 * exp(-r * 5.0);
  } else {
    // scratch on wall or floor: two or three parallel scores
    float g = 0.0;
    for (int i = 0; i < 3; i++) {
      float o = (float(i) - 1.0) * 0.42 + 0.16 * (hash11(seed * 9.0 + float(i)) - 0.5);
      float len = 0.55 + 0.45 * hash11(seed * 5.0 + float(i) * 3.0);
      float w = 0.10 * (1.0 - smoothstep(len * 0.5, len, abs(x - 0.15 * (hash11(seed + float(i)) - 0.5)))) * (0.6 + 0.8 * chip) * (i == 1 ? 1.5 : 0.8);
      g = max(g, smoothstep(w, w * 0.25, abs(y - o)) * step(0.004, w));
    }
    dark = g * (0.55 + 0.45 * grit); core = g; glow = g + 0.12 * exp(-abs(y) * 4.0) * (1.0 - x * x);
  }
  // white hot -> spell colour -> a last dull breath
  vec3 hot = mix(vTint, vec3(max(vTint.r, max(vTint.g, vTint.b))), smoothstep(1.2, 4.0, heat) * core);
  vec3 e = hot * glow * heat * vN.w;
  float a = clamp(dark * cover * 0.86, 0.0, 1.0);
  if (a + max(e.r, max(e.g, e.b)) < 0.004) discard;
  fragColor = vec4(vec3(0.012, 0.011, 0.012) * a + e * smoothstep(1.0, 0.7, abs(l.z)), a);
}
`;
