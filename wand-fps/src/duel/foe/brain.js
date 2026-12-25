// OWNER: duel/foe. What he wants. Attacks come in an unbroken rhythm of rests (0.5 .. 1.3 s) and
// blows; the choice weighs distance, what he did last and what the player keeps doing:
//   aims long at him          he rushes, or throws
//   stands still              he stops waiting
//   peppers him from afar     he closes in
//   hugs him                  he springs back to make room for the blade, and starts something else from range
// He never starts anything while another blow is in the air, never three times the same, and he waits
// a moment for a player who is looking the other way.
import { clamp, wrapA } from '../../ai/kit/rig.js';
import { ATTACKS, FOE } from './tuning.js';

const TICK = 1 / 120;

export function createBrain(ctx, duel, B) {
  const { body, attacks, rng } = B;
  const S = { rest: 0.6, since: 0, hist: [], still: 0, aim: 0, ranged: 0, dir: 1, dirT: 0, want: 5, hop: 0, held: 0, crowd: 0, hopT: 9, tied: 0, quiet: 0, hush: 0 };
  const P = () => ctx.player;

  const rest = () => { const [a, b] = B.e.health < FOE.health * 0.45 ? FOE.gapPressed : FOE.gap; return rng.float(a, b); };
  /** How much he feels like each attack. d: only what reaches from there (null: anywhere, he will walk). */
  function weigh(d, off) {
    const [l1, l2] = [S.hist[S.hist.length - 1], S.hist[S.hist.length - 2]], w = {};
    for (const id in ATTACKS) {
      const [a, b] = ATTACKS[id].range;
      if (d !== null && (d < a || d > b)) { w[id] = 0; continue; }
      let k = { dash: 1.1, combo: 1.35, shards: 1, beam: 0.85 }[id];
      // what he has not done for a while grows on him
      const ago = S.hist.length - 1 - S.hist.lastIndexOf(id);
      k *= 0.7 + 0.15 * Math.min(5, ago);
      if (l1 === id) k *= l2 === id ? 0 : 0.3;
      if (S.aim > 0.35) k *= id === 'dash' ? 2.4 : id === 'shards' ? 2 : 0.4;
      if (S.still > 1.2) k *= id === 'beam' || id === 'dash' ? 1.8 : 1;
      if (S.ranged > 1) k *= id === 'dash' ? 2 : 1;
      if (off) k *= id === 'beam' || id === 'dash' ? 0.45 : 1;
      w[id] = k;
    }
    return w;
  }
  function choose(d, off) {
    const w = weigh(d, off), sum = Object.values(w).reduce((s, x) => s + x, 0);
    if (sum <= 0) return null;
    let r = rng.float(0, sum);
    for (const id in w) { r -= w[id]; if (r <= 0 && w[id] > 0) return id; }
    return null;
  }
  /** Pressed for time and nothing fits this distance: a string, or a short dash. Never a third of the same: null, then he has to make ground first. */
  function atOnce(d) {
    const n = S.hist.length, twice = n > 1 && S.hist[n - 1] === S.hist[n - 2] ? S.hist[n - 1] : null;
    if (d <= ATTACKS.dash.range[0] && twice !== 'combo') return 'combo';
    return d > 2.6 ? (twice === 'dash' ? 'shards' : 'dash') : null;
  }
  /** Decide what comes next while he rests, and where he has to stand for it. */
  function plan() {
    S.next = choose(null, false);
    S.want = { combo: rng.float(3, 3.8), dash: rng.float(5.5, 8), shards: rng.float(7, 9), beam: rng.float(8.6, 10) }[S.next];
  }

  /** Break away: the direction that leaves the most ground between them. */
  function leap(e, ux, uz) {
    let best = -1;
    for (const a of [0, 0.5, -0.5, 1, -1, 1.45, -1.45]) {
      const c = Math.cos(a), s = Math.sin(a), x = -(ux * c - uz * s), z = -(ux * s + uz * c);
      const v = Math.min(4.5, duel.arena.room(e.position, x, z)) * (0.45 + 0.55 * c);
      if (v > best) { best = v; S.hx = x; S.hz = z; }
    }
    S.hop = 0.5; S.hopT = 0; S.crowd = 0;
  }

  return {
    state: S,
    reset() { Object.assign(S, { rest: 0.35, since: 0, hist: [], still: 0, aim: 0, ranged: 0, dir: rng.sign ? rng.sign() : rng.float(0, 1) < 0.5 ? -1 : 1, dirT: 1.5, want: 5, next: null, hop: 0, held: 0, crowd: 0, hopT: 9, tied: 0, quiet: 0, hush: 0 }); },
    /** The player let something fly from afar. */
    heardShot() { S.ranged = Math.min(4, S.ranged + 1); },
    onAttackEnd() { S.rest = rest(); S.since = 0; plan(); if (rng.float(0, 1) < 0.45) S.dir *= -1; },
    /** Thrown off balance for t seconds: the rest starts after that. */
    wait(t) { S.rest = t + rng.float(0, 0.2); S.since = 0; S.hop = 0; plan(); },        // a spring that was broken off is over
    /** Struck deep: nothing new is announced for t seconds, unless he has been silent for so long that the next one is due. */
    hush(t) { S.hush = Math.max(S.hush, Math.min(t, FOE.press.due - S.quiet)); },
    /** One more blow on his blade: he waits less, and if the player is that close he knows with what he will answer. */
    warded() { S.rest = Math.max(0.05, S.rest - FOE.ward.answer); if (S.rest < 0.4) S.next = S.hist[S.hist.length - 1] === 'combo' && S.hist[S.hist.length - 2] === 'combo' ? 'dash' : 'combo'; S.crowd = 0; },
    /** Behind his raised blade he has waited long enough: he answers out of the guard. */
    answer() {
      if (S.rest > 0) return false;
      return this.strike();
    },
    /** The next attack straight out of whatever pose he is in, if he faces the player. */
    strike(turned = 9) {
      if (S.rest > 30 || S.hush > 0) return false;                 // told to stand still (tests, clips)
      if (!duel.foeAwake || (duel.lastOpts && duel.lastOpts.foe === 'idle')) return false;
      const p = P(), e = B.e, dx = p.position.x - e.position.x, dz = p.position.z - e.position.z, d = Math.hypot(dx, dz), N = S.next && ATTACKS[S.next];
      if (!p.alive || Math.abs(wrapA(Math.atan2(-dx, -dz) - e.yaw)) > turned) return false;
      const id = N && d >= N.range[0] && d <= N.range[1] ? S.next : choose(d, false) || atOnce(d);
      if (id) B.begin(id);
      else if (S.quiet > FOE.press.late) { body.end(); leap(e, dx / (d || 1), dz / (d || 1)); }                // two strings spent and the player still on his blade: he breaks away now
      return !!id;
    },
    /** Runs whatever the body is doing: habits and the rest between attacks. */
    clock(dt) {
      const p = P(), ps = Math.hypot(p.velocity.x, p.velocity.z);
      S.still = ps < 0.6 ? S.still + dt : 0;
      S.aim = duel.act.id === 'lance_aim' ? S.aim + dt : 0;
      S.ranged = Math.max(0, S.ranged - dt * 0.5);
      S.hush = Math.max(0, S.hush - dt);
      if (duel.foeAwake) { S.rest -= dt; S.since += dt; S.quiet = attacks.id ? 0 : S.quiet + TICK; }
    },
    note(id) { S.hist.push(id); if (S.hist.length > 12) S.hist.shift(); S.since = 0; S.held = 0; S.hop = 0; },        // the spring he struck out of is over
    /** One tick of free will (no action is running). */
    tick(dt) {
      const e = B.e, p = P(), dx = p.position.x - e.position.x, dz = p.position.z - e.position.z, d = Math.hypot(dx, dz) || 1e-3, ux = dx / d, uz = dz / d;
      body.state.face = Math.atan2(-dx, -dz);
      // start({ foe: 'idle' }): a sparring post. He keeps his guard and takes blows, but wants nothing
      if (!duel.foeAwake || !p.alive || (duel.lastOpts && duel.lastOpts.foe === 'idle')) { body.drive(0, 0); return; }
      // drawn tight: he digs in and hauls against the streams; then he has had enough and tears loose with his next attack
      if (B.bound >= 0.55) {
        S.tied += dt; S.hop = 0;
        body.state.accel = 14; body.state.turn = FOE.turn * FOE.bound.turn;
        const v = FOE.approach * FOE.bound.move * (0.55 + 0.45 * Math.sin(S.tied * 9)) * (d < 12 ? -1 : 0);
        body.drive(ux * v, uz * v);
        if ((S.tied < FOE.bound.hold && S.quiet < FOE.press.bound) || S.hush > 0) return;
        const id = S.next && d >= ATTACKS[S.next].range[0] && d <= ATTACKS[S.next].range[1] ? S.next : choose(d, false) || 'shards';
        S.tied = 0; B.torn(); B.begin(id);
        return;
      }
      S.tied = 0;
      S.dirT -= dt; S.hop -= dt; S.hopT += dt;
      S.crowd = d < 1.9 ? S.crowd + dt : Math.max(0, S.crowd - dt * 2);

      // ---- attack?
      const f = p.forward(B.tmp).setY(0).normalize(), off = -(f.x * ux + f.z * uz) < 0.45;       // outside the picture
      const eager = S.aim > 0.35 || S.still > 1.4 || S.ranged > 2;
      const late = S.quiet > FOE.press.late;
      const A = duel.arena, faced = Math.abs(wrapA(body.state.face - e.yaw)) < (late ? 0.9 : 0.45);
      // pressed for time he does not land first: off the player's blade he announces out of the spring
      if ((S.hop <= 0 || S.quiet > FOE.press.out) && S.hush <= 0 && faced && (S.rest <= 0 || late || (eager && S.rest < (S.aim > 0.5 ? 0.9 : 0.45) && S.since > FOE.gap[0]))) {
        if (off && S.held < (late ? 0.25 : 0.5)) S.held += dt;
        else {
          const N = S.next && ATTACKS[S.next], fits = N && d >= N.range[0] && d <= N.range[1];
          // give himself a moment to reach the ground his plan needs; then take whatever fits
          const id = fits || (S.rest > -0.35 && !late) ? (fits ? S.next : null) : choose(d, off) || (late ? atOnce(d) : null);       // chased at arm's length with two strings behind him: a short dash, not one more spring back
          if (id) { B.begin(id); return; }
          // at arm's length with two strings behind him: break away, then come back with something else
          if (S.hop <= 0 && (S.rest < -0.35 || late) && d < 5) leap(e, ux, uz);
        }
      }
      // the plan needs distance and there is ground behind him: one spring instead of a long retreat
      if (!late && S.hop <= 0 && S.next && S.next !== 'combo' && d < S.want - 2.5 && (d < 2.1 ? S.hopT > 1.1 : S.hopT > 1.6 && S.rest < 0.9) && faced && (d < 2.1 || A.room(e.position, -ux, -uz) > 2.5)) leap(e, ux, uz);
      // two strings are spent and the player stays on him: he makes his distance now, not when the wait is over
      const spent = S.hist.length > 1 && S.hist[S.hist.length - 1] === 'combo' && S.hist[S.hist.length - 2] === 'combo';
      if (spent && S.hop <= 0 && d < 4.6 && S.hopT > 1.2 && S.quiet > 0.7) leap(e, ux, uz);
      // crowded: no room for the blade. He does not shuffle, he springs back and comes again
      if (!late && S.hop <= 0 && S.crowd > 0.3 && S.hopT > 1.6) leap(e, ux, uz);
      // ---- legs
      // under the point of a sight he does not stroll: short bursts, now left, now right
      const hunted = S.aim > 0.22 && d > 4;
      if (hunted && S.dirT > 0.8) S.dirT = rng.float(0.1, 0.45);
      if (S.dirT <= 0) { S.dirT = hunted ? rng.float(0.32, 0.75) : rng.float(1.1, 2.6); S.dir *= -1; }
      const sx = -uz * S.dir, sz = ux * S.dir;               // sideways round the player
      let r = 0, t = 0, turn = FOE.turn;
      if (S.hop > 0) {
        body.state.accel = 60; body.state.turn = FOE.turn;
        body.drive(S.hx * 8.5, S.hz * 8.5);
        if (duel.arena.room(e.position, S.hx, S.hz) < 0.9 || d > S.want + 0.5) S.hop = 0;       // a wall, or he has the ground he sprang for
        return;
      }
      const press = S.ranged > 1 || S.aim > 0.35;
      {
        body.state.accel = FOE.accel;
        if (hunted) body.state.accel = FOE.accel * 1.5;
        if (d > FOE.far || (press && d > 5)) { r = FOE.approach; t = 0.9; }
        else if (d < FOE.near) { r = -FOE.back * (d < 2 ? 1.45 : 1); t = 1.6; }
        else { r = clamp((d - S.want) * 1.6, -FOE.back, S.rest < 0.5 ? FOE.approach : FOE.stalk * 1.3); t = Math.sqrt(Math.max(0, FOE.stalk * FOE.stalk - Math.min(r * r, 5))) ; }
      }
      if (d < FOE.far && !press) t = Math.min(t, FOE.sidle);
      if (hunted) t = Math.max(t, FOE.weave);
      // the walls: turn round before the shoulder meets the pier, never back into a corner
      if (A.room(e.position, sx, sz) < 1.4) { S.dir *= -1; S.dirT = rng.float(1.4, 2.6); t = 0; }
      if (r < 0 && A.room(e.position, -ux, -uz) < 1.2) { r = 0; t = Math.max(t, 2); }
      body.state.turn = turn * (1 - B.bound * (1 - FOE.bound.turn));
      body.drive(ux * r + sx * t, uz * r + sz * t);
    },
  };
}
