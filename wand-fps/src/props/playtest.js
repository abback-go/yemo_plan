// OWNER: props. Playtest: the catalogue builds, every world anchor is dressed,
// blocking props collide, flames / books exist, the orrery turns with ctx.time,
// props add no lights, and detail culling hides the walled hall from the yard.
import * as THREE from 'three';
import { lookAt, v3 } from '../debug/helpers.js';

const S = { q0: null, lights0: 0 };

function dynSpin(ctx) {
  let spin = null;
  ctx.props.root.traverse((o) => { if (!spin && o.name === 'spin' && o.parent && o.parent.name.startsWith('props:dyn:')) spin = o; });
  return spin;
}

export default [
  {
    name: 'props_catalogue',
    desc: '소품 카탈로그 생성·배치·충돌·불꽃·책·천구의 회전·조명 수 불변·원거리 컬링',
    maxTicks: 160,
    renderEvery: 0,
    setup(ctx) {
      ctx.flags.ai = false;
      let n = 0; ctx.render.scene.traverse((o) => { if (o.isLight) n++; });
      S.lights0 = n;
      S.q0 = null;
    },
    script(tick, s, ctx) {
      if (S.q0 === null && tick > 4) { const sp = dynSpin(ctx); S.q0 = sp ? sp.quaternion.clone() : false; }
    },
    until(ctx, t) { return t >= 120; },
    assert(ctx) {
      const P = ctx.props;
      const out = [];
      // 1. every catalogue type builds standalone
      const bad = [];
      let tris = 0;
      for (const type of P.types) {
        const g = P.create(type, {}, { seed: 'pt' });
        if (!g.userData || !(g.userData.triangles > 0)) bad.push(type);
        else tris += g.userData.triangles;
      }
      out.push({ name: `카탈로그 ${P.types.length}종 생성`, pass: bad.length === 0 && P.types.length >= 34, detail: bad.length ? '실패: ' + bad.join(',') : `총 ${tris} 삼각형` });
      // 2. every anchor placed
      const st = P.stats;
      out.push({ name: '모든 앵커 배치 (unknown 0)', pass: st.anchors > 0 && st.unknown === 0 && st.placed === st.anchors, detail: `anchors=${st.anchors} placed=${st.placed} unknown=${st.unknown}` });
      // 3. colliders + cover
      out.push({ name: '충돌체·엄폐 등록', pass: P.colliders.length > 120 && P.cover.length > 60, detail: `colliders=${P.colliders.length} cover=${P.cover.length} (high=${P.cover.filter((c) => c.cover === 'high').length})` });
      // 4. flames + books
      out.push({ name: '불꽃 빌보드 ≥ 300', pass: P.flames.length >= 300, detail: `flames=${P.flames.length}` });
      out.push({ name: '인스턴스 책 ≥ 5000', pass: st.books >= 5000, detail: `books=${st.books}` });
      // 5. orrery turns with ctx.time
      const sp = dynSpin(ctx);
      const ang = S.q0 && sp ? sp.quaternion.angleTo(S.q0) : 0;
      out.push({ name: '천구의 회전 (ctx.time)', pass: ang > 1e-3, detail: sp ? `angle=${ang.toFixed(4)} rad` : 'spin 없음' });
      // 6. every courtyard crate has a solid wooden top (ray from above stops on it, not on the ground)
      const crates = ctx.world.propAnchors.filter((a) => a.type === 'crate' && a.zone === 'courtyard');
      const res = crates.map((a) => ctx.physics.raycast(a.position.clone().add(v3(0, 3, 0)), v3(0, -1, 0), 4, { hitboxes: false }));
      const okC = res.filter((h, i) => h && h.surface === 'wood' && h.point.y > crates[i].position.y + 0.4).length;
      out.push({ name: '상자 충돌체 (위에서 쏜 레이가 상자 윗면에서 멈춤)', pass: crates.length > 0 && okC === crates.length, detail: `${okC}/${crates.length} ` + res.map((h) => (h ? h.surface + '@' + h.point.y.toFixed(2) : 'miss')).join(' ') });
      // 7. props add no lights (R3)
      let lp = 0; P.root.traverse((o) => { if (o.isLight) lp++; });
      let n = 0; ctx.render.scene.traverse((o) => { if (o.isLight) n++; });
      out.push({ name: '소품은 조명을 추가하지 않음 / 조명 수 불변', pass: lp === 0 && n === S.lights0, detail: `props lights=${lp} scene ${S.lights0}->${n}` });
      // 8. detail culling: from the courtyard the walled hall's batches are hidden, the yard's shown
      ctx.player.teleport(new THREE.Vector3(0, 0, 20), 0, 0);
      lookAt(ctx, v3(0, 1.5, -60));
      P.preRender();
      let hallVis = 0, yardVis = 0;
      for (const o of P.root.children) {
        if (o.userData.zone === 'library' || o.userData.zone === 'gallery') hallVis += o.visible ? 1 : 0;
        if (o.userData.zone === 'courtyard') yardVis += o.visible ? 1 : 0;
      }
      out.push({ name: '원거리/실내외 컬링', pass: hallVis === 0 && yardVis > 0, detail: `hall visible=${hallVis} courtyard visible=${yardVis}` });
      return out;
    },
  },
];
