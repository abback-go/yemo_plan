// Node side of the clip runner (src/debug/clips.js): shared by strip.mjs and record.mjs.
import { openPage, waitStatus } from './browser.mjs';

const TPF = 2, MS_PER_TICK = 1000 / 120;

/** Clip descriptions from a page that never boots the game (`?mode=list`, ~0.3 s). */
export async function fetchClips(browser, url) {
  const p = await openPage(browser, `${url}?mode=list`);
  const st = await waitStatus(p.page, ['done'], 60000);
  if (st.status !== 'done') throw new Error(st.error || st.status);
  const r = await p.page.evaluate(() => {
    const W = window.__wand;
    return { clips: W.listClips(), shots: W.listShots().map((s) => ({ name: 'shot:' + s.name, owner: s.owner, desc: s.desc, duel: /^duel_/.test(s.name), pressTick: 1, pre: 0, ms: (s.frames * 2 - 1) * 1000 / 120, shot: true })) };
  });
  await p.close();
  return r;
}

/** Names, `*` wildcards, `shot:<name>` and `all`, in the order given. */
export function selectClips({ clips, shots }, patterns, owners = null) {
  const pool = [...clips, ...shots], out = [], seen = new Set();
  const add = (c) => { if (!seen.has(c.name)) { seen.add(c.name); out.push(c); } };
  if (!patterns) { if (!owners) throw new Error('give --clips a,b,c (wildcards allowed) or --owner <module>; --list shows them'); patterns = ['all']; }
  for (const p of patterns) {
    const re = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    const hit = p === 'all' ? clips.filter((c) => c.owner !== 'harness') : pool.filter((c) => re.test(c.name));
    const sel = hit.filter((c) => !owners || owners.includes(c.owner));
    if (!sel.length && p !== 'all') throw new Error(`no clip matches "${p}"; have: ${clips.map((c) => c.name).join(', ') || '(none)'} — any capture shot works as shot:<name>`);
    sel.forEach(add);
  }
  if (!out.length) throw new Error('no clips selected');
  return out;
}

/** Frame k (0-based) ends at local tick 2(k+1). */
export const frameMs = (clip, k) => (TPF * (k + 1) - clip.pressTick) * MS_PER_TICK;
/** First frame that contains the press: its index is f+00. */
export const pressFrame = (clip) => Math.ceil(clip.pressTick / TPF) - 1;
export const frameAtOrAfter = (clip, ms) => Math.max(0, Math.ceil((ms / MS_PER_TICK + clip.pressTick) / TPF - 1 - 1e-6));
export const frameAtOrBefore = (clip, ms) => Math.max(0, Math.floor((ms / MS_PER_TICK + clip.pressTick) / TPF - 1 + 1e-6));

/** One booted page on which clips are opened, stepped and photographed. */
export class ClipPage {
  static async open(browser, url, { duel = true, fast = false, viewport = null, texq = null, seed = 1, timeout = 600000, params = '' } = {}) {
    const t0 = Date.now();
    const q = `?mode=capture&clips=1&seed=${seed}${duel ? '&duel=1' : ''}${texq ? `&texq=${texq}` : ''}${params}`;
    const p = await openPage(browser, url + q, { fast, viewport });
    const st = await waitStatus(p.page, ['clips'], timeout);
    if (st.status !== 'clips') { const log = p.log.errors.slice(0, 3).join(' | '); await p.close(); throw new Error(`boot: ${st.error || st.status} ${log}`); }
    const cp = new ClipPage();
    cp.p = p; cp.page = p.page; cp.log = p.log; cp.duel = duel; cp.bootMs = Date.now() - t0; cp.used = 0;
    cp.cdp = await p.context.newCDPSession(p.page);
    cp.reusable = await p.page.evaluate(() => document.fonts.ready.then(() => window.__wand.clips.reusable));
    return cp;
  }

  /** True when this page can take that clip next. */
  accepts(clip) { return this.duel === clip.duel && (!this.used || this.reusable); }

  async start(name, opts) {
    this.used++;
    this._check();
    this.info = await this.page.evaluate(([n, o]) => window.__wand.clips.open(n, o), [name, opts]);
    this.k = 0; this.ended = false;
    return this.info;
  }

  /** Advance n frames; the last is drawn when `draw`. Long runs are split so the page stays responsive. */
  async step(n, draw) {
    const out = [];
    while (n > 0 && !this.ended) {
      const c = Math.min(n, 300);
      const r = await this.page.evaluate(([a, d]) => window.__wand.clips.step(a, d), [c, draw && c === n]);
      out.push(...r); n -= c; this.k += r.length;
      if (r.length && r[r.length - 1].ended) this.ended = true;
      this._check();
    }
    return out;
  }

  /** Canvas + HUD as the player sees it. Buffer of PNG (fast, large) or JPEG. */
  async photo({ jpeg = 0 } = {}) {
    const o = jpeg ? { format: 'jpeg', quality: jpeg } : { format: 'png' };
    const r = await this.cdp.send('Page.captureScreenshot', { ...o, optimizeForSpeed: true });
    return Buffer.from(r.data, 'base64');
  }

  timeline() { return this.page.evaluate(() => window.__wand.clips.events()); }
  _check() { if (this.log.errors.length) throw new Error('console errors: ' + this.log.errors.slice(0, 3).join(' | ')); }
  close() { return this.p.close(); }
}

/** Short ASCII label of a timeline entry. */
export function eventLabel(e) {
  const d = e.d || {}, n = e.type.replace(/^duel:/, '');
  const num = (x) => (Number.isInteger(x) ? x : +x.toFixed(2));
  switch (e.type) {
    case 'act': return `${d.id}/${d.phase}`;
    case 'duel:action': return `${d.id}!`;
    case 'duel:release': return `release:${d.id}${d.ranged ? ' ranged' : ''}${d.charge ? ' c' + num(d.charge) : ''}`;
    case 'duel:hit': return `HIT:${d.part || ''} ${d.amount != null ? num(d.amount) : ''}${d.weak ? ' weak' : ''}${d.killed ? ' KILL' : ''}${d.ranged ? ' ranged' : ''}`;
    case 'duel:parry': return `PARRY:${d.perfect ? 'perfect' : 'ok'} ${d.source || ''}`;
    case 'duel:slow': return d.on ? `slow x${num(d.k ?? 0)}${d.reason ? ' ' + d.reason : ''}` : 'slow off';
    case 'duel:foe': return `foe:${d.phase}${d.attack ? ' ' + d.attack : ''}`;
    case 'duel:player_hit': return `HURT ${d.amount != null ? num(d.amount) : ''} ${d.attack || ''}`;
    default: return `${n}${[d.phase, d.name, d.id, d.state].filter((x) => typeof x === 'string')[0] ? ':' + [d.phase, d.name, d.id, d.state].filter((x) => typeof x === 'string')[0] : ''}`;
  }
}
