// OWNER: duel/arena. Picture quality of a duel (duel.arena.quality, used by the settings menu).
//
//   tiers      ['auto', 'high', 'medium', 'low']     labels[tier]  Korean names
//   setting    what the player chose                  set(name)     change it (safe any time; no compile)
//   tier       the tier in force ('high' ...)         scale         share of the canvas resolution, 0.55-1
//   stats      { fps, ms, gpuMs, scale, tier, auto }  onChange(fn)  fn(stats), returns its remover
//
// 'auto' picks the tier from the graphics card, then holds 60 frames per second with the resolution
// (scaler.js); if the smallest step is still too slow it goes one tier down, never up again by itself.
// Everything is a uniform, a render target size or a sampler parameter: nothing compiles.
// Deterministic modes stay at 'high', scale 1 (URL: quality=medium for pictures of a tier).
import { Scaler } from './scaler.js';

const TIERS = {
  high: { samples: 4, fxaa: 0, maxPixels: 4.6e6, aniso: 8, shadow: 1, parallax: true, ao: true, sharpen: 1 },
  medium: { samples: 2, fxaa: 0, maxPixels: 2.4e6, aniso: 4, shadow: 0.5, parallax: true, ao: true, sharpen: 1 },
  low: { samples: 0, fxaa: 1, maxPixels: 1.5e6, aniso: 2, shadow: 0.25, parallax: false, ao: false, sharpen: 0.6 },
};
const ORDER = ['high', 'medium', 'low'];
const KEY = 'wandfps.duel.quality';

export function createQuality(ctx, optimizer) {
  const R = ctx.render, renderer = R.renderer, gl = renderer.getContext();
  const live = ctx.mode === 'play';
  const listeners = new Set();
  const base = { sharpen: R.settings.sharpen, moon: null, spots: [] };
  let setting = live ? 'auto' : 'high', tier = 'high', scaler = null, timer = null, ready = false, pending = null;
  const stats = { fps: 0, ms: 0, gpuMs: null, scale: 1, tier, auto: live };

  // ------------------------------------------------------------ memory between visits
  function load() {
    if (!live) return null;
    try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
  }
  function save() {
    if (!live) return;
    try { localStorage.setItem(KEY, JSON.stringify({ setting, tier, scale: R.renderScale })); } catch { /* private window */ }
  }

  /** First guess from the name of the graphics card; the scaler corrects it within seconds. */
  function guess() {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (/swiftshader|llvmpipe|basic render|software/i.test(name)) return 'low';
    if (/intel/i.test(name) && !/arc/i.test(name)) return 'medium';
    if (/mali|adreno|powervr|videocore/i.test(name)) return 'medium';
    return 'high';
  }

  // ------------------------------------------------------------ applying a tier
  let textures = null;
  function collectTextures() {
    textures = new Map();
    const take = (t) => { if (t && t.isTexture && t.anisotropy > 1 && !textures.has(t)) textures.set(t, t.anisotropy); };
    for (const sc of [R.scene, R.viewmodel.scene]) sc.traverse((o) => {
      for (const m of [].concat(o.material || [])) {
        for (const k in m) if (m[k] && m[k].isTexture) take(m[k]);
        const u = ctx.materials.params && ctx.materials.names.includes(m.name) ? ctx.materials.params(m.name) : null;
        for (const k in u) take(u[k].value);
      }
    });
  }
  function anisotropy(limit) {
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (!ext || !textures) return;
    const st = renderer.state;
    for (const [t, full] of textures) {
      const n = Math.min(full, limit >= 8 ? full : limit);
      if (t.anisotropy === n) continue;
      t.anisotropy = n;                      // (picked up by a texture that is not uploaded yet)
      const p = renderer.properties.get(t);
      if (!p.__webglTexture) continue;       // the pixels are gone from memory: set the sampler, never upload again
      st.activeTexture(gl.TEXTURE0);
      st.bindTexture(gl.TEXTURE_2D, p.__webglTexture);
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, n);
    }
  }
  function shadows(k) {
    const { moon, spots } = optimizer.lights;
    if (!base.moon && moon) { base.moon = moon.shadow.mapSize.clone(); base.spots = spots.map((l) => l.shadow.mapSize.clone()); }
    let changed = false;
    const put = (light, full, f) => {
      const x = Math.max(256, Math.round(full.x * f)), y = Math.max(256, Math.round(full.y * f));
      if (light.shadow.mapSize.x !== x || light.shadow.mapSize.y !== y) { light.shadow.mapSize.set(x, y); changed = true; }
    };
    if (moon) put(moon, base.moon, k);
    spots.forEach((l, i) => put(l, base.spots[i], k >= 0.5 ? 1 : 0.5));
    if (changed) optimizer.invalidate();
  }
  const relief = [];                         // materials with parallax: { u, depth, metal }
  function parallax(v) {
    if (!relief.length) for (const n of ctx.materials.names) {
      const u = ctx.materials.params(n);
      if (u && u.tpPOM.value.x > 0) relief.push({ u, depth: u.tpPOM.value.x, metal: u.tpPBR.value.z });
    }
    // (with parallax the metalness channel holds the height: without it, metalness has to stay out)
    for (const r of relief) { r.u.tpPOM.value.x = v ? r.depth : 0; r.u.tpPBR.value.z = v ? r.metal : 0; }
  }

  function apply(name, scale) {
    const T = TIERS[name];
    tier = name;
    R.setQuality({ samples: T.samples, fxaa: T.fxaa, maxPixels: live ? T.maxPixels : Infinity, scale });
    R.enabled.ao = T.ao;
    R.settings.sharpen = base.sharpen * T.sharpen;
    anisotropy(T.aniso);
    shadows(T.shadow);
    parallax(T.parallax);
    report();
  }
  function report() {
    stats.tier = tier; stats.scale = R.renderScale; stats.auto = setting === 'auto';
    for (const fn of listeners) fn(stats);
  }

  // ------------------------------------------------------------ measuring (live only)
  function gpuTimer() {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return null;
    const free = [], busy = [];
    let open = null, last = null;
    return {
      begin() { if (open || busy.length > 4) return; open = free.pop() || gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, open); },
      end() { if (!open) return; gl.endQuery(ext.TIME_ELAPSED_EXT); busy.push(open); open = null; },
      read() {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) { free.push(...busy.splice(0)); last = null; }
        while (busy.length && gl.getQueryParameter(busy[0], gl.QUERY_RESULT_AVAILABLE)) {
          const q = busy.shift(), ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
          free.push(q); last = ns > 0 ? ns / 1e6 : null;
        }
        return last;
      },
    };
  }

  const api = {
    tiers: ['auto', ...ORDER],
    labels: { auto: '자동', high: '높음', medium: '보통', low: '낮음' },
    get setting() { return setting; },
    get tier() { return tier; },
    get scale() { return R.renderScale; },
    get scaler() { return scaler; },
    stats,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    set(name) {
      if (name !== 'auto' && !TIERS[name]) return false;
      if (name === setting && ready) return true;
      setting = name;
      if (!ready) return true;
      const auto = name === 'auto';
      const t = auto ? (live ? guess() : 'high') : name;
      scaler = auto && live ? new Scaler({ start: 1 }) : null;
      pending = null;
      apply(t, 1);
      save();
      return true;
    },
    /** Before the boot prewarm: the first tier, so that the first frame already has it. */
    start() {
      collectTextures();
      const url = ctx.params.get('quality'), old = load();
      if (url && (url === 'auto' || TIERS[url])) setting = url;
      else if (old && (old.setting === 'auto' || TIERS[old.setting])) setting = old.setting;
      let t = setting, s = 1;
      if (setting === 'auto') {
        t = live ? guess() : 'high';
        // what held last time on this machine is the better guess
        if (live && old && old.setting === 'auto' && TIERS[old.tier]) { t = old.tier; s = Math.min(1, Math.max(0.55, +old.scale || 1)); }
        if (live && !ctx.params.has('scale')) scaler = new Scaler({ start: s });
      }
      ready = true;
      if (live && !ctx.params.has('scale')) apply(t, scaler ? scaler.scale : 1);
      else if (t !== 'high') apply(t, R.renderScale);
      if (live) timer = gpuTimer();
      report();
    },
    beginFrame() {
      if (pending) { const f = pending; pending = null; f(); }
      if (timer) timer.begin();
    },
    endFrame() {
      if (!live) return;
      if (timer) timer.end();
      const ms = ctx.time.frameDt * 1000, gpu = timer ? timer.read() : null;
      if (ms > 0) { stats.ms += (ms - stats.ms) * (stats.ms ? 0.06 : 1); stats.fps = 1000 / stats.ms; }
      stats.gpuMs = gpu === null ? stats.gpuMs : stats.gpuMs === null ? gpu : stats.gpuMs + (gpu - stats.gpuMs) * 0.06;
      if (!scaler || document.hidden) return;
      const d = scaler.push(ms, gpu);
      if (!d) return;
      if (d.starved) {
        const next = ORDER[ORDER.indexOf(tier) + 1];
        if (!next) return;
        scaler = new Scaler({ start: 0.72 });
        pending = () => { apply(next, scaler ? scaler.scale : 1); save(); };
      } else pending = () => { R.setQuality({ scale: d.scale }); report(); save(); };      // before the next picture, not after this one
    },
  };
  return api;
}
