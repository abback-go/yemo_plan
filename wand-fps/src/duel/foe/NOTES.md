# foe: 돌검을 든 파수병

계약은 `docs/DUEL.md` §6·§8. 여기에는 계약에 없거나 계약에서 구체화한 결정, 다른 모듈이 쓰는 API, 남은 약점만 적는다. 수치는 `tuning.js`.

| 파일 | 내용 |
|---|---|
| `index.js` | 계약(API·이벤트), 컨트롤러 `{settle, tick, damage}`, 체간, 죽음 |
| `model.js` | 옛 파수병 부품의 재결합과 새 뼈대, 돌검, 왼손 손가락, 뜯어낸 돌, 측정 표면 |
| `skin.js` | 돌 속의 빛: 어깨→날 끝으로 달리는 열, 날의 용암 심지, 맞은 자리만 갈라지는 빛 |
| `pose.js`, `anims.js` | 포즈 채널·클립·관성 블렌딩 / 핵심 포즈 |
| `feet.js`, `skeleton.js` | 디딘 발(고정점)과 걸음, 다리·팔 IK |
| `body.js` | 이동, 동작 실행기, 움찔임 층 |
| `attacks.js`, `shards.js`, `beam.js` | 공격과 반응의 시간표, 파편, 광선 |
| `brain.js` | 무엇을 할지 |
| `clips.js`, `shots.js`, `playtest.js` | 연속 프레임 띠 `foe_*`, 스틸 `duel_foe_*`, 측정 5종 |

## 다른 모듈이 쓰는 것
- `duel.foe.anchors = { tip, blade, handL, handR, head, visor, chest, core }`: 월드 `Vector3`, 매 틱 갱신(같은 객체). strip의 `--path`가 `foe.<이름>`으로 추적한다.
- `duel.foe.enemy / poise / maxPoise / FOE / parried(p) / attack`: 그대로 유지. 시작 전에는 `enemy === null`.
- `duel.foe.bodyVolumes()`: 살아 있는 동안 같은 배열. 원소 `{ name, part, bone, object(THREE.Bone), a, b(월드 축 끝점), rx, rz(뼈 로컬 x·z 반지름), y0, y1, ax, az(로컬 축), profile }`. `duel.foe.surface(name, u, angle, lift, out)`은 **실제 돌 표면** 위의 월드 점(각도 0 = 앞, + = 그의 오른쪽). 감기는 타원보다 이 함수를 쓰면 −1~+6 cm 기준을 맞추기 쉽다.
- `duel.foe.force(id)`, `react('recoil'|'reel'|'stagger', dir)`: 클립·시험용.
- `duel.foe.weak`: 약점 히트박스(꺼짐, 2단계). `info.weak = true`까지 연결돼 있다.
- `DEV.FOE` 추가 phase: `grab`(왼손이 바닥을 움켜쥠), `impact`(돌검·파편이 무엇에 부딪침, `surface`, `direction`), `kneel`, `rise`, `flinch`. 추가 필드: `index`(몇 번째 타), `offscreen`(시야 밖), `bearing`(라디안, + = 플레이어 오른쪽), `cut`(끊긴 공격), `direction`, `surface`, `part`, `foot`.
- 피해는 `duel.combat.incoming()`에만 맡긴다. 파편은 `shard: { position }` 객체를 넘기고 `returned` 뒤로는 그리기만 한다.

## 결정
- **돌진 속도**: §8의 "14 m/s"와 "14 m를 0.45 s 안에"는 동시에 성립하지 않는다. 도달 시간을 지키고 속도를 거리에 맞춘다(14~29 m/s). 9 m가 넘으면 예고의 마지막 0.12초부터 몸이 앞으로 쏟아진다.
- **판정은 화면의 날**: 타격 창 동안 매 틱, 날의 선분이 지나간 면을 6등분해 플레이어 캡슐과 견준다. 창이 열려 있어도 돌이 닿지 않으면 맞지 않는다. 한 타는 한 번만 판정한다.
- **내딛기**: 타격마다 두 몸의 거리가 날이 맞는 거리(2.15 m, 마지막 타 2.4 m)가 되도록 내딛거나 물러난다. 이상적인 거리에서만 맞는 애니메이션은 헛치거나 몸이 겹친다.
- **발**: 디딘 발볼은 바닥의 고정점이고 아무것도 그것을 옮기지 못한다. 다리가 모자라면 골반이 내려가고, 뒤꿈치가 들리고, 그래도 모자라면 그 발이 먼저 걷는다.
- **물러남(reel)**: 찌르기, 돌진·3연격 뒤 빈틈의 강한 적중이 공격을 끊고 두 걸음 물러나게 한다. 이미 떨어지고 있는 날(타격 창)은 끊지 못한다. 한 번 밀리면 1.8초 동안은 버틴다(연속 찌르기로 묶어 두는 것을 막는다). 싸움이 시작되기 전(`foeAwake` 거짓)에는 흔들리기만 한다.
- **두뇌의 습관 읽기**: 오래 겨누면 돌진·파편, 가만히 서 있으면 기다리지 않음, 멀리서 쏘기만 하면 달려듦, 두 번 연속 3연격을 쓴 뒤에도 붙어 있으면 뒤로 뛰어 거리를 만들고 다른 공격. 화면 밖이면 최대 0.5초 기다렸다가 `offscreen`으로 알리고 시작한다.
- **색**: 열은 어두운 빨강→주황→노랑으로 변하고, 쉬는 몸은 거의 어둡다. 예고의 빛은 오른팔을 따라 날 끝으로 달린다. 광선만 거꾸로 팔에서 가슴·시야창으로 모인다.
- **죽음**: 맞은 쪽으로 열리며 무릎이 꺾이고(0.3~0.62 s, 마지막 타의 세기에 따라) 산산조각. 파편 속도는 맞은 점에 가까울수록 크다. 조각은 `src/ai/death.js`가 굴린다(결투 시간의 영향을 받는다).

## 요청에 대한 답
- [tools → foe] `anchors`는 매 틱 갱신, `enemy` 유지. 완료.
- [core → foe] 공격은 `incoming()`(없으면 `receive()`)으로만, `foeAwake`가 참일 때만 시작, 스폰 포즈는 `ctrl.settle`, `enemy`·`poise`·`maxPoise`·`parried()`·`FOE.health` 유지. 완료.
