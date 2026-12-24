// OWNER: duel/arena. Boot progress for the loading screen of index.html.
//
// window.__load(text, fraction) exists only in live mode (index.html leaves it out in capture,
// playtest and audio), so everything here is a no-op in deterministic modes. The boot runs long
// synchronous stretches: `await stage(id)` hands one painted frame to the browser first.
//
//   await stage('world')          next stage: its text and its start fraction appear
//   step('textures', 0.4)         progress inside the current stage (no yield)
const STAGES = {
  // id: [text, start, end]  (fractions follow the measured share of the boot, see NOTES.md)
  textures: ['돌과 나무의 결을 새기는 중', 0.02, 0.42],
  world: ['대도서관을 세우는 중', 0.42, 0.48],
  props: ['책장과 촛불을 놓는 중', 0.48, 0.58],
  light: ['달빛과 불빛을 드리우는 중', 0.58, 0.66],
  shaders: ['마법의 빛을 벼리는 중', 0.66, 1],
};
let current = null;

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
  show(s[0], s[1], duel);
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
  show(s[0], s[1] + (s[2] - s[1]) * Math.min(1, Math.max(0, f)));
}
