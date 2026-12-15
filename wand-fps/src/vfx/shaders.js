// OWNER: vfx. GLSL for the two VFX shader programs. Both are RawShaderMaterial
// (GLSL3): a raw program's cache key is only its source + defines, so the
// same program serves the screen pass AND any render-target pass (built-in /
// ShaderMaterial programs compile a second tone-mapping/colour-space variant
// per target). Output transform (tone map + sRGB) and fog are applied here,
// driven by uniforms set in onBeforeRender from the renderer's state, so the
// look stays correct if the post pipeline later renders into an HDR target.
//
//   vfx:particles — über-shader for every quad-based effect, evaluated on the
//                   GPU from per-instance spawn data (analytic ballistic +
//                   drag motion, curl-noise flow, plane collision, colour /
//                   size over life from a curve texture, flipbooks, soft
//                   planes, lit normal-mapped smoke). Modes: billboard,
//                   velocity-stretched, planar (decals, rings, rune circles),
//                   ribbon segment; plus 3D debris chunks (uGeom = 1).
//   vfx:shell     — fresnel / hex-lattice / rune-band sphere shells: the ward
//                   bubble, the shockwave orb's rune sphere, explosion domes.

const OUTPUT = /* glsl */`
uniform int uOutMode;      // 0 linear HDR (render target), 1 ACES, 2 AgX, 3 Neutral, 4 Linear, 5 Reinhard, 6 Cineon
uniform int uSRGB;         // 1: apply the sRGB OETF (screen output)
uniform int uFogMode;      // 0 none, 1 exp2, 2 linear
uniform vec3 uFogColor;
uniform vec2 uFogParams;   // exp2: (density, -); linear: (near, far)
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
vec3 vfxOut(vec3 c) {
  c = max(c, vec3(0.0));
  if (uOutMode == 1) c = ACESFilmicToneMapping(c);
  else if (uOutMode == 2) c = AgXToneMapping(c);
  else if (uOutMode == 3) c = NeutralToneMapping(c);
  else if (uOutMode == 4) c = LinearToneMapping(c);
  else if (uOutMode == 5) c = ReinhardToneMapping(c);
  else if (uOutMode == 6) c = CineonToneMapping(c);
  if (uSRGB == 1) c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
  return c;
}
float vfxFog(float depth) {
  if (uFogMode == 1) { float d = uFogParams.x * depth; return 1.0 - exp(-d * d); }
  if (uFogMode == 2) return smoothstep(uFogParams.x, uFogParams.y, depth);
  return 0.0;
}
`;

const NOISE = /* glsl */`
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec3 hash31(float p) {
  vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

// ---------------------------------------------------------------- particles
export const PARTICLE_VERT = /* glsl */`
precision highp float;
precision highp int;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uTime;
uniform int uGeom;              // 0 quads, 1 debris chunks
uniform sampler2D uCurves;
uniform vec2 uCurveSize;        // (samples, rows)
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uFlow;            // global turbulence time scale

in vec3 position;
in vec3 normal;
in vec2 uv;
in vec4 aPosT;    // p0.xyz, birth time
in vec4 aVelL;    // v0.xyz, life   | segment: tangent1.xyz, life
in vec4 aPhys;    // gravity, drag, flow amplitude, flow frequency
in vec4 aSize;    // size0, size1, rot0, rotVel   | segment: u0, u1, alpha0, alpha1
in vec4 aCol;     // rgb (HDR; lit: ambient x albedo), alpha
in vec4 aMisc;    // atlas cell, curve row, flags, seed
in vec4 aAxis;    // stretch: (sec, maxLen, minLen, -) | planar: normal | lit: key dir | loop: jitter box | segment: p1.xyz, width1
in vec4 aTan;     // planar: tangent, aspect | lit: key colour, aspect | segment: tangent0, width0 | chunk: key colour, y-scale
in vec4 aPlane;   // collision / soft plane (n.xyz, d)
in vec4 aExtra;   // opacity (0 additive .. 1 over), flipbook frames, soft-plane distance, near-fade distance

out vec2 vUv;
out vec2 vQ;
out vec4 vCol;
out vec3 vKey;
out vec3 vL;
out vec3 vN;
out vec3 vWorld;
out vec3 vObj;
out float vDepth;
out vec4 vFade;          // soft-plane distance (<0 = off), near-fade distance, opacity, twinkle phase
out vec4 vPlane;
flat out int vFlags;

${NOISE}

// analytic curl of a two-octave trigonometric vector potential (divergence free)
vec3 curlTrig(vec3 p, float t) {
  vec3 c = vec3(0.0);
  float amp = 1.0;
  for (int o = 0; o < 2; o++) {
    vec3 q = p * (1.0 + float(o) * 1.93) + float(o) * 4.1;
    float tt = t * (1.0 + float(o) * 0.6);
    float a1 = 1.3, b1 = 1.7, a2 = 1.1, b2 = 1.9, a3 = 1.5, b3 = 1.2;
    float sy = sin(a1 * q.y + tt), cz = cos(b1 * q.z - tt * 0.7);
    float sz = sin(a2 * q.z + tt * 0.8), cx = cos(b2 * q.x + tt * 0.5);
    float sx = sin(a3 * q.x - tt * 0.9), cy = cos(b3 * q.y + tt * 0.6);
    // psi = (sy*cz, sz*cx, sx*cy)
    float dPsiZ_dy = -b3 * sx * sin(b3 * q.y + tt * 0.6);
    float dPsiY_dz = a2 * cos(a2 * q.z + tt * 0.8) * cx;
    float dPsiX_dz = -b1 * sy * sin(b1 * q.z - tt * 0.7);
    float dPsiZ_dx = a3 * cos(a3 * q.x - tt * 0.9) * cy;
    float dPsiY_dx = -b2 * sz * sin(b2 * q.x + tt * 0.5);
    float dPsiX_dy = a1 * cos(a1 * q.y + tt) * cz;
    c += amp * vec3(dPsiZ_dy - dPsiY_dz, dPsiX_dz - dPsiZ_dx, dPsiY_dx - dPsiX_dy);
    amp *= 0.5;
  }
  return c * 0.35;
}
// displacement after 'age' seconds of advection through the flow (3 Euler steps)
vec3 flowOffset(vec3 p0, float freq, float age, float seed) {
  vec3 d = vec3(0.0);
  float h = age / 3.0;
  vec3 base = p0 * freq + seed * 31.0;
  for (int i = 0; i < 3; i++) {
    float t = (float(i) + 0.5) * h;
    d += curlTrig(base + d * freq, (seed * 7.0 + t) * uFlow) * h;
  }
  return d;
}
vec3 rotAxis(vec3 v, vec3 k, float a) {
  float c = cos(a), s = sin(a);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}

void main() {
  vFlags = int(aMisc.z + 0.5);
  int mode = vFlags & 3;
  float life = max(aVelL.w, 1e-4);
  float age = uTime - aPosT.w;
  float seed = aMisc.w;
  vec3 p0 = aPosT.xyz;
  bool loopM = (vFlags & 8) != 0;
  if (loopM) {
    float cyc = floor(age / life);
    age -= cyc * life;
    seed = fract(seed + cyc * 0.61803);
    p0 += (hash31(seed * 97.0 + 1.0) - 0.5) * aAxis.xyz;
  }
  float u = mode == 3 ? 0.0 : age / life;
  if (u < 0.0 || u > 1.0 || age < 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }

  float row = aMisc.y;
  float cx = (u * (uCurveSize.x - 1.0) + 0.5) / uCurveSize.x;
  vec4 C = textureLod(uCurves, vec2(cx, (row * 2.0 + 0.5) / uCurveSize.y), 0.0);
  vec4 S = textureLod(uCurves, vec2(cx, (row * 2.0 + 1.5) / uCurveSize.y), 0.0);

  // ---- motion
  vec3 p = p0, v = vec3(0.0);
  if (mode != 3) {
    float g = aPhys.x, k = aPhys.y;
    vec3 v0 = aVelL.xyz;
    if (k > 1e-3) {
      float e = exp(-k * age);
      vec3 vT = vec3(0.0, -g / k, 0.0);
      v = (v0 - vT) * e + vT;
      p = p0 + vT * age + (v0 - vT) * (1.0 - e) / k;
    } else {
      v = v0 + vec3(0.0, -g * age, 0.0);
      p = p0 + v0 * age + vec3(0.0, -0.5 * g * age * age, 0.0);
    }
    if (aPhys.z > 0.0) {
      float f = max(aPhys.w, 0.05);
      vec3 d = flowOffset(p0, f, age, seed);
      p += aPhys.z * d / f;
    }
  }
  float pd = dot(aPlane.xyz, p) + aPlane.w;
  if ((vFlags & 64) != 0 && pd < 0.0) { p -= aPlane.xyz * pd; v -= aPlane.xyz * dot(aPlane.xyz, v); }

  float size = mix(aSize.x, aSize.y, S.r);
  float rot = aSize.z + aSize.w * age;
  vec2 q = position.xy;
  vQ = q;
  vec3 world;
  vec3 R = uCamRight, U = uCamUp;
  vec3 col = aCol.rgb * C.rgb;
  float hot = S.g;
  vec3 key = aTan.rgb * C.rgb;
  float alpha = aCol.a * C.a;
  vec2 cellUv = uv;
  vN = vec3(0.0, 1.0, 0.0);
  vObj = vec3(0.0);
  vL = vec3(0.0, 0.0, 1.0);

  if (uGeom == 1) {
    vec3 ax = normalize(hash31(seed * 53.0 + 7.0) - 0.5 + 1e-4);
    vec3 lp = position * size * vec3(1.0, aTan.w > 0.0 ? aTan.w : 1.0, aAxis.w > 0.0 ? aAxis.w : 1.0);
    world = p + rotAxis(lp, ax, rot);
    vN = rotAxis(normal, ax, rot);
    vObj = position * 2.3 + seed * 11.0;
    vL = normalize(aAxis.xyz + 1e-5);
  } else if (mode == 0) {
    if ((vFlags & 32) != 0) {
      vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz;
      if (dot(vv.xy, vv.xy) > 1e-6) rot += atan(vv.y, vv.x);
    }
    float c = cos(rot), s = sin(rot);
    vec3 Rr = R * c + U * s, Ur = U * c - R * s;
    float asp = aTan.w > 0.0 ? aTan.w : 1.0;
    world = p + (Rr * q.x * asp + Ur * q.y) * size;
    if ((vFlags & 4) != 0) {
      vec3 Lw = normalize(aAxis.xyz + 1e-5);
      vL = vec3(dot(Lw, Rr), dot(Lw, Ur), dot(Lw, cross(Rr, Ur)));
    }
  } else if (mode == 1) {
    float sp = length(v);
    vec3 dir = sp > 1e-4 ? v / sp : U;
    float len = clamp(sp * aAxis.x, aAxis.z, aAxis.y);
    vec3 toC = normalize(cameraPosition - p);
    vec3 side = cross(dir, toC);
    float sl = length(side);
    side = sl > 1e-4 ? side / sl : R;
    world = p + dir * (q.x * 0.5 - 0.5) * len + side * q.y * size;
  } else if (mode == 2) {
    vec3 n = normalize(aAxis.xyz + 1e-6);
    vec3 t = aTan.xyz - n * dot(aTan.xyz, n);
    t = dot(t, t) > 1e-8 ? normalize(t) : normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 b = cross(n, t);
    float c = cos(rot), s = sin(rot);
    vec3 tr = t * c + b * s, br = b * c - t * s;
    float asp = aTan.w > 0.0 ? aTan.w : 1.0;
    world = p + (tr * q.x * asp + br * q.y) * size;
  } else {
    // ribbon segment p0 -> p1 with per-end tangent / width / alpha / u
    float e = q.x * 0.5 + 0.5;
    vec3 P = mix(p0, aAxis.xyz, e);
    vec3 T = mix(aTan.xyz, aVelL.xyz, e);
    T = dot(T, T) > 1e-10 ? normalize(T) : U;
    float W = mix(aTan.w, aAxis.w, e);
    vec3 side = cross(T, cameraPosition - P);
    float sl = length(side);
    side = sl > 1e-6 ? side / sl : R;
    world = P + side * q.y * W;
    alpha = aCol.a * mix(aSize.z, aSize.w, e);
    col = aCol.rgb;
    hot = aExtra.w;
    cellUv = vec2(mix(aSize.x, aSize.y, e), q.y * 0.5 + 0.5);
    size = W;
  }
  vCol = vec4(col + hot * vec3(max(aCol.r, max(aCol.g, aCol.b))), alpha);
  vKey = key;

  // atlas cell (+ flipbook frame)
  float frames = max(aExtra.y, 1.0);
  float cell = aMisc.x + (frames > 1.5 ? min(floor(u * frames), frames - 1.0) : 0.0);
  vec2 cxy = vec2(mod(cell, 8.0), floor(cell / 8.0));
  vec2 inset = vec2(2.0 / 256.0);
  vUv = (cxy + mix(inset, 1.0 - inset, mode == 3 ? vec2(clamp(cellUv.x, 0.0, 1.0), cellUv.y) : cellUv)) / 8.0;

  vWorld = world;
  vec4 mv = viewMatrix * vec4(world, 1.0);
  vDepth = -mv.z;
  float soft = aExtra.z;
  vFade = vec4(soft > 0.0 ? soft : -1.0, aExtra.w, aExtra.x, seed * 6.2831 + uTime * (9.0 + seed * 11.0));
  if (mode == 3) vFade.y = 0.0;
  if (uGeom == 1) vFade = vec4(-1.0, S.b * aExtra.w, 1.0, 0.0);
  vPlane = aPlane;
  gl_Position = projectionMatrix * mv;
}
`;

export const PARTICLE_FRAG = /* glsl */`
precision highp float;
precision highp int;
uniform sampler2D uAtlas;
uniform int uGeom;
uniform float uTime;
uniform int uSoft;               // depth-texture soft particles (render must provide a depth copy)
uniform sampler2D uDepth;
uniform vec4 uDepthInfo;         // near, far, 1/width, 1/height
uniform float uSoftDist;
${OUTPUT}
${NOISE}

in vec2 vUv;
in vec2 vQ;
in vec4 vCol;
in vec3 vKey;
in vec3 vL;
in vec3 vN;
in vec3 vWorld;
in vec3 vObj;
in float vDepth;
in vec4 vFade;
in vec4 vPlane;
flat in int vFlags;
out vec4 fragColor;

float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0 + i.z * 113.0;
  return mix(mix(mix(hash11(n), hash11(n + 1.0), f.x), mix(hash11(n + 57.0), hash11(n + 58.0), f.x), f.y),
             mix(mix(hash11(n + 113.0), hash11(n + 114.0), f.x), mix(hash11(n + 170.0), hash11(n + 171.0), f.x), f.y), f.z);
}

void main() {
  float fog = vfxFog(vDepth);
  if (uGeom == 1) {
    // debris chunk: ambient + wrapped key + emissive cracks (heat from the curve)
    vec3 n = normalize(vN);
    float diff = max(dot(n, vL) * 0.85 + 0.15, 0.0);
    float cav = 0.6 + 0.4 * vnoise(vObj * 3.0);
    float cr = vnoise(vObj * 1.7);
    float crack = smoothstep(0.07, 0.0, abs(cr - 0.5)) ;
    vec3 c = (vCol.rgb * (0.65 + 0.35 * n.y) + vKey * diff) * cav;
    vec3 heat = vec3(1.0, 0.36, 0.08) * vFade.y * (crack * 3.0 + 0.15);
    c += heat;
    c = mix(c, uFogColor, fog);
    fragColor = vec4(vfxOut(c), 1.0);
    return;
  }
  int mode = vFlags & 3;
  vec4 tex = texture(uAtlas, vUv);
  float a = vCol.a;
  vec3 col;
  if ((vFlags & 4) != 0 && mode != 2) {
    vec3 n = tex.rgb * 2.0 - 1.0;
    float d = dot(n, vL);
    float diff = clamp(d * 0.55 + 0.45, 0.0, 1.0);
    float back = clamp(-vL.z, 0.0, 1.0) * (1.0 - tex.a) * 0.8;
    col = vCol.rgb + vKey * (diff + back);
    a *= tex.a;
  } else {
    col = vCol.rgb * tex.rgb;
    a *= tex.a;
  }
  if ((vFlags & 128) != 0) a *= 0.35 + 0.65 * pow(0.5 + 0.5 * sin(vFade.w), 3.0);
  if ((vFlags & 16) != 0) {
    // decals: world-space breakup so burns never read as clean stamps
    float bn = vnoise(vWorld * 9.0) * 0.6 + vnoise(vWorld * 23.0) * 0.4;
    float bk = smoothstep(0.2, 0.62, bn + tex.a * 0.3);
    a *= mix(0.6, 1.0, bk);
    col *= mix(0.3, 1.0, bk);
  }
  if (vFade.x > 0.0) {
    float pd = dot(vPlane.xyz, vWorld) + vPlane.w;
    if (pd < 0.0) discard;
    a *= clamp(pd / vFade.x, 0.0, 1.0);
  }
  if (vFade.y > 0.0) a *= clamp((vDepth - 0.06) / vFade.y, 0.0, 1.0);
  if (uSoft == 1 && mode != 2) {
    vec2 suv = gl_FragCoord.xy * uDepthInfo.zw;
    float z = texture(uDepth, suv).r * 2.0 - 1.0;
    float n = uDepthInfo.x, f = uDepthInfo.y;
    float sceneD = 2.0 * n * f / (f + n - z * (f - n));
    a *= clamp((sceneD - vDepth) / uSoftDist, 0.0, 1.0);
  }
  float opaq = vFade.z;
  if (a <= 0.002) discard;
  a = min(a, 1.0);
  if (opaq > 0.5) col = mix(col, uFogColor, fog);
  else col *= 1.0 - fog;
  vec3 o = vfxOut(col);
  if ((vFlags & 16) != 0) fragColor = vec4(o, a * opaq);          // decal: emissive independent of soot cover
  else fragColor = vec4(o * a, a * opaq);
}
`;

// ---------------------------------------------------------------- shells
export const SHELL_VERT = /* glsl */`
precision highp float;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec3 normal;
out vec3 vWorld;
out vec3 vNormalW;
out vec3 vLocal;
out float vDepth;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const SHELL_FRAG = /* glsl */`
precision highp float;
precision highp int;
uniform vec3 cameraPosition;
uniform sampler2D uAtlas;
uniform float uTime;
uniform int uMode;          // 0 ward (frontal hemisphere), 1 rune orb, 2 blast dome
uniform float uGrow;        // reveal 0..1
uniform float uAlpha;
uniform float uDissolve;    // 0..1 hex cells break away
uniform float uSpin;
uniform vec3 uColA;         // lattice / runes
uniform vec3 uColB;         // rim / edge
uniform vec4 uHits[4];      // xyz world, w = age (s, <0 none)
${OUTPUT}
${NOISE}
in vec3 vWorld;
in vec3 vNormalW;
in vec3 vLocal;
in float vDepth;
out vec4 fragColor;

// distance to the nearest edge of a hex grid + cell id
float hexEdge(vec2 p, out vec2 id) {
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  id = p - g;
  g = abs(g);
  return 0.5 - max(dot(g, normalize(r)), g.x);
}
float glyph(int idx, vec2 luv) {
  if (luv.x < 0.0 || luv.x > 1.0 || luv.y < 0.0 || luv.y > 1.0) return 0.0;
  float cell = 27.0 + float(idx);
  vec2 cxy = vec2(mod(cell, 8.0), floor(cell / 8.0));
  vec2 uv = (cxy + mix(vec2(0.02), vec2(0.98), luv)) / 8.0;
  return textureLod(uAtlas, uv, 1.0).a;
}
float runeBand(float ang, float y0, float y1, float y, float count, float spin) {
  float t = (y - y0) / (y1 - y0);
  if (t < 0.0 || t > 1.0) return 0.0;
  float s = (ang / 6.2831853 + spin) * count;
  float k = floor(s);
  int idx = int(mod(k * 3.0 + 1.0, 5.0));
  return glyph(idx, vec2((fract(s) - 0.5) * 1.25 + 0.5, t));
}

void main() {
  vec3 dir = normalize(vLocal);
  vec3 n = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  float ndv = abs(dot(n, V));
  float fog = vfxFog(vDepth);
  vec3 col = vec3(0.0);
  float a = uAlpha;
  if (uMode == 0) {
    if (dir.z < -0.015) discard;
    float front = 1.0 - dir.z;                        // 0 centre .. 1 rim
    if (front > uGrow * 1.03) discard;
    float edgeFront = exp(-pow((front - uGrow * 1.03) * 26.0, 2.0)) * (1.0 - smoothstep(0.96, 1.0, uGrow));
    vec2 huv = dir.xy / (1.0 + dir.z) * 6.5;
    vec2 id;
    float e = hexEdge(huv, id);
    float cr = hash21(id * 1.7 + 3.1);
    if (cr < uDissolve) discard;
    float dissolveEdge = uDissolve > 0.0 ? smoothstep(0.1, 0.0, cr - uDissolve) * smoothstep(0.22, 0.0, e) : 0.0;
    float line = smoothstep(0.04, 0.0, e);
    float glowLine = smoothstep(0.16, 0.0, e) * 0.25;
    float fres = pow(1.0 - ndv, 3.0);
    float pulse = pow(0.5 + 0.5 * sin(uTime * 2.2 - length(huv) * 1.3 + cr * 6.2831), 14.0);
    float shimmer = 0.7 + 0.3 * sin(uTime * 7.0 + cr * 40.0);
    float cellGlow = pow(cr, 8.0) * (0.5 + 0.5 * sin(uTime * 3.0 + cr * 30.0)) * 0.12;
    // rune band just above the base ring
    float ang = atan(dir.y, dir.x);
    float runes = runeBand(ang, 0.04, 0.2, dir.z, 18.0, uTime * 0.03);
    float base = exp(-pow(dir.z * 30.0, 2.0)) * 0.8;
    float hit = 0.0, hitCells = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 h = uHits[i];
      if (h.w < 0.0 || h.w > 1.1) continue;
      float d = distance(vWorld, h.xyz);
      float rr = h.w * 2.6;
      hit += exp(-pow((d - rr) * 10.0, 2.0)) * (1.0 - h.w / 1.1) * 0.55 * (0.25 + line * 2.2 + glowLine * 1.5);
      hit += exp(-d * d * 40.0) * exp(-h.w * 9.0) * 1.2;
      hitCells += (1.0 - smoothstep(0.0, 0.2 + h.w * 1.2, d)) * exp(-h.w * 4.0) * step(0.55, cr);
    }
    col = uColA * (line * (0.07 + 0.35 * fres + 0.75 * pulse) * shimmer + glowLine * (0.06 + 0.6 * fres) + cellGlow + hitCells * 0.3)
        + uColB * (fres * 0.45 + base + edgeFront * 2.0 + runes * 0.8 + dissolveEdge * 2.0)
        + mix(uColA, vec3(1.0), 0.35) * hit;
    col += uColA * 0.01;                               // faint interior fill
  } else if (uMode == 1) {
    // rotating rune orb: hot core, two rune bands, latitude lines, rim
    float fres = pow(1.0 - ndv, 2.2);
    float core = pow(ndv, 9.0);
    vec3 d2 = dir;
    float ang1 = atan(d2.z, d2.x);
    float ang2 = atan(d2.y, d2.z);
    float r1 = runeBand(ang1, -0.2, 0.2, d2.y, 8.0, uSpin);
    float r2 = runeBand(ang2, -0.2, 0.2, d2.x, 8.0, -uSpin * 1.3);
    float lat = smoothstep(0.05, 0.0, abs(fract(acos(clamp(d2.y, -1.0, 1.0)) * 1.9 + uSpin) - 0.5));
    col = uColA * (core * 0.35 + (r1 + r2) * 1.3 + lat * 0.25) + uColB * (fres * 1.2 + 0.03);
    if (!gl_FrontFacing) col *= 0.4;
  } else {
    // blast dome: bright breaking shock front, rune band at the equator
    float fres = pow(1.0 - ndv, 2.5);
    float br = hash21(floor(vec2(atan(dir.z, dir.x) * 9.0, dir.y * 9.0)) + 1.3);
    float breakup = 0.55 + 0.45 * smoothstep(0.2, 0.8, br);
    float ang = atan(dir.z, dir.x);
    float runes = runeBand(ang, 0.03, 0.13, dir.y, 26.0, uSpin);
    float front = exp(-pow(ndv * 2.2, 2.0));
    col = uColB * (fres * 2.0 * breakup + front * 0.4 + 0.05) + uColA * runes * 0.45;
    if (dir.y < -0.1) a *= 0.0;
  }
  col *= 1.0 - fog;
  a = clamp(a, 0.0, 4.0);
  fragColor = vec4(vfxOut(col * a), 0.0);
}
`;
