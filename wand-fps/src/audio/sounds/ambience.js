// Ambience recipes (owner: audio). Beds are seamless crossfaded loops,
// normalised by RMS far below the one-shots; emitters are mono one-shots that
// the director places around the listener (owls, bells, creaks, drips).

import { bell } from './inst.js';

const A = {};
const bed = { cat: 'ambience', bus: 'ambience', ch: 2, vars: 1, vol: 0, prio: 1, poly: 2 };

A.amb_wind = {
  ...bed, rate: 32000, dur: 15, loop: { len: 12, mode: 'xfade', x: 3 }, norm: { rms: -31, peak: -12 },
  desc: '안뜰 밤바람: 낮은 울림 + 돌풍 쉬익 + 석재 틈새 휘파람 (12초 루프)',
  recipe(S) {
    const D = 15;
    // low body
    const lo = S.noise2('brown', 0, D); const lol = S.f('lowpass', 180, 0.7); const log = S.g(0);
    S.wander(log.gain, 0, D, 0.5, 1.2, 9); S.to(lo, lol, log, S.out);
    // gust whoosh: pink noise -> wandering bandpass, gust envelope
    const n = S.noise2('pink', 0, D); const bp = S.f('bandpass', 500, 0.9); S.wander(bp.frequency, 0, D, 260, 950, 11);
    const gust = S.g(0); S.wander(gust.gain, 0, D, 0.05, 0.75, 10); S.to(n, bp, gust, S.out);
    // high air
    const h = S.noise2('white', 0, D); const hp = S.f('highpass', 2600, 0.6); const hl = S.f('lowpass', 7000, 0.6); const hg = S.g(0);
    S.wander(hg.gain, 0, D, 0.004, 0.035, 10); S.to(h, hp, hl, hg, S.out);
    // whistles through stone gaps (narrow resonances, faint)
    for (const [f0, f1, lvl] of [[620, 980, 0.05], [1150, 1500, 0.025]]) {
      const w = S.noise('pink', 0, D); const rb = S.f('bandpass', f0, 22); S.wander(rb.frequency, 0, D, f0, f1, 7);
      const wg = S.g(0); S.wander(wg.gain, 0, D, 0, lvl * 14, 6);
      S.to(w, rb, wg, S.sp(S.r(-0.6, 0.6)), S.out);
    }
  },
};

A.amb_crickets = {
  ...bed, rate: 32000, dur: 12, loop: { len: 10, mode: 'xfade', x: 2 }, norm: { rms: -33, peak: -14 },
  desc: '회랑 정원 귀뚜라미: 개체별 맥동 처프 + 먼 합창 (10초 루프)',
  recipe(S) {
    const D = 12;
    // distant chorus
    const n = S.noise2('white', 0, D); const bp = S.f('bandpass', 4600, 6); const g = S.g(0.09);
    S.to(n, bp, S.am(bp, 0, D, 28, 0.6), g, S.out);
    // individual crickets: carrier sine, pulse trains (chirp = 3–5 pulses @ ~30 Hz)
    const voices = 7;
    for (let k = 0; k < voices; k++) {
      const fc = S.r(3900, 5200), pan = S.r(-0.9, 0.9), lvl = S.r(0.12, 0.4) * (k < 2 ? 1.5 : 1);
      const per = S.r(0.45, 1.1), pulses = S.rng.int(3, 5), prate = S.r(26, 36);
      const d = S.gen(D, (x, sr) => {
        let t = S.r(0, per);
        while (t < D - 0.3) {
          for (let p = 0; p < pulses; p++) {
            const t0 = t + p / prate, i0 = Math.floor(t0 * sr), n2 = Math.floor(0.016 * sr);
            for (let i = 0; i < n2 && i0 + i < x.length; i++) { const u = i / n2; x[i0 + i] += Math.sin(Math.PI * u) ** 2 * Math.sin(2 * Math.PI * fc * (t0 + i / sr)); }
          }
          t += per * S.r(0.85, 1.2);
        }
      });
      S.to(S.src(d, 0), S.g(lvl), S.sp(pan), S.out);
    }
  },
};

A.amb_library = {
  ...bed, rate: 24000, dur: 15, loop: { len: 12, mode: 'xfade', x: 3 }, norm: { rms: -36, peak: -15 },
  desc: '대도서관 실내음: 깊은 공간 웅웅 + 창밖 바람 신음 + 먼 들보 삐걱 + 느린 시계 (12초 루프)',
  recipe(S) {
    const D = 15;
    const rt = S.noise2('pink', 0, D); const rl = S.f('lowpass', 260, 0.6); S.to(rt, rl, S.g(0.7), S.out);
    const hum = S.osc('sine', 55, 0, D); const hg = S.g(0); S.wander(hg.gain, 0, D, 0.01, 0.03, 6); S.to(hum, hg, S.out);
    // wind moaning at the tall windows
    const w = S.noise2('pink', 0, D); const wb = S.f('bandpass', 380, 5); S.wander(wb.frequency, 0, D, 300, 520, 8);
    const wg = S.g(0); S.wander(wg.gain, 0, D, 0.05, 0.6, 8); S.to(w, wb, wg, S.out);
    // far creaks (reverberant)
    const far = S.g(1); const lp = S.f('lowpass', 2200, 0.7); S.to(far, lp, S.g(0.45), S.out);
    for (let i = 0; i < 3; i++) S.creak(far, S.r(1, 11.5), { dur: S.r(0.5, 1.1), f0: S.r(45, 70), f1: S.r(85, 120), modes: [S.r(220, 320), S.r(600, 800), S.r(1300, 1700)], Q: 12, level: S.r(0.25, 0.45) });
    S.reverb(far, S.out, 'hall', 0.9);
    // slow tower clock (1 Hz tick-tock), very far
    const clock = S.g(0.18); const cl = S.f('lowpass', 2600, 0.7); S.to(clock, cl, S.out);
    for (let t = 0.25; t < D; t += 1) S.modal(clock, t, { f0: (Math.round(t) % 2) ? 1750 : 1560, dur: 0.12, level: 0.5, strike: 0.4, partials: [[1, 1, 0.05], [2.3, 0.4, 0.03]] });
    S.reverb(clock, S.out, 'hall', 0.6);
  },
};

A.amb_draft = {
  ...bed, rate: 24000, dur: 15, loop: { len: 12, mode: 'xfade', x: 3 }, norm: { rms: -33, peak: -13 },
  desc: '통로 외풍: 낮은 흐름 + 공명하는 휘파람 신음 (12초 루프)',
  recipe(S) {
    const D = 15;
    const lo = S.noise2('brown', 0, D); const ll = S.f('lowpass', 240, 0.7); const lg = S.g(0); S.wander(lg.gain, 0, D, 0.6, 1.3, 8); S.to(lo, ll, lg, S.out);
    for (const [f0, f1, l] of [[300, 420, 0.5], [610, 760, 0.25]]) {
      const n = S.noise('pink', 0, D); const b = S.f('bandpass', f0, 9); S.wander(b.frequency, 0, D, f0, f1, 7);
      const g = S.g(0); S.wander(g.gain, 0, D, 0.02, l * 2.5, 7); S.to(n, b, g, S.sp(S.r(-0.5, 0.5)), S.out);
    }
    const h = S.noise2('pink', 0, D); const hb = S.f('bandpass', 1800, 0.8); const hg = S.g(0); S.wander(hg.gain, 0, D, 0.01, 0.12, 9); S.to(h, hb, hg, S.out);
  },
};

A.amb_torch = {
  cat: 'ambience', bus: 'ambience', dur: 7, ch: 1, vars: 2, loop: { len: 6, mode: 'xfade', x: 1 }, norm: { rms: -24, peak: -6 }, vol: -6, ref: 1.2, rolloff: 1.3, prio: 1, poly: 4, send: 0.15,
  desc: '횃불 루프: 낮은 불꽃 울렁임 + 타닥 튀는 불티 + 가끔 펑',
  recipe(S) {
    const D = 7;
    const r = S.noise('brown', 0, D); const rl = S.f('lowpass', 320, 0.7); const rg = S.g(0); S.wander(rg.gain, 0, D, 0.4, 1.2, 28);
    S.to(r, rl, rg, S.out);
    const m = S.noise('pink', 0, D); const mb = S.f('bandpass', 900, 0.8); const mg = S.g(0); S.wander(mg.gain, 0, D, 0.03, 0.18, 24);
    S.to(m, mb, mg, S.out);
    S.crackle(S.out, 0, { dur: D, rate: 55, tau: 1e3, sustain: 1, hp: 900, lp: 9000, level: 0.9, click: 0.0006 });
    S.crackle(S.out, 0, { dur: D, rate: 200, tau: 1e3, sustain: 1, hp: 2500, lp: 12000, level: 0.35, click: 0.0002 });
    for (let i = 0; i < 3; i++) S.thump(S.out, S.r(0.2, D - 0.5), { f0: S.r(160, 240), f1: 90, sweep: 0.01, tau: 0.008, level: 0.45 });
  },
};

A.amb_fountain = {
  cat: 'ambience', bus: 'ambience', dur: 7, ch: 1, vars: 1, loop: { len: 6, mode: 'xfade', x: 1 }, norm: { rms: -24, peak: -8 }, vol: -6, ref: 2, prio: 1, poly: 1, send: 0.25,
  desc: '분수 루프: 떨어지는 물 쏴아 + 기포 플립 알갱이',
  recipe(S) {
    const D = 7;
    const n = S.noise('pink', 0, D); const b = S.f('bandpass', 2200, 0.6); const g = S.g(0); S.wander(g.gain, 0, D, 0.25, 0.4, 20);
    S.to(n, b, g, S.out);
    const d = S.gen(D, (x, sr, rng) => {
      for (let k = 0; k < 420; k++) {
        const t0 = rng.float(0, D - 0.05), f = 600 * Math.pow(8, rng.next()), dec = 0.004 + 0.012 * rng.next(), amp = rng.float(0.05, 0.25);
        const i0 = Math.floor(t0 * sr), n2 = Math.floor(dec * 6 * sr);
        let ph = 0;
        for (let i = 0; i < n2 && i0 + i < x.length; i++) { const u = i / sr; ph += 2 * Math.PI * f * (1 + 2.5 * u / (dec * 6)) / sr; x[i0 + i] += amp * Math.exp(-u / dec) * Math.sin(ph); }
      }
    });
    S.to(S.src(d, 0), S.g(0.8), S.out);
  },
};

// ---------------------------------------------------------------- emitters (one-shots)
const em = { cat: 'ambience', bus: 'ambience', ch: 1, prio: 1, poly: 2, send: 0.5 };

A.amb_owl = {
  ...em, rate: 24000, dur: 3.2, vars: 4, norm: { peak: -3 }, vol: -10, ref: 6,
  desc: '올빼미: "후—" 한 번, 쉬고 떨리는 "후-후우우" (먼 거리)',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.f('lowpass', 2400, 0.7), S.out);
    const f = S.r(360, 420);
    const hoot = (t, dur, f0, f1, amp, trem = 0) => {
      const o = S.osc('sine', f0, t, dur + 0.2); S.exp(o.frequency, t, [[0, f0 * 0.94], [dur * 0.25, f0], [dur, f1]]);
      const g = S.g(0); S.lin(g.gain, t, [[0, 0], [dur * 0.2, amp], [dur * 0.75, amp * 0.8], [dur, 0]]);
      let src = o; if (trem) src = S.am(o, t, dur + 0.2, trem, 0.5);
      S.to(src, g, sum);
      const h = S.osc('sine', f0 * 2, t, dur + 0.2); S.exp(h.frequency, t, [[0, f0 * 1.88], [dur * 0.25, f0 * 2], [dur, f1 * 2]]);
      const hg = S.g(0); S.lin(hg.gain, t, [[0, 0], [dur * 0.2, amp * 0.12], [dur, 0]]); S.to(h, hg, sum);
      S.burst(sum, t, { color: 'pink', type: 'bandpass', freq: f0 * 3, Q: 1, a: dur * 0.2, tau: dur * 0.3, level: amp * 0.05 });
    };
    hoot(0, 0.55, f, f * 0.93, 0.8);
    hoot(1.35, 0.16, f * 1.02, f, 0.55);
    hoot(1.6, 0.9, f * 1.04, f * 0.9, 0.75, 14);
    S.reverb(sum, S.out, 'open', 0.5);
  },
};

A.amb_bells = {
  ...em, rate: 24000, dur: 11, vars: 2, norm: { peak: -4 }, vol: -6, ref: 30, rolloff: 0.4, hrtf: false, send: 0.2,
  desc: '먼 종탑 종: 세 번의 낮은 타종, 거리로 어두워진 배음 + 넓은 잔향',
  recipe(S) {
    const sum = S.g(1); S.to(sum, S.f('lowpass', 1900, 0.7), S.f('highpass', 70, 0.7), S.out);
    const f0 = S.pick([196, 174.6]);
    for (let i = 0; i < 3; i++) bell(S, sum, i * 2.6, { f0, level: 0.6, t60: 5.5, strike: 0.15, dur: 11 - i * 2.6 - 0.05 });
    S.reverb(sum, S.out, 'vista', 0.7);
  },
};

A.amb_creak = {
  ...em, dur: 1.8, vars: 6, norm: { peak: -3 }, vol: -12, ref: 4,
  desc: '목재 삐걱: 들보·서가의 스틱-슬립 마찰 공명',
  recipe(S) {
    const d = S.r(0.6, 1.3);
    S.creak(S.out, 0.02, { dur: d, f0: S.r(35, 60), f1: S.r(70, 130), modes: [S.r(180, 300), S.r(500, 800), S.r(1200, 1700), S.r(2300, 2900)], Q: S.r(9, 16), level: 1 });
    S.burst(S.out, 0.02 + d * 0.9, { type: 'bandpass', freq: 900, Q: 1.5, a: 0.0005, tau: 0.01, level: 0.15 });
  },
};

A.amb_drip = {
  ...em, dur: 0.9, vars: 6, norm: { peak: -3 }, vol: -14, ref: 2,
  desc: '물방울: 상승하는 기포 "플립" + 작은 튐',
  recipe(S) {
    const sum = S.bus();
    const f = S.r(900, 2200);
    const o = S.osc('sine', f, 0, 0.12); S.exp(o.frequency, 0, [[0, f], [0.05, f * 2.4]]);
    S.to(o, S.vca(0, 0.9, 0.0006, 0.014), sum);
    S.burst(sum, 0, { color: 'white', type: 'bandpass', freq: 4500, Q: 1, a: 0.0003, tau: 0.003, level: 0.4 });
    S.reverb(sum, S.out, 'passage', 0.35);
  },
};

export default A;
