// Boot-time texture generation: a small pool of module workers runs the pure
// generators in gen/, results come back as transferred typed arrays and are
// wrapped in DataTextures (mipmapped, anisotropic, repeat-wrapped).
// Falls back to the main thread when workers are unavailable.
import * as THREE from 'three';
import { GENERATORS } from './gen/index.js';

export const DETAIL_KINDS = ['stone', 'wood', 'metal', 'organic'];

// Measured single-thread cost at q = 1 (ms, node 22) — only used to schedule
// the most expensive jobs first so the pool finishes evenly.
const COST = {
  glass_stained: 2400, fabric_rug: 2200, stone_marble_checker: 1250, stone_cobble: 750, plaster_wall: 740, stone_ashlar: 700, stone_ashlar_dark: 620,
  foliage_ivy: 650, grass: 600, stone_roof_slate: 400, stone_trim: 390, wood_oak_carved: 390,
  stone_column: 300, stone_floor_flag: 450, fabric_banner_lantern: 280, wood_floor_plank: 240,
  wood_dark: 230, wood_door: 230, metal_brass: 220, fabric_banner_deep: 200, metal_gold_leaf: 200, moss: 190,
  fabric_banner_thorn: 190, dirt: 180, metal_iron: 180, leather_book: 160, stone_statue: 120, paper_parchment: 80,
  glass_clear: 80, fabric_velvet: 60, water: 50,
};

/** Texture quality: 1 = full (play/capture), 1/8 in headless playtests; ?texq= overrides. */
export function pickQuality(ctx) {
  const p = ctx.params && ctx.params.get('texq');
  if (p != null && p !== '' && Number.isFinite(+p) && +p > 0) return Math.min(1, +p);
  return ctx.mode === 'playtest' ? 0.125 : 1;
}

function makeJobs(setNames, q, qOf) {
  const jobs = [{ kind: 'macro', name: 'macro', q, cost: q < 0.5 ? 10 : 140 }];
  for (const k of DETAIL_KINDS) jobs.push({ kind: 'detail', name: k, q, cost: 25 });
  for (const n of setNames) {
    const k = Math.min(1, Math.max(qOf(n), 0.125 / q));      // (1/8 is the smallest size the generators are made for)
    jobs.push({ kind: 'set', name: n, q: q * k, cost: (COST[n] ?? 100) * k * k });
  }
  jobs.sort((a, b) => b.cost - a.cost || (a.kind + a.name < b.kind + b.name ? -1 : 1));
  jobs.forEach((j, i) => { j.id = i; });
  return jobs;
}

async function runOnMainThread(jobs, out) {
  const { runJob } = await import('./gen/worker.js');
  for (const j of jobs) out[j.id] = runJob(j).r;
}

function runPool(jobs, nWorkers, onProgress) {
  const out = new Array(jobs.length);
  return new Promise((resolve, reject) => {
    let next = 0, done = 0, failed = false;
    const workers = [];
    const finish = () => { for (const w of workers) w.terminate(); };
    const feed = (w) => {
      if (next < jobs.length) {
        const j = jobs[next++];
        w.postMessage({ id: j.id, kind: j.kind, name: j.name, q: j.q });
      }
    };
    for (let i = 0; i < nWorkers; i++) {
      const w = new Worker(new URL('./gen/worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        if (failed) return;
        const m = e.data;
        if (!m.ok) { failed = true; finish(); reject(new Error(`materials: texture job ${jobs[m.id].name} failed\n${m.error}`)); return; }
        out[m.id] = m.r; done++;
        if (onProgress) onProgress(done, jobs.length);
        if (done === jobs.length) { finish(); resolve(out); } else feed(w);
      };
      w.onerror = (e) => {
        if (failed) return;
        failed = true; finish();
        if (e && e.preventDefault) e.preventDefault();
        reject(Object.assign(new Error('materials: worker error ' + ((e && e.message) || '')), { workerBoot: done === 0 }));
      };
      workers.push(w);
    }
    for (const w of workers) feed(w);
  });
}

function finishTex(t, aniso) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.flipY = false;
  t.unpackAlignment = 4;
  t.needsUpdate = true;
  // the CPU copy is dead weight once uploaded (~4 MB per 1024² layer)
  t.onUpdate = () => { t.image.data = null; for (const m of t.mipmaps || []) m.data = null; t.onUpdate = null; };
  return t;
}

function tex2D(data, w, h, srgb, aniso, name, mips = null) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.name = name;
  finishTex(t, aniso);
  if (mips && mips.length) {
    // authored mip chain (level 0 = base): prefiltered to stop distant shimmer
    t.mipmaps = [{ data, width: w, height: h }, ...mips.map((m) => ({ data: m.data, width: m.w, height: m.h }))];
    t.generateMipmaps = false;
  }
  return t;
}

/**
 * Generate every texture set + shared detail/macro textures.
 * qualityOf(name): extra factor on one set's size (duel boots shrink the sets nothing shows).
 * @returns {Promise<{sets: Map<string,{t0,t1,w,h}>, detail: Object<string,THREE.Texture>, macro: THREE.Data3DTexture, q:number, workers:number}>}
 */
export async function buildTextures(ctx, setNames, { aniso = 8, anisoMax = aniso, qualityOf = () => 1, onProgress = null } = {}) {
  const q = pickQuality(ctx);
  const names = setNames.filter((n) => GENERATORS[n]);
  const jobs = makeJobs(names, q, qualityOf);
  const hw = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2;
  const forced = parseInt(ctx.params?.get('texworkers') ?? '', 10);
  const nWorkers = Number.isFinite(forced) && forced > 0 ? Math.min(forced, jobs.length) : Math.max(1, Math.min(4, hw, jobs.length));
  let out, usedWorkers = nWorkers;
  if (typeof Worker === 'undefined' || ctx.params?.get('texworkers') === '0') {
    out = new Array(jobs.length); usedWorkers = 0;
    await runOnMainThread(jobs, out);
  } else {
    try {
      out = await runPool(jobs, nWorkers, onProgress);
    } catch (err) {
      if (!err.workerBoot) throw err;
      // workers could not start (e.g. blocked): do the same work inline
      out = new Array(jobs.length); usedWorkers = 0;
      await runOnMainThread(jobs, out);
    }
  }
  const sets = new Map();
  const detail = {};
  let macro = null;
  for (const j of jobs) {
    const r = out[j.id];
    if (j.kind === 'set') {
      const an = r.mips ? anisoMax : aniso;
      sets.set(j.name, {
        w: r.w, h: r.h,
        t0: tex2D(r.alb, r.w, r.h, true, an, j.name + ':t0', r.mips && r.mips.map((m) => ({ data: m.alb, w: m.w, h: m.h }))),
        t1: tex2D(r.nrm, r.w, r.h, false, an, j.name + ':t1', r.mips && r.mips.map((m) => ({ data: m.nrm, w: m.w, h: m.h }))),
      });
    } else if (j.kind === 'detail') {
      detail[j.name] = tex2D(r.nrm, r.w, r.h, false, aniso, 'detail:' + j.name);
    } else {
      const t = new THREE.Data3DTexture(r.data, r.size, r.size, r.size);
      t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
      t.wrapR = THREE.RepeatWrapping;
      t.name = 'macro3d';
      finishTex(t, 1);
      macro = t;
    }
  }
  return { sets, detail, macro, q, workers: usedWorkers };
}
