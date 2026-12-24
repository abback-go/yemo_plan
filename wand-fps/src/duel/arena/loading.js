// OWNER: duel/arena. Boot progress for the loading screen of index.html.
//
// window.__load(text, fraction) exists only in live mode (index.html leaves it out in capture,
// playtest and audio), so everything here is a no-op in deterministic modes. The boot runs long
// synchronous stretches: `await stage(id)` hands one painted frame to the browser first.
//
//   await stage('world')          next stage: its text and its start fraction appear
//   step('textures', 0.4)         progress inside the current stage (no yield)
const STAGES = {
  // id: [text, [start, end] in a duel, [start, end] otherwise, seconds it blocks the page]  (measured shares of the boot; a duel
  // paints its textures behind the other stages and only waits for the rest of them)
  textures: ['돌과 나무의 결을 새기는 중', [0.5, 0.54], [0.02, 0.42]],
  world: ['대도서관을 세우는 중', [0.02, 0.1], [0.42, 0.48], 2],
  props: ['책장과 촛불을 놓는 중', [0.1, 0.5], [0.48, 0.58], 6],
  light: ['달빛과 불빛을 드리우는 중', [0.54, 0.6], [0.58, 0.66], 2],
  shaders: ['마법의 빛을 벼리는 중', [0.6, 1], [0.66, 1]],
};
let current = null, share = 2;

const nextPaint = () => new Promise((resolve) => {
  let done = false;
  const go = () => { if (!done) { done = true; resolve(); } };
  requestAnimationFrame(() => setTimeout(go, 0));
  setTimeout(go, 120);                       // (a hidden tab gets no animation frames)
});

export async function stage(id, duel) {
  const show = typeof window !== 'undefined' && window.__load;
  if (!show) return;
  const s = STAGES[id];
  if (!s) return;
  current = id;
  if (duel !== undefined) share = duel ? 1 : 2;
  const [from, to] = s[share];
  show(s[0], from, duel, s[3] ? [from + (to - from) * 0.85, s[3]] : undefined);
  await nextPaint();
}

/** While the graphics card compiles in the background: the share of programs that are ready. */
export function watchPrograms(renderer, booting) {
  if (typeof window === 'undefined' || !window.__load) return;
  (function poll() {
    if (!booting()) return;
    const list = renderer.info.programs;
    let n = 0;
    for (const p of list) if (p.isReady()) n++;
    step('shaders', 0.92 * n / Math.max(40, list.length));
    setTimeout(poll, 120);
  })();
}

export function step(id, f) {
  const show = typeof window !== 'undefined' && window.__load;
  if (!show || id !== current) return;
  const s = STAGES[id];
  show(s[0], s[share][0] + (s[share][1] - s[share][0]) * Math.min(1, Math.max(0, f)));
}
