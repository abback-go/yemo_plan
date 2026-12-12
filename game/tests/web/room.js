/*
 * 시험판 「그녀의 방」(?proto=room) 웹 확인 (Playwright + Chromium) — docs/proto-room-spec.md v2 5장
 *   node game/tests/web/room.js <웹 빌드 주소, 예: http://localhost:8000/> <스크린샷 폴더>
 *
 * 게임이 ?test=1 일 때 붙이는 window.room 훅(scenes/room_proto.gd — state · geom · auto)으로 상태를 읽고, 조작은 좌표로 실제 마우스·터치 입력을 보낸다.
 * PC(창 1280×720): 시작 → 내 기물 누르기 → 칸 누르기(이동 = 턴 끝) → 그녀 차례 → 손패 카드를 실제로 끌어 칸에 내려놓기 → 그녀 차례
 *   → 자동 진행으로 끝까지(잡은 기물이 내 손패로 들어오는지) → 결과 판 → 「다시 하기」 실제 클릭 → 같은 판 처음
 * 휴대폰 가로(iPhone 13 에뮬레이션, 터치): 기물 탭 → 칸 탭 → 그녀 차례 → 손패 탭(펼침) → 카드 터치 드래그로 내려놓기 → 자동 진행으로 끝까지
 * 통과 조건: 모든 확인 통과 + 브라우저 콘솔 에러 0 (Godot 의 ERROR / SCRIPT ERROR 포함). 그녀가 한 수 생각한 시간(탐색)의 최댓값을 찍는다.
 */
'use strict';
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = (process.argv[2] || 'http://localhost:8000/').replace(/\/?$/, '/');
const SHOTS = process.argv[3] || path.join(__dirname, 'shots-room');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function say(s) { console.log(s); }
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  say((ok ? '  ✔ ' : '  ✘ ') + name + (detail ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 300) : ''));
}
const errors = [];

function helpers(page, tag) {
  const H = {};
  page.on('console', m => {
    const t = m.text();
    if (m.type() === 'error' || /^(SCRIPT )?ERROR:/.test(t)) errors.push(tag + ': ' + t);
  });
  page.on('pageerror', e => errors.push(tag + ' pageerror: ' + e.message));
  H.shot = async name => { await page.screenshot({ path: path.join(SHOTS, name) }); say('    📷 ' + name); };
  H.sleep = ms => page.waitForTimeout(ms);
  H.R = (name, ...args) => page.evaluate(([n, a]) => { window.__roomOut = null; window.room[n](...a); return JSON.parse(window.__roomOut || 'null'); }, [name, args]);
  H.state = () => H.R('state');
  H.geom = (k, id) => H.R('geom', k, id);
  H.open = async () => {
    await page.goto(BASE + 'index.html?proto=room&seed=7&test=1');
    await page.waitForFunction(() => !!window.room, null, { timeout: 90000 });
    return H.until(s => s.ok && s.mode === 'idle' && s.side === 'me', 60000, '내 차례');
  };
  H.until = async (pred, timeout, what) => {
    const t0 = Date.now();
    let s;
    while (Date.now() - t0 < (timeout || 30000)) {
      s = await H.state();
      if (s && pred(s)) return s;
      await H.sleep(150);
    }
    throw new Error('시간 초과: ' + (what || '') + ' · ' + JSON.stringify(s).slice(0, 300));
  };
  H.toPage = async (x, y) => page.evaluate(([x, y]) => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    const s = Math.min(r.width / 1920, r.height / 1080);
    return { x: r.left + (r.width - 1920 * s) / 2 + x * s, y: r.top + (r.height - 1080 * s) / 2 + y * s };
  }, [x, y]);
  H.click = async (x, y) => { const p = await H.toPage(x, y); await page.mouse.click(p.x, p.y); };
  H.drag = async (a, b, steps) => {
    const p = await H.toPage(a.x, a.y), q = await H.toPage(b.x, b.y);
    await page.mouse.move(p.x, p.y);
    await H.sleep(120);
    await page.mouse.down();
    for (let i = 1; i <= (steps || 14); i++) {
      await page.mouse.move(p.x + (q.x - p.x) * i / (steps || 14), p.y + (q.y - p.y) * i / (steps || 14));
      await H.sleep(20);
    }
    await H.sleep(60);
    await page.mouse.up();
  };
  H.cdp = null;
  H.touchTap = async (x, y) => {
    const p = await H.toPage(x, y);
    H.cdp = H.cdp || await page.context().newCDPSession(page);
    await H.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await H.sleep(60);
    await H.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  H.touchDrag = async (a, b, steps) => {
    const p = await H.toPage(a.x, a.y), q = await H.toPage(b.x, b.y);
    H.cdp = H.cdp || await page.context().newCDPSession(page);
    await H.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    for (let i = 1; i <= (steps || 14); i++) {
      await H.sleep(24);
      await H.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x + (q.x - p.x) * i / (steps || 14), y: p.y + (q.y - p.y) * i / (steps || 14) }] });
    }
    await H.sleep(40);
    await H.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  // 그녀 차례가 끝나 다시 내 차례(또는 끝)
  H.waitMine = async (what) => H.until(s => s.result !== null || (s.side === 'me' && s.mode === 'idle'), 60000, what || '그녀 차례 끝');
  // 손패에 그녀 기물(포로) 카드가 들어온 적이 있는지 지켜보며 끝까지
  H.toEnd = async (watch) => {
    const t0 = Date.now();
    let s;
    while (Date.now() - t0 < 600000) {
      s = await H.state();
      if (s && watch) watch(s);
      if (s && s.resultPanel) return s;
      await H.sleep(250);
    }
    throw new Error('시간 초과: 결과 판 · ' + JSON.stringify(s).slice(0, 300));
  };
  return H;
}

const HER_TYPES = ['d_doll', 'd_needle', 'd_cutter'];
const cellOf = (s, id) => { const p = s.pieces.find(q => q.id === id); return p ? [p.x, p.y] : null; };

async function pcPath(browser) {
  say('PC(1280×720): 이동 → 그녀 차례 → 손패 끌어 내려놓기 → 그녀 차례 → 자동 진행으로 결과 → 다시 하기');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const H = helpers(page, 'pc');
  let s = await H.open();
  check('시작: 판 4×5 · 내 기물 3 · 그녀 기물 4 · 내 손패 7 · 그녀 손 7', s.pieces.filter(p => p.side === 'me').length === 3 && s.pieces.filter(p => p.side === 'her').length === 4
    && s.hand.length === 7 && s.herHand.length === 7, { hand: s.hand.length, her: s.herHand.length });
  await H.sleep(600);
  await H.shot('room_pc_01_start.png');
  // 내 기물 누르기 → 칸 누르기
  const soldier = s.pieces.find(p => p.type === 'soldier');
  let g = await H.geom('piece', soldier.id);
  await H.click(g.x, g.y);
  s = await H.until(s => s.sel === soldier.id, 5000, '기물 고름');
  check('내 기물을 누르면 갈 수 있는 칸이 강조됨', s.hl.length > 0, s.hl);
  const to = s.hl.find(c => c[0] === 0 && c[1] === 1) || s.hl[0];
  g = await H.geom('cell', to.join(','));
  await H.click(g.x, g.y);
  s = await H.until(s => s.side === 'her' || s.ply >= 1, 8000, '내 수 → 그녀 차례');
  check('칸을 누르면 움직이고 턴이 넘어감(한 턴 한 수)', s.ply >= 1, { ply: s.ply, at: cellOf(s, soldier.id) });
  await H.sleep(500);
  await H.shot('room_pc_02_her_turn.png');
  s = await H.waitMine('그녀 첫 수');
  check('그녀가 한 수 두고 다시 내 차례', s.side === 'me' && s.ply >= 2, { ply: s.ply, think: s.think });
  // 손패 카드를 실제로 끌어 칸에 내려놓기(기물 카드 중 대상이 있는 것)
  const card = s.hand.find(c => c.kind === 'drop' && c.targets.length > 0);
  const tgt = card.targets.find(t => t[1] === 1) || card.targets[0];
  const n0 = s.pieces.filter(p => p.side === 'me').length;
  // PC: 손패 위에 마우스를 올리면 펼쳐진다 → 펼친 자리에서 끈다
  g = await H.geom('card', card.uid);
  const hp = await H.toPage(g.x, g.y);
  await page.mouse.move(hp.x, hp.y);
  await H.until(st => st.open, 4000, '손패 펼침(마우스 올림)');
  await H.sleep(400);
  g = await H.geom('card', card.uid);
  const cg = await H.geom('cell', tgt.join(','));
  await H.drag(g, cg, 16);
  s = await H.until(s => s.pieces.filter(p => p.side === 'me').length > n0 || s.ply >= 3, 8000, '내려놓기');
  check('손패 기물 카드를 끌어 칸에 내려놓음', s.pieces.some(p => p.side === 'me' && p.x === tgt[0] && p.y === tgt[1]) && !s.hand.some(c => c.uid === card.uid),
    { card: card.id, at: tgt, mine: s.pieces.filter(p => p.side === 'me').map(p => [p.type, p.x, p.y]), hand: s.hand.map(c => c.id), ply: s.ply, sel: s.sel, selCard: s.selCard });
  s = await H.waitMine('그녀 둘째 수');
  check('그녀 차례 뒤 다시 내 차례', s.side === 'me' || s.result !== null, { ply: s.ply });
  await H.shot('room_pc_03_mid.png');
  // 자동 진행으로 끝까지: 포로가 내 손패로 들어오는지
  let prisoner = false, herCardShown = false, maxHand = 0, shotMid = false;
  await H.R('auto');
  s = await H.toEnd(async st => {
    if (st.hand.some(c => HER_TYPES.includes(c.id))) prisoner = true;
    if (st.big) herCardShown = true;
    maxHand = Math.max(maxHand, st.handCards);
  });
  check('잡은 그녀 기물이 카드가 되어 내 손패로', prisoner);
  check('결과 판(이김/짐/비김)', ['win', 'lose', 'draw'].includes(s.result), { result: s.result, ply: s.ply });
  check('그녀가 한 수 생각한 시간(탐색) 1초 안', s.thinkMax < 1000, { thinkMax: s.thinkMax });
  say('    그녀 생각 최대 ' + s.thinkMax + ' ms · 결과 ' + s.result + ' · ' + s.ply + '수');
  await H.sleep(1200);
  await H.shot('room_pc_04_result.png');
  // 다시 하기(실제 클릭) → 같은 판 처음
  g = await H.geom('again');
  await H.click(g.x, g.y);
  s = await H.until(st => st.ok && st.result === null && st.ply === 0 && st.mode === 'idle', 30000, '다시 하기');
  check('「다시 하기」 → 같은 시드 처음부터', s.ply === 0 && s.hand.length === 7);
  await ctx.close();
}

async function phonePath(browser) {
  say('휴대폰 가로(iPhone 13, 터치): 기물 탭 → 칸 탭 → 그녀 차례 → 손패 펼침 → 카드 터치 드래그 → 자동 진행으로 결과');
  const dev = devices['iPhone 13 landscape'] || { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
  const ctx = await browser.newContext({ ...dev });
  const page = await ctx.newPage();
  const H = helpers(page, 'phone');
  let s = await H.open();
  await H.sleep(600);
  const king = s.pieces.find(p => p.type === 'me');
  let g = await H.geom('piece', king.id);
  await H.touchTap(g.x, g.y);
  s = await H.until(s => s.sel === king.id, 5000, '기물 탭');
  check('휴대폰: 기물 탭 → 강조', s.hl.length > 0);
  const to = s.hl.find(c => c[1] === 1) || s.hl[0];
  g = await H.geom('cell', to.join(','));
  await H.touchTap(g.x, g.y);
  s = await H.until(s => s.ply >= 1, 8000, '휴대폰 이동');
  check('휴대폰: 칸 탭으로 이동', s.ply >= 1);
  s = await H.waitMine('휴대폰 그녀 차례');
  // 손패 탭 → 펼침 → 카드 터치 드래그
  const card = s.hand.find(c => c.kind === 'drop' && c.targets.length > 0);
  g = await H.geom('card', card.uid);
  await H.touchTap(g.x, g.y);
  s = await H.until(s => s.open, 4000, '손패 펼침');
  check('휴대폰: 손패 탭 → 펼침', s.open);
  await H.sleep(500);
  await H.shot('room_phone_01_hand.png');
  g = await H.geom('card', card.uid);
  const tgt = card.targets.find(t => t[1] === 2) || card.targets[0];
  const cg = await H.geom('cell', tgt.join(','));
  await H.touchDrag(g, cg, 16);
  s = await H.until(s => s.ply >= 3 || s.side === 'her' || !s.hand.some(c => c.uid === card.uid), 8000, '휴대폰 내려놓기');
  check('휴대폰: 카드 터치 드래그로 내려놓기', !s.hand.some(c => c.uid === card.uid), { card: card.id, at: tgt, mine: s.pieces.filter(p => p.side === 'me').map(p => [p.type, p.x, p.y]), hand: s.hand.map(c => c.id), ply: s.ply, sel: s.sel, selCard: s.selCard });
  s = await H.waitMine('휴대폰 그녀 둘째 수');
  await H.R('auto');
  s = await H.toEnd();
  check('휴대폰: 결과 판까지', ['win', 'lose', 'draw'].includes(s.result), { result: s.result, ply: s.ply });
  await H.sleep(1200);
  await H.shot('room_phone_02_result.png');
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    await pcPath(browser);
    await phonePath(browser);
  } catch (e) {
    check('예외 없이 끝까지', false, String(e && e.stack || e));
  }
  await browser.close();
  check('브라우저 콘솔 에러 0', errors.length === 0, errors.slice(0, 5));
  const bad = results.filter(r => !r.ok);
  say(`room: ${results.length - bad.length} passed, failures: ${bad.length}`);
  process.exit(bad.length ? 1 : 0);
})();
