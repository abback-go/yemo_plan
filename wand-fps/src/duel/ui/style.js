// OWNER: duel/ui. Static styles of the duel's HUD and layers, on top of hud/style.js (same palette, same
// type). No transitions and no animations (R6): everything that moves is written by script.
import { FONT, SERIF, C } from '../../hud/theme.js';

const TS = '0 1px 1px rgba(0,0,0,0.9), 0 0 6px rgba(0,0,0,0.6)';

export const CSS = `
/* the campaign's instruments mean nothing here */
.duel .wh-mm, .duel .wh-wpn, .duel .wh-cmp, .duel .wh-xh, .duel .wh-hm, .duel .wh-dmg, .duel .wh-warn, .duel .wh-danger, .duel .wh-prompt,
.duel .wh-tlcol, .duel .wh-feed, .duel .wh-wp { display: none !important; }

.wd-root { position: absolute; inset: 0; }
.wd-mid { position: absolute; left: -320px; top: -320px; width: 640px; height: 640px; overflow: visible; }
.wd-edge { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.wd-edge svg { position: absolute; left: -90px; top: -110px; width: 100px; height: 220px; overflow: visible; }

/* ---------- foe ---------- */
.wd-foe { position: absolute; left: -400px; top: 0; width: 800px; height: 0; }
.wd-veil { position: absolute; left: 40px; right: 40px; top: -40px; height: 128px;
  background: radial-gradient(ellipse 50% 50% at 50% 50%, rgba(5,6,12,0.7) 0%, rgba(5,6,12,0.42) 45%, rgba(5,6,12,0) 100%); }
.wd-foe-n { position: absolute; left: 0; right: 0; top: 15px; text-align: center; transform-origin: 50% 0; font: 700 34px/1 ${SERIF}; letter-spacing: 0.24em; text-indent: 0.24em;
  color: ${C.parch}; text-shadow: 0 2px 3px rgba(0,0,0,0.9), 0 0 18px rgba(0,0,0,0.75); white-space: nowrap; }
.wd-card { position: absolute; left: 0; right: 0; top: 112px; height: 170px; }
.wd-card::before { content: ''; position: absolute; left: 0; right: 0; top: -92px; bottom: -58px; z-index: -1;
  background: radial-gradient(ellipse 50% 50% at 50% 50%, rgba(4,5,10,0.8) 0%, rgba(4,5,10,0.62) 45%, rgba(4,5,10,0) 100%); }
.wd-card-k { position: absolute; left: 0; right: 0; top: -8px; display: flex; justify-content: center; align-items: center; gap: 14px;
  font: 600 11.5px/1 ${FONT}; letter-spacing: 0.44em; color: ${C.gold}; text-shadow: ${TS}; white-space: nowrap; }
.wd-card-k .wh-rule { width: 56px; }
.wd-card-o { position: absolute; left: 0; right: 0; top: 100px; display: flex; justify-content: center; align-items: center; gap: 12px; }
.wd-card-o .wh-rule { width: 170px; }
.wd-card-o i { display: block; width: 7px; height: 7px; transform: rotate(45deg); border: 1px solid ${C.goldHi}; }
.wd-card-s { position: absolute; left: 0; right: 0; top: 122px; text-align: center; font: 500 14.5px/1 ${SERIF}; letter-spacing: 0.24em; text-indent: 0.24em;
  color: #efe7d3; text-shadow: ${TS}; white-space: nowrap; }
.wd-gauge { position: absolute; left: 170px; width: 460px; top: 42px; height: 20px; transform-origin: 50% 0; }
.wd-fb { position: absolute; left: 0; right: 0; top: 0; height: 5px; background: rgba(9,10,16,0.82); box-shadow: 0 0 0 1px rgba(0,0,0,0.5), 0 0 8px rgba(0,0,0,0.5);
  clip-path: polygon(0 50%, 5px 0, calc(100% - 5px) 0, 100% 50%, calc(100% - 5px) 100%, 5px 100%); }
.wd-fb-g, .wd-fb-f { position: absolute; left: 0; top: 0; bottom: 0; }
.wd-fb-g { background: #f6ddb8; }
.wd-fb-f { background: linear-gradient(180deg, #ff9a63 0%, #e8542a 48%, #a92f14 100%); }
.wd-fb-e { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #fff3da; }
.wd-fb-end { position: absolute; top: -0.5px; width: 6px; height: 6px; transform: rotate(45deg); background: ${C.gold}; box-shadow: 0 0 0 1px rgba(0,0,0,0.55); }
.wd-fb-end.l { left: -13px; } .wd-fb-end.r { right: -13px; }
.wd-poise { position: absolute; left: 6px; right: 6px; top: 10px; height: 3px; display: flex; gap: 3px; }
.wd-tile { position: relative; flex: 1 1 0; height: 3px; background: rgba(9,10,16,0.72); box-shadow: 0 0 0 0.5px rgba(0,0,0,0.5); }
.wd-tile i { position: absolute; left: 0; top: 0; bottom: 0; background: #d9c9a2; }
.wd-tile b { position: absolute; left: 0; right: 0; top: 0; height: 3px; background: #fff6df; opacity: 0; }
.wd-poise.open .wd-tile i { background: #ffb061; box-shadow: 0 0 5px rgba(255,140,60,0.9); }

/* ---------- player ---------- */
.wd-me { position: absolute; left: 34px; bottom: 30px; width: 300px; }
.wd-me::before { content: ''; position: absolute; left: -70px; bottom: -64px; width: 420px; height: 170px; z-index: -1;
  background: radial-gradient(ellipse 50% 50% at 46% 58%, rgba(5,6,12,0.5) 0%, rgba(5,6,12,0.24) 50%, rgba(5,6,12,0) 100%); }
.wd-pips { display: flex; gap: 20px; margin: 0 0 9px 1px; }
.wd-pip { display: flex; align-items: center; gap: 5px; height: 22px; }
.wd-pip svg { width: 25px; height: 25px; margin-left: -4px; overflow: visible; }
.wd-pip-t { display: flex; align-items: center; gap: 6px; font: 600 12px/1 ${FONT}; letter-spacing: 0.08em; color: ${C.parch}; text-shadow: ${TS}; white-space: nowrap; }
.wd-pip-t .wh-key { height: 16px; min-width: 16px; padding: 0 4px; font-size: 9.5px; border-color: rgba(239,231,211,0.55); }
.wd-hp { display: flex; align-items: center; gap: 8px; height: 14px; }
.wd-hp svg { width: 14px; height: 14px; margin-left: 1px; filter: drop-shadow(0 1px 1px rgba(0,0,0,0.8)); }
.wd-hp-b { position: relative; width: 216px; height: 5px; background: rgba(9,10,16,0.78); box-shadow: 0 0 0 1px rgba(0,0,0,0.45), 0 0 8px rgba(0,0,0,0.45);
  clip-path: polygon(0 0, calc(100% - 4px) 0, 100% 50%, calc(100% - 4px) 100%, 0 100%); }
.wd-hp-g, .wd-hp-f { position: absolute; left: 0; top: 0; bottom: 0; }
.wd-hp-g { background: #ff8a66; }
.wd-hp-n { width: 32px; font: 700 14px/1 ${FONT}; color: ${C.parch}; text-shadow: ${TS}; }

/* ---------- hint ---------- */
.wd-hint { position: absolute; left: -320px; width: 640px; bottom: 74px; display: flex; justify-content: center; align-items: center; gap: 11px;
  font: 600 16px/1 ${FONT}; letter-spacing: 0.05em; color: ${C.parch}; text-shadow: ${TS}; white-space: nowrap; }
.wd-hint::before { content: ''; position: absolute; left: 60px; right: 60px; top: -14px; bottom: -14px; z-index: -1;
  background: radial-gradient(ellipse 50% 50% at 50% 50%, rgba(5,6,12,0.72) 0%, rgba(5,6,12,0.5) 45%, rgba(5,6,12,0) 100%); }
.wd-hint-k { display: inline-flex; gap: 5px; }
.wd-hint .wh-key { height: 25px; min-width: 25px; padding: 0 8px; font-size: 13px; border-color: ${C.goldHi}; color: ${C.goldHi}; background: rgba(8,10,16,0.8); }

/* ---------- pause ---------- */
.wd-pause { left: 84px; top: -196px; width: 380px; }
.wd-pause .wm-item { font-size: 18px; letter-spacing: 0.16em; }
.wd-pause .wm-item:not(.on), .wd-pause .wm-item:not(.on):hover { background: none; color: ${C.parchDim}; }
.wd-pause .wm-item:not(.on)::before { background: transparent; }
.wd-err { max-width: 340px; line-height: 1.5; }
.wd-panel { position: absolute; right: 72px; top: -272px; width: 652px; height: 544px; padding: 20px 28px 22px;
  background: linear-gradient(180deg, rgba(10,12,20,0.8), rgba(10,12,20,0.62)); border-top: 1px solid rgba(220,188,120,0.5); }
.wd-panel-h { display: flex; align-items: center; gap: 12px; height: 14px; font: 600 11.5px/1 ${FONT}; letter-spacing: 0.36em; color: ${C.gold}; }
.wd-panel-h .wh-rule { flex: 1 1 auto; }
.wd-reset { font: 500 12px/1 ${FONT}; letter-spacing: 0.06em; color: ${C.parchDim}; cursor: pointer; padding: 5px 8px; margin: -5px -8px -5px 0; }
.wd-reset.on { color: ${C.goldHi}; }
.wd-opts { margin-top: 9px; }
.wd-opt { position: relative; display: flex; align-items: center; height: 35px; margin: 0 -12px; padding: 0 12px; }
.wd-opt.on { background: linear-gradient(90deg, rgba(220,188,120,0.15), rgba(220,188,120,0.02)); }
.wd-opt.on::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 2px; background: ${C.goldHi}; }
.wd-opt-l { width: 128px; font: 500 14px/1 ${FONT}; letter-spacing: 0.04em; color: ${C.parch}; white-space: nowrap; }
.wd-opt.on .wd-opt-l { color: ${C.goldHi}; }
.wd-sl { position: relative; width: 372px; height: 35px; cursor: pointer; touch-action: none; }
.wd-sl-r { position: absolute; left: 8px; right: 8px; top: 16px; height: 3px; background: rgba(239,231,211,0.2); }
.wd-sl-f { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #a5824a, ${C.goldHi}); }
.wd-sl-r i { position: absolute; top: -4.5px; width: 12px; height: 12px; margin-left: -6px; transform: rotate(45deg); background: #12141d; border: 1.5px solid ${C.goldHi}; box-shadow: 0 1px 3px rgba(0,0,0,0.8); }
.wd-opt.on .wd-sl-r i { background: ${C.goldHi}; }
.wd-opt-v { flex: 1 1 auto; text-align: right; font: 600 14px/1 ${FONT}; color: ${C.parch}; white-space: nowrap; }
.wd-seg { display: flex; margin-left: 8px; border: 1px solid rgba(239,231,211,0.24); }
.wd-seg span { width: 50px; height: 24px; display: flex; align-items: center; justify-content: center; font: 500 13px/1 ${FONT}; color: ${C.parchDim}; cursor: pointer; }
.wd-seg span + span { border-left: 1px solid rgba(239,231,211,0.16); }
.wd-seg span:hover { color: ${C.goldHi}; }
.wd-seg span.on { background: ${C.gold}; color: #15120b; font-weight: 700; }
.wd-q { font: 500 12px/1 ${FONT}; color: ${C.parchDim}; }
.wd-ctl-h { margin-top: 18px; }
.wd-ctls { display: grid; grid-template-columns: 1.15fr 1fr 1fr; gap: 9px 16px; margin-top: 14px; }
.wd-ctls .wm-c { font-size: 13px; color: ${C.parch}; height: 21px; }
.wd-ctls .wm-c .wh-key { height: 20px; min-width: 20px; font-size: 11px; }

/* ---------- the fall and the record ---------- */
.wd-death { top: -112px; }
.wd-ans { display: flex; justify-content: center; align-items: center; gap: 14px; margin-top: 44px; }
.wd-btn { display: flex; align-items: center; gap: 10px; padding: 11px 18px; font: 600 15px/1 ${FONT}; letter-spacing: 0.14em; color: ${C.parchDim}; cursor: pointer; pointer-events: auto; white-space: nowrap; text-shadow: ${TS}; }
.wd-btn.on { color: ${C.parch}; }
.wd-btn:hover { color: ${C.goldHi}; }
.wd-btn .wh-key { height: 23px; min-width: 23px; padding: 0 7px; font-size: 12px; }
.wd-btn.on .wh-key { border-color: ${C.goldHi}; color: ${C.goldHi}; }
.wd-res-bg { background: radial-gradient(ellipse 70% 62% at 50% 47%, rgba(4,5,10,0.86) 0%, rgba(4,5,10,0.66) 60%, rgba(4,5,10,0.5) 100%); }
.wd-res { top: -196px; left: -470px; width: 940px; }
.wd-res-t { font-size: 54px; letter-spacing: 0.14em; padding-left: 0.14em; white-space: nowrap; }
.wd-res .wm-res-s { letter-spacing: 0.24em; }
.wd-res .wm-stats { margin-top: 44px; }
.wd-st { width: 178px; }
.wd-st .l { font-size: 12px; letter-spacing: 0.16em; padding-left: 0.16em; white-space: nowrap; }
.wd-st .v small { font-size: 22px; font-weight: 600; opacity: 0.7; }
`;
