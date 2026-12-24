export const meta = {
  name: 'duel-stage1-round',
  description: '전투 시연 1단계 비평 라운드 하나: 증거 수집·측정 → 독립 채점 → 재확인 → 모듈별 수정 → 회귀 검사',
  phases: [
    { title: '증거', detail: '연속 프레임 띠, 측정, 전투 영상(판단하지 않음)' },
    { title: '채점', detail: '항목마다 제작자와 다른 비평가' },
    { title: '재확인', detail: '9점 이상 항목을 다른 비평가가 반박 시도' },
    { title: '수정', detail: '모듈 담당자별 결함 수정' },
    { title: '회귀', detail: '전체 테스트, 옛 모드 동일성, 측정' },
  ],
}
// args: { round: 1, items?: [...], notes?: '...', parallel?: 5, fix?: true }
const A = args || {}
const R = A.round || 1
const PAR = A.parallel || 5
const PROJ = '/home/user/yemo_plan/wand-fps'
const BRANCH = 'cc/sleepy-meitner-qywu0l'
const EV = `${PROJ}/shots/duel/review/r${R}`

const ITEMS = {
  arms: { name: '레이피어와 손', focus: 'blade, runes, ring guard, ring sight, both gloved hands, sleeves, viewmodel lighting. Judge grip contact, finger anatomy, metal response, readability in the dark, how clearly the weapon reads as an ornate original magic rapier. For this item: motion = hands/fingers alive and correct in every pose; timing = mechanical unfolding of the sight and rune lighting; reaction = light of spells and hits on hands and blade; distinct = original, memorable silhouette, runes change per spell. Judge look only on full-quality stills.' },
  dance: { name: '검무', focus: 'slash, return slash, thrust (melee and ranged crescent). Arcs, edge alignment, wrist and elbow drive, third hit clearly bigger, contact on the tick the blade passes the foe, foe flinch + chips + sparks + flash + camera kick together, three hits distinguishable from each other.' },
  parry: { name: '쳐내기', focus: 'normal and perfect parry against slash, combo, shards. Snap, readable contact point, perfect vs normal obvious in one frame, slow-motion, reflected shard, foe recoil.' },
  dash: { name: '순보', focus: 'thrust-stance dash in all directions, dash out of other actions, dash into lunge. Sense of speed, body carried, no pop, streaks, stop with weight.' },
  lance: { name: '별창', focus: 'aim within 0.25 s, ring unfolding, clear sight picture (no fingers or sleeve), rune charge order, quick vs charged shot, heavy recoil, piercing spear, lingering trail, late boom, slow-motion after dash / in air.' },
  foe: { name: '적의 공방', focus: 'locomotion with weight, planted feet, tells readable from silhouette, four attacks, pressure, flinches from each direction, stagger, death. It must look like a dangerous duellist of stone, not a puppet.' },
  flourish: { name: '기본 묘기', focus: 'wrist roll, circle with the tip, reverse grip and back, final flick and salute; automatic links. Rhythm, finger work, grace, instant cancel, blade stays on screen, crosshair free.' },
  tether: { name: '쌍류 속박(감기기)', focus: 'blue stream from the left palm and gold from the tip, twisting, wrapping a MOVING foe, staying on the surface, taut vibration, strain in both hands, correct occlusion. Pull/kneel and beam clash are stage 2: do not deduct for their absence.' },
  flow: { name: '전투 전체의 연결', focus: 'the whole fight video: rhythm, chaining without dead time, pressure and openings, camera comfort, readability of foe and aim point, sound sync, HUD, start from the title, end and retry. Would a player call it a really cool magic sword fight already?' },
}
const names = A.items || Object.keys(ITEMS)

const EVID = { type: 'object', required: ['dir', 'ok', 'files', 'measurements', 'failures'], properties: { dir: { type: 'string' }, ok: { type: 'boolean' }, files: { type: 'array', items: { type: 'object', required: ['item', 'path', 'what'], properties: { item: { type: 'string' }, path: { type: 'string' }, what: { type: 'string' } } } }, measurements: { type: 'array', items: { type: 'string' } }, failures: { type: 'array', items: { type: 'string' } } } }
const DEFECT = { type: 'object', required: ['severity', 'module', 'axis', 'evidence', 'problem', 'target', 'check'], properties: { severity: { type: 'string', enum: ['blocker', 'major', 'minor'] }, module: { type: 'string', enum: ['motion', 'arms', 'combat', 'foe', 'fx', 'arena', 'sound', 'ui', 'tether', 'bot', 'core'] }, axis: { type: 'string', enum: ['motion', 'timing', 'reaction', 'distinct'] }, evidence: { type: 'string', description: 'file and frame/ms' }, problem: { type: 'string' }, target: { type: 'string', description: 'what it must look like, concrete enough to implement' }, check: { type: 'string', description: 'how the next critic verifies the fix' } } }
const SCORE = { type: 'object', required: ['scores', 'reason', 'defects', 'strengths'], properties: { scores: { type: 'object', required: ['motion', 'timing', 'reaction', 'distinct'], properties: { motion: { type: 'number' }, timing: { type: 'number' }, reaction: { type: 'number' }, distinct: { type: 'number' } } }, reason: { type: 'string' }, strengths: { type: 'array', items: { type: 'string' } }, defects: { type: 'array', items: DEFECT }, extraMeasurements: { type: 'array', items: { type: 'string' } } } }
const FIXED = { type: 'object', required: ['merged', 'summary', 'results', 'verification', 'requests'], properties: { merged: { type: 'boolean' }, summary: { type: 'string' }, results: { type: 'array', items: { type: 'object', required: ['defect', 'status', 'note'], properties: { defect: { type: 'string' }, status: { type: 'string', enum: ['fixed', 'improved', 'not_fixed', 'disputed'] }, note: { type: 'string' } } } }, verification: { type: 'string' }, requests: { type: 'array', items: { type: 'string' } } } }
const REG = { type: 'object', required: ['allPass', 'playtests', 'oldModeIdentical', 'measurements', 'problems'], properties: { allPass: { type: 'boolean' }, playtests: { type: 'string' }, oldModeIdentical: { type: 'boolean' }, measurements: { type: 'array', items: { type: 'string' } }, problems: { type: 'array', items: { type: 'string' } } } }

const MACHINE = `The machine has 4 CPUs, no GPU (SwiftShader); other agents work at the same time. Read ${PROJ}/tools/README.md for the fast tools (strip.mjs, record.mjs, capture.mjs, playtest.mjs) and their measured cost; capture many clips per boot; run anything over a minute in the background. Never run playwright install, never install packages, stop only processes you started. Never commit images. Do not ask questions: the project owner approved this process.`

const CRITIC = (n, lens) => `You are an uncompromising animation and combat director reviewing the magic-rapier duel "전투 시연" of an original-IP browser FPS. You did not make it and you owe its makers nothing. Your item: "${ITEMS[n].name}" (${n}). Focus: ${ITEMS[n].focus}
Read ${PROJ}/docs/DUEL.md (§0 is the owner's request verbatim, §6-§10 the contract). Do NOT read docs/RESUME.md, any NOTES.md, git log or earlier reviews: they contain the makers' claims and earlier scores.
Evidence of this round is in ${EV} (index.json lists files, measurements.md the measured numbers). Look at the sheets with the Read tool, every relevant one, frame after frame; crop or enlarge with ffmpeg when small. When something you need is missing or suspicious, capture it yourself in the main checkout ${PROJ} (read-only for you: do not edit or commit anything) into ${EV}/extra-${n}. ${MACHINE}
Stage 1 is "손맛" (feel). Spectacular effects, relit library, foe resculpt, signature combo and music come in stages 2 and 3: do not deduct for missing stage 2/3 features, do deduct for anything in stage 1 that looks unfinished. Sheets marked fast lack anti-aliasing and anisotropic filtering: ignore jaggies and blurry floors there.
Score four axes 0-10 in steps of 0.5: motion (poses, arcs, hands, weight), timing (three beats, response, measured numbers, cancels), reaction (what the hit or spell does to foe, world, camera, sound), distinct (recognisable and different from every other spell or flourish in a single frame and by rhythm).
Scale: 10 = the best of its kind in any shipped game; 9 = a lead at a top studio would ship it without notes; 8 = shippable after polish, a few visible weaknesses; 7 = good hobby/indie level; 5 = functional but stiff; 3 = broken or placeholder. A failed number from DUEL.md §10 that belongs to your item caps that axis at 7. Do not be nice, do not inflate because effort is visible, do not lower the standard; equally, do not invent defects: every defect needs file + frame evidence that you saw yourself.
${lens}
List all defects that keep any axis below 9, most important first, each with the owning module, a concrete target and a check. Text fields in Korean.`

phase('증거')
const evidence = await agent(`You collect evidence for critics of the duel mode; you do not judge and do not fix. Work in the main checkout ${PROJ} (branch ${BRANCH}); do not edit tracked files. ${MACHINE}
Read docs/DUEL.md §5-§10 and tools/README.md, list the clips (src/duel/*/clips.js). Write everything to ${EV}:
 1. For every item [${names.join(', ')}]: consecutive-frame sheets from the player's view in the library (every frame for the first 200 ms, every 2nd frame afterwards; stamped ms), plus --vm --path sheets with JSON for sword actions, plus a side view for foe and tether. Cells large enough to judge fingers (crop where useful). Include: each action on its own from idle, each action interrupting another, hits on the foe at 2 m and ranged at 12 m, parry normal/perfect vs every foe attack, dash in four directions, lance quick/charged/after dash/in the air, all flourishes, final flick and salute, tether on a running and slashing foe, foe attacks and flinches and death.
 2. Full-quality 1280x720 stills for arms (hilt from the idle pose, aim picture, left hand poses, dark corner, near a chandelier) and one still per spell at its strongest frame.
 3. All duel playtests and the measurement table of DUEL.md §10: node tools/acceptance.mjs --quick --jobs 2 --out ${EV}/measurements.md (not into docs/), failures included verbatim.
 4. The whole bot fight as video (clip duel_fight: tools/soundtrack.mjs for the wav, then tools/record.mjs --size 640x360 --fps 30 --fast --wav) and contact sheets of it (one frame per 0.25 s with time stamps).
 5. index.json: [{item, path, what}].
Items: ${JSON.stringify(Object.fromEntries(names.map((n) => [n, ITEMS[n].focus])))}
${A.notes ? 'Notes: ' + A.notes : ''}
Check a few sheets yourself with Read to be sure they show what the label says (right moment, foe in view, no error screen) and redo broken ones. Return the structured result.`, { label: `r${R}:증거`, phase: '증거', schema: EVID })
if (!evidence) return { status: 'no-evidence' }

const scores = {}
const q = names.slice()
const minOf = (s) => Math.min(s.scores.motion, s.scores.timing, s.scores.reaction, s.scores.distinct)
await parallel(Array.from({ length: Math.min(PAR, q.length) }, () => async () => {
  while (q.length) {
    const n = q.shift()
    const c = await agent(CRITIC(n, ''), { label: `r${R}:채점:${n}`, phase: '채점', schema: SCORE })
    if (!c) { scores[n] = null; continue }
    let score = minOf(c), confirm = null
    if (score >= 9) {
      confirm = await agent(CRITIC(n, 'A first critic rated this item 9 or higher. Your job is to refute that: hunt for the frame, transition or number that a top-studio lead would send back. If after a real search you find none, confirm the score honestly.'), { label: `r${R}:재확인:${n}`, phase: '재확인', schema: SCORE })
      score = confirm ? Math.min(score, minOf(confirm)) : 8.5
    }
    scores[n] = { score, axes: c.scores, confirmAxes: confirm && confirm.scores, reason: c.reason, defects: [...c.defects, ...((confirm && confirm.defects) || [])] }
    log(`${n}: ${score} (동작 ${c.scores.motion} 타이밍 ${c.scores.timing} 반응 ${c.scores.reaction} 구분 ${c.scores.distinct})`)
  }
}))
const missing = names.filter((n) => !scores[n])
const passed = !missing.length && names.every((n) => scores[n].score >= 9)
if (passed || A.fix === false) return { status: passed ? 'passed' : 'scored', round: R, scores, missing, evidence }

// ---- fixes, one agent per owning module
const byModule = {}
for (const n of names) for (const d of (scores[n] && scores[n].score < 9 ? scores[n].defects : [])) (byModule[d.module] = byModule[d.module] || []).push({ item: n, ...d })
const sev = { blocker: 0, major: 1, minor: 2 }
const mods = Object.keys(byModule).sort((a, b) => byModule[b].length - byModule[a].length)
const fixes = {}
const mq = mods.slice()
await parallel(Array.from({ length: Math.min(PAR, mq.length) }, () => async () => {
  while (mq.length) {
    const m = mq.shift()
    const T = `duel-r${R}-${m}`
    const dir = m === 'core' ? 'src/duel/*.js and the hooks of DUEL.md §4' : `src/duel/${m}/`
    const list = byModule[m].sort((a, b) => sev[a.severity] - sev[b.severity])
    fixes[m] = await agent(`You are the senior owner of module "${m}" (${dir}) of the magic-rapier duel "전투 시연" (Three.js 0.187, Vite, everything procedural, original IP). Independent critics reviewed round ${R}. Fix their findings so that a fresh critic would give 9+.
Read ${PROJ}/docs/DUEL.md (contract and the owner's words), ${PROJ}/src/duel/${m === 'core' ? '' : m + '/'}NOTES.md if present, ${PROJ}/tools/README.md. Evidence images: ${EV}. The project owner approved this process: do not ask questions.
DEFECTS (from critics, most severe first):\n${JSON.stringify(list, null, 1)}
SCORES of the items they belong to: ${JSON.stringify(Object.fromEntries([...new Set(list.map((d) => d.item))].map((n) => [n, scores[n].axes])))}
RULES: look at the evidence first and find the root cause; a defect may need a rebuild of the clip or effect rather than a tweak. Improve beyond the list where you see the same weakness. If a defect is really caused by another module, say so in "requests" and do what you can on your side. Only edit ${dir} (plus your clips/playtests/NOTES). Never weaken, skip or delete tests, thresholds or budgets. Do not start stage 2/3 features. Do not imitate any existing film or game.
PROCESS: worktree /home/user/wt/${T} on branch wt/${T}: if it exists, review and finish it; else: cd /home/user/yemo_plan && flock /home/user/wt/.git.lock git worktree add -b wt/${T} /home/user/wt/${T} ${BRANCH} && ln -s ${PROJ}/node_modules /home/user/wt/${T}/wand-fps/node_modules. ${MACHINE} Temporary captures: ${PROJ}/shots/duel/tmp-${T}, deleted at the end. Compare before/after with tools/strip.mjs at the same clips the critics used; iterate until you would defend it frame by frame.
The filmed bot fight is chosen by SEED in src/duel/bot/index.js. Any change to numbers, timing or the foe changes every fight, so after merging ${BRANCH} run node tools/pickseed.mjs --jobs 2 --write (about a minute) and commit the new SEED with your work; on a merge conflict in that line take either side and run it again. If no seed is fit or duel_accept_fight fails, your change altered the fight too much: correct your change, not the limits.
Before merging: merge ${BRANCH}, npx vite build, node tools/playtest.mjs --owner duel --jobs 2 all pass, zero late programs, no console errors. Commit in Korean with exactly these trailers:
Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01NR5CTnwv6XX4mkATnira6G
then flock /home/user/wt/.git.lock sh -c 'cd /home/user/yemo_plan && git merge --no-ff --no-edit wt/${T} && (git push origin ${BRANCH} || (sleep 5; git push origin ${BRANCH}))', then remove the worktree (delete the node_modules symlink first, git worktree remove, git branch -d; never --force, -D, reset --hard, push --force).
Return the structured result in Korean; honest status per defect.`, { label: `r${R}:수정:${m}`, phase: '수정', schema: FIXED })
    log(`수정 ${m}: ${fixes[m] ? (fixes[m].merged ? '병합' : '미병합') : '중단'}`)
  }
}))

phase('회귀')
const regression = await agent(`Regression check after fix round ${R} of the duel mode, on the main checkout ${PROJ}, branch ${BRANCH} (${MACHINE}).
 1. npx vite build. 2. node tools/pickseed.mjs --jobs 3: the current SEED must be among the fit ones, else --write and commit. 3. node tools/acceptance.mjs --jobs 3 (background, about half an hour): every playtest on fresh pages, old-mode shots against shots/_oldmode_base with zero differing pixels, the single file started from file://, and the table docs/duel/measurements-stage1.md. It must exit 0.
If something fails, find the cause and fix it in a worktree /home/user/wt/duel-r${R}-reg (branch wt/duel-r${R}-reg, same commit trailers and merge procedure as the project uses: see the latest merge commits; flock /home/user/wt/.git.lock; no force operations), then run the failed parts again. Never weaken, skip or delete a test, threshold or budget.
Open requests from the fixers to consider: ${JSON.stringify(mods.flatMap((m) => ((fixes[m] && fixes[m].requests) || []).map((r) => `[${m}] ${r}`)))}
Commit the updated measurement file with the usual trailers and push. Return the structured result in Korean.`, { label: `r${R}:회귀`, phase: '회귀', schema: REG })
return { status: 'fixed', round: R, scores, missing, fixes, regression, evidence: { dir: evidence.dir, measurements: evidence.measurements, failures: evidence.failures } }
