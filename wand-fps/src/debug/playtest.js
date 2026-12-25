// Harness self-test scenario (owner: harness).
export default [
  {
    name: 'harness_walk',
    desc: 'Player walks forward 1 s and jumps; checks displacement and landing.',
    maxTicks: 240,
    setup(ctx) { ctx.player.teleport(ctx.world.playerStart.position.clone(), 0, 0); },
    script(tick, s) { s.hold('forward', tick < 120); if (tick === 130) s.tap('jump'); },
    assert(ctx) {
      const p = ctx.player;
      return [
        { name: 'moved forward', pass: p.position.z < 5, detail: `z=${p.position.z.toFixed(2)}` },
        { name: 'grounded after jump', pass: p.grounded, detail: `y=${p.position.y.toFixed(2)}` },
      ];
    },
  },
];
