// Headless Chromium with SwiftShader WebGL2. One fresh context per shot.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export const VIEWPORT = { width: 1280, height: 720 };

// Machine-wide browser slots: several agents capture at the same time on a small
// machine, so at most SLOTS browsers run at once. A slot file holds its owner pid.
const SLOTS = +(process.env.WAND_BROWSERS || 6);
const SLOT_DIR = process.env.WAND_SLOT_DIR || '/tmp/wand-browser-slots';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function takeSlot(spare) {
  fs.mkdirSync(SLOT_DIR, { recursive: true });
  const free = [];
  for (let i = 0; i < SLOTS; i++) {
    const f = path.join(SLOT_DIR, String(i));
    let pid = null;
    try { pid = +fs.readFileSync(f, 'utf8'); } catch { free.push(f); continue; }
    if (pid && !alive(pid)) { fs.rmSync(f, { force: true }); free.push(f); }
  }
  if (free.length <= spare) return null;
  for (const f of free) { try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); return f; } catch { /* taken meanwhile */ } }
  return null;
}

/**
 * Launch one browser once a slot is free. `extra` marks an additional worker of a
 * run that already has a browser: it leaves one slot for other runs and gives up
 * (returns null) when `extra()` says there is no work left.
 */
export async function launch({ extra = null } = {}) {
  let slot;
  while (!(slot = takeSlot(extra ? 1 : 0))) {
    if (extra && !extra()) return null;
    await new Promise((r) => setTimeout(r, 400 + (process.pid % 7) * 50));
  }
  const release = () => fs.rmSync(slot, { force: true });
  let browser;
  try { browser = await launchChromium(); } catch (e) { release(); throw e; }
  browser.on('disconnected', release);
  return browser;
}

function launchChromium() {
  return chromium.launch({
    args: [
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
      '--disable-gpu-vsync', '--disable-frame-rate-limit', '--font-render-hinting=none',
      '--disable-lcd-text', '--force-color-profile=srgb', '--hide-scrollbars', '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
}

/** Open a fresh page; collects console errors/warnings and page errors. */
export async function openPage(browser, url, { viewport = VIEWPORT } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const log = { errors: [], warnings: [] };
  page.on('console', (m) => {
    const t = m.type();
    if (t === 'error') log.errors.push(m.text());
    else if (t === 'warning') log.warnings.push(m.text());
  });
  page.on('pageerror', (e) => log.errors.push(String(e && e.stack || e)));
  await page.goto(url, { waitUntil: 'load' });
  return { context, page, log, close: () => context.close() };
}

/** Poll window.__wand.status until it is one of `states` or timeout. */
export async function waitStatus(page, states, timeoutMs) {
  const t0 = Date.now();
  for (;;) {
    const st = await page.evaluate(() => window.__wand ? { status: window.__wand.status, error: window.__wand.error, frame: window.__wand.pendingFrame } : { status: 'loading' });
    if (states.includes(st.status)) return st;
    if (st.status === 'error') return st;
    if (Date.now() - t0 > timeoutMs) return { status: 'timeout', error: `timeout after ${timeoutMs} ms (last status ${st.status})` };
    await new Promise((r) => setTimeout(r, 100));
  }
}
