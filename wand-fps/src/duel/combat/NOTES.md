# combat: 행동 상태기계와 판정

계약은 `docs/DUEL.md` §6. 여기에는 계약에 없거나 계약에서 구체화한 결정과, 다른 모듈이 쓰는 API만 적는다. 수치는 전부 `../moves.js`.

| 파일 | 내용 |
|---|---|
| `index.js` | 입력 → 행동, 순보, 쳐내기, 별창 조준·충전, 속박, 주고받는 타격 |
| `sweep.js` | 근접 접점: `moves.js`의 `sweep`(베기 경로) / `stab`(찌르기) |
| `shots.js` | 날아가는 것: 초승달 검기, 찌르기 빛, 별창, 되돌아가는 파편 |
| `body.js` | 파고들기, 순보 경로, 몸 겹침 방지 |
| `playtest.js`, `clips.js` | 측정 11종(`duel_parry_live`: 진짜 공격에 대한 쳐내기·순보, `duel_combat_fuzz`: 무작위 입력 60초), 연속 프레임 띠 `combat_*` |

## 다른 모듈이 쓰는 것
- **foe → `duel.combat.incoming(blow)`** `{ attack, source:'melee'|'shard'|'beam', damage, position, direction, attacker?, parryable?, shard? }` → `{ parried, perfect, dodged, hit, chain, applied, result }`. `receive(blow)`는 같은 일을 하고 `result` 문자열만 준다. 공격이 닿는 틱에 한 번만 부른다(광선은 묶음 피해마다).
  - 파편: `shard: { position: Vector3 }`(적이 그리는 그 물체)를 넘기면 정확히 쳐냈을 때 combat이 `shard.position`을 매 틱 옮겨 되돌려 보낸다. `shard.returned`가 참이 되면 적은 시뮬레이션을 멈추고 그리기만 한다. `shard.spent`가 참이면 치운다. `chain`이면 같은 묶음의 후속 파편이다.
  - 근접을 쳐내면 같은 틱에 `duel.foe.parried({ attack, perfect, poise, position, direction })`가 불린다.
  - 적의 `DEV.FOE` `tell`(duration)·`strike`·`end`를 읽어 순보가 스쳐 지날지 정한다.
- **motion·fx·sound**: `duel.act`의 추가 필드 `variant`('lunge'|'riposte'), `ranged`, `hitT`(접촉한 행동 시각), `name`, `perfect`(parry_hit), `total`(길이가 정해진 행동), `strain`(tether가 씀), `fatal`(쓰러지는 타격, 다시 시작할 때까지 유지).
  - 그려지는 검은 `moves.js`의 `sweepAt(def, t)`를 따라야 접점과 맞는다(시점 기준 방위·고도, 검의 바깥 1/3).
  - 순보: `variant` 'pass'(옆을 스침) | 'charge'(앞에서 멈춤) | null, `side`(+1 적이 오른쪽으로 지나감, -1 왼쪽), `cutT`(검이 닿을 행동 시각). 스치는 베기 동작은 `cutT`에 그쪽으로 검을 내밀면 맞는다.
  - 묘기 키의 길이는 `duel.motion.FLOURISH_TIME[name]`, 예는 `SALUTE_TIME`. 공격 끝에 저절로 이어지는 묘기는 motion의 일이고(`motion/links.js`) 행동이 아니다.
- **fx**: `duel.combat.shots`(기록 형식은 `shots.js` 머리). 그릴 위치는 `visual`, 자세는 `q`, 폭·길이는 `width`·`length`. `DEV.HIT`에 `serial, charge, exit(관통해 나온 점), variant`, `DEV.WALL`에 `ranged, charge, direction`이 더 있다.
- **ui**: `duel.combat.cooldowns = { dash, tether }`, 각각 `{ left, total, k }`. 재사용 전에 누르면 `duel:deny {action, left}`, 순보로 피하면 `duel:dodge {attack, source}`. 조준 감도 배율은 `duel.opts.aimSensitivity`(기본 1). 마우스 감도는 `ctx.input.sensitivity`에 그대로 쓰면 된다(조준 중 축소는 combat이 겹쳐 쓰고 되돌린다. 조준 중에 멈춰도 메뉴에는 원래 값이 보인다).
- **bot·시험**: `force(id, opts)`, `refresh()`(재사용 대기 해제), `nextCombo`.

## 결정
- **접점**: 베기는 화면에서 검이 지나는 경로를 3도 간격으로 훑고, 그중 조준점에 가장 가까운 곳(몸통 우선, 팔다리는 9도 불리)에 검이 도달하는 틱에 맞는다. 첫 접촉(대개 화면 가장자리의 팔꿈치)이 아니라 겨눈 곳에서 불꽃이 튀게 하려는 것이다. 경로는 적의 몸통 높이로 최대 16도 기운다.
- **`direction`은 힘의 방향**이다. 베기는 날이 지나가는 쪽(+앞쪽 약간), 찌르기·별창은 앞. 움찔임과 파편은 이것을 따르면 된다.
- **3.6 m**(축 간 거리)를 경계로 검과 검기가 갈린다. 유효 구간이 시작되는 틱에 한 번 정한다. 1.8 m 안이 벽이면 검기를 만들지 않고 벽을 긁는다.
- **반응 시간의 셈**: 누름을 읽은 틱이 0이다. 근접 적중은 1타·2타 9틱(75 ms), 찌르기 8~10틱(83 ms). 콤보가 허락하기 전에 누른 공격은 버퍼에서 기다린 만큼 늦어진다. 찌르기의 접점(`stab`)은 motion의 클립이 다 뻗는 0.087초에 맞춰져 있다.
- **파고들기**는 키가 적의 반대쪽이면 하지 않는다. 0.085초 안에 끝나 검과 함께 도착한다.
- **순보의 세 경로**: 2.9 m보다 먼 적을 13도 안으로 겨누면 1.7 m 앞에서 멈춘다(바로 찌르기가 닿는다). 짧게 끝난 순보는 `next`·`heldNext`도 그만큼 짧다. 그보다 가깝거나 비껴 있으면 1.3 m 옆으로 휘어 지나며 벤다. 적이 공격 중이면 겨누었어도 지나간다(피하려는 순보다). 순보는 슬로를 즉시 끝낸다.
- **두드리기 방지**: 0.3초 안에 다시 누른 쳐내기는 정확 창이 없고 방어도 0.09초뿐이다. 0.14초 전의 재입력은 버퍼에도 남지 않는다. 성공한 뒤에는 이 제한이 풀린다.
- **파편 묶음**: 한 발을 쳐내면 0.4초(행동 시간) 동안 같은 묶음의 파편을 같은 품질로 걷어 낸다. 0.16초 간격 3발을 매번 다시 누르게 하면 두드리기 방지와 부딪힌다.
- **보통 쳐내기**는 피해가 없는 대신 0.35 m 밀려난다. 광선은 1단계에서 막지 못한다.
- **되찌르기**: 정확한 쳐내기 뒤에는 히트스톱이 풀리고 0.02초(행동 시간)면 다음 행동이 시작된다. 공격을 고르면 슬로가 그 틱부터 풀려, 느리게 당기고 빠르게 찌른다(누른 뒤 약 0.14초에 적중). 다른 행동은 슬로 속에서 이어진다.
- **별창**: 피해는 충전에 비례해 90→200, 일곱 룬이 다 켜지면 240. 히트스톱은 절반 이상 충전부터(0.045→0.087). 충전과 조준은 실제 시간으로 차서 슬로 동안 이득이다. 쏜 뒤에도 우클릭을 누르고 있으면 0.28초 뒤 다시 겨눈다.
- **속박**: 손이 다른 일을 하면 줄기가 풀린다. 다시 누르면 1단계에서는 놓는다(2단계: 당기기). 재사용 2.5초.
- **피격**: 진행 중인 행동은 끊기지 않는다. 쉬는 중일 때만 `hurt`가 나오고 그것도 0틱에 끊긴다.
