// Headless Chromium with SwiftShader WebGL2. One fresh context per shot.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export const VIEWPORT = { width: 1280, height: 720 };

export async function launch() {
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
