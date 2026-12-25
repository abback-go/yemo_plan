// OWNER: hud. Static stylesheet (R6: no CSS animations or transitions —
// every moving value is written from ctx.time by JS).
import { FONT, SERIF, C } from './theme.js';

const TS = '0 1px 1px rgba(0,0,0,0.9), 0 0 6px rgba(0,0,0,0.55)';
const TS_SOFT = '0 1px 2px rgba(0,0,0,0.85), 0 0 10px rgba(0,0,0,0.4)';

export const CSS = `
.wh-root, .wm-root { position: absolute; inset: 0; pointer-events: none; font-family: ${FONT}; color: ${C.parch};
  font-variant-numeric: tabular-nums; -webkit-font-smoothing: antialiased; text-rendering: geometricPrecision; }
.wh-root *, .wm-root * { box-sizing: border-box; }
.wh-anchor { position: absolute; width: 0; height: 0; transform-origin: 0 0; }
.wh-abs { position: absolute; }
.wh-key { display: inline-flex; align-items: center; justify-content: center; min-width: 19px; height: 19px; padding: 0 5px;
  border: 1px solid rgba(239,231,211,0.7); border-radius: 3px; background: rgba(8,10,16,0.55);
  font: 600 11px/1 ${FONT}; letter-spacing: 0; color: ${C.parch}; text-shadow: none;
  box-shadow: inset 0 -2px 0 rgba(255,255,255,0.08), 0 1px 2px rgba(0,0,0,0.6); }
.wh-rule { display: inline-block; height: 1px; background: linear-gradient(90deg, rgba(220,188,120,0), rgba(220,188,120,0.85)); }
.wh-rule.r { background: linear-gradient(90deg, rgba(220,188,120,0.85), rgba(220,188,120,0)); }

/* ---------- centre: crosshair, hitmarker, damage arcs ---------- */
.wh-xh { position: absolute; left: -150px; top: -150px; width: 300px; height: 300px; overflow: visible; }
.wh-hm { position: absolute; left: -60px; top: -60px; width: 120px; height: 120px; overflow: visible; }
.wh-dmg { position: absolute; left: -260px; top: -260px; width: 520px; height: 520px; overflow: visible; }
.wh-warn { position: absolute; left: -200px; width: 400px; top: 58px; text-align: center; font: 700 12.5px/1 ${FONT};
  letter-spacing: 0.24em; color: ${C.ember}; text-shadow: ${TS}; white-space: nowrap; }
.wh-warn .wh-key { margin-right: 8px; border-color: rgba(255,106,69,0.8); color: #ffd6c8; letter-spacing: 0; }
.wh-prompt { position: absolute; left: -260px; width: 520px; top: 104px; display: flex; justify-content: center; align-items: center;
  gap: 10px; font: 500 15px/1 ${FONT}; letter-spacing: 0.06em; color: ${C.parch}; text-shadow: ${TS}; white-space: nowrap; }
.wh-prompt .wh-key { height: 24px; min-width: 24px; font-size: 13px; border-color: ${C.goldHi}; color: ${C.goldHi}; }

.wh-danger { position: absolute; left: -30px; top: -30px; width: 60px; height: 60px; border-radius: 50%; color: #ff6a48;
  background: radial-gradient(circle, rgba(36,5,3,0.82) 0%, rgba(36,5,3,0.6) 52%, rgba(36,5,3,0) 71%); }
.wh-danger .ic { position: absolute; left: 7px; top: 7px; width: 46px; height: 46px; filter: drop-shadow(0 0 5px rgba(255,70,40,0.85)); }
.wh-danger .ar { position: absolute; left: 21px; top: 25px; width: 18px; height: 11px; transform-origin: 9px 5.5px; filter: drop-shadow(0 0 3px rgba(255,70,40,0.8)); }

/* ---------- waypoint ---------- */
.wh-wp { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.wh-wp-in { position: absolute; left: -40px; top: -14px; width: 80px; display: flex; flex-direction: column; align-items: center; transform-origin: 50% 14px; }
.wh-wp svg { width: 22px; height: 22px; color: ${C.goldHi}; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.85)); }
.wh-wp-d { margin-top: 3px; font: 600 11.5px/1 ${FONT}; color: ${C.parch}; letter-spacing: 0.06em; text-shadow: ${TS}; }
.wh-wp-arrow { position: absolute; left: 33px; top: -12px; width: 14px; height: 10px; color: ${C.goldHi}; }

/* ---------- objective (top-left) ---------- */
.wh-tlcol { position: absolute; left: 30px; top: 24px; width: 420px; display: flex; flex-direction: column; align-items: flex-start; }
.wh-obj { position: relative; width: 360px; }
.wh-obj-k { display: flex; align-items: center; gap: 8px; font: 600 10.5px/1 ${FONT}; letter-spacing: 0.26em; color: ${C.gold}; text-shadow: ${TS}; white-space: nowrap; }
.wh-obj-k .wh-rule { width: 22px; }
.wh-obj-k .tag { margin-left: 6px; padding: 3px 6px 3px 7px; border: 1px solid rgba(243,217,154,0.65); color: ${C.goldHi}; letter-spacing: 0.2em; font-size: 9.5px; }
.wh-obj-row { position: relative; display: flex; align-items: flex-start; gap: 9px; margin-top: 9px; padding: 7px 10px 8px 8px;
  background: linear-gradient(90deg, rgba(8,10,16,0.58), rgba(8,10,16,0.0)); border-left: 2px solid ${C.gold}; }
.wh-obj-row svg { flex: 0 0 auto; width: 13px; height: 13px; margin-top: 2px; color: ${C.goldHi}; }
.wh-obj-t { font: 500 15px/1.32 ${FONT}; letter-spacing: 0.02em; color: ${C.parch}; text-shadow: ${TS_SOFT}; }
.wh-obj-glow { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(243,217,154,0.28), rgba(243,217,154,0)); }
.wh-obj-p { display: flex; align-items: center; gap: 9px; margin: 7px 0 0 12px; }
.wh-obj-bar { position: relative; width: 190px; height: 4px; background: rgba(239,231,211,0.16); box-shadow: 0 0 0 1px rgba(0,0,0,0.35); }
.wh-obj-fill { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #b8934c, ${C.goldHi}); }
.wh-obj-pct { font: 600 11px/1 ${FONT}; color: ${C.goldHi}; letter-spacing: 0.08em; text-shadow: ${TS}; }

/* ---------- compass (top-centre) ---------- */
.wh-cmp { position: absolute; left: -300px; top: 12px; width: 600px; height: 64px; }
.wh-cmp canvas { position: absolute; left: 0; top: 0; width: 600px; height: 64px; }
.wh-notes { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin-top: 16px; }
.wh-note { display: flex; align-items: center; gap: 10px; padding: 6px 18px 6px 10px; font: 600 12px/1 ${FONT}; letter-spacing: 0.26em; color: ${C.parch};
  text-shadow: ${TS}; background: linear-gradient(90deg, rgba(8,10,16,0.62), rgba(8,10,16,0)); white-space: nowrap; }
.wh-note i { display: block; width: 6px; height: 6px; transform: rotate(45deg); background: ${C.goldHi}; box-shadow: 0 0 6px rgba(243,217,154,0.7); }
.wh-note .wh-rule { width: 40px; }

/* ---------- kill feed (top-right) ---------- */
.wh-feed { position: absolute; right: 28px; top: 24px; width: 520px; }
.wh-kf { position: absolute; right: 0; height: 26px; display: flex; align-items: center; gap: 9px; padding: 0 12px 0 26px;
  font: 500 13.5px/1 ${FONT}; letter-spacing: 0.02em; white-space: nowrap; text-shadow: ${TS};
  background: linear-gradient(270deg, rgba(8,10,16,0.66) 0%, rgba(8,10,16,0.5) 55%, rgba(8,10,16,0) 100%); }
.wh-kf::after { content: ''; position: absolute; right: 0; top: 0; bottom: 0; width: 2px; background: ${C.gold}; opacity: 0.85; }
.wh-kf.enemy::after { background: ${C.ember}; }
.wh-kf .a { color: ${C.goldHi}; font-weight: 700; }
.wh-kf .a.enemy { color: ${C.ember}; }
.wh-kf .v { color: #ff8a6a; }
.wh-kf .v.ally { color: ${C.arcane}; }
.wh-kf .w { display: inline-flex; align-items: center; gap: 5px; color: ${C.parch}; opacity: 0.92; }
.wh-kf .w svg { width: 64px; height: 16px; filter: drop-shadow(0 1px 1px rgba(0,0,0,0.9)); }
.wh-kf .w span { font-size: 10.5px; letter-spacing: 0.12em; color: ${C.parchDim}; }
.wh-kf .hs { width: 15px; height: 15px; color: ${C.goldHi}; }

/* ---------- minimap + health (bottom-left) ---------- */
.wh-mm { position: absolute; left: 28px; bottom: 26px; width: 212px; }
.wh-mm-z { display: flex; align-items: center; gap: 7px; height: 14px; margin-bottom: 7px; font: 600 10.5px/1 ${FONT}; letter-spacing: 0.26em; color: ${C.parchDim}; text-shadow: ${TS}; white-space: nowrap; }
.wh-mm-z .wh-rule { width: 16px; }
.wh-mm canvas { display: block; width: 212px; height: 212px; }
.wh-hp { display: flex; align-items: center; gap: 7px; margin-top: 9px; height: 14px; }
.wh-hp svg { width: 13px; height: 13px; color: ${C.parch}; filter: drop-shadow(0 1px 1px rgba(0,0,0,0.8)); }
.wh-hp-bar { position: relative; flex: 1 1 auto; height: 5px; background: rgba(239,231,211,0.14); box-shadow: 0 0 0 1px rgba(0,0,0,0.4); }
.wh-hp-fill { position: absolute; left: 0; top: 0; bottom: 0; }
.wh-hp-ghost { position: absolute; top: 0; bottom: 0; background: rgba(255,214,196,0.42); }
.wh-hp-seg { position: absolute; inset: 0; background: repeating-linear-gradient(90deg, rgba(0,0,0,0) 0, rgba(0,0,0,0) 15.5px, rgba(6,8,12,0.85) 15.5px, rgba(6,8,12,0.85) 17px); }
.wh-hp-n { width: 30px; text-align: right; font: 700 13px/1 ${FONT}; color: ${C.parch}; text-shadow: ${TS}; }

/* ---------- weapon + equipment (bottom-right) ---------- */
.wh-wpn { position: absolute; right: 30px; bottom: 24px; width: 380px; display: flex; flex-direction: column; align-items: flex-end; }
.wh-eq { display: flex; gap: 12px; margin-bottom: 12px; }
.wh-eqs { position: relative; width: 50px; display: flex; flex-direction: column; align-items: center; }
.wh-eqs svg.ring { width: 46px; height: 46px; overflow: visible; }
.wh-eqs svg.ic { position: absolute; left: 9px; top: 4px; width: 32px; height: 32px; color: ${C.parch}; }
.wh-eqs .n { position: absolute; right: -2px; top: -3px; font: 700 11px/1 ${FONT}; color: ${C.parch}; text-shadow: ${TS}; }
.wh-eqs .cd { position: absolute; left: 0; width: 50px; top: 15px; text-align: center; font: 700 13px/1 ${FONT}; color: ${C.parch}; text-shadow: ${TS}; }
.wh-eqs .lb { display: flex; align-items: center; gap: 4px; margin-top: 3px; font: 500 10px/1 ${FONT}; letter-spacing: 0.08em; color: ${C.parchDim}; text-shadow: ${TS}; white-space: nowrap; }
.wh-eqs .lb .wh-key { min-width: 15px; height: 15px; padding: 0 3px; font-size: 9.5px; }
.wh-wn { display: flex; align-items: baseline; gap: 10px; white-space: nowrap; }
.wh-wn .c { font: 500 10.5px/1 ${FONT}; letter-spacing: 0.24em; color: ${C.parchDim}; text-shadow: ${TS}; }
.wh-wn .n { font: 700 18px/1 ${SERIF}; letter-spacing: 0.08em; color: ${C.goldHi}; text-shadow: ${TS_SOFT}; }
.wh-wc { display: flex; align-items: flex-end; gap: 10px; margin-top: 2px; }
.wh-wc .wic { width: 112px; height: 28px; margin: 0 6px 13px 0; color: rgba(239,231,211,0.78); filter: drop-shadow(0 1px 1px rgba(0,0,0,0.9)); }
.wh-wc .big { font: 700 54px/0.95 ${FONT}; letter-spacing: -0.01em; color: ${C.parch}; text-shadow: 0 2px 2px rgba(0,0,0,0.75), 0 0 14px rgba(0,0,0,0.45); }
.wh-wc .sep { width: 1px; height: 38px; margin-bottom: 6px; background: linear-gradient(180deg, rgba(220,188,120,0), rgba(220,188,120,0.85)); }
.wh-wc .side { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; margin-bottom: 7px; }
.wh-wc .max { font: 600 17px/1 ${FONT}; color: ${C.parchDim}; text-shadow: ${TS}; }
.wh-wc .lbl { display: flex; align-items: center; gap: 4px; font: 500 9.5px/1 ${FONT}; letter-spacing: 0.24em; color: ${C.arcaneDim}; text-shadow: ${TS}; }
.wh-wc .lbl svg { width: 7px; height: 10px; color: ${C.arcane}; }
.wh-pips { position: relative; display: flex; justify-content: flex-end; align-items: flex-end; gap: 2px; height: 14px; margin-top: 6px; }
.wh-pip { width: 3px; height: 11px; background: ${C.parch}; box-shadow: 0 0 0 1px rgba(0,0,0,0.35); }
.wh-pips.lance .wh-pip { width: 12px; height: 4px; margin-left: 2px; clip-path: polygon(0 50%, 22% 0, 100% 50%, 22% 100%); }
.wh-pips.shard .wh-pip { width: 9px; height: 12px; margin-left: 1px; clip-path: polygon(50% 0, 100% 40%, 50% 100%, 0 40%); }
.wh-pip.off { background: rgba(239,231,211,0.17); }
.wh-pip.low { background: ${C.ember}; }
.wh-pip.fill { background: ${C.arcane}; }
.wh-rl { display: flex; align-items: center; gap: 9px; height: 14px; margin-top: 7px; font: 600 10.5px/1 ${FONT}; letter-spacing: 0.24em; color: ${C.arcane}; text-shadow: ${TS}; white-space: nowrap; }
.wh-rl-bar { position: relative; width: 150px; height: 3px; background: rgba(184,212,255,0.18); }
.wh-rl-fill { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, rgba(184,212,255,0.5), #e6f0ff); box-shadow: 0 0 6px rgba(184,212,255,0.8); }

/* ---------- banner / subtitles ---------- */
.wh-ban { position: absolute; left: -500px; width: 1000px; top: -228px; display: flex; flex-direction: column; align-items: center; text-align: center; }
.wh-ban-k { display: flex; align-items: center; gap: 14px; font: 600 11.5px/1 ${FONT}; letter-spacing: 0.5em; color: ${C.gold}; text-shadow: ${TS}; }
.wh-ban-k .wh-rule { width: 60px; }
.wh-ban-t { margin-top: 12px; font: 700 46px/1.05 ${SERIF}; letter-spacing: 0.14em; color: ${C.parch};
  text-shadow: 0 2px 3px rgba(0,0,0,0.8), 0 0 26px rgba(0,0,0,0.55), 0 0 40px rgba(220,188,120,0.18); white-space: nowrap; }
.wh-ban-o { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.wh-ban-o .wh-rule { width: 160px; }
.wh-ban-o i { display: block; width: 7px; height: 7px; transform: rotate(45deg); border: 1px solid ${C.goldHi}; }
.wh-ban-s { margin-top: 12px; font: 500 15px/1.4 ${FONT}; letter-spacing: 0.14em; color: ${C.parchDim}; text-shadow: ${TS_SOFT}; }
.wh-sub { position: absolute; left: -430px; width: 860px; bottom: 132px; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.wh-sub-l { max-width: 860px; padding: 6px 14px 7px; text-align: center; font: 500 17px/1.42 ${FONT}; letter-spacing: 0.02em; color: ${C.parch};
  background: rgba(6,8,12,0.52); text-shadow: 0 1px 2px rgba(0,0,0,0.9); }
.wh-sub-l b { font-weight: 700; margin-right: 8px; }

/* ---------- full-screen layers ---------- */
.wh-vig { position: absolute; inset: 0; background: radial-gradient(ellipse 75% 78% at 50% 50%, rgba(0,0,0,0) 50%, rgba(120,8,4,0.42) 82%, rgba(80,0,0,0.88) 100%); }
.wh-hidden { display: none !important; }

/* ---------- menus (uiRoot) ---------- */
.wm-layer { position: absolute; inset: 0; pointer-events: auto; cursor: default; }
.wm-title-bg { position: absolute; inset: 0;
  background:
    radial-gradient(ellipse 60% 58% at 50% 44%, rgba(4,6,12,0.25), rgba(4,6,12,0.0) 60%),
    linear-gradient(180deg, rgba(3,4,9,0.82) 0%, rgba(3,4,9,0.35) 30%, rgba(3,4,9,0.38) 62%, rgba(3,4,9,0.92) 100%),
    radial-gradient(ellipse 95% 90% at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.7) 100%); }
.wm-col { position: absolute; left: -460px; width: 920px; top: -316px; display: flex; flex-direction: column; align-items: center; text-align: center; }
.wm-crest { width: 124px; height: 149px; filter: drop-shadow(0 4px 12px rgba(0,0,0,0.7)) drop-shadow(0 0 22px rgba(220,188,120,0.18)); }
.wm-name { margin-top: 18px; font: 700 84px/1 ${SERIF}; letter-spacing: 0.2em; padding-left: 0.2em; color: #f4ead2;
  background: linear-gradient(180deg, #fff6df 0%, #efdcae 46%, #b8924e 100%); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 3px 3px rgba(0,0,0,0.85)) drop-shadow(0 0 30px rgba(0,0,0,0.6)); white-space: nowrap; }
.wm-orn { display: flex; align-items: center; gap: 12px; margin-top: 18px; }
.wm-orn .wh-rule { width: 150px; }
.wm-orn i { display: block; width: 8px; height: 8px; transform: rotate(45deg); border: 1px solid ${C.goldHi}; background: rgba(220,188,120,0.2); }
.wm-orn i.s { width: 4px; height: 4px; border: none; background: ${C.gold}; }
.wm-sub { margin-top: 16px; font: 600 17px/1 ${SERIF}; letter-spacing: 0.62em; padding-left: 0.62em; color: ${C.gold}; text-shadow: ${TS_SOFT}; white-space: nowrap; }
.wm-motto { margin-top: 14px; font: 400 13.5px/1 ${SERIF}; letter-spacing: 0.22em; color: ${C.parchDim}; text-shadow: ${TS_SOFT}; }
.wm-start { display: flex; align-items: center; gap: 16px; margin-top: 56px; font: 600 16px/1 ${FONT}; letter-spacing: 0.42em; padding-left: 0.42em; color: ${C.parch}; text-shadow: ${TS_SOFT}; white-space: nowrap; }
.wm-start .br { display: block; width: 10px; height: 26px; border: 1px solid ${C.goldDim}; }
.wm-start .br.l { border-right: none; } .wm-start .br.r { border-left: none; }
.wm-start .msg { padding: 0 6px; }
.wm-modes { display: flex; align-items: center; justify-content: center; gap: 44px; margin-top: 46px; }
.wm-mode { margin-top: 0; font-size: 18px; color: ${C.parchDim}; cursor: pointer; pointer-events: auto; padding-top: 6px; padding-bottom: 6px; }
.wm-mode .br { border-color: transparent; }
.wm-mode.on { color: ${C.parch}; } .wm-mode.on .br { border-color: ${C.goldDim}; }
.wm-mode:hover { color: ${C.goldHi}; } .wm-mode:hover .br { border-color: ${C.goldHi}; }
.wm-hint { margin-top: 20px; font: 500 12px/1 ${FONT}; letter-spacing: 0.34em; padding-left: 0.34em; color: ${C.parchDim}; text-shadow: ${TS_SOFT}; white-space: nowrap; }
.wm-ctl { position: absolute; left: -470px; width: 940px; bottom: 34px; }
.wm-ctl-h { display: flex; align-items: center; justify-content: center; gap: 12px; font: 600 10.5px/1 ${FONT}; letter-spacing: 0.4em; color: ${C.gold}; text-shadow: ${TS}; }
.wm-ctl-h .wh-rule { width: 120px; }
.wm-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px 14px; margin-top: 14px; }
.wm-c { display: flex; align-items: center; gap: 6px; font: 500 11.5px/1 ${FONT}; color: ${C.parchDim}; text-shadow: ${TS}; white-space: nowrap; }
.wm-c .keys { display: flex; gap: 3px; }
.wm-c .wh-key { height: 18px; min-width: 18px; font-size: 10px; border-color: rgba(239,231,211,0.45); }
.wm-foot { position: absolute; right: 26px; bottom: 16px; font: 500 10px/1 ${FONT}; letter-spacing: 0.18em; color: rgba(239,231,211,0.38); white-space: nowrap; }
.wm-err { margin-top: 14px; font: 500 12px/1 ${FONT}; color: ${C.ember}; letter-spacing: 0.08em; }

.wm-dim { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(3,4,9,0.9) 0%, rgba(3,4,9,0.72) 42%, rgba(3,4,9,0.55) 100%); }
.wm-pause { position: absolute; left: 96px; top: 150px; width: 420px; }
.wm-pause-k { display: flex; align-items: center; gap: 10px; font: 600 11px/1 ${FONT}; letter-spacing: 0.4em; color: ${C.gold}; }
.wm-pause-k .wh-rule { width: 28px; }
.wm-pause-t { margin-top: 12px; font: 700 44px/1 ${SERIF}; letter-spacing: 0.16em; color: ${C.parch}; text-shadow: ${TS_SOFT}; }
.wm-items { margin-top: 34px; display: flex; flex-direction: column; gap: 4px; }
.wm-item { position: relative; display: flex; align-items: center; height: 44px; padding-left: 22px; font: 500 19px/1 ${FONT}; letter-spacing: 0.24em;
  color: ${C.parchDim}; cursor: pointer; pointer-events: auto; }
.wm-item::before { content: ''; position: absolute; left: 0; top: 10px; bottom: 10px; width: 2px; background: transparent; }
.wm-item.on, .wm-item:hover { color: ${C.goldHi}; background: linear-gradient(90deg, rgba(220,188,120,0.16), rgba(220,188,120,0)); }
.wm-item.on::before, .wm-item:hover::before { background: ${C.goldHi}; }
.wm-recap { position: absolute; right: 96px; top: 150px; width: 380px; text-align: right; }
.wm-recap .k { font: 600 10.5px/1 ${FONT}; letter-spacing: 0.36em; color: ${C.gold}; }
.wm-recap .t { margin-top: 12px; font: 500 16px/1.45 ${FONT}; color: ${C.parch}; }
.wm-recap .m { margin-top: 24px; font: 400 13px/1.5 ${SERIF}; color: ${C.parchDim}; letter-spacing: 0.1em; }
.wm-ctlbox { position: absolute; right: 96px; top: 158px; width: 600px; padding: 22px 26px 26px; background: linear-gradient(180deg, rgba(10,12,20,0.7), rgba(10,12,20,0.45)); border-top: 1px solid rgba(220,188,120,0.5); }
.wm-ctlbox .wm-grid { grid-template-columns: repeat(2, 1fr); gap: 13px 30px; margin-top: 18px; }
.wm-ctlbox .wm-c { font-size: 13px; color: ${C.parch}; }
.wm-ctlbox .wm-c .wh-key { height: 21px; min-width: 21px; font-size: 11px; }

.wm-death-bg { position: absolute; inset: 0; background: radial-gradient(ellipse 80% 70% at 50% 48%, rgba(40,4,4,0.5), rgba(10,0,0,0.9) 100%); }
.wm-death { position: absolute; left: -460px; width: 920px; top: -90px; display: flex; flex-direction: column; align-items: center; text-align: center; }
.wm-death-t { font: 700 64px/1 ${SERIF}; letter-spacing: 0.3em; padding-left: 0.3em; color: #f0d6c8; text-shadow: 0 2px 3px rgba(0,0,0,0.9), 0 0 30px rgba(160,20,10,0.6); }
.wm-death-o { margin-top: 18px; }
.wm-death-o .wh-rule { background: linear-gradient(90deg, rgba(200,60,40,0), rgba(220,90,70,0.85)); }
.wm-death-o .wh-rule.r { background: linear-gradient(90deg, rgba(220,90,70,0.85), rgba(200,60,40,0)); }
.wm-death-o i { border-color: #e07a62; background: rgba(200,60,40,0.25); }
.wm-death-c { margin-top: 18px; font: 500 15px/1 ${FONT}; letter-spacing: 0.2em; color: rgba(240,214,200,0.75); }
.wm-death-p { display: flex; align-items: center; gap: 12px; margin-top: 46px; font: 600 14px/1 ${FONT}; letter-spacing: 0.24em; color: ${C.parch}; }

.wm-res-bg { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(3,4,9,0.78), rgba(3,4,9,0.9)); }
.wm-res { position: absolute; left: -440px; width: 880px; top: -262px; display: flex; flex-direction: column; align-items: center; text-align: center; }
.wm-res-crest { width: 58px; height: 70px; margin-bottom: 18px; filter: drop-shadow(0 3px 8px rgba(0,0,0,0.7)) drop-shadow(0 0 18px rgba(220,188,120,0.22)); }
.wm-res-m { margin-top: 28px; font: 400 13px/1 ${SERIF}; letter-spacing: 0.22em; color: ${C.parchDim}; }
.wm-res-k { display: flex; align-items: center; gap: 14px; font: 600 11.5px/1 ${FONT}; letter-spacing: 0.5em; color: ${C.gold}; }
.wm-res-k .wh-rule { width: 80px; }
.wm-res-t { margin-top: 16px; font: 700 62px/1 ${SERIF}; letter-spacing: 0.24em; padding-left: 0.24em;
  background: linear-gradient(180deg, #fff6df 0%, #efdcae 50%, #b8924e 100%); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 3px 3px rgba(0,0,0,0.85)); }
.wm-res-s { margin-top: 14px; font: 500 15px/1 ${SERIF}; letter-spacing: 0.4em; color: ${C.parchDim}; }
.wm-stats { display: flex; margin-top: 54px; border-top: 1px solid rgba(220,188,120,0.35); border-bottom: 1px solid rgba(220,188,120,0.35); }
.wm-st { width: 200px; padding: 22px 0 24px; display: flex; flex-direction: column; align-items: center; gap: 12px; }
.wm-st + .wm-st { border-left: 1px solid rgba(220,188,120,0.22); }
.wm-st .l { font: 600 11px/1 ${FONT}; letter-spacing: 0.4em; padding-left: 0.4em; color: ${C.gold}; }
.wm-st .v { font: 700 40px/1 ${FONT}; color: ${C.parch}; text-shadow: ${TS_SOFT}; }
.wm-res-p { margin-top: 30px; font: 600 13px/1 ${FONT}; letter-spacing: 0.36em; color: ${C.parchDim}; }
`;
