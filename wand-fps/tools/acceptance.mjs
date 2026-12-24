#!/usr/bin/env node
// Everything docs/DUEL.md §10 asks of stage 1, measured with one command and written as a table.
//   node tools/acceptance.mjs [--jobs 3] [--base DIR] [--quick] [--out docs/duel/measurements-stage1.md] [--json FILE]
// Default: every playtest scenario of the game (fresh pages), the old-mode shots against --base
// (default shots/_oldmode_base, exact pixels) and the single file started from file://. Half an hour on 4 CPUs.
// --quick: only the duel scenarios; the rows it did not measure say so.
// Exit 0 only if every row was measured and holds.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runPlaytests } from './playtest.mjs';
import { captureShots } from './capture.mjs';
import { diffDirs } from './diff.mjs';
import { buildSingle, checkSingle } from './single.mjs';
import { parseArgs, PROJECT_DIR, mkdirp } from './lib/env.mjs';

/** §10, row by row: [item, limit, [[scenario, checks whose value is shown (all of them always count)], …]] */
const ROWS = [
  ['입력 → 화면 반응', '모든 행동에서 다음 렌더 프레임에 검 또는 손 ≥ 8 px(누르지 않은 대조군과 비교)', [['duel_accept_first_frame', /./], ['duel_first_frame', /^(?!11가지)/]]],
  ['기본 공격 적중 판정', '근접에서 누른 뒤 ≤ 0.1 s(12틱)', [['duel_time_to_hit', /최악|달려들며/]]],
  ['별창 조준 완성', '≤ 0.25 s', [['duel_lance', /조준 시작/]]],
  ['히트스톱', '강한 적중과 정확한 쳐내기에서만 0.04~0.09 s, 그동안 시점 회전 계속', [['duel_hitstop', /./]]],
  ['적중 동기', '움찔임·파편·불꽃·섬광·소리·카메라 반동이 같은 틱', [['duel_accept_sync', /./], ['duel_foe_flinch_tick', /정면|돌아/]]],
  ['속도', '질주 8.5 ± 0.3 m/s, 슬라이드 최고 > 질주, 순보 재사용 ≤ 2.5 s', [['duel_speeds', /질주|슬라이드|재사용/], ['duel_dash', /재사용|6\.5 m/]]],
  ['취소', '모든 행동 × (순보, 쳐내기, 다음 공격), 묘기 0틱, 포즈 튐 없음', [['duel_cancel_matrix', /./], ['duel_flourish_cancel', /누른 그 틱|손 ≤|회전/], ['duel_motion_continuity', /이동|회전/]]],
  ['전투 길이', '시연 봇이 60~90 s 안에 승리, 압박 공백 ≤ 3 s', [['duel_accept_fight', /./], ['duel_foe_pressure', /3초 이상/]]],
  ['속박', '§9: 감긴 점 95% 이상이 표면 −1~+6 cm, 한 프레임 15 cm 초과 튐 0, 줄기마다 ≥ 2.5바퀴', [['duel_tether_wrap', /./]]],
  ['예산', 'draw call ≤ 450, 삼각형 ≤ 2.5M, 프로그램 ≤ 90, 부트 뒤 새 프로그램 0', [['duel_accept_budget', /./], ['duel_budget', /그리기|삼각형|셰이더/], ['duel_fx_budget', /./]]],
];

const a = parseArgs(), jobs = +(a.jobs || 3), quick = !!a.quick;
const cell = (s) => String(s).replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ').trim();
const short = (s, n = 260) => { const t = cell(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const rows = [];

console.log(`playtests (${quick ? 'duel only' : 'all'}, ${jobs} jobs)`);
const res = await runPlaytests({ owner: quick ? ['duel'] : null, jobs });
if (a.json) fs.writeFileSync(path.resolve(a.json), JSON.stringify(res, null, 1));
const by = new Map(res.map((r) => [r.name, r]));
for (const [item, limit, from] of ROWS) {
  let pass = true;
  const seen = from.map(([name, show]) => {
    const r = by.get(name);
    if (!r) { pass = false; return `\`${name}\`: 시나리오 없음`; }
    if (!r.pass) pass = false;
    const c = (r.checks || []).filter((x) => show.test(x.name) || !x.pass);
    return `\`${name}\` ${r.pass ? '통과' : '실패'}: ` + (r.error ? short(r.error) : c.map((x) => `${x.pass ? '' : '**실패** '}${cell(x.name)}${x.detail ? ` → ${short(x.detail)}` : ''}`).join('; '));
  });
  rows.push([item, limit, pass, seen.join('<br>')]);
}

const old = res.filter((r) => r.owner !== 'duel'), bad = res.filter((r) => !r.pass);
let oldPass = null, oldText = '재지 않음(--quick)', single = [null, '재지 않음(--quick)'];
if (!quick) {
  const base = path.resolve(a.base || path.join(PROJECT_DIR, 'shots', '_oldmode_base'));
  const out = path.join(PROJECT_DIR, 'shots', '_oldmode_now');
  const pngs = fs.readdirSync(base).filter((f) => f.endsWith('.png'));
  const shots = [...new Set(pngs.map((f) => f.replace(/(__.*)?\.png$/, '')))];
  fs.rmSync(out, { recursive: true, force: true });
  const caps = await captureShots({ shots, out, jobs });
  const d = diffDirs(base, out), changed = d.rows.filter((r) => r.missing || r.differing);
  const failed = old.filter((r) => !r.pass), broken = caps.filter((c) => c.error);
  oldPass = !failed.length && !broken.length && d.identical;
  oldText = `플레이테스트 ${old.length - failed.length}/${old.length} 통과${failed.length ? ` (실패: ${failed.map((r) => r.name).join(', ')})` : ''}; 샷 ${shots.length}종 ${d.rows.length}장 중 다른 것 ${changed.length}장${changed.length ? ': ' + changed.map((r) => `${r.file} ${r.missing ? '없음' : `${r.differing} px, 최대 ${r.maxDelta}`}`).join(', ') : ' (다른 픽셀 0)'}`;
  try {
    const f = await buildSingle({ out: path.join(PROJECT_DIR, 'dist-single') });
    const notes = await checkSingle(f.file, {});
    single = [true, `${path.basename(f.file)} ${(f.bytes / 1e6).toFixed(2)} MB; ${notes.join('; ')}; 콘솔 오류 0, 파일 밖 요청 0`];
  } catch (e) { single = [false, cell((e && e.message) || e)]; }
}
rows.push(['옛 모드', '기존 플레이테스트 전부 통과, 옛 모드 샷 diff 0', oldPass, oldText]);
rows.push(['단일 HTML (§10 밖)', '한 파일이 file:// 에서 열리고 전투가 시작된다', single[0], single[1]]);

const git = (...x) => execFileSync('git', x, { cwd: PROJECT_DIR }).toString().trim();
const dirty = git('status', '--porcelain', '--', 'src', 'index.html', 'package.json') ? ' + 커밋하지 않은 변경' : '';
const mark = (p) => (p === null ? '재지 않음' : p ? '통과' : '**실패**');
const duel = res.filter((r) => r.owner === 'duel');
const text = `# 1단계 측정표 (DUEL.md §10)

\`node tools/acceptance.mjs --jobs ${jobs}${quick ? ' --quick' : ''}\` 가 쓴 파일이다. 손으로 고치지 않는다.

- 잰 코드: \`${git('rev-parse', '--short', 'HEAD')}\`${dirty}
- 시계: 엔진의 고정 틱(120 Hz). 벽시계와 GPU 속도는 들어 있지 않다. 이 컨테이너에는 GPU 가 없으므로(SwiftShader) **초당 프레임 수는 재지 못했다.** 소리는 신호와 시각으로만 쟀고 사람이 듣지 않았다.
- 결투 시나리오 ${duel.length - duel.filter((r) => !r.pass).length}/${duel.length} 통과${quick ? '' : `, 전체 ${res.length - bad.length}/${res.length} 통과`}.

| 항목 | 기준 | 결과 | 측정값 |
|---|---|---|---|
${rows.map((r) => `| ${r[0]} | ${r[1]} | ${mark(r[2])} | ${r[3]} |`).join('\n')}
${bad.length ? `\n실패한 시나리오: ${bad.map((r) => `\`${r.name}\``).join(', ')}\n` : ''}`;
const out = path.resolve(a.out || path.join(PROJECT_DIR, 'docs', 'duel', 'measurements-stage1.md'));
mkdirp(path.dirname(out));
fs.writeFileSync(out, text);
console.log('\n' + rows.map((r) => `${r[2] === null ? '----' : r[2] ? 'ok  ' : 'FAIL'} ${r[0]}`).join('\n') + `\n-> ${out}`);
process.exit(bad.length || rows.some((r) => !r[2]) ? 1 : 0);
