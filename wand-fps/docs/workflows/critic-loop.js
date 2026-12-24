export const meta = {
  name: 'wandfps-critic-loop',
  description: 'Harsh blind critic + owner fix loop per item (max 8 critic rounds; stop when wowed or after two rounds without a score gain); coupled-visual fixes serialized',
  phases: [
    { title: 'Critic', detail: 'blind A/B critic per item per round, with reference images as quality bar' },
    { title: 'Fix', detail: 'item owner fixes critic defects in a worktree, captures the next round, merges' },
  ],
}

// args: { lane: 'V'|'S'|'W', items: [...], serialFix: bool, maxRounds: 8,
//         start: { <item>: { round, needCapture, savedCritic, history: [{round,newScore,oldScore,pref,fix}] } } }
// savedCritic: true = the critic of <round> already ran; its full result is in docs/workflows/state/<item>.json
//   (field latestCritic, written by sync-state.mjs), so skip the critic call and start with the fix.
// Get ready-made args with: node docs/workflows/sync-state.mjs --args
const A = args || {}
const ITEMS = A.items || []
const SERIAL = !!A.serialFix
const MAX_ROUNDS = A.maxRounds || 8
const START = A.start || {}
// optional pause point: stop each item after the fix of this round (default: run to the end)
const STOP_AFTER = A.stopAfterRound || Infinity

const MAIN = '/home/user/yemo_plan'
const PROJ = '/home/user/yemo_plan/wand-fps'
const SHOTS_ROOT = PROJ + '/shots'
const REVIEW_ROOT = PROJ + '/review'
const REF = PROJ + '/reference'
const BRANCH = 'cc/sleepy-meitner-qywu0l'
const STATE = PROJ + '/docs/workflows/state'

const AUDIO_SOUNDS = 'wpn_firefly_fire,wpn_starlance_fire,wpn_hailstone_fire,wpn_reload_start,exp_shockwave,eq_ward_up,eq_blink,imp_stone,imp_metal,fs_stone_walk,mv_slide,ui_hitmarker,ui_headshot,en_sentinel_roar,en_wraith_wail,en_mage_cast,amb_wind,mus_combat'

const SPEC = {
  movement: { owner: 'core', dirs: 'src/physics/, src/player/ (src/engine/, src/debug/, tools/ only if the harness truly needs it, without breaking it)', pt: 'physics,player,debug',
    fixExtra: `OWNERSHIP EXCEPTION for this item: the first-person viewmodel LOCOMOTION poses (sprint / tactical-sprint carry that stays on screen, slide cant, mantle hand plant, footstep-synced swing) belong to you, although they live in src/weapons/. Put the pose data and blending in a new file src/weapons/locomotion.js and hook it into src/weapons/viewmodel.js with as few changed lines as possible. The hand/grip owner is editing src/weapons/ (hands.js, anatomy.js, textures.js, implements.js, viewmodel.js) at the same time: never touch hand geometry, grips, finger solving, glove textures or ADS/hip placement, and when merging keep their changes. wpn_grip_contact must keep passing.`,
    refs: 'No reference image applies. Judge movement feel against your knowledge of the latest Call of Duty: sprint/tactical-sprint pacing, slide (speed curve, camera drop/roll), mantle (hands, arc, timing), lean, head-bob, FOV kick, landing dip, viewmodel sway during movement.' },
  architecture: { owner: 'world', dirs: 'src/world/', pt: 'world',
    refs: 'Interiors (cloister walk, library nave/gallery/dais): hl_grand_staircase_interior__1000058040.jpg. Exteriors (courtyard hero/gate, garth): cod_fog_exterior_silhouettes__1000058037.jpg and hl_night_fog_forest_creature__1000058039.jpg. Judge silhouette, proportion, verticality, depth layering, architectural detail density.' },
  materials: { owner: 'materials', dirs: 'src/materials/', pt: 'materials',
    refs: 'cod_dark_interior_material_detail__1000058035.jpg (material micro-detail, wear, grime) and hl_grand_staircase_interior__1000058040.jpg (stone, wood, warm interior PBR).' },
  lighting: { owner: 'lighting', dirs: 'src/lighting/', pt: 'lighting',
    refs: 'cod_night_fire_soldier__1000058036.jpg (fire light falloff, warm/cool contrast), hl_grand_staircase_interior__1000058040.jpg (warm interior candle/chandelier light), cod_fog_exterior_silhouettes__1000058037.jpg (moonlit exterior, fog backlight).' },
  sky: { owner: 'sky', dirs: 'src/sky/', pt: 'sky',
    refs: 'hl_night_fog_forest_creature__1000058039.jpg (night sky, fog layering), cod_fog_exterior_silhouettes__1000058037.jpg (atmospheric perspective, silhouettes in fog).' },
  post: { owner: 'post', dirs: 'src/render/', pt: 'render',
    refs: 'cod_night_fire_soldier__1000058036.jpg, cod_fog_exterior_silhouettes__1000058037.jpg, cod_dark_interior_material_detail__1000058035.jpg (tonemapping, exposure, contrast, bloom, colour grade, AO, AA quality).' },
  props: { owner: 'props', dirs: 'src/props/', pt: 'props',
    refs: 'hl_grand_staircase_interior__1000058040.jpg (furniture, books, candles, ornament density) and cod_dark_interior_material_detail__1000058035.jpg (clutter and prop micro-detail).' },
  weapons: { owner: 'weapons', dirs: 'src/weapons/, src/spells/', pt: 'weapons,spells',
    refs: 'No reference image applies to the viewmodel. Judge viewmodel, hands, grip, recoil, ADS, reload animation and gun feel against your knowledge of the latest Call of Duty first-person weapons (hand anatomy, glove material, finger wrap, weapon seating in the palm, sway, recoil spring, muzzle effects).',
    extra: `USER DIRECTIVE (highest priority, check every round): the right hand must grip the wand/staff correctly. The wand butt is seated INSIDE the palm and must not come out of the back of the hand. Thumb, index and middle fingers wrap around the shaft (ring and pinky curl naturally too), with no index finger extended on its own. Fingers have visible joints (knuckles, creases) and a leather-glove texture (grain, seams, stitching, joint wrinkles). Verify on the zoomed hand close-up shot (wpn_grip_closeup) and the normal first-person shots. Any failure of this directive is a CRITICAL defect.` },
  vfx: { owner: 'vfx', dirs: 'src/vfx/', pt: 'vfx',
    refs: 'hl_dungeon_creature_combat__1000058038.jpg (spell VFX energy, glow, particles) and cod_night_fire_soldier__1000058036.jpg (fire, embers, smoke, sparks).' },
  ai: { owner: 'ai', dirs: 'src/ai/', pt: 'ai',
    refs: 'hl_dungeon_creature_combat__1000058038.jpg and hl_night_fog_forest_creature__1000058039.jpg (creature/enemy model detail, silhouette, material, readability). Never reproduce their characters.' },
  hud: { owner: 'hud', dirs: 'src/hud/', pt: 'hud',
    refs: 'No reference image applies. Judge HUD layout, typography, hitmarkers, killfeed, minimap/compass, damage indicators and menus against your knowledge of the latest Call of Duty HUD (clean, minimal, legible, motion and feedback).' },
  audio: { owner: 'audio', dirs: 'src/audio/', pt: 'audio',
    refs: 'No reference image applies. Judge the spectrograms, WAV analysis and metrics against AAA shooter sound design (latest Call of Duty): punchy transients, layered bodies and tails, frequency balance, no clipping or DC, loudness consistency, distinct weapon identities.' },
  mission: { owner: 'mission', dirs: 'src/mission/', pt: 'mission',
    refs: 'Mixed: judge combat readability, pacing, set-piece staging and HUD/objective flow against latest Call of Duty campaign missions; for visuals use the closest reference among the six.' },
}

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 } return h }
const swapFor = (item, round) => (hash(item + ':' + round) >>> 3) & 1
const reviewCmd = (item, round) => `node tools/review.mjs --item ${item} --round ${round} --swap ${swapFor(item, round)} --jobs 2` + (item === 'audio' ? ` --shots ${AUDIO_SOUNDS}` : '')
const ptCmd = (item, round) => `node tools/playtest.mjs --owner ${SPEC[item].pt} --out ${REVIEW_ROOT}/${item}/r${round}/playtest.json`

const CRITIC = {
  type: 'object',
  properties: {
    preferred: { type: 'string', enum: ['A', 'B', 'tie', 'single'] },
    scoreA: { type: 'number', description: '1-10 absolute AAA scale; for single-image rounds this is the score of the single version' },
    scoreB: { type: 'number', description: '1-10; 0 when the round only has single images' },
    wowed: { type: 'boolean', description: 'true only if the better version honestly reads as a shipped AAA frame/feel (score >= 9)' },
    verdict: { type: 'string', description: 'Korean, 3-8 sentences, blunt' },
    defects: { type: 'array', items: { type: 'object', properties: {
      shot: { type: 'string' }, defect: { type: 'string' },
      measurement: { type: 'string', description: 'concrete, measurable: pixel region/coordinates, % of frame, luminance/RGB values, counts, sizes in m, ms, dB, Hz' },
      severity: { type: 'string', enum: ['critical', 'major', 'minor'] },
      suggestion: { type: 'string', description: 'actionable fix within the owner directories' },
    }, required: ['shot', 'defect', 'measurement', 'severity', 'suggestion'] } },
    strengths: { type: 'array', items: { type: 'string' } },
    references: { type: 'array', items: { type: 'object', properties: {
      shot: { type: 'string' }, reference: { type: 'string', description: 'reference file name, or "CoD knowledge"' },
      ourScore: { type: 'number' }, refScore: { type: 'number' }, gap: { type: 'string', description: 'the concrete gap in material richness / lighting / fog / VFX / detail density' },
    }, required: ['shot', 'reference', 'ourScore', 'refScore', 'gap'] } },
    referencesMissing: { type: 'boolean' },
    checklist: { type: 'array', items: { type: 'object', properties: { check: { type: 'string' }, pass: { type: 'boolean' }, evidence: { type: 'string' } }, required: ['check', 'pass', 'evidence'] } },
    captureNotes: { type: 'string', description: 'capture/playtest errors or problems, empty if none' },
  },
  required: ['preferred', 'scoreA', 'scoreB', 'wowed', 'verdict', 'defects', 'strengths', 'references', 'referencesMissing'],
}

const FIX = {
  type: 'object',
  properties: {
    merged: { type: 'boolean' },
    mergeCommit: { type: 'string' },
    captured: { type: 'boolean', description: 'true only if review.mjs captured the next round from exactly the code you merged, with zero errors' },
    summary: { type: 'string', description: 'Korean, <= 12 lines: what changed' },
    addressed: { type: 'array', items: { type: 'string' } },
    notAddressed: { type: 'array', items: { type: 'string' } },
    verification: { type: 'string', description: 'exactly what was run and the outcomes (build, playtests x/y, capture errors, lateProgramCompiles)' },
    metrics: { type: 'string', description: 'calls / triangles / programs per shot after the fix' },
    knownIssues: { type: 'array', items: { type: 'string' } },
    requests: { type: 'array', description: 'work only another owner can do', items: { type: 'object', properties: { to: { type: 'string', enum: ['core', 'world', 'materials', 'lighting', 'sky', 'post', 'props', 'weapons', 'vfx', 'ai', 'hud', 'audio', 'mission'] }, request: { type: 'string' } }, required: ['to', 'request'] } },
    requestsDone: { type: 'array', items: { type: 'string' }, description: 'ids from requests.json completed in this fix' },
  },
  required: ['merged', 'captured', 'summary', 'addressed', 'notAddressed', 'verification', 'knownIssues'],
}

function criticPrompt(item, round, needCapture) {
  const s = SPEC[item]
  const sw = swapFor(item, round)
  const capture = `
STEP 0 — CAPTURE (${needCapture ? 'REQUIRED this round' : 'only if ' + REVIEW_ROOT + '/' + item + '/r' + round + '/ is missing or has no shot folders; otherwise skip it'}): create a detached temporary worktree and capture there:
  cd ${MAIN} && flock /home/user/wt/.git.lock git worktree add --detach /home/user/wt/crit-${item}-r${round} ${BRANCH} && ln -s ${PROJ}/node_modules /home/user/wt/crit-${item}-r${round}/wand-fps/node_modules
  cd /home/user/wt/crit-${item}-r${round}/wand-fps && ${reviewCmd(item, round)}
${s.pt && ['movement', 'weapons', 'ai', 'mission'].includes(item) ? `  then: ${ptCmd(item, round)}\n` : ''}  Use only the JSON it prints for paths/errors/metrics. If a shot errors, record it in captureNotes and judge the rest. Afterwards remove the worktree: cd ${MAIN} && flock /home/user/wt/.git.lock git worktree remove /home/user/wt/crit-${item}-r${round}
  (If the worktree path already exists from an interrupted attempt, remove it the same way first.)`
  return `You are an independent, HARSH critic for "wand-fps" (잿빛 첨탑), an original-IP first-person shooter set in a moonlit gothic school of wizardry, built with Three.js. Every texture, mesh, animation and sound is procedural. Your job: decide honestly whether item "${item}" is at AAA quality, and name concrete, measurable defects. The quality bar: the latest Call of Duty for rendering, gunplay feel, viewmodel/hands/recoil, HUD and combat pacing; Hogwarts Legacy for castle environment art. Do not be kind. Do not inflate scores. A 10 means indistinguishable from a shipped frame of those games at a similar distance; 8 = convincing AA/high-end indie; 6 = decent but obviously not AAA; 4 = dated or crude; 2 = programmer art. You do not write or change any code.

ITEM: ${item} (owner: ${s.owner}). CRITIC ROUND ${round} of at most ${MAX_ROUNDS}.
${capture}

WHAT TO READ (use the Read tool on PNGs):
- ${REVIEW_ROOT}/${item}/r${round}/<shot>/ — for each shot either A.png + B.png + pair.png (pair = A left, B right) — two versions of the same shot, order unknown to you — or single.png (only one version exists).${item === 'audio' ? ' For audio each "shot" is a sound: the PNG is a spectrogram (log frequency 30 Hz..24 kHz bottom-to-top, time left-to-right, -90..0 dBFS colour; NOTE: the colour map saturates to white above about -48 dBFS, so analyse the WAV files yourself with a small node or python script for envelope, crest factor, spectral balance, tail length); A.wav/B.wav or single.wav and metrics.json are next to it.' : ''}
- Multi-frame sequences appear as contact sheets (frames left to right).
${['movement', 'weapons', 'ai', 'mission'].includes(item) ? `- ${REVIEW_ROOT}/${item}/r${round}/playtest.json if present: measured numbers from scripted playtests (speeds, timings, damage, AI behaviour). Judge them against latest-CoD expectations.\n` : ''}- Reference images (quality bar only), absolute path ${REF}/ . Closest for this item: ${s.refs}
  If the reference directory or a file is missing, set referencesMissing=true and continue with your knowledge.

REFERENCE RULES (from the project owner, binding): the references are official marketing frames with third-person or cinematic cameras, while our game is first-person. Treat them as a quality bar, not blind pairs: ignore their camera angle, framing, depth of field, time of day and characters. Never suggest changing our first-person camera or adding a visible player body. Compare only material richness, lighting, fog, VFX and detail density at similar distances. For each of our shots, read the closest reference next to it and score both 1-10 (fill "references"). Never suggest reproducing any crest, heraldry, architecture or character from them, and never suggest using them as textures.

BLINDNESS RULES: do NOT read ${SHOTS_ROOT}/ (except through the review JSON printed by the tool), any .blind.json, anything under ${PROJ}/docs/ (it holds earlier scores), git log/diff/show/blame, commit messages, NOTES.md change logs, file timestamps, or source code. Judge only what is on screen / in the audio and the playtest numbers.

${s.extra ? s.extra + '\n\n' : ''}OUTPUT:
- preferred: 'A' or 'B' (which version is better overall), 'tie', or 'single' when there are only single images (then scoreA = its score, scoreB = 0).
- scoreA / scoreB on the absolute scale above. wowed = true only if the better version genuinely reads as shipped AAA (>= 9); be stingy.
- defects: the 6-14 most important problems, ranked by impact, each with a concrete measurement (pixel coordinates or regions in the 1280x720 frame, % of frame, luminance or RGB values, counts, approximate sizes in metres, timings in ms, levels in dB, Hz). Severity critical/major/minor. Give an actionable suggestion an engineer can implement procedurally within ${s.dirs}.
- strengths: what must be kept.
- checklist: ${s.extra ? 'one entry per requirement of the USER DIRECTIVE above, plus' : ''} any hard requirement you verified (pass/fail with evidence).
- Write every text field (defect, suggestion, strengths, evidence, gap, verdict) in Korean; keep shot names, numbers and units as they are. Verdict: blunt.`
}

function fixPrompt(item, round, critic, history) {
  const s = SPEC[item]
  const T = `${item}-r${round}`
  const next = round + 1
  const sw = swapFor(item, round)
  let comparison = ''
  if (critic.preferred === 'mapped') {
    const e = critic.entry
    comparison = `Blind comparison this round: previous version scored ${e.oldScore}, current (merged) version scored ${e.newScore}; critic preferred: ${e.pref === 'new' ? 'NEW (current)' : e.pref === 'old' ? 'PREVIOUS' : 'tie'}.` + (e.pref === 'old' || e.newScore < e.oldScore ? ' THE CRITIC JUDGED THE CURRENT VERSION WORSE THAN THE PREVIOUS ONE: first find what regressed and rework it, then address the defects.' : '') + ` In the file, A = ${sw ? 'current' : 'previous'} and B = ${sw ? 'previous' : 'current'}.`
  } else if (critic.preferred !== 'single' && critic.scoreB > 0) {
    const newScore = sw ? critic.scoreA : critic.scoreB, oldScore = sw ? critic.scoreB : critic.scoreA
    const pref = critic.preferred === 'tie' ? 'tie' : ((critic.preferred === 'A') === (sw === 1) ? 'NEW (current)' : 'PREVIOUS')
    comparison = `Blind comparison this round: previous version scored ${oldScore}, current (merged) version scored ${newScore}; critic preferred: ${pref}.` +
      (pref === 'PREVIOUS' || newScore < oldScore ? ' THE CRITIC JUDGED THE CURRENT VERSION WORSE THAN THE PREVIOUS ONE: first find what regressed since the previous round (git log/diff of your directories; other owners may also have changed things) and revert or rework it, then address the defects.' : '')
  } else {
    comparison = `First critic round: current version scored ${critic.scoreA}.`
  }
  const hist = history.map((h) => `r${h.round}: new=${h.newScore}${h.oldScore != null ? ` old=${h.oldScore}` : ''} pref=${h.pref}${h.fix ? ` | fix merged=${h.fix.merged}` : ''}`).join('\n')
  const defects = (critic.defects || []).map((d, i) => `${i + 1}. [${d.severity}] (${d.shot}) ${d.defect} — measured: ${d.measurement} — suggestion: ${d.suggestion}`).join('\n')
  const refs = (critic.references || []).map((r) => `- ${r.shot} vs ${r.reference}: ours ${r.ourScore} / ref ${r.refScore} — ${r.gap}`).join('\n')
  const saved = !!critic.fromFile
  const checks = (critic.checklist || []).map((c) => `- ${c.pass ? 'PASS' : 'FAIL'}: ${c.check} — ${c.evidence}`).join('\n')
  return `You are the owner of item "${item}" (owner "${s.owner}") on "wand-fps" (잿빛 첨탑): an ORIGINAL-IP first-person shooter in a moonlit gothic school of wizardry, guns are wands/staves. Three.js 0.187.0 + WebGL2 + Vite; everything procedural (no asset files, only runtime dependency three). Main checkout ${PROJ}, branch ${BRANCH}. The project owner already answered all questions and approved this process: do NOT ask questions; decide, record decisions in your NOTES.md, finish. (The CLAUDE.md "ask until 95% confident" rule is satisfied by the orchestrator.) Commit messages and NOTES.md in Korean, identifiers in English, all in-game text in Korean.

READ FIRST: ${PROJ}/ARCHITECTURE.md (binding contract: R1-R12, ownership §2, interfaces §3, events §4, harness §5, budgets §6 (<=450 draw calls, <=2.5M triangles, <=90 programs, lateProgramCompiles 0), lore §7, process §8, reference rules §9) and your own ${s.dirs} NOTES.md.

QUALITY BAR: AAA — latest Call of Duty (rendering, gunplay feel, viewmodel, HUD, combat pacing), Hogwarts Legacy (castle environment art). A harsh independent critic just reviewed your item. This is improvement round ${round}: make the biggest visible/audible/feel gains you can, ambitiously, not cosmetic tweaks.

=== CRITIC VERDICT (round ${round}) ===
${comparison}
${saved ? `THE FULL CRITIC RESULT IS IN A FILE: Read ${critic.fromFile} now (JSON). Its field "latestCritic" holds the round-${round} verdict, every defect with its measurement and suggestion, the strengths to keep, the reference gaps and the checklist. Work through ALL of them.` : `Verdict: ${critic.verdict}`}
Defects (ranked):
${saved ? '(in the file above)' : defects || '(none)'}
Strengths to keep: ${saved ? '(in the file above)' : (critic.strengths || []).join(' | ') || '(none)'}
Reference gaps:
${saved ? '(in the file above)' : refs || '(none)'}
${checks ? 'Checklist:\n' + checks + '\n' : ''}${s.extra ? '\n' + s.extra + '\n' : ''}${s.fixExtra ? '\n' + s.fixExtra + '\n' : ''}
Score history:
${hist || '(first round)'}

REQUESTS FROM OTHER OWNERS: Read ${STATE}/requests.json. For entries with "to" = "${s.owner}" or "${item}" and "done": false, do the ones that visibly help this round and list their ids in requestsDone. If a critical or major defect of yours can only be fixed in another owner's code, do not edit their code: add it to "requests" ({to, request}, Korean, concrete), and do what you can on your side.

INTEGRITY (from the project owner, binding): the goal is a better game, not a better number. Never weaken, skip, delete or loosen a playtest scenario, threshold or budget; never remove a shot, and never move a shot camera, crop, darken or blur a shot to hide a defect (reframing a shot whose subject is blocked is allowed: say so in knownIssues); never edit tools/, docs/ or anything the critic reads. If a scenario fails, fix the game. If a scenario's expected number is genuinely obsolete because the critic asked for a different behaviour, update it to an equally strict check of the new behaviour and report exactly that in knownIssues.

REFERENCE RULES (binding): reference images in ${PROJ}/reference/ may be viewed only as a quality bar for material richness, lighting, fog, VFX and detail density. Never copy any crest, heraldry, architecture or character from them, never use them as textures, never change the first-person camera or add a visible player body.

PROCESS (mandatory):
 1. Worktree: T=${T}; if /home/user/wt/$T already exists (an interrupted, never verified attempt by an earlier session), use it as an untrusted head start: review git status, git diff and git log ${BRANCH}..HEAD critically against the critic result, keep only what is good, commit it, git -C /home/user/wt/$T/wand-fps merge --no-edit ${BRANCH}. Otherwise: cd ${MAIN} && flock /home/user/wt/.git.lock git worktree add -b wt/$T /home/user/wt/$T ${BRANCH} && ln -s ${PROJ}/node_modules /home/user/wt/$T/wand-fps/node_modules . Work ONLY in /home/user/wt/$T/wand-fps. Never edit the main checkout.
 2. Touch only ${s.dirs} (plus your shots.js / playtest.js / NOTES.md there). If another owner's code blocks a fix, work around it inside your own code and say so in knownIssues.
 3. Iterate: implement, then capture your shots to a scratch dir (node tools/capture.mjs --items ${item === 'audio' ? 'audio' : item} --out ${SHOTS_ROOT}/${item}/tmp-$T --jobs 2${item === 'audio' ? '; for audio use node tools/audio.mjs --sounds <names> --out <dir>' : ''}), LOOK at the results with Read, compare against the critic's defects and the quality bar, and iterate until the defects are really fixed. Delete the scratch dir afterwards.
 4. Verify: npx vite build succeeds; node tools/playtest.mjs --jobs 3 passes every scenario (everyone's; --jobs runs pages in parallel and does not change results); capture has zero errors and lateProgramCompiles 0; budgets §6 not made worse.
 5. Commit in the worktree (Korean message ending with exactly these two lines):
    Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
    Claude-Session: https://claude.ai/code/session_01NR5CTnwv6XX4mkATnira6G
 6. Next-round capture from EXACTLY the code you will merge: git -C /home/user/wt/$T merge --no-edit ${BRANCH} (resolve conflicts in favour of your own files, keep others' changes; re-run build if anything merged), then in /home/user/wt/$T/wand-fps run: ${reviewCmd(item, next)}
    It must report zero errors (fix and repeat otherwise).${['movement', 'weapons', 'ai', 'mission'].includes(item) ? ` Then run: ${ptCmd(item, next)}` : ''} Do not open or edit anything under ${REVIEW_ROOT}/${item}/r${next}/ by hand and never read .blind.json.
 7. Merge + push under the lock: flock /home/user/wt/.git.lock sh -c 'cd ${MAIN} && git merge --no-ff --no-edit wt/'$T' && (git push origin ${BRANCH} || (sleep 5; git push origin ${BRANCH}))'
    If the branch moved since step 6 (commits that touch only wand-fps/docs/ do not count as moved) and the merge is not a clean merge of only your files, redo step 6 after merging, so the capture matches the merged code.
 8. Cleanup: cd ${MAIN} && flock /home/user/wt/.git.lock sh -c 'git worktree remove /home/user/wt/'$T' && git branch -d wt/'$T
    No --force, no reset --hard, no branch -D, no push --force.
 9. If you cannot merge, delete ${SHOTS_ROOT}/${item}/r${next} and ${REVIEW_ROOT}/${item}/r${next} if you created them, and report merged=false, captured=false.
Use Context7 (mcp__Context7__query-docs, libraryId "/mrdoob/three.js") when unsure about a three.js API. Do not install npm packages. Determinism: ctx.time and ctx.rng only; never change the number of lights after boot; create materials at boot and prewarm.

Final answer: the structured result. Be honest about what is not fixed or not verified.`
}

let fixChain = Promise.resolve()
const withLock = (fn) => { const p = fixChain.then(fn, fn); fixChain = p.then(() => {}, () => {}); return p }
// one retry: a transient agent death must not end an item (a usage limit fails twice at once, which is harmless)
const agentRetry = async (prompt, opts) => (await agent(prompt, opts)) || (await agent(prompt, opts))

// Stop rule from the project owner: end an item when its score did not rise in two rounds in a row.
// Keep in sync with stagnated() in sync-state.mjs.
const stagnated = (h) => { const n = h.length; return n >= 3 && h[n - 1].newScore <= h[n - 2].newScore && h[n - 2].newScore <= h[n - 3].newScore }

async function runItem(item) {
  const st = START[item] || {}
  let round = st.round || 1
  let needCapture = st.needCapture !== undefined ? st.needCapture : true
  let savedCritic = !!st.savedCritic
  const history = st.history ? st.history.slice() : []
  let status = 'max-rounds'
  while (round <= MAX_ROUNDS) {
    let critic, entry
    if (savedCritic) {
      savedCritic = false
      entry = history.find((h) => h.round === round)
      if (!entry) { log(`${item}: savedCritic without a history entry for r${round}`); return { item, status: 'bad-args' } }
      critic = { fromFile: `${STATE}/${item}.json`, preferred: entry.pref === 'single' ? 'single' : 'mapped', scoreA: entry.newScore, scoreB: 0, entry }
      log(`${item} r${round}: using the saved critic (score ${entry.newScore})`)
    } else {
      critic = await agentRetry(criticPrompt(item, round, needCapture), { label: `critic:${item}:r${round}`, phase: 'Critic', schema: CRITIC })
      if (!critic) { status = `stopped-at-critic-r${round}`; log(`${item} r${round}: critic failed — stopping this item`); return { item, status } }
      const sw = swapFor(item, round)
      const single = critic.preferred === 'single' || !(critic.scoreB > 0)
      const newScore = single ? critic.scoreA : (sw ? critic.scoreA : critic.scoreB)
      const oldScore = single ? null : (sw ? critic.scoreB : critic.scoreA)
      const pref = critic.preferred === 'single' ? 'single' : critic.preferred === 'tie' ? 'tie' : ((critic.preferred === 'A') === (sw === 1) ? 'new' : 'old')
      entry = { round, newScore, oldScore, pref }
      history.push(entry)
      log(`${item} r${round}: new=${newScore}${oldScore != null ? ` old=${oldScore}` : ''} pref=${pref} wowed=${critic.wowed}${critic.referencesMissing ? ' (REFERENCES MISSING)' : ''}`)
      const checklistFail = (critic.checklist || []).some((c) => !c.pass)
      if (critic.wowed && newScore >= 9 && !checklistFail) { status = `wowed-r${round}`; break }
      if (stagnated(history)) { status = `stagnated-r${round}`; log(`${item}: no score gain in two rounds in a row — done`); break }
      if (round >= MAX_ROUNDS) { status = 'max-rounds'; break }
    }
    const runFix = (n) => agentRetry(fixPrompt(item, round, critic, history) + (n ? `\n\nNOTE: a previous attempt at this same fix ended without a merge. Finish it: the worktree may still exist.` : ''), { label: `fix:${item}:r${round}`, phase: 'Fix', schema: FIX })
    let fix = null
    for (let n = 0; n < 2 && !(fix && fix.merged); n++) {
      fix = SERIAL ? await withLock(() => runFix(n)) : await runFix(n)
      if (!fix) { status = `stopped-at-fix-r${round}`; log(`${item} r${round}: fix failed — stopping this item`); return { item, status } }
      log(`${item} r${round} fix: merged=${fix.merged} captured=${fix.captured}`)
    }
    if (!fix.merged) { status = `unmerged-fix-r${round}`; return { item, status } }
    entry.fix = { merged: true }
    needCapture = !fix.captured
    if (round >= STOP_AFTER) { status = `paused-after-fix-r${round}`; return { item, status } }
    round += 1
  }
  return { item, status, scores: history.map((h) => h.newScore) }
}

phase('Critic')
const out = await Promise.all(ITEMS.map((it) => runItem(it)))
return { lane: A.lane, results: out }
