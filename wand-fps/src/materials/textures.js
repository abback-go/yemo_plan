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

/**
 * ahead(): called when every worker runs. All jobs are then in their queues (balanced by cost), so
 * they go on while the page is busy; a worker that has not started yet would wait for the page.
 */
function runPool(jobs, nWorkers, onProgress, ahead = null) {
  const out = new Array(jobs.length);
  return new Promise((resolve, reject) => {
    let next = 0, done = 0, up = 0, failed = false;
    const workers = [];
    const finish = () => { for (const w of workers) w.terminate(); };
    const post = (w, j) => w.postMessage({ id: j.id, kind: j.kind, name: j.name, q: j.q });
    const feed = (w) => { if (next < jobs.length) post(w, jobs[next++]); };
    for (let i = 0; i < nWorkers; i++) {
      const w = new Worker(new URL('./gen/worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        if (failed) return;
        const m = e.data;
        if (m.id < 0) { if (++up === nWorkers) ahead(); return; }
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
    if (ahead) {
      const load = workers.map(() => 0);
      for (const w of workers) post(w, { id: -1, kind: 'ping' });
      for (; next < jobs.length; next++) {               // (most expensive first)
        const k = load.indexOf(Math.min(...load));
        load[k] += jobs[next].cost; post(workers[k], jobs[next]);
      }
    } else for (const w of workers) feed(w);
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

function tex2D(data, w, h, srgb, aniso, name, mips = null, into = null) {
  const t = into || new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  if (into) t.image = { data, width: w, height: h };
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
 * deferred: return at once with empty textures; `ready` resolves when the workers have filled them.
 * @returns {Promise<{sets: Map<string,{t0,t1,w,h}>, detail: Object<string,THREE.Texture>, macro: THREE.Data3DTexture, q:number, workers:number, ready: Promise|null}>}
 */
export async function buildTextures(ctx, setNames, { aniso = 8, anisoMax = aniso, qualityOf = () => 1, onProgress = null, deferred = false } = {}) {
  const q = pickQuality(ctx);
  const names = setNames.filter((n) => GENERATORS[n]);
  const jobs = makeJobs(names, q, qualityOf);
  const hw = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2;
  const forced = parseInt(ctx.params?.get('texworkers') ?? '', 10);
  const nWorkers = Number.isFinite(forced) && forced > 0 ? Math.min(forced, jobs.length) : Math.max(1, Math.min(4, deferred ? hw - 1 : hw, jobs.length));
  const res = { sets: new Map(), detail: {}, macro: null, q, workers: nWorkers, ready: null, started: null };
  if (!deferred) { await generate(ctx, jobs, nWorkers, res, onProgress, aniso, anisoMax); return res; }
  for (const j of jobs) place(res, j, j.kind === 'macro' ? { data: null, size: 1 } : { alb: null, nrm: null, w: 1, h: 1 }, aniso, anisoMax);
  await new Promise((go) => {
    res.started = go;
    res.ready = generate(ctx, jobs, nWorkers, res, onProgress, aniso, anisoMax);
    res.ready.then(go, go);                  // (whoever waits for `ready` gets the error)
  });
  return res;
}

async function generate(ctx, jobs, nWorkers, res, onProgress, aniso, anisoMax) {
  let out;
  if (typeof Worker === 'undefined' || ctx.params?.get('texworkers') === '0') {
    out = new Array(jobs.length); res.workers = 0;
    await runOnMainThread(jobs, out);
  } else {
    try {
      out = await runPool(jobs, nWorkers, onProgress, res.started);
    } catch (err) {
      if (!err.workerBoot) throw err;
      // workers could not start (e.g. blocked): do the same work inline
      out = new Array(jobs.length); res.workers = 0;
      await runOnMainThread(jobs, out);
    }
  }
  for (const j of jobs) place(res, j, out[j.id], aniso, anisoMax);
}

/** Job result -> texture(s) of `res`; textures that are already there are filled in place. */
function place(res, j, r, aniso, anisoMax) {
  if (j.kind === 'set') {
    const an = r.mips ? anisoMax : aniso, old = res.sets.get(j.name) || {};
    res.sets.set(j.name, Object.assign(old, {
      w: r.w, h: r.h,
      t0: tex2D(r.alb, r.w, r.h, true, an, j.name + ':t0', r.mips && r.mips.map((m) => ({ data: m.alb, w: m.w, h: m.h })), old.t0),
      t1: tex2D(r.nrm, r.w, r.h, false, an, j.name + ':t1', r.mips && r.mips.map((m) => ({ data: m.nrm, w: m.w, h: m.h })), old.t1),
    }));
  } else if (j.kind === 'detail') {
    res.detail[j.name] = tex2D(r.nrm, r.w, r.h, false, aniso, 'detail:' + j.name, null, res.detail[j.name]);
  } else {
    const t = res.macro || new THREE.Data3DTexture(r.data, r.size, r.size, r.size);
    if (res.macro) t.image = { data: r.data, width: r.size, height: r.size, depth: r.size };
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapR = THREE.RepeatWrapping;
    t.name = 'macro3d';
    finishTex(t, 1);
    res.macro = t;
  }
}
