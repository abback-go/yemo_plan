#!/usr/bin/env node
// One self-contained, playable HTML file (double click in Chrome / Edge, no server).
//   node tools/single.mjs [--name duel] [--no-duel] [--out DIR] [--no-check] [--screenshot]
//
// Same sources as the normal build, two differences made here and nowhere in src/:
//  - workers are inlined (a file:// page may not load a worker or a module from disk)
//  - the bundle sits in the page itself, with a small Korean loading / error notice
// VITE_DUEL=1 makes the page boot straight into the duel; --no-duel builds the campaign.
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { build as viteBuild } from 'vite';
import { launch, openPage, waitStatus } from './lib/browser.mjs';
import { parseArgs, mkdirp, PROJECT_DIR } from './lib/env.mjs';

const WORKER = /new Worker\(\s*new URL\(\s*(['"])([^'"]+)\1\s*,\s*import\.meta\.url\s*\)\s*(?:,\s*\{[^}]*\}\s*)?\)/g;

/** `new Worker(new URL('x.js', import.meta.url))` → worker bundled into the page (Blob URL). */
function inlineWorkers(found) {
  return {
    name: 'wand:inline-workers', enforce: 'pre',
    transform(code, id) {
      if (!id.startsWith(path.join(PROJECT_DIR, 'src')) || !/\.js$/.test(id) || !code.includes('new Worker(')) return null;
      const imports = [];
      const out = code.replace(WORKER, (_, _q, spec) => {
        const n = `__inlineWorker${imports.length}`;
        imports.push(`import ${n} from ${JSON.stringify(spec + '?worker&inline')};`);
        return `new ${n}()`;
      });
      if (!imports.length || out.includes('new Worker(')) throw new Error(`single.mjs: unknown worker construction in ${path.relative(PROJECT_DIR, id)}; it would not start from file://`);
      found.push(path.relative(PROJECT_DIR, id));
      return { code: imports.join('\n') + '\n' + out, map: null };
    },
  };
}

// Shown while the page boots (some seconds of procedural texture generation), and when it cannot run at all.
const NOTICE = `
<div id="boot" style="position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#07080b;color:#d9d2c0;font-size:15px;letter-spacing:.08em;z-index:50;text-align:center;line-height:1.9">
<div id="boot-m">불러오는 중</div><div id="boot-s" style="font-size:13px;letter-spacing:.02em;color:#8d8878;max-width:560px"></div></div>
<script>
(function () {
  var box = document.getElementById('boot'), msg = document.getElementById('boot-m'), sub = document.getElementById('boot-s');
  function show(m, s) { msg.textContent = m; sub.textContent = s; box.style.display = 'flex'; }
  sub.textContent = '돌과 책, 빛을 이 컴퓨터에서 직접 만들고 있습니다. 처음 몇 초가 걸립니다.';
  var gl = document.createElement('canvas').getContext('webgl2'), ok = !!gl;
  if (gl) {
    var i = gl.getExtension('WEBGL_debug_renderer_info'), r = i ? String(gl.getParameter(i.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|basic render/i.test(r)) sub.textContent = '그래픽 가속이 꺼져 있어 매우 느립니다. 브라우저 설정의 시스템 항목에서 "가능한 경우 그래픽 가속 사용"을 켠 뒤 다시 열어 주세요.';
    var l = gl.getExtension('WEBGL_lose_context'); if (l) l.loseContext();
  }
  if (!ok) { show('이 브라우저에서는 실행할 수 없습니다', 'WebGL2가 필요합니다. 최신 Chrome이나 Edge로 열고, 브라우저 설정의 시스템 항목에서 그래픽 가속을 켜 주세요.'); return; }
  var id = setInterval(function () {
    var w = window.__wand;
    if (w && w.status === 'running') { clearInterval(id); box.remove(); }
    else if (w && w.status === 'error') { clearInterval(id); show('시작하지 못했습니다', '페이지를 새로 고쳐 주세요. 같은 화면이 다시 나오면 다음 내용을 알려 주세요: ' + String(w.error).split('\\n')[0]); }
  }, 60);
})();
</script>`;

export async function buildSingle({ name = null, duel = true, out = path.join(PROJECT_DIR, 'dist-single') } = {}) {
  process.env.VITE_DUEL = duel ? '1' : '0';
  const workers = [];
  const res = await viteBuild({
    root: PROJECT_DIR, logLevel: 'error', plugins: [inlineWorkers(workers)],
    build: { write: false, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, rolldownOptions: { output: { codeSplitting: false } } },
  });
  const files = (Array.isArray(res) ? res : [res]).flatMap((r) => r.output);
  const html = files.find((f) => f.fileName.endsWith('.html')), js = files.filter((f) => f.type === 'chunk'), rest = files.filter((f) => f !== html && f.type !== 'chunk' && !f.fileName.endsWith('.map'));
  if (!html || js.length !== 1) throw new Error(`expected one html and one script, got ${files.map((f) => f.fileName).join(', ')}`);
  const css = rest.filter((f) => f.fileName.endsWith('.css')), other = rest.filter((f) => !css.includes(f));
  if (other.length) throw new Error(`files that would be missing next to the html: ${other.map((f) => f.fileName).join(', ')}`);
  if (!workers.length) throw new Error('no worker was inlined: did src/materials/textures.js change how it starts its workers?');
  // function replacers: the bundle may contain $& and friends
  const code = js[0].code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  let page = String(html.source);
  const tag = /<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>\s*/g;
  if ((page.match(tag) || []).length !== 1) throw new Error('expected exactly one script tag in the built html');
  page = page.replace(tag, () => '').replace(/<link\b[^>]*rel="(?:stylesheet|modulepreload)"[^>]*>\s*/g, () => '');
  if (css.length) page = page.replace('</head>', () => `<style>${css.map((f) => f.source).join('\n')}</style>\n</head>`);
  page = page.replace('</body>', () => `${NOTICE}\n<script type="module">\n${code}\n</script>\n</body>`);
  const markup = page.slice(0, page.indexOf('<script type="module">'));
  if (/\bsrc=|\bhref=/.test(markup)) throw new Error('the page still points at another file');
  if (/\bimport\s*\(\s*["'`]\.|["'`]\.?\/?assets\//.test(code)) throw new Error('the bundle still loads another file');
  const file = path.join(mkdirp(out), `${name || (duel ? 'duel' : 'game')}.html`);
  fs.writeFileSync(file, page);
  return { file, bytes: Buffer.byteLength(page), workers, duel };
}

/**
 * Open the file as a person would, start the first menu item, and fail on any console error.
 * The file is the real one; the page gets the fast profile, and the window shrinks to 320x180
 * once the game runs. With slow frames the renderer process keeps growing while the game bakes
 * its sounds: 4.9 GB at 960x540 and crashes in this container ("Target crashed"), 1.2 GB and
 * steady at 320x180.
 */
export async function checkSingle(file, { duel = true, screenshot = false, timeout = 600000 } = {}) {
  const browser = await launch(), notes = [];
  try {
    const t0 = Date.now();
    const p = await openPage(browser, 'about:blank', { fast: true, viewport: { width: 960, height: 540 } });
    const outside = [];
    p.page.on('request', (r) => { if (!/^(file|blob|data|about):/.test(r.url())) outside.push(r.url()); });
    const nWorkers = []; p.page.on('worker', (w) => nWorkers.push(w.url().slice(0, 12)));
    await p.page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    const st = await waitStatus(p.page, ['running'], timeout);
    if (st.status !== 'running') throw new Error(`did not start: ${st.error || st.status} ${p.log.errors.join(' | ')}`);
    notes.push(`title after ${((Date.now() - t0) / 1000).toFixed(1)} s on SwiftShader, ${nWorkers.length} texture workers`);
    const wait = (fn, arg, ms) => p.page.waitForFunction(fn, arg, { timeout: ms, polling: 250 });
    await wait(() => window.__wand.ctx.time.frame > 3 && !document.getElementById('boot'), null, 120000);
    if (screenshot) await p.page.screenshot({ path: file.replace(/\.html$/, '.title.png') });
    const flags = await p.page.evaluate(() => ({ duelBoot: window.__wand.ctx.duelBoot, text: document.getElementById('ui').innerText.replace(/\s+/g, ' ').slice(0, 200) }));
    if (duel && flags.duelBoot !== true) notes.push('WARNING: not a duel boot (ctx.duelBoot is not true): the duel module is missing or ignores VITE_DUEL');
    // press the item that starts this build
    const label = duel ? '전투 시연' : '임무 시작';
    const item = p.page.getByText(label, { exact: true }).last();
    if (await item.count()) await item.click({ timeout: 60000 }); else { notes.push(`no menu item "${label}": clicked the title instead`); await p.page.mouse.click(480, 270); }
    await p.page.setViewportSize({ width: 320, height: 180 });
    const tick0 = await p.page.evaluate(() => window.__wand.ctx.time.tick);
    await wait((t) => window.__wand.ctx.time.tick > t + 20, tick0, 180000);
    notes.push(`started by "${label}", the simulation runs`);
    if (screenshot) await p.page.screenshot({ path: file.replace(/\.html$/, '.play.png') });
    if (!nWorkers.length) throw new Error('no worker was started: textures were generated on the main thread');
    if (outside.length) throw new Error('requests outside the file: ' + outside.slice(0, 3).join(', '));
    if (p.log.errors.length) throw new Error('console errors: ' + p.log.errors.slice(0, 5).join(' | '));
    return notes;
  } finally { await browser.close(); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs(), duel = a.duel !== false;
  if (a.help) { console.log('node tools/single.mjs [--name 이름] [--no-duel] [--out DIR] [--no-check] [--screenshot]'); process.exit(0); }
  const r = await buildSingle({ name: a.name && a.name !== true ? String(a.name) : null, duel, ...(a.out ? { out: path.resolve(a.out) } : {}) });
  console.log(`built ${r.file}  ${(r.bytes / 1e6).toFixed(2)} MB  inlined workers: ${r.workers.join(', ')}`);
  if (a.check !== false) {
    try { for (const n of await checkSingle(r.file, { duel, screenshot: !!a.screenshot, timeout: +(a.timeout || 600000) })) console.log('  ' + n); console.log('ok   opens from file://, no console errors, no other files'); } catch (e) { console.log('FAIL ' + (e && e.message || e)); process.exit(1); }
  }
  process.exit(0);
}
