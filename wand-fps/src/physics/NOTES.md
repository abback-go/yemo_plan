# physics — 설계 메모 (소유: core)

ARCHITECTURE §3.physics의 필수 API를 모두 구현했다. 이 문서는 구현 결정, 튜닝 값, 그리고 계약에 **추가**한 항목을 정리한다.

## 파일
| 파일 | 내용 |
|---|---|
| `index.js` | 정적 충돌체, 브로드페이즈, 캡슐 collide-and-slide, 쿼리(ray/sphereCast/overlap/LOS), 히트박스, 랙돌 시스템 연결 |
| `grid.js` | 3D 해시 그리드 브로드페이즈(셀 2 m). 큰 물체(셀 4096개 초과)는 별도 `large` 목록. 레이는 DDA로 셀을 순회 |
| `geom.js` | 순수 기하 함수: 선분–AABB 최근접점(구간별 2차식), 점–삼각형, 선분–선분, 선분–삼각형(Ericson), 레이–슬랩/삼각형(양면)/구/캡슐 |
| `ragdoll.js` | 베를레 랙돌 + `humanoidRagdollDef()` |
| `playtest.js` | `physics_ragdoll_settle`, `physics_ragdoll_stairs`, `physics_queries`, `physics_scale` |

## 정적 충돌체
- 프리미티브 종류: `BOX`(AABB), `OBB`(중심·반축·회전, 로컬 변환으로 판정), `TRI`(삼각형). 충돌체 = `{ id, type, surface, enabled, prims, userData, min, max }`.
- `addOrientedBox`는 회전이 축 정렬(90° 배수)이면 AABB로 바꿔 넣는다(더 빠르고 정확).
- `addMesh(geometry, matrixWorld, surface)`는 정점을 `matrixWorld`로 월드 변환해 저장한다. 퇴화 삼각형은 건너뛴다. 이후 메시를 움직여도 충돌체는 따라가지 않는다(정적).
- `addObjectBox(obj)`: `BoxGeometry` 메시는 OBB로 정확히 넣고, 그 밖의 객체는 `Box3.setFromObject` AABB로 넣는다.
- **추가** `addObjectColliders(object, surface='stone') → collider[]`: 서브트리 안의 `userData.colliders` 배열을 읽는다. props/world가 메시와 충돌 형상을 따로 기술할 때 쓴다.
  ```js
  mesh.userData.colliders = [
    { min: [-0.5, 0, -0.3], max: [0.5, 0.9, 0.3] },                    // 오브젝트 로컬 AABB
    { center: [0, 1.2, 0], half: [0.4, 0.05, 0.4], rotation: [0, 0.3, 0], surface: 'wood' },  // OBB
  ];                                                                    // half | halfExtents | size, quaternion | rotation(Euler/배열)
  ```
  엔트리는 오브젝트 로컬 좌표이며 `matrixWorld`(스케일 포함)가 적용된다.
- `setEnabled(collider, bool)`은 문 개폐용이다. 비활성 충돌체는 모든 쿼리와 이동에서 무시된다. `removeStatic`은 그리드에서 제거한다.

## 캡슐 이동 `moveCapsule(feet, r, h, delta, opts)`
- 반환: `{ position, grounded, groundNormal, hitWall, wallNormal, hitCeiling }`. **추가** 필드: `groundSurface`, `groundCollider`, `wallNormals[]`, `stepped`, `snapped`.
- `opts`: `stepHeight`(기본 0.45, 단 `delta.y > 0`이면 0), `snap`(지면 스냅 거리, 기본 0), `walkableY`(기본 `cos 46°` = `WALKABLE_Y`).
- 절차:
  1. 수평 이동을 서브스텝(≤ 0.45 r)으로 나눠 진행한다.
  2. 각 스텝에서 겹침 해소를 최대 6회 반복한다. 1단계에서는 바닥/지지 접촉 중 가장 강한 것을 **수직**으로만 밀어 올린다(경사에서 미끄러지지 않게). 2단계에서는 벽을 **수평**으로, 천장을 법선 방향으로 Gauss-Seidel 방식으로 해소한다.
  3. 걸려서 막히면 계단 오르기를 시도한다(올리기 → 미끄러지기 → 정확한 구 스윕으로 내리기). 받친 면 높이 ≤ `stepHeight`이고 진행 거리가 실제로 늘었을 때만 채택한다. 이 규칙 덕분에 0.42 m 단차는 오르고 0.52 m 단차는 막힌다.
  4. `snap > 0`이면 정확한 구 스윕으로 지면 스냅을 한다(계단을 내려갈 때 공중 상태가 되지 않음).
- 접촉 분류:
  - `GROUND`: 법선 y ≥ walkY.
  - `SUPPORT`: 접촉점이 아래 구 중심보다 낮고 보행 가능한 면 위의 모서리. 모서리에 걸쳐 설 수 있다.
  - `CEIL`: 법선 y ≤ −0.5.
  - 그 밖은 `WALL`.
- 46°보다 가파른 면은 벽으로 취급한다. 50° 경사로는 오를 수 없다(플레이테스트로 확인).
- 깊은 관통에서는 최소 이동 벡터(MTV)로 빠져나온다. 5 cm 벽을 순보(83 m/s)로 들이받아도 관통하지 않는다(`move_no_tunnel`).
- **추가** `testCapsule(feet, r, h, {tolerance=0.01}) → bool`: 겹침 여부. 일어서기/기울이기 공간 검사에 쓴다.

## 쿼리
- `raycast(origin, dir, maxDist, opts)` → `{ point, normal, distance, surface, static?, actor?, part?, hitbox? }`. `dir`은 정규화하지 않아도 된다.
  - `opts.statics` / `opts.hitboxes`(기본 true).
  - `opts.ignore`: actor, 배열 또는 Set.
  - `opts.team`: 같은 팀 히트박스를 무시한다.
  - `opts.ignoreStatic`: 특정 충돌체를 무시한다.
  - `alive === false`인 액터의 히트박스는 항상 무시한다.
- `sphereCast(...)`: 형식은 같고 `center`(맞은 순간 구 중심)가 추가된다. 정적 형상은 보수적 전진(conservative advancement), 히트박스는 반지름을 더한 레이로 판정한다.
- `overlapSphere(center, radius, opts) → actors[]`: team/ignore 필터를 지원한다. **추가** `overlapStatics(center, radius) → collider[]`.
- `lineOfSight(a, b, opts) → bool`: 정적 형상만 검사한다(히트박스 제외).
- **추가** `groundAt(pos, maxDrop=50, radius=0)`: 바로 아래 지면 히트를 돌려준다.
- 통계: `physics.stats = { rays, sphereCasts, moves, narrow, contacts }`. 누적값이며 리셋은 호출자가 한다. 32k 삼각형 지형 + 상자 400개에서 측정한 레이당 평균 좁은 판정은 약 25회(`physics_scale`)다.

## 히트박스 규약
```js
physics.addHitbox({ actor, part: 'head'|'body'|'limb', object, radius, offset?, height?, axis?, surface? })
```
- `offset`은 **오브젝트 로컬** 좌표다(`object.matrixWorld` 적용).
- `height`는 캡슐의 **전체 높이**(양 끝 구 포함)다. `height > 2r`이면 캡슐이 되고, 축은 로컬 `axis`(기본 +Y)다.
- `object`가 없으면 월드 `position`을 직접 쓴다.
- 판정은 `object.matrixWorld`를 읽는다. 히트박스 오브젝트를 움직이는 시스템은 `update()` 안에서 `updateMatrixWorld()`를 호출해야 한다. 렌더 전 matrixWorld는 한 프레임 늦기 때문이다.
- `hitbox.enabled = false`로 잠시 끌 수 있다. **추가** `removeActorHitboxes(actor)`.
- 플레이어는 몸통 캡슐(r 0.30)과 머리 구(r 0.13)를 등록한다(team `'player'`).

## 랙돌 (`createRagdoll(def) → ragdoll | null`)
120 Hz 베를레 적분 → 거리 제약 반복(기본 8회) → 정적 월드와 구 충돌(마찰·반발) 순서로 진행한다. 빠른 파티클은 연속 충돌(레이)로 관통을 막는다.

### def 형식
```js
{
  particles:   [{ name, position: Vector3, radius = 0.08, mass = 1 }],          // mass 0 = 고정
  constraints: [{ a, b, length?, min?, max?, relative = true, stiffness = 1 }],
      // a/b: 이름 또는 인덱스. length 생략 시 현재 거리.
      // min/max가 있으면 범위 제약(relative면 rest 길이 배율, relative:false면 미터)
  limits:      [{ a, b, c, min, max, stiffness = 0.8 }],   // b에서의 각 a-b-c (라디안) → |a-c| 거리 범위 제약으로 변환
  segments:    [{ name, a, b, ref: [i, j] }],              // 메시 구동용 뼈대: 위치 = a, +Y = a→b, +X ≈ ref[0]→ref[1]
  velocity?:   Vector3,                                    // 초기 속도(죽는 순간의 이동 속도)
  impulse?:    { point: Vector3, vector: Vector3 },        // 생성 즉시 충격(N·s 아님, Δv 가중 분배)
  surface = 'flesh', userData = {},
  // 기본값 덮어쓰기(RAGDOLL_DEFAULTS):
  gravity 16, damping 0.998, friction 0.18, staticFriction 0.45, restitution 0.08,
  iterations 8, sleepSpeed 0.12, sleepTime 0.35, maxAwake 7, maxDv 25
}
```
### ragdoll 객체
- `applyImpulse(point, vector)`: 맞은 지점 주변 파티클에 가우시안(σ 0.35 m) 가중으로 Δv를 분배한다(파티클당 최대 `maxDv`). 자고 있으면 깨운다.
- `wake()`, `particle(name)`, `center(out)`.
- `getSegment(name, outPos, outQuat) → bool`.
- `attach(segmentName, object3d)`: 붙이는 순간의 상대 변환을 오프셋으로 저장한다. 메시를 죽는 자세 그대로 둔 채 붙이면 된다. `detach(object)`, `sync()`, `dispose()`.
- 상태: `asleep`, `frozen`(동시 활성 상한 초과로 얼려진 경우), `age`.
- 매 프레임 `preRender`에서 바인딩된 오브젝트를 자동으로 동기화한다. 잠든 랙돌은 한 번만 더 동기화하고 멈춘다.
- 수면 판정: 평균 파티클 속도 < `sleepSpeed`이고 최대 속도 < 2.5 × `sleepSpeed`인 상태가 `sleepTime` 동안 이어지면 잠든다. `maxAwake` 초가 지나면 강제로 재운다. 접선 속도가 `staticFriction × dt`보다 작으면 정지 마찰로 멈춘다. 계단에 걸쳐 미세하게 떨던 문제는 이 규칙으로 해결했다.
- 동시 활성 상한은 `MAX_ACTIVE = 10`이다. 넘으면 가장 오래된 활성 랙돌을 얼린다.
- 이벤트 **추가** `'physics:impact'` `{ position, speed, surface, kind: 'ragdoll', ragdoll }`: 충돌 속도가 3 m/s를 넘으면 발행한다(랙돌당 0.12 s 간격 제한). audio/vfx가 쓴다.
- `physics.ragdolls`(목록)과 `physics.clearRagdolls()`가 있다.

### `humanoidRagdollDef(opts)`
- 파티클 16개: `head neck shoulder_l shoulder_r chest pelvis hip_l hip_r elbow_l elbow_r hand_l hand_r knee_l knee_r foot_l foot_r`.
- 세그먼트: `head torso hips upperarm_l/r forearm_l/r thigh_l/r shin_l/r`.
- opts:
  - `position`(발 위치), `yaw`(0 = −Z를 바라봄), `scale`, `mass`(65 kg), `radiusScale`;
  - `joints: { name: Vector3 }`(애니메이션 중인 뼈의 월드 위치로 개별 파티클을 덮어씀);
  - `velocity`, `impulse`, 그 밖의 def 필드.
- 결과(플레이테스트): 평지에서 1.2 s 안에 잠들고, 계단 모서리에서 1.7 s 안에 잠든다. 바닥 관통 0 cm, 뼈 늘어남 ≤ 7%.

## 결정 기록
- 계단/모서리에 걸쳐 서는 것(`SUPPORT`)을 허용하되, 계단으로 채택하는 조건은 **받친 면의 높이**로 판정한다. 둥근 캡슐 바닥이 0.52 m 모서리를 타고 오르던 문제를 이렇게 막았다.
- 걷기 경사 한계는 46°(`WALKABLE_Y = cos 46°`)다. 경사로 자체 메시는 1 m 이상이 되도록 만들 것.
- 레이–삼각형은 양면 판정이다. 메시 뒷면에서 쏜 레이도 맞는다.
- 랙돌 중력 16 m/s²: 9.81이면 게임에서 둥둥 떠 보인다.
