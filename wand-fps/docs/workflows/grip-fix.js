export const meta = {
  name: 'wandfps-grip-fix',
  description: 'Top-priority user directive: fix the right-hand wand/staff grip (palm seating, finger wrap, knuckles, glove texture) with a zoomed hand close-up, verified by an independent critic',
  phases: [
    { title: 'Fix', detail: 'weapons owner rebuilds the right-hand grip + adds wpn_grip_closeup' },
    { title: 'Check', detail: 'independent hand critic on zoomed captures of the merged code' },
  ],
}

const MAIN = '/home/user/yemo_plan'
const PROJ = '/home/user/yemo_plan/wand-fps'
const BRANCH = 'cc/sleepy-meitner-qywu0l'
const MAX = 3

const DIRECTIVE = `USER DIRECTIVE (the project owner's own words, translated): "The right-hand grip on the wand is wrong. The wand sticks out of the back of the hand, the index finger is extended on its own, and the fingers don't wrap around the wand. Fix it first: put the wand butt inside the palm, wrap it with thumb, index and middle finger, and give the fingers joints and a glove texture. Check it with a zoomed capture of the hand."
The orchestrator confirmed on wpn_firefly_idle: the wand shaft emerges from the BACK of the right hand, the index finger points along the wand separately, the other fingers do not close around the shaft, and both hands read as smooth wooden mannequin hands (no knuckles, no glove detail).
REQUIREMENTS (all must pass):
 R1. The wand butt (and the staff shaft for starlance) is seated INSIDE the palm: the shaft passes through the closed fist, between palm and curled fingers, entering at the thumb/index side and exiting at the pinky heel. It never pierces or emerges from the back of the hand, the knuckles or the wrist.
 R2. Thumb, index and middle fingers wrap around the shaft: the index finger curls around it (no separately extended index finger); the thumb closes over or along the shaft; ring and pinky also curl (power grip). Fingertips touch the shaft with no visible gap > ~2 mm and no interpenetration through the shaft.
 R3. Fingers have anatomically segmented joints: three phalanges per finger (two for the thumb) with visible knuckle bumps, flexion creases and tapering, plus palm mass (thenar/hypothenar) — not capsules or sausages.
 R4. Leather glove material: visible grain, panel seams with stitching, wrinkles/creases at the joints, wear at the knuckles and fingertips, a cuff where the glove meets the robe sleeve. Procedural textures only (normal + roughness + albedo).
 R5. The grip holds in every state: idle, fire (recoil), ADS (starlance), reload channelling, sprint, equipment throws. The left-hand casting pose keeps the same glove/finger quality.
 R6. Quality bar: the latest Call of Duty first-person hands (weapon seated firmly in a believable grip, readable silhouette, glove material detail at close range).`

const FIXR = {
  type: 'object',
  properties: {
    merged: { type: 'boolean' }, mergeCommit: { type: 'string' },
    summary: { type: 'string', description: 'Korean, <= 12 lines' },
    closeupShot: { type: 'string', description: 'name of the zoomed hand shot and how its cameras are placed' },
    verification: { type: 'string' }, metrics: { type: 'string' },
    knownIssues: { type: 'array', items: { type: 'string' } },
  },
  required: ['merged', 'summary', 'closeupShot', 'verification', 'knownIssues'],
}
const CHECK = {
  type: 'object',
  properties: {
    pass: { type: 'boolean', description: 'true only if every requirement R1-R6 passes' },
    handScore: { type: 'number', description: '1-10 vs latest CoD first-person hands' },
    checklist: { type: 'array', items: { type: 'object', properties: { req: { type: 'string' }, pass: { type: 'boolean' }, evidence: { type: 'string' } }, required: ['req', 'pass', 'evidence'] } },
    defects: { type: 'array', items: { type: 'object', properties: { shot: { type: 'string' }, defect: { type: 'string' }, measurement: { type: 'string' }, severity: { type: 'string', enum: ['critical', 'major', 'minor'] }, suggestion: { type: 'string' } }, required: ['shot', 'defect', 'measurement', 'severity', 'suggestion'] } },
    capturedDir: { type: 'string' },
    verdict: { type: 'string', description: 'Korean, blunt' },
  },
  required: ['pass', 'handScore', 'checklist', 'defects', 'capturedDir', 'verdict'],
}

function fixPrompt(i, prev) {
  const T = `weapons-grip${i}`
  const prevTxt = prev ? `\n=== PREVIOUS ATTEMPT WAS REJECTED BY THE INDEPENDENT HAND CRITIC (hand score ${prev.handScore}) ===\n${prev.verdict}\n${prev.checklist.map((c) => `- ${c.pass ? 'PASS' : 'FAIL'} ${c.req}: ${c.evidence}`).join('\n')}\nDefects:\n${prev.defects.map((d, k) => `${k + 1}. [${d.severity}] (${d.shot}) ${d.defect} — measured: ${d.measurement} — suggestion: ${d.suggestion}`).join('\n')}\nThe critic's close-up captures are in ${prev.capturedDir} (Read them).\n` : ''
  return `You are the owner of the "weapons" item (src/weapons/, src/spells/) on "wand-fps" (잿빛 첨탑): an ORIGINAL-IP first-person shooter in a moonlit gothic school of wizardry where guns are wands/staves; Three.js 0.187.0 + WebGL2 + Vite, everything procedural (no asset files; the only runtime dependency is three). Main checkout ${PROJ}, branch ${BRANCH}. The project owner already approved this work: do NOT ask questions; decide, record decisions in src/weapons/NOTES.md, finish. (The CLAUDE.md "ask until 95% confident" rule is satisfied by the orchestrator.) Korean commit messages/NOTES, English identifiers, Korean in-game text.

READ FIRST: ${PROJ}/ARCHITECTURE.md (R1-R12, §3.weapons, budgets §6) and src/weapons/NOTES.md, then the viewmodel/hand code (the hand rig, finger poses, grip sockets, wand/staff/focus attachment, glove material).

THIS IS THE TOP-PRIORITY FIX of the improvement phase. Rebuild the right-hand grip properly (not a cosmetic tweak):
${DIRECTIVE}
${prevTxt}
Implementation guidance (your call on details): a proper procedural hand rig — palm mesh with thenar/hypothenar mass, per-finger 3-phalanx chains (thumb: metacarpal + 2 phalanges) built from tapered, rounded segments with knuckle bulges and smooth joint blending or a skinned mesh, posed by joint angles; a grip socket defined in the palm so the shaft axis runs through the fist (check by sampling the shaft line against the palm/finger volumes: no segment of the shaft may be outside the fist on the back-of-hand side); finger curl solved so each fingertip/pad meets the shaft radius (simple analytic IK per finger around a cylinder); one grip definition per weapon (firefly wand thin shaft ~1.2-1.6 cm, starlance staff thicker, hailstone focus gauntlet as appropriate) used by every animation state. Glove: procedural leather (grain noise normal, seam lines + stitch dots along finger sides and the back of the hand, joint crease wrinkles, knuckle wear in roughness/albedo, cuff). Keep draw calls / programs within ARCHITECTURE §6 (do not add new shader programs if avoidable; reuse materials).

ZOOMED VERIFICATION SHOT (required): add "wpn_grip_closeup" (items ['weapons']) to src/weapons/shots.js: a multi-frame capture (captureFrames, so the harness makes a contact sheet) of the right hand holding the firefly wand from at least 4 close camera angles — (1) side view from the right (thumb side), (2) from below/palm side, (3) from the back of the hand, (4) three-quarter front — framed so the hand fills most of the frame, lit clearly (you may add lookdev lighting inside the viewmodel scene for this shot only, without changing the light count after boot: reuse existing lights), plus (5) the starlance grip close-up. Use the viewmodel debugView hook or a dedicated debug camera; the normal first-person camera must stay unchanged.

PROCESS (mandatory):
 1. Worktree: T=${T}; if /home/user/wt/$T exists, reuse it (inspect git status/diff, keep what is good, merge the latest ${BRANCH}). Otherwise: cd ${MAIN} && flock /home/user/wt/.git.lock git worktree add -b wt/$T /home/user/wt/$T ${BRANCH} && ln -s ${PROJ}/node_modules /home/user/wt/$T/wand-fps/node_modules . Work ONLY in /home/user/wt/$T/wand-fps.
 2. Iterate: node tools/capture.mjs --shots wpn_grip_closeup,wpn_firefly_idle,wpn_firefly_fire_seq,wpn_starlance_ads,wpn_reload_seq,wpn_hailstone_fire_seq,wpn_equipment_seq --out ${PROJ}/shots/weapons/tmp-$T --jobs 2 ; Read every PNG and judge R1-R6 yourself, harshly; iterate until all pass. Delete the tmp dir when done.
 3. Verify: npx vite build; node tools/playtest.mjs (all scenarios pass); capture zero errors and lateProgramCompiles 0.
 4. Commit (Korean message ending with exactly):
    Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
    Claude-Session: https://claude.ai/code/session_01NR5CTnwv6XX4mkATnira6G
 5. Merge + push under the lock: flock /home/user/wt/.git.lock sh -c 'cd ${MAIN} && git merge --no-ff --no-edit wt/'$T' && (git push origin ${BRANCH} || (sleep 5; git push origin ${BRANCH}))'
 6. Cleanup: cd ${MAIN} && flock /home/user/wt/.git.lock sh -c 'git worktree remove /home/user/wt/'$T' && git branch -d wt/'$T'
    No --force, no reset --hard, no branch -D, no push --force. Touch only src/weapons/ and src/spells/.
Use Context7 (mcp__Context7__query-docs, libraryId "/mrdoob/three.js") when unsure about a three.js API. Do not install npm packages.
Final answer: the structured result; be honest about anything not done or not verified.`
}

function checkPrompt(i) {
  const dir = `${PROJ}/shots/weapons/grip-check-${i}`
  return `You are an independent, HARSH reviewer of first-person hands for "wand-fps" (Three.js, everything procedural). You do not change code. Judge only what is on screen, against the latest Call of Duty first-person hands.
${DIRECTIVE}

STEPS:
 1. Capture the merged code in a detached temporary worktree:
    cd ${MAIN} && flock /home/user/wt/.git.lock git worktree add --detach /home/user/wt/gripcheck-${i} ${BRANCH} && ln -s ${PROJ}/node_modules /home/user/wt/gripcheck-${i}/wand-fps/node_modules
    cd /home/user/wt/gripcheck-${i}/wand-fps && rm -rf ${dir} && node tools/capture.mjs --shots wpn_grip_closeup,wpn_firefly_idle,wpn_firefly_fire_seq,wpn_starlance_ads,wpn_reload_seq,wpn_hailstone_fire_seq --out ${dir} --jobs 2 --timeout 1200000
    then: cd ${MAIN} && flock /home/user/wt/.git.lock git worktree remove /home/user/wt/gripcheck-${i}
    (If that worktree path already exists from an interrupted attempt, remove it first the same way.)
 2. Read every PNG in ${dir} (contact sheets *__sheet.png and also the individual close-up frames *__f*.png at full size). Do not read source code or git history.
 3. For each requirement R1-R6 decide pass/fail with concrete visual evidence (pixel coordinates/regions in the 1280x720 frame, which finger, gap sizes, where the shaft enters/exits the fist). pass = true only if ALL of R1-R6 pass. handScore 1-10 vs latest CoD hands (8 = convincing, 10 = shipped AAA). List concrete measurable defects with actionable suggestions. capturedDir = ${dir}. Verdict in Korean.`
}

const rounds = []
let prev = null
let final = null
for (let i = 1; i <= MAX; i++) {
  phase('Fix')
  const fix = await agent(fixPrompt(i, prev), { label: `grip:fix${i}`, phase: 'Fix', schema: FIXR })
  if (!fix) { log(`grip fix ${i} failed`); rounds.push({ i, fix: null }); break }
  log(`grip fix ${i}: merged=${fix.merged}`)
  if (!fix.merged) { rounds.push({ i, fix }); continue }
  phase('Check')
  const chk = await agent(checkPrompt(i), { label: `grip:check${i}`, phase: 'Check', schema: CHECK })
  rounds.push({ i, fix, check: chk })
  if (!chk) { log(`grip check ${i} failed`); break }
  log(`grip check ${i}: pass=${chk.pass} handScore=${chk.handScore}`)
  final = chk
  if (chk.pass) break
  prev = chk
}
return { passed: !!(final && final.pass), final, rounds }
