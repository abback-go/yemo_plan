// Music stems (owner: audio). D minor, 90 BPM, 4/4. Phrase = 4 bars.
// mus_bed / mus_combat: variation index = chord (0 Dm, 1 B♭, 2 Gm, 3 A) so the
// runtime scheduler (../music.js) can follow the progression; previews render
// the full progression for tools/audio.mjs.

import { choir, strings, spiccato, brass, drum, rim, anvil, shaker, bell } from './inst.js';

const BPM = 90;
const BEAT = 60 / BPM;
const BAR = 4 * BEAT;
const PHRASE = 4 * BAR;
const S16 = BEAT / 4;

// voicings (midi). low = basses+celli, mid = violas, choir = SATB-ish, halo = high violin hold
const CH = [
  { name: 'Dm', root: 38, low: [26, 38, 45], mid: [50, 57, 62], choir: [57, 62, 65, 69], halo: 81, ost: [38, 38, 50, 45] },
  { name: 'B♭', root: 34, low: [22, 34, 41], mid: [46, 53, 62], choir: [58, 62, 65, 70], halo: 77, ost: [34, 34, 46, 41] },
  { name: 'Gm', root: 31, low: [31, 43, 50], mid: [50, 55, 62], choir: [55, 62, 67, 70], halo: 79, ost: [31, 43, 43, 38] },
  { name: 'A', root: 33, low: [21, 33, 40], mid: [52, 57, 61], choir: [57, 61, 64, 69], halo: 76, ost: [33, 33, 45, 40] },
];
const seq4 = (step) => [[0, 0], [1, step], [2, 2 * step], [3, 3 * step]];

const M = {};

M.mus_bed = {
  cat: 'music', bus: 'music', rate: 24000, dur: PHRASE + 3.6, ch: 2, vars: 4, norm: { fixedDb: -1, ceil: -3 }, vol: 0, prio: 3, fadeOut: 1.6,
  preview: { seq: seq4(PHRASE), dur: 4 * PHRASE + 4 },
  desc: '탐색 음악 베드: 어두운 합창 패드 + 저음 현악 (Dm–B♭–Gm–A, 4마디 단위)',
  recipe(S, v) {
    const C = CH[v % 4];
    const dry = S.g(1);
    // low strings: basses + celli, slow bow swell
    strings(S, dry, 0, { notes: C.low, dur: PHRASE - 0.3, attack: 1.4, release: 2.4, level: 0.95, cutoff: 720, voices: 4, detune: 9, swell: 0.25, pan: 0.35 });
    // violas, enter later
    strings(S, dry, 0.6, { notes: C.mid, dur: PHRASE - 0.9, attack: 2.6, release: 2.6, level: 0.42, cutoff: 1250, voices: 4, swell: 0.35, pan: 0.7 });
    // high halo: a single sul-tasto violin hold, very quiet, enters bar 2
    strings(S, dry, BAR + 0.2, { notes: [C.halo], dur: PHRASE - BAR - 0.6, attack: 2.4, release: 2.2, level: 0.12, cutoff: 2400, voices: 5, detune: 7, vibDepth: 0.004, pan: 0.9 });
    // choir: vowel morph u -> o -> a -> o
    choir(S, dry, 0.5, { notes: C.choir, dur: PHRASE - 0.8, attack: 2.4, release: 2.8, level: 0.62, voices: 3, detune: 10, vowels: [[0, 'u'], [2.6, 'o'], [5.6, 'a'], [8.8, 'o']], swell: 0.3, bright: 0.5 });
    // male drone an octave below the choir root, closed mouth
    choir(S, dry, 0.2, { notes: [C.root + 12], dur: PHRASE - 0.4, attack: 2, release: 2.6, level: 0.32, voices: 3, detune: 8, vowels: [[0, 'm'], [6, 'u']], bright: 0.5 });
    // very low sub swell under phrase start
    const sub = S.osc('sine', 440 * Math.pow(2, (C.root - 12 - 69) / 12), 0, PHRASE + 2);
    const sg = S.g(0); S.lin(sg.gain, 0, [[0, 0], [2.5, 0.16], [PHRASE - 1, 0.1]]); sg.gain.setTargetAtTime(0, PHRASE - 1, 0.8);
    S.to(sub, sg, dry);
    // warm master tone: tame the top end of saws/glottal sources
    const tone = S.g(1); S.to(dry, S.f('highshelf', 2800, 0.7, -9), S.f('lowpass', 7500, 0.6), tone);
    S.to(tone, S.g(0.62), S.out);
    S.reverb(tone, S.out, 'cathedral', 0.85, { hp: 160, pre: 0.02 });
  },
};

M.mus_combat = {
  cat: 'music', bus: 'music', rate: 32000, dur: 2 * BAR + 1.6, ch: 2, vars: 4, norm: { fixedDb: -2, ceil: -3 }, vol: 0, prio: 3, fadeOut: 0.6,
  preview: { seq: [[0, 0], [0, 2 * BAR], [1, 4 * BAR], [1, 6 * BAR], [2, 8 * BAR], [2, 10 * BAR], [3, 12 * BAR], [3, 14 * BAR]], dur: 16 * BAR + 1.6 },
  desc: '전투 레이어: 전고(타이코) + 림·셰이커 + 저음 현 스피카토 오스티나토 + 금관 스탭 (2마디, 화음 추종)',
  recipe(S, v) {
    const C = CH[v % 4];
    const drums = S.g(1), tonal = S.g(1);
    // war drums (32 sixteenths). accent 1 = strong
    const big = [[0, 1], [3, 0.55], [6, 0.7], [8, 0.9], [11, 0.5], [14, 0.6], [16, 1], [19, 0.5], [22, 0.75], [24, 0.9], [26, 0.55], [27, 0.6], [28, 0.8], [30, 0.7], [31, 0.75]];
    for (const [st, acc] of big) drum(S, drums, st * S16, { f0: S.j(st % 8 === 0 ? 56 : 68, 0.02), level: 0.55 * acc, decay: st % 8 === 0 ? 0.6 : 0.35, slap: 0.4 + 0.3 * acc, pitchBend: 1.5 });
    drum(S, drums, 0, { f0: 41, level: 0.9, decay: 0.9, slap: 0.3, size: 1.4, pitchBend: 1.8 });
    drum(S, drums, 16 * S16, { f0: 43, level: 0.7, decay: 0.8, slap: 0.3, size: 1.4, pitchBend: 1.8 });
    for (const st of [4, 12, 20, 28]) rim(S, drums, st * S16, { level: 0.42, f: 560 });
    for (const st of [10, 25]) rim(S, drums, st * S16, { level: 0.22, f: 640 });
    for (let st = 0; st < 32; st += 2) shaker(S, drums, st * S16 + (st % 4 ? 0.012 : 0), { level: st % 4 ? 0.1 : 0.06, len: 0.05 });
    anvil(S, drums, 24 * S16, { f0: 1180, level: 0.11, decay: 0.5 });
    // spiccato ostinato on the chord root (16ths), accent pattern 3+3+2
    const acc = [1, 0.55, 0.6, 0.9, 0.55, 0.6, 0.85, 0.55];
    for (let st = 0; st < 32; st++) {
      const note = C.ost[st % 4];
      spiccato(S, tonal, st * S16, { note, level: 0.34 * acc[st % 8], len: 0.12, cutoff: 1300 + 500 * acc[st % 8], pan: st % 2 ? 0.25 : -0.25 });
    }
    // brass stab on the downbeat, answering stab in bar 2
    brass(S, tonal, 0, { notes: [C.root, C.root + 7, C.root + 12], dur: 0.9, attack: 0.05, release: 0.5, level: 0.32, cutoff: 900, blat: 2.6 });
    brass(S, tonal, BAR + 2 * BEAT, { notes: [C.root + 12, C.root + 19], dur: 0.45, attack: 0.04, release: 0.3, level: 0.2, cutoff: 1100 });
    // tremolo high strings for tension
    strings(S, tonal, 0, { notes: [C.halo - 12, C.halo], dur: 2 * BAR - 0.2, attack: 0.5, release: 0.6, level: 0.1, cutoff: 3600, voices: 4, tremolo: 12, pan: 0.8 });
    const tone = S.g(1); S.to(tonal, S.f('highshelf', 3200, 0.7, -6), tone);
    S.to(drums, S.g(0.9), S.out); S.to(tone, S.g(0.75), S.out);
    S.reverb(drums, S.out, 'hall', 0.32, { hp: 200 });
    S.reverb(tone, S.out, 'hall', 0.42, { hp: 160 });
  },
};

M.mus_stinger = {
  cat: 'music', bus: 'music', rate: 32000, dur: 6, ch: 2, vars: 2, norm: { peak: -1 }, vol: -1, prio: 3, fadeOut: 1,
  desc: '단계 전환 스팅어: 전고 + 저음 금관 "브람" + 합창 "아" + 금속 울림',
  recipe(S) {
    const dry = S.g(1);
    drum(S, dry, 0, { f0: 40, level: 1, decay: 1.1, slap: 0.6, size: 1.6, pitchBend: 2 });
    drum(S, dry, 0.004, { f0: 58, level: 0.6, decay: 0.6, slap: 0.4 });
    brass(S, dry, 0.02, { notes: [26, 33, 38, 45], dur: 2.2, attack: 0.07, release: 1.2, level: 0.55, cutoff: 700, blat: 3 });
    choir(S, dry, 0.05, { notes: [62, 65, 69, 74], dur: 2.2, attack: 0.25, release: 1.6, level: 0.6, vowels: [[0, 'a'], [1.4, 'o']], swell: 0.1 });
    anvil(S, dry, 0.01, { f0: 760, level: 0.18, decay: 1.6 });
    bell(S, dry, 0.02, { f0: 146.8, level: 0.25, t60: 4 });
    S.burst(dry, 0, { color: 'pink', type: 'lowpass', freq: 5000, freqTo: 300, sweep: 1.5, a: 0.005, tau: 0.6, level: 0.25, stereo: true });
    S.to(dry, S.g(0.75), S.out);
    S.reverb(dry, S.out, 'cathedral', 0.7, { hp: 150 });
  },
};

M.mus_complete = {
  cat: 'music', bus: 'music', rate: 32000, dur: 11, ch: 2, vars: 1, norm: { peak: -1 }, vol: -1, prio: 3, fadeOut: 2,
  desc: '임무 완료: 피카르디 D장조 해결 — 현악 + 합창 + 종소리',
  recipe(S) {
    const dry = S.g(1);
    // B♭ -> D major (Picardy) resolution
    strings(S, dry, 0, { notes: [34, 46, 53, 58], dur: 2.4, attack: 0.5, release: 1.2, level: 0.6, cutoff: 1500, swell: 0.2 });
    choir(S, dry, 0.05, { notes: [58, 62, 65, 70], dur: 2.3, attack: 0.5, release: 1.2, level: 0.45, vowels: [[0, 'o']] });
    strings(S, dry, 2.6, { notes: [26, 38, 45, 50, 54, 57], dur: 6, attack: 1.2, release: 2.6, level: 0.75, cutoff: 2000, swell: 0.3 });
    choir(S, dry, 2.6, { notes: [62, 66, 69, 74], dur: 6, attack: 1.4, release: 2.8, level: 0.6, vowels: [[0, 'o'], [2, 'a']], swell: 0.35, bright: 1.1 });
    drum(S, dry, 2.6, { f0: 44, level: 0.6, decay: 1, slap: 0.2, size: 1.4 });
    for (const [t, f, l] of [[2.65, 293.7, 0.3], [3.9, 440, 0.2], [5.2, 587.3, 0.16], [6.5, 370, 0.14]]) bell(S, dry, t, { f0: f, level: l, t60: 4.5 });
    S.to(dry, S.g(0.7), S.out);
    S.reverb(dry, S.out, 'cathedral', 0.8, { hp: 150 });
  },
};

M.mus_fail = {
  cat: 'music', bus: 'music', rate: 32000, dur: 8, ch: 2, vars: 1, norm: { peak: -1.5 }, vol: -2, prio: 3, fadeOut: 2,
  desc: '실패/사망: 가라앉는 저음 금관 + 단2도 합창 + 낮은 조종',
  recipe(S) {
    const dry = S.g(1);
    brass(S, dry, 0, { notes: [26, 38], dur: 3.5, attack: 0.3, release: 2, level: 0.5, cutoff: 600, blat: 1.6 });
    choir(S, dry, 0.1, { notes: [62, 63, 65], dur: 3.2, attack: 0.8, release: 2.4, level: 0.45, vowels: [[0, 'a'], [1.5, 'u']], detune: 16 });
    strings(S, dry, 0, { notes: [26, 27], dur: 3.6, attack: 0.6, release: 2.2, level: 0.45, cutoff: 600 });
    bell(S, dry, 0.05, { f0: 73.4, level: 0.4, t60: 6 });
    S.to(dry, S.g(0.7), S.out);
    S.reverb(dry, S.out, 'cathedral', 0.8, { hp: 140 });
  },
};

export { BPM, BAR, PHRASE };
export default M;
