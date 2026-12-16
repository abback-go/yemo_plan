// OWNER: sky. Night sky, moon, stars, clouds, distant scenery, plateau and
// atmospheric fog (ARCHITECTURE §3.sky). See NOTES.md for the design.
//
//   fog.js      global fog chunk (height mist + fog sea + aerial perspective, sky-matched colour)
//   dome.js     the sky dome shader (one draw, drawn last of the opaques)
//   moon.js     baked moon surface (maria, craters, rays, terminator shadows)
//   terrain.js  the plateau, ravine, cliffs and conifer forest around the castle
//
// Determinism: ctx.time only (cloud drift, twinkle, aurora, smoke), rngFor()
// for all procedural content. No lights (R3). All materials made at boot (R4).
import * as THREE from 'three';
import { SKYU, installSkyFog } from './fog.js';
import { createDome } from './dome.js';
import { bakeMoon } from './moon.js';
import { buildTerrain } from './terrain.js';

installSkyFog();

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// final moon: west (7° south of west), 42° up (world & lighting requests: courtyard
// north face and loggia front-lit, the south half of the courtyard clears the west
// range and the SW corner tower — lighting's playtest samples (4, 1.6, 18) — and no
// library shadow over the cloister; shafts through the west clerestory)
const MOON_DIR = v3(-0.72, 0.66, 0.12).normalize();
const MOON_COLOR = [0.66, 0.76, 1.0];

const MOODS = {
  night: { alarm: 0, ritual: 0 },
  alarm: { alarm: 1, ritual: 0 },
  ritual: { alarm: 0, ritual: 1 },
};

// camera-zone atmosphere. sigma = distance extinction (1/m), mist = ground-mist gain,
// indoor = how "interior" the air around the camera is (haze colour, mist off)
const ZONE_FOG = {
  courtyard: { sigma: 0.0021, mist: 1.0, indoor: 0 },
  gatehouse: { sigma: 0.0021, mist: 0.85, indoor: 0.25 },
  bridge: { sigma: 0.0016, mist: 0.6, indoor: 0 },
  garth: { sigma: 0.0021, mist: 0.85, indoor: 0 },
  cloister: { sigma: 0.0026, mist: 0.75, indoor: 0.55 },
  library: { sigma: 0.0048, mist: 0, indoor: 1 },
  gallery: { sigma: 0.0048, mist: 0, indoor: 1 },
  scriptorium: { sigma: 0.0058, mist: 0, indoor: 1 },
  outside: { sigma: 0.0016, mist: 0.6, indoor: 0 },
};

// sky palette (linear radiance)
const NIGHT = {
  zen: [0.0040, 0.0072, 0.0185], hor: [0.030, 0.044, 0.068], glow: [0.30, 0.38, 0.52],
  haze: [0.018, 0.013, 0.010], cloud: [0.30, 0.36, 0.48],
};

// distant spires of the collegium on sea stacks: x, z, crag-top y, scale
const LANDMARKS = [[-270, 640, 16, 1.45], [700, -110, 10, 1.0], [-430, -660, 22, 1.4]];

export default function createSky(ctx) {
  const { scene } = ctx.render;
  const moonDirection = MOON_DIR.clone();
  const moonColor = new THREE.Color().setRGB(...MOON_COLOR);

  scene.background = null;
  scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(...NIGHT.hor), ZONE_FOG.courtyard.sigma);

  const moonTex = bakeMoon(512);
  const dome = createDome({ moonTex });
  scene.add(dome.mesh);
  const U = dome.uniforms;

  // ------------------------------------------------------------ static uniforms
  SKYU.skyMoonD.value.set(moonDirection.x, moonDirection.y, moonDirection.z, SKYU.skyMoonD.value.w);
  {
    // disc basis: screen-up on the sky, right = forward × up, rotated so the bright limb sits lower-right
    const up = v3(0, 1, 0);
    const U0 = up.clone().addScaledVector(moonDirection, -moonDirection.dot(up)).normalize();
    const R0 = new THREE.Vector3().crossVectors(moonDirection, U0).normalize();
    const b = THREE.MathUtils.degToRad(-38);
    U.uMoonR.value.copy(R0).multiplyScalar(Math.cos(b)).addScaledVector(U0, Math.sin(b));
    U.uMoonU.value.copy(U0).multiplyScalar(Math.cos(b)).addScaledVector(R0, -Math.sin(b));
  }
  {
    // Milky Way: highest point NE at 52°, crossing the horizon SE / NW (away from the moon)
    const az = v3(0.62, 0, -0.78).normalize();
    const T = az.clone().multiplyScalar(Math.cos(THREE.MathUtils.degToRad(52)));
    T.y = Math.sin(THREE.MathUtils.degToRad(52));
    T.normalize();
    const H1 = v3(-az.z, 0, az.x).normalize();
    U.uGalE.value.copy(T);
    U.uGalN.value.crossVectors(T, H1).normalize();
  }
  for (let i = 0; i < 3; i++) U.uLm.value[i].set(...LANDMARKS[i]);

  // ------------------------------------------------------------ state
  let moodName = 'night';
  let moodTarget = MOODS.night;
  const moodNow = { alarm: 0, ritual: 0 };
  let lastLightingMood = null;
  const fogNow = { ...ZONE_FOG.courtyard };
  let fogZone = 'courtyard';
  const lastCam = v3(1e9, 1e9, 1e9);
  let ring = 0.10;
  let terrain = null;
  const stats = { moonTexture: moonTex.size, terrainTriangles: 0, domeSegments: [96, 48] };
  const _d = new THREE.Vector3(), _h = new THREE.Vector3(), _c = new THREE.Color();

  function blendMood(dt) {
    const k = 1 - Math.exp(-dt / 0.9);
    moodNow.alarm += (moodTarget.alarm - moodNow.alarm) * k;
    moodNow.ritual += (moodTarget.ritual - moodNow.ritual) * k;
  }

  function zoneOf(p) {
    const z = ctx.world && ctx.world.getZone ? ctx.world.getZone(p) : null;
    return ZONE_FOG[z] ? z : 'outside';
  }

  /** Camera-dependent fog state; runs at the start of every world render (camera final). */
  function updateFog(camera) {
    if (!camera) return;
    const p = camera.position;
    const z = zoneOf(p);
    const jump = p.distanceTo(lastCam) > 4;
    lastCam.copy(p);
    fogZone = z;
    const T = ZONE_FOG[z];
    const k = jump ? 1 : 1 - Math.exp(-Math.max(ctx.time.frameDt || 1 / 60, 1e-3) / 0.6);
    for (const key of ['sigma', 'mist', 'indoor']) fogNow[key] += (T[key] - fogNow[key]) * k;
    scene.fog.density = fogNow.sigma;
    SKYU.skyFogA.value.w = fogNow.indoor;
    SKYU.skyFogD.value.x = fogNow.mist;
    U.uFogS.value.x = fogNow.sigma;
    // deep inside the halls nothing outside can be seen: skip the plateau's triangles
    if (terrain) terrain.group.visible = !(fogNow.indoor > 0.97 && T.indoor >= 1);
  }

  function applyMood() {
    const a = moodNow.alarm, r = moodNow.ritual;
    const Z = SKYU.skyZen.value, H = SKYU.skyHor.value, G = SKYU.skyGlow.value;
    Z.set(
      NIGHT.zen[0] + 0.0045 * r + 0.0030 * a,
      NIGHT.zen[1] - 0.0010 * r + 0.0006 * a,
      NIGHT.zen[2] + 0.0090 * r - 0.0060 * a,
    );
    H.set(
      NIGHT.hor[0] * (1 + 0.15 * r) + 0.030 * a,
      NIGHT.hor[1] * (1 - 0.10 * r) - 0.010 * a,
      NIGHT.hor[2] * (1 + 0.25 * r) - 0.030 * a,
    );
    G.set(NIGHT.glow[0] * (1 + 0.15 * r) * (1 - 0.35 * a), NIGHT.glow[1] * (1 - 0.1 * r) * (1 - 0.4 * a), NIGHT.glow[2] * (1 + 0.25 * r) * (1 - 0.45 * a));
    SKYU.skyMood.value.x = a;
    SKYU.skyMood.value.y = r;
    SKYU.skyMood.value.w = 0.022 * a;
    SKYU.skyFogIn.value.set(NIGHT.haze[0] * (1 + 0.6 * a), NIGHT.haze[1] * (1 - 0.1 * a), NIGHT.haze[2] * (1 - 0.3 * a + 0.4 * r));
    U.uCloudL.value.set(NIGHT.cloud[0] * (1 - 0.4 * a), NIGHT.cloud[1] * (1 - 0.45 * a), NIGHT.cloud[2] * (1 - 0.5 * a));
    U.uCloudP.value.w = 1.0 * a;
    U.uSmoke.value.x = a;
    U.uAur.value.x = 0.55 * r;
    U.uStars.value.x = 1.0 * (1 - 0.7 * a);
    U.uStars.value.z = 0.055 * (1 - 0.8 * a);
    U.uMoonA.value.w = ring * (1 - a);
    // nominal fog colour (shaders that mix fogColor themselves, e.g. props fx):
    // the horizon sky averaged over azimuth — the dome/fog chunk use skyBase(dir) exactly
    const fcol = scene.fog.color.setRGB(0, 0, 0);
    for (let i = 0; i < 8; i++) {
      const az = (i / 8) * Math.PI * 2;
      skyColor(_h.set(Math.cos(az), 0, Math.sin(az)), _c);
      fcol.r += _c.r / 8; fcol.g += _c.g / 8; fcol.b += _c.b / 8;
    }
  }

  /** CPU twin of the GLSL skyBase() (linear radiance). */
  function skyColor(dir, target = new THREE.Color()) {
    const d = _d.copy(dir).normalize();
    const y = d.y, yu = Math.max(y, 0);
    const Z = SKYU.skyZen.value, H = SKYU.skyHor.value, G = SKYU.skyGlow.value, P = SKYU.skyGlowP.value, M = SKYU.skyMoonD.value;
    const t = Math.pow(yu, 0.45);
    const band = M.w * Math.exp(-Math.abs(y) * 14);
    const m = d.x * M.x + d.y * M.y + d.z * M.z;
    const g = P.x * Math.exp((m - 1) * P.y) + P.z * Math.exp((m - 1) * P.w);
    const e = SKYU.skyMood.value.w * Math.exp(-yu * 6);
    target.setRGB(
      H.x + (Z.x - H.x) * t + H.x * band + G.x * g + 1.0 * e,
      H.y + (Z.y - H.y) * t + H.y * band + G.y * g + 0.36 * e,
      H.z + (Z.z - H.z) * t + H.z * band + G.z * g + 0.1 * e,
    );
    return target;
  }

  const api = {
    moonDirection,
    moonColor,
    dome: dome.mesh,
    uniforms: SKYU,
    stats,
    get terrain() { return terrain ? terrain.group : null; },
    get mood() { return moodName; },
    get moodState() { return moodNow; },
    get fog() { return { zone: fogZone, ...fogNow }; },

    /** 'night' | 'alarm' | 'ritual' — exponential blend (τ 0.9 s, sim time), like lighting. */
    setMood(name) {
      if (!MOODS[name]) { console.warn(`sky: unknown mood "${name}"`); return; }
      moodName = name; moodTarget = MOODS[name];
    },
    /** Jump to the current mood target (shots/tests). */
    snapMood() { blendMood(1e6); applyMood(); },
    /** 22° ice-halo ring strength (0 = off). */
    setRing(v) { ring = Math.max(0, v); applyMood(); },
    /** Sky radiance (no stars/moon disc/clouds) toward dir — what the fog fades into. */
    skyColor,
    /** Fog state for a camera (runs automatically at the start of every world render). */
    updateFog,
    /** Plateau height (m) at x, z (null before start). */
    heightAt(x, z) { return terrain ? terrain.heightAt(x, z) : null; },

    start() {
      // interior volumes for the fog (haze colour, no ground mist)
      const zones = (ctx.world && ctx.world.zones) || [];
      const byId = Object.fromEntries(zones.map((z) => [z.id, z]));
      const B = SKYU.skyFogBx.value;
      const put = (i, z, weight, soft, pad = 0) => {
        if (!z) return;
        B[i * 2].set(z.min.x - pad, z.min.y - 1, z.min.z - pad, weight);
        B[i * 2 + 1].set(z.max.x + pad, z.max.y + 2, z.max.z + pad, soft);
      };
      put(0, byId.library, 1, 2.0, 1.0);
      put(1, byId.scriptorium, 1, 1.5, 0.5);
      put(2, byId.cloister, 0.65, 1.5, 0);
      put(3, byId.garth, 1, 1.2, 0.2);
      // the plateau
      terrain = buildTerrain(ctx);
      scene.add(terrain.group);
      stats.terrainTriangles = terrain.stats.triangles;
      stats.trees = terrain.stats.trees;
      // camera-final fog state at the start of every world render
      const prev = scene.onBeforeRender;
      scene.onBeforeRender = function (renderer, sc, camera, ...rest) {
        if (prev) prev.call(this, renderer, sc, camera, ...rest);
        if (camera === ctx.render.camera) updateFog(camera);
      };
      ctx.events.on(ctx.EV.MISSION_STAGE, (e) => {
        const map = { infiltrate: 'night', defend: 'ritual', escape: 'alarm' };
        if (e && map[e.id]) api.setMood(map[e.id]);
      });
      applyMood();
      api.preRender(0);
    },

    update(dt) {
      blendMood(dt);
    },

    preRender() {
      const t = ctx.time.t;
      // follow lighting's mood (mission events reach both; shots often only set lighting's)
      const L = ctx.lighting;
      if (L && L.mood && L.mood !== lastLightingMood) {
        if (lastLightingMood !== null && MOODS[L.mood]) api.setMood(L.mood);
        lastLightingMood = L.mood;
      }
      // lighting snapped its blend (shots): snap ours too
      if (L && L.moodState && L.mood === moodName) {
        const ls = L.moodState;
        if (Math.abs(ls.alarm - moodTarget.alarm) < 0.01 && Math.abs(ls.ritual - moodTarget.ritual) < 0.01) {
          moodNow.alarm = ls.alarm; moodNow.ritual = ls.ritual;
        }
      }
      applyMood();
      SKYU.skyMood.value.z = t;
      U.uCloudW.value.set(0.017 * t + 3.2, 0.006 * t - 1.4, 0.009 * t + 0.5, -0.004 * t + 2.0);
      U.uAur.value.y = t;
      U.uSmoke.value.y = t;
      U.uSmoke.value.z = Math.sin(t * 2.7) * 0.5 + Math.sin(t * 6.1 + 1.3) * 0.3 + Math.sin(t * 13.7) * 0.2;
    },
  };
  return api;
}
