// OWNER: core (player). Movement telemetry overlay for movement shots only
// (never created in the live game). Korean labels (R7), drawn from the
// engine clock once per render frame (R6: no CSS animation).

const STATE_KO = { ground: '지상', air: '공중', slide: '슬라이드', mantle: '맨틀' };
const FONT = '"Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
const SERIF = '"Noto Serif CJK KR", "Noto Serif KR", "Batang", serif';

export function attachTelemetry(ctx, { title = '이동 계측', seconds = 2.4 } = {}) {
  const p = ctx.player;
  const W = 340, H = 196, DPR = 1;
  const cv = document.createElement('canvas');
  cv.width = W * DPR; cv.height = H * DPR;
  Object.assign(cv.style, { position: 'fixed', left: '22px', bottom: '22px', width: W + 'px', height: H + 'px', pointerEvents: 'none', zIndex: 50 });
  document.body.appendChild(cv);
  const g = cv.getContext('2d');
  const hist = [];
  const maxN = Math.round(seconds * 60);

  function stateLabel(d) {
    let s = STATE_KO[d.state] || d.state;
    if (d.state === 'mantle' && p.mantleKind === 'vault') s = '뛰어넘기';
    if (d.state === 'ground' && d.sprinting) s = '질주';
    else if (d.state === 'ground' && d.crouched) s = '앉기';
    return s;
  }

  function draw() {
    const d = p.debug();
    hist.push({ v: d.speed, e: d.eye, s: d.state });
    if (hist.length > maxN) hist.shift();
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.clearRect(0, 0, W, H);
    // panel
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(12,16,28,0.80)'); grad.addColorStop(1, 'rgba(8,10,18,0.70)');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(214,182,110,0.95)'; g.fillRect(0, 0, W, 2);
    g.fillStyle = 'rgba(214,182,110,0.35)'; g.fillRect(0, H - 1, W, 1);
    g.font = `600 14px ${SERIF}`; g.fillStyle = '#e6cf98'; g.textBaseline = 'top';
    g.fillText(title, 14, 10);
    g.font = `500 11px ${FONT}`; g.fillStyle = 'rgba(200,210,230,0.55)';
    g.textAlign = 'right'; g.fillText(`t ${ctx.time.t.toFixed(2)} s`, W - 14, 12); g.textAlign = 'left';
    // rows
    const rows = [
      ['상태', stateLabel(d)], ['속도', `${d.speed.toFixed(2)} m/s`],
      ['눈높이', `${d.eye.toFixed(2)} m`], ['시야각', `${d.fov.toFixed(1)}°`],
      ['카메라 롤', `${(d.roll * 57.2958).toFixed(1)}°`], ['기울이기', `${(d.lean * 0.45).toFixed(2)} m`],
    ];
    for (let i = 0; i < rows.length; i++) {
      const col = i % 2, row = Math.floor(i / 2);
      const x = 14 + col * 165, y = 34 + row * 21;
      g.font = `500 12px ${FONT}`; g.fillStyle = 'rgba(190,200,222,0.7)'; g.fillText(rows[i][0], x, y + 2);
      g.font = `700 14px ${FONT}`; g.fillStyle = '#f2ead8'; g.fillText(rows[i][1], x + 62, y);
    }
    // graph
    const gx = 14, gy = 104, gw = W - 28, gh = 78;
    g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(gx, gy, gw, gh);
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
    for (let k = 1; k < 4; k++) { const yy = gy + (gh * k) / 4 + 0.5; g.beginPath(); g.moveTo(gx, yy); g.lineTo(gx + gw, yy); g.stroke(); }
    // state bands
    for (let i = 0; i < hist.length; i++) {
      const s = hist[i].s;
      if (s === 'ground') continue;
      g.fillStyle = s === 'slide' ? 'rgba(232,192,112,0.14)' : s === 'mantle' ? 'rgba(140,196,255,0.16)' : 'rgba(255,255,255,0.06)';
      const x = gx + (i / (maxN - 1)) * gw;
      g.fillRect(x, gy, gw / maxN + 0.6, gh);
    }
    const line = (key, max, color) => {
      g.strokeStyle = color; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i < hist.length; i++) {
        const x = gx + ((i + (maxN - hist.length)) / (maxN - 1)) * gw;
        const y = gy + gh - Math.min(1, Math.max(0, hist[i][key] / max)) * gh;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    };
    line('v', 10, '#e8c070');
    line('e', 2, '#8fc4ff');
    g.font = `500 10px ${FONT}`;
    g.fillStyle = '#e8c070'; g.fillText('속도 0–10 m/s', gx + 4, gy + 3);
    g.fillStyle = '#8fc4ff'; g.fillText('눈높이 0–2 m', gx + 96, gy + 3);
  }

  p.frameHooks = p.frameHooks || [];
  p.frameHooks.push(draw);
  return { canvas: cv, dispose() { cv.remove(); p.frameHooks.splice(p.frameHooks.indexOf(draw), 1); } };
}
