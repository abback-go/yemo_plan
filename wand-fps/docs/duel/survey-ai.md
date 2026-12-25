<!-- 전투 시연 설계용 코드 조사 보고(2026-12-24, 커밋 5ae658f 기준). 읽기 전용 조사 에이전트가 작성. -->
# 석상 파수병(sentinel) 조사 보고

근거는 `src/ai` 코드, 본문에 적은 다른 시스템 코드, 기존 캡처다. **[실측]**은 모델·애니 모듈을 Node에서 직접 실행한 수치다. 브라우저 실행은 하지 않았다. `NOTES.md`의 실제 위치는 `src/ai/NOTES.md`다.

## 결론
- **재사용**: 모델, 리그, 셰이더, 히트박스, 파쇄, 풀. `ctx.ai.enemies`에 남겨 두면 HUD·오디오·vfx 연동도 유지된다.
- **새로 작성**: 두뇌, 포즈, 피해 처리(`src/duel/`). 기존 애니메이터는 상체 피치 부호가 뒤집혀 있어 결투에 못 쓴다.
- **상속 불가**: enemy는 클로저로 만든 일반 객체이고, 분기는 `e.type` 문자열로 한다.
- **방법**: `ctx.ai.spawn('sentinel', …)`한 몸에 컨트롤러를 주입한다(훅 3줄).
- **3단계 새 조형**: 같은 kit과 같은 본 이름으로 만들면 애니·파쇄 코드가 그대로 돈다.

## 모델 (`models/sentinel.js`, `buildSentinel()` :61)
- 바인드 회전은 전부 identity다. 본 로컬 축은 캐릭터 축과 같다(+Y 위, **−Z 앞**, +X 오른쪽).
- `SkinnedMesh` 1개, 머티리얼 1개. 모든 정점이 본 하나에 강체로 묶인다.
- **[실측]** 14,331 삼각형, 22,375 정점, 본 30개. 범위 x ±0.88, y 0~2.57, z −0.39~+0.38. 빌드 약 130 ms.
- 본(:14): `root hips spine chest neck head`, `{upperarm,forearm,hand,thigh,shin,foot}_{l,r}`, `chunk0..11`(숨은 잔해, scale 0).
- 길이: 상완 0.530, 전완 0.442, 허벅지 0.463, 정강이 0.464 m. 주먹은 손목 아래로 0.30 m 더 나온다.
- 소켓(:313): `handL handR eyes core aim`.
- 히트박스 12개(:299): `head`(r 0.19), `head`+`core:true`(r 0.15), 가슴 캡슐(r 0.36, h 0.82), 골반(r 0.33), 팔다리 캡슐 8개.
- **약점(핵)은 등에만 있다**(chest 로컬 [0, 0.11, +0.33]). 정면에서 무릎 꿇으면 안 보이므로 정면 약점을 새로 만들어야 한다.

재질은 `kit/shader.js`의 `makeSurf`(프로그램 키 `ai-surf`)다. 런타임에 바꿔도 재컴파일이 없는 유니폼:
- `e.shared.aiGlowCh.value.x`: 시야창과 핵
- `e.shared.aiDissolve.value`: x 소멸, w 피격 섬광(9/s로 감쇠)
- `e.inst.mats[0].userData.ai`: `aiGlow.value`(x 균열, y 룬, z 균열 어둡기, w 맥동), `aiEmis.value`(균열 색)

## 애니메이션 (`anim.js`)
- `animateHumanoid(ctx, e, dt)`(:70) 순서: `rig.reset()` → 보행 위상 → 골반 → 상체 조준 → 다리 IK → `armsSentinel`(:261).
- 전달한 `dt`로만 진행하므로 **dt를 줄이면 히트스톱·슬로가 된다**. dt=0도 코드상 안전하다.
- `A.aim` 보간은 `index.js:151 animate()`에 있다. 직접 호출하면 따로 해야 한다.
- 제스처는 `e.anim.gesture = {kind, t, dur, side, released}`이고 kind는 `slam`, `throw`뿐이다.
- `STYLE.sentinel.kneel`은 false다.

**기존 결함(옛 모드 보존을 위해 고치지 말 것)**: `rig.rot(bone, +x)`는 상체를 **뒤로** 젖히고, 늘어뜨린 팔은 앞으로 든다. 코드는 상체도 앞으로 간다고 가정한다. **[실측]**:
- 위쪽 표적을 조준하면 고개가 숙여진다(head forward y = −0.66).
- 내려찍을 때 몸이 뒤로 젖혀진다.
- 정면에서 몸통을 맞으면 앞으로 숙인다. 전진·웅크림 때는 뒤로 기운다.
- **주먹이 바닥에 닿지 않는다.** `down` 구간 주먹 끝이 높이 1.66~1.81 m다. 판정 시점(u=0.64)에는 2.57 m로 아직 머리 위다.

결투용 `duel/…/anim.js`를 새로 쓰고 보행·다리 IK(:77~181)를 부호를 고쳐 가져간다. 팔은 `armsBattlemage`(:212~222)처럼 `rig.ik2(upper, lower, end, target, pole, new Vector3(0,0,1))`로 푼다. 다리의 p0는 (0,0,−1)이다. ik2의 목표점은 손목이다.
- 어깨 높이 약 1.83 m, 어깨에서 주먹 끝까지 최대 1.27 m다. 바닥을 치려면 몸통을 숙이고 골반을 낮춰 약 0.56 m를 벌어야 한다.
- 무릎 꿇기 식은 쓸 만하다. **[실측]** kneel=true, crouch=1, rise=0이면 골반 0.67, 오른 무릎 0.21, 머리 1.59 m다. 상체만 다시 잡으면 된다.

재사용 부품(`kit/rig.js`): `Rig.{reset, rot, addRot, offset, ik2, orient, setWorldQuat, worldPos, localToWorld, update}`, `lookQuat`, `Spring`, `Spring3`, `ease`, `wrapA`.

## 현재 전투 (`brain.js:528 sentinel()`, `tuning.js:41`)

| 항목 | 값 |
|---|---|
| 체력 / 이동 | 900 / 걷기 1.35, 18 m 밖 1.9 m/s, 가속 6 m/s² |
| 회전 | 2.4 rad/s (속도 3 초과 시 ×1.3) |
| 내려찍기 | 3.7 m 이내, 총 1.26 s, 0.81 s에 판정, 전방 1.3 m 중심 반경 4.2 m, 피해 42, 쿨다운 3.2~4.2 s |
| 파편 3연발 | 6~38 m, 0.28 s에 첫 발, 이후 0.48 s 동작 2회, 55 m/s, 발당 피해 18, 쿨다운 2.6~3.6 s |
| 피해 배수 | head 1.6, body 0.7, limb 0.55. `info.multiplied`가 없으면 head에 ×2 추가 |
| 경직 | 한 방 ≥70, 폭발, 또는 1 s 누적 ≥130 → 1.15 s. 재경직은 4 s 뒤 |

- 예고는 주황 `lighting.flash`(0.78 s), 시야창 발광 증가, 자막 이벤트뿐이다.
- 돌진, 연속 근접, 지속 광선, 무릎 꿇기, 포이즈 게이지는 **없다**.
- 질주 8.5 m/s 플레이어에게 이 속도와 회전은 너무 느리다.

## 주입 방법
**권장 훅(`src/ai/index.js`, 추가만)**
1. `makeEnemy`: `ctrl: opts.ctrl || null`
2. `damageEnemy` 첫 줄: `if (e.ctrl) return e.ctrl.damage(e, amount, info);`
3. `update`에서 `if (!live) continue;` 바로 앞: `if (e.ctrl) { e.ctrl.tick(e, dt); continue; }`

훅 없이도 된다. `ctx.flags.ai=false`로 두고 `e.damage`, `e.impulse`를 덮어쓴 뒤 duel이 직접 틱하면 된다. 이때 시체 처리(`updateCorpse`)도 직접 불러야 한다.

**스폰**
- `alerted`를 주지 말고, 스폰 직후 `e.state='combat'`으로 둔다. 안 그러면 소리·피격이 `enterCombat`을 불러 포효와 상태 변경이 끼어든다.
- 끝나면 `ctx.ai.clear()`로 풀에 반납한다(풀 4개).

**컨트롤러 틱**
- 이동은 `locomote(S, e, dt)`(brain.js:629)를 쓸 수 있다. S는 `{ctx, enemies: ctx.ai.enemies, tactics: ctx.ai.tactics, time: () => ctx.time.t}`면 된다.
- `e.wantDir`, `e.moveSpeed`, `e.faceYaw`를 쓴다. 돌진은 `e.rawSpeed=true`(가속 80 m/s²).
- 수치는 `e.T = {...ctx.ai.TYPES.sentinel, turn, accel}`처럼 **복사본**으로 바꾼다. `TYPES`를 직접 고치면 옛 모드가 바뀐다.
- `e.impulse(vec)`는 0.12배로 깎이고 곧 감속되므로 끌기에 부적합하다. 매 틱 속도를 직접 주고 `ctx.physics.moveCapsule`을 부른다.

**피해 계약**: `damage(amount, info)`는 `{applied, killed}`를 반환한다. 플레이어 공격은 `ctx.spells.dealDamage(e, amount, info)`로 넣어야 DAMAGE·HIT_CONFIRM·KILL이 나온다. 죽일 때 `ctx.ai.kill(e, info)`를 부른다.

## 매 틱 월드 좌표 (감기)
애니메이션 직후의 `matrixWorld`가 유효하다.
```js
e.rig.worldPos('chest', out);
e.rig.localToWorld('forearm_r', x, y, z, out);
// 히트박스 h = 감기용 캡슐
const m = e.rig.b(h.bone).matrixWorld;
c.set(...h.offset).applyMatrix4(m);        // 중심
axis.set(0, 1, 0).transformDirection(m);   // 축, 반길이 = max(0, h.height/2 - h.radius)
```
- 실제 표면은 캡슐보다 넓다. **[실측]** 본 로컬 범위: 가슴 x ±0.50, y −0.14~+0.44, z −0.39~+0.38. 골반 x ±0.40, z −0.34~+0.30. 몸통은 타원으로 감아야 파고들지 않는다.
- 대기 자세의 손은 x ±0.86이다. 줄기가 자연스럽게 감기려면 팔을 몸통에 붙이는 구속 포즈가 필요하다.
- 적은 `time.alpha` 보간 없이 최신 틱 포즈로 그려진다. 줄기 끝점도 보간하지 않아야 떨어져 보이지 않는다.

## 사망·파쇄 (`death.js`)
- `shatterSentinel(ctx, e, {point, vector}, rng)`(:63): 본 조각 17개 + 잔해 12개. 입자 3개짜리 강체이고 조각끼리는 충돌하지 않는다.
- 판갑 초속은 0.6~2.2 m/s로 얌전하고, `ai.kill()`은 충격량을 8~40으로 제한한다. 대폭발은 kill 뒤 `e.ragdoll.particles`마다 `p.prev.addScaledVector(v, -1/120)`로 속도를 더한다.
- `updateCorpse(ctx, e, dt)`(:111): 균열이 2.2 s에 식고, 5.5 s 뒤 1.6 s 동안 소멸한다. true를 반환하면 반납한다.
- 죽기 전 갑주 한 장만 떼는 것은 불가능하다(본 단위). 새 모델에서 판마다 본을 준다.
- **랙돌은 항상 1/120 s로 돈다.** dt로 느리게 할 수 없다. 정지는 `rd.asleep` 토글로 되지만, 슬로는 physics 훅이 필요하다.

## 함정
- **틱 순서**: player → weapons → spells → ai → mission → vfx. 투사체는 **직전 틱**의 히트박스를 맞힌다(`index.js` 주석과 다름).
- **투사체 반사**: `p.team`, `p.owner`, `p.velocity`만 바꾸면 파수병을 통과한다. 시전자가 `p.hitActors`에 있으므로 `p.hitActors.delete(e)`가 필요하다.
- **투구와 핵 구분**: 둘 다 `part:'head'`이고 spells는 hitbox를 넘기지 않는다. 약점은 새 part 이름(예: `'weak'`)으로 `ctx.physics.addHitbox`한다.
- **몸 충돌 없음**: 플레이어와 적은 서로 통과한다. 결투에서 분리 처리가 필요하다.
- **소리**: 파수병의 `ENEMY_CAST`는 kind와 무관하게 모두 `en_sentinel_slam`을 낸다. 새 공격은 `duel:*` 이벤트나 `EV.SOUND`로 낸다. 발소리는 `ctx.ai.enemies`에서 1.7 m마다 자동 재생된다.
- **빛**: `flash()` 풀은 6개다. 반환된 light의 position을 매 틱 옮길 수 있어 광선에 쓸 수 있지만, 길게 쥐면 풀이 준다.
- **프리웜**: 새 메시는 `start()`에서 보이게 + `frustumCulled=false`로 두고 `GAME_READY`에 숨긴다(`index.js:296~314`). 스키닝 없는 메시에 `ai-surf`를 쓰면 새 프로그램 변형이 생긴다.
- **예산**: r1 캡처에서 프로그램은 50/90으로 여유가 있다. **삼각형은 적 없이 `env_library_nave` 2.46M, `env_library_gallery` 2.49M으로 한도 2.5M에 붙어 있다.** 파수병은 그림자 패스에도 다시 그려진다. 현재 커밋 값은 재측정이 필요하다.
- **난수**: `ctx.rng('duel')`을 쓴다. `'ai'` 스트림을 쓰면 옛 모드 결과가 바뀐다.

## 새 모델 (3단계)
- 재사용: `Builder`, `RigTemplate`, `loft/shell/tube/box`, `makeSurf`, 그리고 `tpl` 반환 형식(`meshes, chunks, hitboxes, sockets, pieces, height`).
- `createInstance`, `materialSpecs`(assets.js)는 export되지 않는다. export를 추가하거나 약 35줄을 복제한다.
- 텍스처는 `e.inst.mats[0].userData.ai`의 `aiT0`, `aiT1`, `aiMask`를 공유한다.

## 화질 한계 (`shots/ai/r1/ai_sentinel_closeup.png`)
- 팔다리가 원통이고 몸통은 매끈한 통이라 조각상보다 로봇처럼 보인다.
- 팔꿈치·발목 이음매가 평평한 주황 띠로 하얗게 날아간다.
- 허벅지와 무릎의 발광이 얼룩덜룩하고, 균열 무늬가 부위와 무관하게 균일하다.
- 주먹은 상자 덩어리다. 손가락 본이 없어 파편을 쥐거나 줄기에 저항하는 손 연기가 안 된다.
- 근접 결투에서는 1단계에도 팔·주먹 실루엣과 이음매 발광 보정이 필요하다. `src/ai/NOTES.md`도 AAA 기준 미달이라고 적었다.
