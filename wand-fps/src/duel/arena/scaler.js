// OWNER: duel/arena. Automatic resolution: a pure decision machine (no three, no clock of its own),
// fed with one number per frame, so a playtest can run it against a simulated graphics card.
//
//   const s = new Scaler(); const d = s.push(frameMs, gpuMs | null)
//   d = null (nothing to do) | { scale } | { starved: true } (still too slow at the smallest step)
//
// Rules, in the order they matter for the eye:
//   - judge windows of 30 frames (0.8 s when they are that slow: a struggling machine gets help within
//     two seconds) without their slowest tenth: a single hitch changes nothing, but
//     frames that miss their refresh again and again (4 % of the last 120) count as too slow;
//   - too slow: go straight to the step that should fit (cost = fixed part + part ~ pixels);
//   - fast enough: wait `patience` seconds before one step up, watch it closely, go back if it does
//     not hold, and wait much longer before that step gets another chance (it settles, no pumping);
//   - a lower step that brings nothing (processor-bound, a 30 Hz screen) is taken back.
export const STEPS = [1, 0.9, 0.8, 0.72, 0.64, 0.55];
export const BUDGET = 1000 / 60;

const WINDOW = 30, SHORT = 10, SPAN = 800, SETTLE = 12, FIXED = 0.3, PATIENCE = 6;

export class Scaler {
  constructor({ steps = STEPS, budget = BUDGET, start = 1 } = {}) {
    this.steps = steps; this.budget = budget;
    this.i = 0;
    for (let k = 0; k < steps.length; k++) if (steps[k] >= start - 1e-6) this.i = k;
    this.restart();
  }
  get scale() { return this.steps[this.i]; }

  /** Forget the history (new quality tier, a long pause): the present step stays. */
  restart() {
    this.buf = []; this.gpu = []; this.skip = SETTLE; this.long = 0;
    this.lates = [];                                  // missed refreshes in each of the last 4 windows
    this.good = 0;                                    // seconds without trouble
    this.fails = this.steps.map(() => 0);             // how often a step up to this one did not hold
    this.trial = null;                                // { from, avg, up, left } while a change is on probation
    this.hopeless = 0; this.starving = 0; this.avg = 0; this.gpuAvg = null;
  }
  _go(i, trial) {
    this.i = i; this.trial = trial;
    this.buf.length = 0; this.gpu.length = 0; this.lates.length = 0; this.skip = SETTLE; this.good = 0;
    return { scale: this.scale };
  }
  _fits(cost, from, to) {                             // predicted cost of step `to`
    const p = (this.steps[to] / this.steps[from]) ** 2;
    return cost * (FIXED + (1 - FIXED) * p);
  }

  push(ms, gpuMs = null) {
    if (!(ms > 0)) return null;
    if (ms > 90) {
      if (++this.long < 5) { this.buf.length = 0; this.gpu.length = 0; this.skip = SETTLE; return null; }    // tab switch, breakpoint
      if (this.long === 5) this.skip = 0;             // (five in a row: no hitch, a machine that slow)
    } else this.long = 0;
    if (this.skip > 0) { this.skip -= ms > 40 ? 3 : 1; return null; }
    this.buf.push(ms);
    if (gpuMs !== null) this.gpu.push(gpuMs);
    if (this.buf.length < WINDOW && (this.buf.length < SHORT || this.buf.reduce((a, b) => a + b, 0) < SPAN)) return null;

    const B = this.budget, last = this.steps.length - 1;
    const mean = (list) => { const l = list.slice().sort((a, b) => a - b); l.length = Math.ceil(l.length * 0.9); return l.reduce((a, b) => a + b, 0) / l.length; };
    const avg = this.avg = mean(this.buf);
    const gpu = this.gpuAvg = this.gpu.length > SHORT / 2 ? mean(this.gpu) : null;
    const seconds = this.buf.reduce((a, b) => a + b, 0) / 1000;
    this.lates.push(this.buf.filter((x) => x > B * 1.3).length);
    if (this.lates.length > 4) this.lates.shift();
    this.buf.length = 0; this.gpu.length = 0;
    if (this.hopeless > 0) this.hopeless -= seconds;

    const hard = avg > B * 1.09;
    const often = this.lates.reduce((a, b) => a + b, 0) >= 5 && this.lates.filter((n) => n > 0).length >= 2;
    const trial = this.trial;
    if (trial && --trial.left <= 0) this.trial = null;

    if (hard || often) {
      this.good = 0;
      if (trial && trial.up) { this.fails[this.i]++; return this._go(trial.from, null); }            // the step up did not hold
      if (trial && !trial.up && trial.first && avg > trial.avg * 0.94 && (gpu === null || gpu < B * 0.8)) {   // fewer pixels, same time
        this.hopeless = 60;
        return this._go(trial.from, null);
      }
      if (trial) trial.first = false;
      if (this.hopeless > 0 || (gpu !== null && gpu < B * 0.7)) return null;                         // not the pixels' fault
      if (this.i === last) return hard && ++this.starving >= 3 ? (this.starving = 0, { starved: true }) : null;
      const cost = Math.max(avg, gpu !== null ? gpu : 0, B * 1.05);
      let to = this.i + 1;
      while (to < last && this._fits(cost, this.i, to) > B * 0.94) to++;
      return this._go(to, { from: this.i, avg, up: false, first: true, left: 4 });
    }

    if (trial) trial.first = false;
    this.starving = 0;
    if (this.i > 0) {
      this.good += seconds;
      const next = this.i - 1;
      if (this.good >= PATIENCE * 4 ** this.fails[next]) {
        // with a timer (or a fast screen) the cost is known: do not try what cannot fit
        const known = gpu !== null ? gpu : avg < B * 0.8 ? avg : null;
        if (known === null || this._fits(known, this.i, next) < B * 0.9) return this._go(next, { from: this.i, avg, up: true, left: 5 });
        this.good = 0;
      }
    }
    return null;
  }
}
