// Harness self-test shots (owner: harness). Subsystem shots live in
// src/<system>/shots.js — see ARCHITECTURE.md §5.
export default [
  {
    name: 'harness_selftest',
    items: ['harness'],
    desc: 'Harness determinism self-test: test plaza, scripted walk + look.',
    frames: 40,
    renderFrames: 1,
    setup(ctx) {
      const c = ctx.world.cameras.test_overview;
      ctx.player.teleport(c.position.clone().setY(0), c.yaw, c.pitch);
    },
    script(tick, s) {
      s.hold('forward', tick < 40);
      if (tick > 20 && tick < 60) s.look(2, 0);
    },
  },
  {
    name: 'harness_sequence',
    items: ['harness'],
    desc: 'Harness multi-frame capture self-test.',
    frames: 30,
    captureFrames: [0, 14, 29],
    setup(ctx) {
      const c = ctx.world.cameras.test_overview;
      ctx.player.teleport(c.position.clone().setY(0), c.yaw, c.pitch);
    },
    script(tick, s) { s.hold('left', true); },
  },
];
