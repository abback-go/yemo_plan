// OWNER: duel/tether. The one program of the streams (raw GLSL3, linear HDR out, premultiplied).
//
//   STRAND  camera-facing strip, uv = (metres from the hand, metres across). A thin hot core, three
//           filaments plaited round it, a soft sheath, knots of power running outward, and - where stone
//           lies close behind - the light it throws on that stone, shaped by the stone's own relief.
//   ARC     jagged thread that jumps between the strands
//   GLOW    round, uv -1..1; p = share of the hot middle
// The core writes coverage (alpha), so two strands that cross do not add up to a white blob; everything
// else only adds light. Widths are metres with a floor in pixels: `uPx` = metres under a pixel at 1 m.

export const KIND = { STRAND: 0, ARC: 1, GLOW: 2 };

export const VERT = /* glsl */`
precision highp float;
precision highp int;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec2 aUv;
in vec4 aMisc;      // kind (a strand: 0 .. 0.4 = how much of a cord), half width (m) | p, seed, heat (a strand: below 0 = a thread)
in vec4 aCol;       // linear colour, strength 0..1 (below 1 a strand breaks up)
out vec2 vUv;
out vec4 vCol;
out vec3 vMisc;
out float vDepth;
out float vCord;
flat out int vKind;
void main() {
  vUv = aUv; vCol = aCol; vMisc = aMisc.yzw; vKind = int(aMisc.x + 0.5); vCord = clamp(aMisc.x / 0.4, 0.0, 1.0);
  vec4 mv = viewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  vec4 c = projectionMatrix * mv;
  // a strip has no thickness: test it a finger's breadth nearer, where the front of the real cord would be
  float pull = vKind == 2 ? 0.10 : 0.032;
  vec4 n = projectionMatrix * vec4(mv.xy, min(mv.z + pull, -0.06), 1.0);
  gl_Position = vec4(c.xy, n.z / n.w * c.w, c.w);
}
`;

export const FRAG = /* glsl */`
precision highp float;
precision highp int;
uniform float uTime;
uniform float uPx;
uniform float uTaut;       // 0 slack .. 1 drawn tight
uniform float uLoad;       // 0..1
uniform int uSoft;
uniform sampler2D uDepth;
uniform vec4 uDepthInfo;   // near, far, 1/width, 1/height
in vec2 vUv;
in vec4 vCol;
in vec3 vMisc;
in float vDepth;
in float vCord;            // 0 light in the air .. 1 a cord bound on the stone
flat in int vKind;
out vec4 fragColor;
float sq(float x) { return x * x; }
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float linearDepth(float z) { float n = uDepthInfo.x, f = uDepthInfo.y; return 2.0 * n * f / (f + n - (z * 2.0 - 1.0) * (f - n)); }
void main() {
  vec3 col = vCol.rgb, hot = mix(col, vec3(max(col.r, max(col.g, col.b))), 0.27);
  float a = vCol.a, seed = vMisc.y, heat = max(vMisc.z, 0.0), slim = clamp(-vMisc.z, 0.0, 1.0);
  float px = max(vDepth * uPx, 1e-5);
  float behind = 1e3;                               // metres of air between the strand and what is behind it
  if (uSoft == 1) behind = linearDepth(texture(uDepth, gl_FragCoord.xy * uDepthInfo.zw).r) - vDepth;
  if (vKind == 0) {
    float s = vUv.x, x = vUv.y, hw = vMisc.x;
    // seen along its length a strip piles up on itself: light per pixel falls with the sine of the view angle
    float face = clamp(px / max(length(vec2(dFdx(s), dFdy(s))), px * 0.02), 0.0, 1.0);
    // ---- knots of power: a bright head with a tail, running from the hand to the foe
    float fl = (s - uTime * (15.0 + 7.0 * uTaut)) / 2.1 + seed * 3.7, cell = floor(fl), f = (fl - cell) * 2.1;
    float on = step(0.22, hash11(cell + seed * 17.0));
    float knot = on * (exp(-sq((f - 1.85) / 0.075)) + 0.55 * smoothstep(0.7, 1.85, f) * step(f, 1.85));
    knot *= (0.55 + 0.6 * uTaut) * (1.0 - 0.6 * vCord) * (1.0 - 0.8 * slim);
    // ---- the plait
    float wander = (noise2(vec2(s * 4.0 - uTime * 11.0, seed * 9.0)) - 0.5) * 0.010 * (1.0 - 0.6 * uTaut);
    float xc = x - wander, fine = smoothstep(0.011, 0.0035, px);
    float swell = (1.0 + 0.9 * knot + 0.35 * heat) * (1.0 - 0.45 * slim), rc = 0.0034 * swell;
    float w = max(rc, 0.62 * px);
    float thin = sqrt(clamp(rc / w, 0.0, 1.0));      // thinner than a pixel: drawn a pixel wide, but with less of its light
    float core = exp(-sq(xc / w));
    // three threads, never alike: each swells, tightens and dies away on its own, so they read as torn light and not as a spring
    float wf = max(0.0019, 0.42 * px), plait = 0.0;
    for (int j = 0; j < 3; j++) {
      float k = float(j), n = noise2(vec2(s * 3.1 - uTime * 7.0 + k * 19.0, seed * 5.0 + k)), m = noise2(vec2(s * 7.0 - uTime * 21.0, seed * 3.0 + k * 11.0));
      float ph = s * (17.0 + 5.0 * k) - uTime * (31.0 + 9.0 * k) + k * 2.0944 + 5.0 * n;
      float r = 0.0175 * (1.0 + 0.7 * knot) * (0.25 + 1.1 * n);
      plait += exp(-sq((xc - r * sin(ph)) / wf)) * (0.30 + 0.70 * (0.5 + 0.5 * cos(ph))) * smoothstep(0.22, 0.72, m) * 1.7;
    }
    plait *= fine * (1.0 - vCord) * (1.0 - 0.7 * slim);
    float edge = max(0.0, 1.0 - sq(x / hw)), ax = abs(xc);
    float n1 = max(0.011, 0.6 * px), n2 = max(0.024, 1.1 * px);
    float sheath = (exp(-ax / n1) * mix(0.80, 0.42, fine) * sqrt(0.011 / n1) + exp(-ax / n2) * 0.22 * (0.024 / n2) * (1.0 + knot)) * edge * (1.0 - 0.7 * slim);      // close by, where the plait can be seen, the glow makes room for it
    sheath *= smoothstep(-0.04, 0.05, behind) * mix(0.25, 1.0, face);
    // ---- light on the stone right behind it
    float spill = 0.0;
    if (behind < 0.3) {
      vec2 g = vec2(dFdx(behind), dFdy(behind)) / px;                  // relief: slopes facing the strand catch more
      float across = length(vec2(dFdx(x), dFdy(x))) > 1e-7 ? dot(g, normalize(vec2(dFdx(x), dFdy(x)))) : 0.0;
      spill = exp(-sq(max(behind, 0.0) / 0.075)) * exp(-sq(x / mix(0.05, 0.021, vCord))) * edge * clamp(1.0 - 1.1 * sign(x) * across, 0.15, 1.9);
    }
    // ---- a strand that lets go breaks up along its length
    float keep = 1.0;
    if (a < 0.995) { float n = noise2(vec2(s * 13.0 + seed * 31.0, 3.0)) * 0.7 + noise2(vec2(s * 41.0, seed * 7.0)) * 0.3; keep = smoothstep(1.0 - a - 0.12, 1.0 - a + 0.12, n * 0.86 + 0.07) * (0.35 + 0.65 * a); }
    float c = core * keep;
    vec3 e = hot * c * thin * mix(0.55, 1.0, face) * (2.3 + 2.4 * knot + 0.9 * heat) * (1.0 - 0.45 * slim) + col * keep * (plait * (1.5 + 1.2 * knot + 0.8 * heat) + sheath * (1.0 + 1.1 * knot + 0.3 * heat) + spill * (0.34 + 0.5 * knot + 0.3 * heat));
    float cover = clamp(c * 0.92 * mix(1.0, thin, 0.5), 0.0, 0.92);
    if (vCord > 0.0) {
      // ---- bound on the stone: a cord of two plies as thick as a finger, its light held close; the stone right beside it lies in shade, so turns that run side by side stay apart
      float wb = max(0.0085 * (1.0 + 0.35 * knot + 0.25 * heat), 0.85 * px), q = ax / wb, body = 1.0 - smoothstep(0.75, 1.25, q);
      float ply = 0.5 + 0.5 * sin(s * 150.0 + x / wb * 2.2 * sign(seed - 0.5 + 1e-3)), near = smoothstep(0.009, 0.0035, px);
      vec3 cord = mix(col, hot, 0.55 * exp(-q * q * 2.5)) * body * (1.55 + 1.5 * knot + 1.1 * heat) * mix(1.0, 0.62 + 0.55 * ply, near) * mix(0.7, 1.0, face);
      float halo = exp(-max(0.0, q - 1.0) * 1.5) * (1.0 - body) * edge * smoothstep(-0.04, 0.03, behind);
      cord += col * (halo * (0.20 + 0.25 * knot + 0.35 * heat) + spill * (0.10 + 0.2 * knot + 0.3 * heat));
      float shade = max(body * 0.95, 0.5 * exp(-sq((q - 1.7) / 0.8)) * smoothstep(0.2, 0.02, behind));
      e = mix(e, cord * keep, vCord); cover = mix(cover, shade * keep, vCord);
    }
    if (cover + max(e.r, max(e.g, e.b)) < 0.003) discard;
    fragColor = vec4(e, cover);
  } else if (vKind == 1) {
    float x = vUv.y, hw = vMisc.x;
    float c = exp(-sq(x / max(0.0016, 0.5 * px))), g = exp(-abs(x) / 0.008) * max(0.0, 1.0 - sq(x / hw));
    fragColor = vec4((hot * c * 3.2 + col * g * 0.55) * a, 0.0);
  } else {
    float r2 = dot(vUv, vUv);
    float I = exp(-r2 * 5.0) * sq(max(0.0, 1.0 - r2)), m = exp(-r2 * 60.0) * vMisc.x;
    I *= smoothstep(-0.08, 0.25, behind);
    fragColor = vec4((col * I + hot * m * 2.2) * a, 0.0);
    if (max(fragColor.r, max(fragColor.g, fragColor.b)) < 0.002) discard;
  }
}
`;
