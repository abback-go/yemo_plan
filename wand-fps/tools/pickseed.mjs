#!/usr/bin/env node
// Which seed of the demonstration player makes the best film (owner: duel/bot). A change to the numbers
// of the fight, the foe or the bot changes every fight, so SEED in src/duel/bot/index.js has to be chosen again.
//   node tools/pickseed.mjs [--seeds 1-40] [--jobs 3] [--need 1] [--write]
// Plays duel_fight without drawing (about 10 s a fight). A seed is fit when he wins in 60 to 90 s, the
// pressure never rests 3 s, everything of stage 1 is in it (inventory() in src/duel/bot/fight.js) and it is
// good to watch (film() there: a calm picture, shots that hit, one whole beam, no idle hand, a clean last blow).
// Among the fit ones: the most kinds of blow and answers, no long rest, not nearly dead, the calmest picture.
// --need N stops after N fit seeds; --write puts the best one into index.js. Exit 1 if none is fit.
import fs from 'node:fs';
import path from 'node:path';
import { buildAndServe } from './lib/server.mjs';
import { launch } from './lib/browser.mjs';
import { ClipPage } from './lib/clips.mjs';
import { parseArgs, PROJECT_DIR } from './lib/env.mjs';

const a = parseArgs(), [from, to] = String(a.seeds || '1-40').split('-').map(Number), jobs = +(a.jobs || 3), need = +(a.need || Infinity);
const seeds = Array.from({ length: (to || from) - from + 1 }, (_, i) => from + i), out = [];

/** One fight, from the same rewound page as the clip, with another player. */
const play = (page, seed) => page.evaluate(async (n) => {
  const C = window.__wand.clips, ctx = C.ctx, B = ctx.duel.bot;
  await C.open('duel_fight', { vm: true });
  B.restart({ seed: n }); B.recordAt = Infinity;
  const W = B.fight.watch(ctx);
  for (let t = 1; t < 150 * 120 && !B.fight.over(ctx.duel); t++) { C.game.tick(); W.step(); if (t % 2 === 0) C.game.frame(1 / 60, false); }
  const r = W.report();
  return { ...r, saw: B.fight.inventory(r), shown: B.fight.film(r) };
}, seed);

const srv = await buildAndServe();
let k = 0;
try {
  await Promise.all(Array.from({ length: Math.min(jobs, seeds.length) }, async () => {
    const br = await launch();
    try {
      const cp = await ClipPage.open(br, srv.url, { fast: true, viewport: { width: 320, height: 180 }, texq: 0.125 });
      while (k < seeds.length && out.filter((r) => r.fit).length < need) {
        const seed = seeds[k++], r = await play(cp.page, seed), lack = Object.keys(r.saw).filter((x) => !r.saw[x]);
        cp._check();
        const why = [!r.won && '짐', (r.seconds < 60 || r.seconds > 90) && '길이', r.quiet > 3 && '공백', ...lack, ...r.shown.why].filter(Boolean);
        const score = Object.keys(r.hits).length + Object.values(r.saw).reduce((x, v) => x + Math.min(v, 4), 0) / 4 - Math.max(0, r.quiet - 2) * 3 - Math.max(0, 30 - r.low) / 5 + r.shown.score;
        out.push({ seed, fit: !why.length, score });
        console.log(`${why.length ? '--' : 'ok'} #${String(seed).padStart(2)} ${r.won ? '승' : '패'} ${r.seconds}s 공백 ${r.quiet}s 체력 ${r.low} 점수 ${score.toFixed(1)}${why.length ? ' 없음/벗어남: ' + why.join(', ') : ''}`);
      }
      await cp.close();
    } finally { await br.close(); }
  }));
} finally { await srv.close(); }
const best = out.filter((r) => r.fit).sort((x, y) => y.score - x.score || x.seed - y.seed)[0];
console.log(best ? `가장 나은 씨앗: ${best.seed} (맞는 것 ${out.filter((r) => r.fit).length}/${out.length})` : `맞는 씨앗이 없다(${out.length}개)`);
if (best && a.write) {
  const f = path.join(PROJECT_DIR, 'src', 'duel', 'bot', 'index.js'), s = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, s.replace(/(export const SEED = )\d+/, `$1${best.seed}`));
  console.log('src/duel/bot/index.js 의 SEED 를 바꿨다');
}
process.exit(best ? 0 : 1);
