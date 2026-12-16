// Materials playtest: catalogue completeness, shared instances, program
// families, object-space variants, generated textures (low quality in playtest).
import { SPECS } from './catalogue.js';

export default [{
  name: 'materials_catalogue',
  desc: '카탈로그 전 항목 생성·공유 인스턴스·프로그램 계열 수·오브젝트 공간 변형·텍스처 생성 확인',
  maxTicks: 4,
  renderEvery: 0,
  until() { return true; },
  assert(ctx) {
    const M = ctx.materials;
    const checks = [];
    const missing = M.names.filter((n) => !M.get(n) || String(M.get(n).name).startsWith('missing:'));
    checks.push({ name: '카탈로그 전 항목 머티리얼 생성', pass: M.names.length === 34 && missing.length === 0, detail: `${M.names.length}개, 누락 ${missing.join(',') || '없음'}` });
    const notShared = M.names.filter((n) => M.get(n) !== M.get(n));
    checks.push({ name: 'get(name)은 공유 인스턴스', pass: notShared.length === 0, detail: notShared.join(',') || 'ok' });
    const keys = new Set(M.names.map((n) => M.get(n).customProgramCacheKey()));
    checks.push({ name: '프로그램 계열 ≤ 9 (customProgramCacheKey)', pass: keys.size <= 9, detail: [...keys].join(' ') });
    const noTex = M.names.filter((n) => !M.texture(n));
    checks.push({ name: '모든 머티리얼에 절차 텍스처', pass: noTex.length === 0, detail: noTex.join(',') || `q=${M.stats.q}, workers=${M.stats.workers}, sets=${M.stats.sets}` });
    const vo = M.variant('stone_ashlar', { space: 'object' });
    const vu = M.variant('leather_book', { space: 'object' });
    checks.push({
      name: '오브젝트 공간 변형',
      pass: vo !== M.get('stone_ashlar') && vo === M.variant('stone_ashlar', { space: 'object' }) && vu === M.get('leather_book'),
      detail: vo.customProgramCacheKey(),
    });
    const tri = M.names.filter((n) => SPECS[n].fam === 'tri' || SPECS[n].fam === 'triCC');
    checks.push({ name: '월드 공간 트라이플래너 머티리얼', pass: tri.length >= 18, detail: `${tri.length}개` });
    checks.push({ name: '텍스처 생성 워커 사용', pass: M.stats.workers > 0, detail: `workers=${M.stats.workers}` });
    const warm = ctx.render.scene.getObjectByName('materials:prewarm');
    checks.push({ name: '프리웜 그룹(모든 머티리얼)', pass: !!warm && warm.children.length >= M.names.length, detail: warm ? `${warm.children.length}개 메시` : '없음' });
    return checks;
  },
}];
