# 전투 시연: core (뼈대, 훅, 생명주기)

계약은 `docs/DUEL.md`. 여기에는 계약에 없거나 계약에서 구체화한 결정만 적는다.

## 모듈 규약
- `create<Name>(ctx, duel)`이 `{ boot?, start?, reset?, update?, frame?, post?, stop?, dispose? }`를 돌려준다. 자세한 뜻은 `index.js` 머리 주석.
- 생성 시점에는 `duel`보다 앞선 시스템만 있다(`ctx.weapons`, `player`, `world`, `physics`, `render`, `lighting`은 있음 / `spells`, `ai`, `vfx`, `hud`, `audio`는 없음). 그것들이 필요한 준비는 `boot()`에서 한다. **메시·재질·조명은 생성 때나 `boot()`에서만 만든다**(그 직후 prewarm).
- `reset()`은 시작과 재시작마다 불린다. 이벤트 구독은 생성 때 한 번만 하고 `duel.active`를 확인한다.
- 모듈의 `shots.js`, `playtest.js`는 자동으로 모인다. 이름은 `duel_`로 시작. 보통 부팅에서 돌아야 하는 시나리오만 `duel_oldmode`로 시작한다.

## 시작 옵션 (샷·시나리오용)
`ctx.duel.start({ ready, foe, playerAt:{position,yaw,pitch}, foeAt:{position,yaw} })`
- `ready`: 상대가 움직이기까지 초(기본 1.4, 0 = 즉시, 99 = 샌드백). `foe:false` = 상대 없음.
- 상태: `off → ready → fight → won | lost`. `ready`에도 플레이어는 자유롭다.

## 상태와 도우미
- `duel.clock`: `stop(초)`, `slow(k, 초, 이유, {afterStop})`, `cancelSlow(초)`. 값은 다음 틱부터 적용. 만료는 실제 틱으로 센다.
- `duel.input`: `held/pressed/released/buffered/consume/heldFor/latest`. 버퍼 0.18초.
- `duel.arena`: `clamp(p, 여유)`, `contains`, `room(p, dx, dz)`.
- `duel.canAct`, `duel.foeAwake`, `duel.tally`(타격·쳐내기 집계), `duel.setOpts({shake, flash})`.
- `duel.combat.receive(blow)`: 적의 모든 공격은 이 문 하나로 들어온다. `'perfect' | 'parry' | 'dodge' | 'hit' | 'none'`.
- `duel.combat.force(id)`: 키 없이 동작 시작(샷용).
- `ctx.audio.director.mute`: 결투 중 침묵할 공용 이벤트 집합(`sound.muted`).

## 다른 폴더의 훅에서 계약과 다른 점
- **보이지 않는 벽**: 부르는 쪽마다 `ignoreStatic`을 넘기는 대신 `collider.moveOnly = true` 하나로 처리한다. `moveCapsule`만 부딪히고 레이·구 캐스트·시야는 통과한다.
- **화면효과**: `ctx.render.fx`에 `radial, centerX, centerY, radialInner, chroma, edgeDark, desat, focus, focusDepth, scopeBlur, scopeRadius`. 셰이더 블록은 결투 부트에서만 컴파일된다(`DUEL_FX`). 옛 모드의 셰이더 문장은 그대로다.
- **시간**: `player.timeDomain = 'view'`는 결투 중에만 설정하고 끝나면 지운다.
- 옛 뷰모델의 손·완드 메시는 결투 부트 때 바로 숨겨 prewarm에서도 컴파일하지 않는다. `vm:tip` 조명이 든 `rig`는 숨기지 않는다.
- 타이틀의 키 안내는 `controls.js`, 부트에서 걸러 낼 것의 목록은 `arena/boot.js`(순수 데이터, 모든 부팅에서 import).
- 결투 소리 이름은 `duel_`로 시작해야 한다(보통 부팅에서는 미리 굽지 않는다).

## 손과 검의 배치 (motion·arms 참고)
손잡이는 주먹 안에서 비스듬하다(손가락 방향과 40도). 그래서 검의 자세가 팔이 들어오는 방향을 정한다: `팔 = −0.77·검끝 + 0.64·(+X)`, 여기에 손목이 최대 43도 굽는다. 검 좌표계의 부호는 이렇게 고정한다: **−X = 손가락 마디 쪽 날(너클 보), +X = 손목 쪽 날, +Y = 고리 조준경이 서는 면**. 검끝이 정면일 때 +X를 오른쪽에 두면(손바닥이 반쯤 위) 고리는 위로 서고 소매는 오른쪽 아래에서 들어온다. 반대로 뒤집으면 소매가 왼쪽에서 화면을 가로지르고 고리는 아래로 간다.

## 같은 결투는 비트까지 같다
같은 씨앗의 봇은 그 페이지에서 앞서 무엇이 돌았든 똑같이 싸운다(`duel_accept_fight`가 처음과 끝에 같은 씨앗을 돌려 비교한다). 지키는 규칙:
- 결투 안의 시각은 `duel.simT`(시작부터 0에서 더한 행동 시간)와 `ctx.time.tick - duel.tick0`으로 잰다. 엔진 시계 `ctx.time.t`는 페이지를 연 뒤의 전체 시간이라 소수점 끝이 판마다 다르다. 흔들림 잡음도 `player.shakeT = duel.simT`를 쓴다.
- 시작할 때 걸음의 위상, 질주 뒤 시간, 시야각을 처음 값으로 돌린다.
- 봇은 화면이 그려진 다음 틱에 시작한다(틱과 프레임의 홀짝).
- 난수는 `ctx.rng('duel:<이름>')`만 쓴다. 플레이테스트 페이지는 부트부터 흐름을 기록해 `rewindStreams()`로 되감는다.

## 남은 약점
- 소프트웨어 렌더러에서만 확인했다. 실제 그래픽 카드의 초당 장수, 한 장이 늦어지는 순간, 포인터 잠금의 감촉, 소리는 사람이 PC에서 확인해야 한다.
- 부팅이 길다(소프트웨어 렌더러에서 70~90초). 큰 몫은 `createArms` 7.8초와 쓰지 않는 옛 지팡이 `createViewmodel` 4.8초다(arena/NOTES.md).

## 검증 도구 사용 시
- 같은 작업트리에서 `tools/*.mjs`를 동시에 두 개 띄우면 Vite 빌드 잠금에 걸릴 수 있다. 하나씩 돌린다.
- 소프트웨어 렌더링 라이브 페이지는 프레임이 느릴 때 렌더러 메모리가 3~4 GB까지 오른다(옛 모드도 같음, GC 뒤 1 GB로 복귀). 라이브 점검은 동시에 하나만.
