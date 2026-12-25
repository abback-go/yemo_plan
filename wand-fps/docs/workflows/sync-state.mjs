#!/usr/bin/env node
// 워크플로 저널 → docs/workflows/state/*.json → docs/RESUME.md 자동 구역.
//   node docs/workflows/sync-state.mjs                    한 번 동기화(파일만 갱신)
//   node docs/workflows/sync-state.mjs --commit           바뀌었으면 커밋·푸시까지
//   node docs/workflows/sync-state.mjs --watch 60 --commit --until-done
//        60초마다 반복하고, 항목 하나가 끝나면 그 줄을 출력하고 종료한다.
//   node docs/workflows/sync-state.mjs --args             레인별 재개 인자(JSON) 출력
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const STATE = path.join(HERE, 'state');
const RESUME = path.join(HERE, '../RESUME.md');
const PROJECTS = process.env.WAND_JOURNALS || '/root/.claude/projects/-home-user-yemo-plan';
const LOCK = '/home/user/wt/.git.lock';
const BRANCH = 'cc/sleepy-meitner-qywu0l';
const MAX_ROUNDS = 8;
const LANES = { V: ['materials', 'lighting', 'sky', 'post'], S: ['architecture', 'ai', 'props', 'vfx', 'movement', 'mission', 'hud', 'audio'], W: ['weapons'] };
const ITEMS = Object.values(LANES).flat();
const OWNER = { movement: 'core', architecture: 'world' };
const laneOf = (it) => Object.keys(LANES).find((l) => LANES[l].includes(it));

const argv = process.argv.slice(2);
const flag = (n) => argv.includes('--' + n);
const opt = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : undefined; };
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const statePath = (it) => path.join(STATE, `${it}.json`);

// critic-loop.js와 같은 해시여야 한다(A/B ↔ 이전/현재 대응).
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; };
const swapFor = (item, round) => (hash(item + ':' + round) >>> 3) & 1;
// 2라운드 연속으로 점수가 오르지 않으면 종료(사용자 규칙).
const stagnated = (h) => { const n = h.length; return n >= 3 && h[n - 1] <= h[n - 2] && h[n - 2] <= h[n - 3]; };

// ---- 저널 읽기 -------------------------------------------------------------
function journals() {
  const out = [];
  for (const s of fs.existsSync(PROJECTS) ? fs.readdirSync(PROJECTS) : []) {
    const wf = path.join(PROJECTS, s, 'subagents/workflows');
    if (!fs.existsSync(wf)) continue;
    for (const r of fs.readdirSync(wf)) { const f = path.join(wf, r, 'journal.jsonl'); if (fs.existsSync(f)) out.push({ f, t: fs.statSync(f).birthtimeMs || fs.statSync(f).mtimeMs }); }
  }
  return out.sort((a, b) => a.t - b.t).map((x) => x.f);
}
function events() {
  const ev = new Map();
  for (const f of journals()) {
    const labels = {};
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      let d; try { d = JSON.parse(line); } catch { continue; }
      if (d.type === 'started' && d.label) labels[d.key] = d.label;
      if (d.type === 'result' && labels[d.key] && d.result && typeof d.result === 'object') {
        const L = labels[d.key], old = ev.get(L);
        // 병합된 수정 결과는 병합 안 된 재시도 결과로 덮어쓰지 않는다.
        if (!(old && old.merged && d.result.merged === false)) ev.set(L, d.result);
      }
    }
  }
  return ev;
}

// ---- 상태 갱신 -------------------------------------------------------------
const count = (defs) => ['critical', 'major', 'minor'].map((s) => (defs || []).filter((d) => d.severity === s).length);
function criticEntry(item, round, c) {
  const sw = swapFor(item, round), single = c.preferred === 'single' || !(c.scoreB > 0);
  return {
    round, newScore: single ? c.scoreA : sw ? c.scoreA : c.scoreB, oldScore: single ? null : sw ? c.scoreB : c.scoreA,
    pref: c.preferred === 'single' ? 'single' : c.preferred === 'tie' ? 'tie' : (c.preferred === 'A') === (sw === 1) ? 'new' : 'old',
    wowed: !!c.wowed, defects: count(c.defects), checklistFail: (c.checklist || []).filter((x) => !x.pass).length, checklistTotal: (c.checklist || []).length,
    referencesMissing: !!c.referencesMissing, verdict: c.verdict,
  };
}
const fixEntry = (f) => ({ merged: !!f.merged, captured: f.captured !== false, commit: f.mergeCommit || null, summary: f.summary, notAddressed: f.notAddressed || [], knownIssues: f.knownIssues || [], verification: f.verification || '' });

function loadAll() {
  const st = {};
  for (const it of ITEMS) st[it] = readJson(statePath(it), { item: it, lane: laneOf(it), rounds: [], latestCritic: null });
  st.grip = readJson(statePath('grip'), { item: 'grip', rounds: [], latestCheck: null });
  return st;
}
function apply(st, ev) {
  const requests = readJson(path.join(STATE, 'requests.json'), []);
  const addReq = (id, from, r) => { if (!requests.some((q) => q.id === id)) requests.push({ id, from, to: r.to, request: r.request, done: false }); };
  for (const [label, res] of ev) {
    let m;
    if ((m = /^(critic|fix):([a-z]+):r(\d+)$/.exec(label)) && st[m[2]]) {
      const S = st[m[2]], round = +m[3];
      let R = S.rounds.find((x) => x.round === round);
      if (!R) { R = { round }; S.rounds.push(R); S.rounds.sort((a, b) => a.round - b.round); }
      if (m[1] === 'critic') {
        Object.assign(R, criticEntry(m[2], round, res));
        if (!S.latestCritic || S.latestCritic.round <= round) S.latestCritic = { round, ...res };
      } else {
        R.fix = fixEntry(res);
        (res.requests || []).forEach((r, i) => addReq(`${m[2]}-r${round}-${i + 1}`, m[2], r));
        for (const id of res.requestsDone || []) { const q = requests.find((x) => x.id === id); if (q) q.done = true; }
      }
    } else if ((m = /^grip:(fix|check)(\d+)$/.exec(label))) {
      const S = st.grip, i = +m[2];
      let R = S.rounds.find((x) => x.round === i);
      if (!R) { R = { round: i }; S.rounds.push(R); S.rounds.sort((a, b) => a.round - b.round); }
      if (m[1] === 'check') {
        Object.assign(R, { newScore: res.handScore, pass: !!res.pass, defects: count(res.defects), checklistFail: (res.checklist || []).filter((x) => !x.pass).length, checklistTotal: (res.checklist || []).length, verdict: res.verdict });
        if (!S.latestCheck || S.latestCheck.round <= i) S.latestCheck = { round: i, ...res };
      } else R.fix = fixEntry(res);
    }
  }
  return requests;
}
/** {done, reason, next} — next: 재개 때 할 일 */
function decide(S) {
  const crit = S.rounds.filter((r) => r.newScore != null);
  if (!crit.length) { const f = S.rounds.find((r) => r.fix && r.fix.merged); return { done: false, next: f ? `${f.round}라운드 비평` : '1라운드 비평', phase: 'critic', round: f ? f.round : 1 }; }
  const L = crit[crit.length - 1], n = L.round;
  if (S.item === 'grip') {
    if (L.pass) return { done: true, reason: '통과(R1~R7 모두)' };
  } else if (L.wowed && L.newScore >= 9 && !L.checklistFail) return { done: true, reason: '통과(감탄, 9점 이상, 체크리스트 실패 0)' };
  if (stagnated(crit.map((r) => r.newScore))) return { done: true, reason: `2라운드 연속 점수가 오르지 않음(${crit.slice(-3).map((r) => r.newScore).join(' → ')})` };
  if (n >= MAX_ROUNDS) return { done: true, reason: '최대 8라운드 도달' };
  if (S.item === 'grip') {
    const f = S.rounds.find((r) => r.round === n + 1 && r.fix && r.fix.merged);
    return f ? { done: false, next: `${n + 1}회차 검사`, phase: 'check', round: n + 1 } : { done: false, next: `${n + 1}회차 수정`, phase: 'fix', round: n + 1 };
  }
  if (L.fix && L.fix.merged) return { done: false, next: `${n + 1}라운드 비평`, phase: 'critic', round: n + 1, needCapture: !L.fix.captured };
  return { done: false, next: `${n}라운드 수정`, phase: 'fix', round: n };
}

// ---- 재개 인자 -------------------------------------------------------------
function relaunchArgs(st) {
  const out = {};
  for (const [lane, items] of Object.entries(LANES)) {
    const start = {}, todo = [];
    for (const it of items) {
      const S = st[it], d = decide(S);
      if (d.done) continue;
      todo.push(it);
      const history = S.rounds.filter((r) => r.newScore != null).map((r) => ({ round: r.round, newScore: r.newScore, oldScore: r.oldScore, pref: r.pref, ...(r.fix ? { fix: { merged: r.fix.merged } } : {}) }));
      if (d.phase === 'fix') start[it] = { round: d.round, savedCritic: true, history };
      else if (history.length) start[it] = { round: d.round, needCapture: !!d.needCapture, history };
    }
    if (todo.length) out[lane] = { lane, items: todo, serialFix: lane === 'V', maxRounds: MAX_ROUNDS, start };
  }
  const g = decide(st.grip);
  if (!g.done) {
    const scores = st.grip.rounds.filter((r) => r.newScore != null).map((r) => r.newScore);
    out.grip = { startIter: g.round, scores, ...(scores.length ? { savedCheck: true } : {}), ...(g.phase === 'check' ? { checkFirst: true } : {}) };
  }
  return out;
}

// ---- RESUME.md 자동 구역 ----------------------------------------------------
const SEV = { critical: '치명', major: '주요', minor: '경미' };
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
function render(st, requests) {
  const r1ko = readJson(path.join(STATE, 'r1-ko.json'), {});
  const L = [];
  const trail = (S) => S.rounds.filter((r) => r.newScore != null).map((r) => r.newScore).join(' → ') || '-';
  L.push('### 점수표', '', '| 항목 | 레인 | 점수 변화(라운드별) | 결함(치명/주요/경미) | 체크리스트 실패 | 상태 | 다음 |', '|---|---|---|---|---|---|---|');
  for (const it of ['grip', ...ITEMS]) {
    const S = st[it], d = decide(S), c = S.rounds.filter((r) => r.newScore != null).at(-1);
    L.push(`| ${it === 'grip' ? '양손 그립' : it} | ${S.lane || '-'} | ${trail(S)} | ${c ? c.defects.join('/') : '-'} | ${c ? `${c.checklistFail}/${c.checklistTotal}` : '-'} | ${d.done ? '끝: ' + d.reason : c ? '진행 중' : '미시작'} | ${d.done ? '-' : d.next} |`);
  }
  L.push('', '점수는 매 라운드 새 비평가가 이전 버전과 현재 버전을 순서를 모른 채 비교해 매긴 "현재 버전" 점수다. 비평 원문은 `docs/workflows/state/<항목>.json`에 있다.', '', '### 항목별 남은 결함', '');
  for (const it of ['grip', ...ITEMS]) {
    const S = st[it], c = S.latestCritic || S.latestCheck;
    if (!c) continue;
    const R = S.rounds.find((r) => r.round === c.round);
    L.push(`#### ${it === 'grip' ? '양손 그립' : it} (${c.round}라운드 비평 ${R.newScore}점${R.oldScore != null ? `, 같은 비평가의 이전 버전 점수 ${R.oldScore}점` : ''})`);
    const fx = it === 'grip' ? S.rounds.filter((r) => r.round > c.round && r.fix && r.fix.merged).at(-1)?.fix : R.fix && R.fix.merged ? R.fix : null;
    if (fx) {
      L.push(`아래 결함에 대한 수정이 병합됐다(${fx.commit || '커밋 미상'}). 다음 비평에서 확인한다.`);
      if (fx.notAddressed.length) L.push('', '수정자가 남긴 미해결:', ...fx.notAddressed.map((x) => `- ${cut(x, 220)}`));
      L.push('');
    }
    if (c.round === 1 && r1ko[it]) L.push(...r1ko[it]);
    else for (const d of (c.defects || []).filter((x) => x.severity !== 'minor')) L.push(`- [${SEV[d.severity]}] ${cut(d.shot, 60)}: ${cut(d.defect, 260)}`);
    L.push('');
  }
  const open = requests.filter((q) => !q.done);
  L.push('### 소유자 간 요청(열린 것)', '', ...(open.length ? open.map((q) => `- \`${q.id}\` ${q.from} → ${q.to}: ${cut(q.request, 200)}`) : ['- 없음']), '');
  return L.join('\n');
}
function writeIfChanged(p, s) { if (fs.existsSync(p) && fs.readFileSync(p, 'utf8') === s) return false; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); return true; }

function sync() {
  const before = loadAll();
  const st = loadAll();
  const requests = apply(st, events());
  let changed = false;
  for (const it of [...ITEMS, 'grip']) if (st[it].rounds.length) changed = writeIfChanged(statePath(it), JSON.stringify(st[it], null, 1) + '\n') || changed;
  changed = writeIfChanged(path.join(STATE, 'requests.json'), JSON.stringify(requests, null, 1) + '\n') || changed;
  const src = fs.readFileSync(RESUME, 'utf8'), a = '<!-- AUTO:BEGIN -->', b = '<!-- AUTO:END -->';
  const i = src.indexOf(a), j = src.indexOf(b);
  if (i < 0 || j < 0) throw new Error('RESUME.md에 AUTO 표식이 없다');
  changed = writeIfChanged(RESUME, src.slice(0, i + a.length) + '\n' + render(st, requests) + src.slice(j)) || changed;
  const notes = [], done = [];
  for (const it of [...ITEMS, 'grip']) {
    const o = before[it].rounds, n = st[it].rounds;
    for (const r of n) { const p = o.find((x) => x.round === r.round) || {}; if (r.newScore != null && p.newScore == null) notes.push(`${it} r${r.round} ${r.newScore}점`); if (r.fix?.merged && !p.fix?.merged) notes.push(`${it} r${r.round} 수정 병합`); }
    const d = decide(st[it]);
    if (d.done && !decide(before[it]).done) done.push(`ITEM_DONE ${it}: ${n.filter((r) => r.newScore != null).map((r) => r.newScore).join(' → ')} | ${d.reason}`);
  }
  return { changed, notes, done, st };
}
function commit(notes) {
  const msg = `docs: RESUME 갱신${notes.length ? ' (' + notes.join(', ') + ')' : ''}\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_01NR5CTnwv6XX4mkATnira6G\n`;
  const f = path.join(process.env.TMPDIR || '/tmp', `wand-sync-msg-${process.pid}.txt`);
  fs.writeFileSync(f, msg);
  try {
    execFileSync('flock', [LOCK, 'sh', '-c', `cd "${REPO}" && [ "$(git rev-parse --abbrev-ref HEAD)" = "${BRANCH}" ] && git add wand-fps/docs/RESUME.md wand-fps/docs/workflows/state && (git diff --cached --quiet || git commit -q -F "${f}" -- wand-fps/docs/RESUME.md wand-fps/docs/workflows/state) && (git push -q origin ${BRANCH} || (sleep 5; git push -q origin ${BRANCH}))`], { stdio: ['ignore', 'ignore', 'pipe'] });
  } finally { fs.rmSync(f, { force: true }); }
}

if (flag('args')) { sync(); console.log(JSON.stringify(relaunchArgs(loadAll()), null, 1)); process.exit(0); }
const every = +(opt('watch') || 0);
for (;;) {
  try {
    const r = sync();
    if (r.changed && flag('commit')) commit(r.notes);
    if (r.notes.length) console.error(new Date().toISOString(), r.notes.join(', '));
    for (const l of r.done) console.log(l);
    if (r.done.length && flag('until-done')) process.exit(0);
  } catch (e) { console.error(new Date().toISOString(), 'sync error:', String(e.message).split('\n')[0]); if (!every) process.exit(1); }
  if (!every) break;
  await new Promise((res) => setTimeout(res, every * 1000));
}
