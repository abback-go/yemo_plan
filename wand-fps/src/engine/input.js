// Input: keyboard/mouse with pointer lock, mapped to named actions, sampled
// once per fixed tick. A script (shots/playtests) can drive the same actions
// deterministically; when a script is set, DOM input is ignored.

export const ACTIONS = [
  'forward', 'back', 'left', 'right',
  'jump', 'crouch', 'crouchHold', 'sprint',
  'fire', 'ads', 'reload',
  'leanLeft', 'leanRight',
  'weapon1', 'weapon2', 'weapon3', 'weaponNext', 'weaponPrev',
  'shockwave', 'ward', 'blink', 'interact',
  'scoreboard', 'pause',
  // duel mode (no default binding: src/duel/input.js binds them while a duel runs)
  'd_attack', 'd_aim', 'd_parry', 'd_dash', 'd_tether', 'd_ember', 'd_quake', 'd_flourish',
];

export const DEFAULT_BINDINGS = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right',
  ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right',
  Space: 'jump', KeyC: 'crouch', ControlLeft: 'crouchHold', ShiftLeft: 'sprint',
  KeyR: 'reload', KeyQ: 'leanLeft', KeyE: 'leanRight',
  Digit1: 'weapon1', Digit2: 'weapon2', Digit3: 'weapon3',
  KeyG: 'shockwave', KeyX: 'ward', KeyV: 'blink', KeyF: 'interact',
  Tab: 'scoreboard', Escape: 'pause',
  Mouse0: 'fire', Mouse2: 'ads', Mouse3: 'blink', Mouse4: 'shockwave',
};

export class Input {
  constructor(element, { live = true } = {}) {
    this.element = element;
    this.bindings = { ...DEFAULT_BINDINGS };
    this.raw = Object.create(null);          // DOM-held actions
    this.down = Object.create(null);         // per-tick sampled state
    this.prev = Object.create(null);
    this.pressedFlags = Object.create(null); // true during the tick it went down
    this.releasedFlags = Object.create(null);
    this.pendingPress = Object.create(null); // taps shorter than a tick
    this.lookX = 0; this.lookY = 0;          // accumulated mouse counts (DOM)
    this.frameLookX = 0; this.frameLookY = 0;
    this.wheel = 0;
    this.sensitivity = 0.0022;               // radians per mouse count
    this.locked = false;
    this.script = null;                      // (tick, s, ctx) => void
    this.scriptState = Object.create(null);
    this.ctx = null;
    for (const a of ACTIONS) { this.down[a] = false; this.prev[a] = false; this.raw[a] = false; }
    if (live) this._attach();
  }

  _attach() {
    const el = this.element;
    const setRaw = (code, v) => {
      const a = this.bindings[code];
      if (!a) return false;
      if (v && !this.raw[a]) this.pendingPress[a] = true;
      this.raw[a] = v;
      return true;
    };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) { if (this.bindings[e.code]) e.preventDefault(); return; }
      if (setRaw(e.code, true) && this.locked) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { setRaw(e.code, false); });
    window.addEventListener('blur', () => { for (const a of ACTIONS) this.raw[a] = false; });
    el.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      setRaw('Mouse' + e.button, true); e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => { setRaw('Mouse' + e.button, false); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.lookX += e.movementX; this.lookY += e.movementY;
    });
    window.addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el;
      if (!this.locked) for (const a of ACTIONS) this.raw[a] = false;
    });
  }

  requestLock() { if (this.element.requestPointerLock) this.element.requestPointerLock(); }

  /** Script API: deterministic driver used by shots and playtests. */
  setScript(fn) { this.script = fn; this.scriptState = Object.create(null); }

  beginTick(tick) {
    for (const a of ACTIONS) this.prev[a] = this.down[a];
    if (this.script) {
      const s = this.scriptState;
      const api = {
        hold: (a, v = true) => { s[a] = !!v; },
        release: (a) => { s[a] = false; },
        tap: (a) => { s['__tap_' + a] = true; },
        look: (dx, dy) => { this.lookX += dx; this.lookY += dy; },
        clear: () => { for (const k in s) s[k] = false; },
      };
      this.script(tick, api, this.ctx);
      for (const a of ACTIONS) {
        const tapped = !!s['__tap_' + a];
        s['__tap_' + a] = false;
        this.down[a] = !!s[a] || tapped;
        this.pressedFlags[a] = (this.down[a] && !this.prev[a]) || tapped;
        this.releasedFlags[a] = !this.down[a] && this.prev[a];
      }
    } else {
      for (const a of ACTIONS) {
        const p = !!this.pendingPress[a];
        this.pendingPress[a] = false;
        this.down[a] = this.raw[a] || p;
        this.pressedFlags[a] = (this.down[a] && !this.prev[a]) || (p && !this.prev[a]);
        this.releasedFlags[a] = !this.down[a] && this.prev[a];
      }
    }
    // wheel -> weapon cycling actions (one per tick)
    this.pressedFlags.weaponNext = this.pressedFlags.weaponNext || this.wheel > 0;
    this.pressedFlags.weaponPrev = this.pressedFlags.weaponPrev || this.wheel < 0;
    this.wheel = 0;
  }

  /** True while held this tick. */
  held(a) { return !!this.down[a]; }
  /** True only on the tick the action went down. */
  pressed(a) { return !!this.pressedFlags[a]; }
  released(a) { return !!this.releasedFlags[a]; }

  /** Consume accumulated look in radians (dyaw, dpitch). Called by the player once per render frame. */
  consumeLook() {
    const dx = this.lookX, dy = this.lookY;
    this.lookX = 0; this.lookY = 0;
    return { yaw: -dx * this.sensitivity, pitch: -dy * this.sensitivity };
  }
}
