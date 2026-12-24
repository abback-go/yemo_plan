# 전투 시연: arms (레이피어, 두 손, 소매, 뷰모델 조명)

계약은 `docs/DUEL.md` §6. 여기에는 motion·fx가 알아야 할 수치와 결정만 적는다.

## 다른 모듈이 쓰는 것
- `arms.AIM = { p, q, eyeToRing }`: 별창 조준 때 `pose.R.p / q`에 **그대로** 넣을 값. 이 자세에서 고리 중심이 정확히 시선 축에 오고 안지름이 14도로 보인다(vmFov 52 기준). 반동·숨쉬기는 여기에 더한다.
- `BLADE.scopeCenter = (0, 0.082, −0.1)`, `scopeRadius`(안지름), `guardZ`, `gripToTip = 0.98`.
- `arms.POSES`: `grip gripReverse gripLoose gripOpen` / 왼손 `relaxed open point claw guide compress balance clench steady` / 중간 자세 `cast flat release`. `arms.lerpPose(a, b, t, out)`로 섞는다.
- 팔이 들어오는 방향(검 좌표계) = `0.77·(+Z) … 정확히는 (0.74, −0.20, 0.64)`: 손잡이와 전완이 약 50도, 손은 손잡이 둘레로 15도 돌아가 있다. 그래서 검면(+Y)이 눈을 향하면 팔은 오른쪽 아래에서 들어온다. **검면이 보이게 하려면 +X(손목 쪽 날)를 화면 오른쪽에 둔다.** 날이 보이는 자세에서는 검이 실처럼 가늘다.
- 역수(`pose.R.flip`): 손이 +X축(마디→손목)을 중심으로 돈다. 검의 자세는 그대로다. 너클 보가 계속 손가락 쪽에 있다. 도는 동안(0.15~0.85)에는 `gripLoose`→`gripOpen` 손가락을 쓴다.
- `glow('blade' | 'left', color, cd)`: 손등에서 30 cm 거리면 0.15 cd가 은은한 빛, 0.6 cd가 강한 섬광이다. 켜진 룬은 스스로 최대 0.06 cd를 낸다.

## 고리 조준경
접힌 상태에서 꼰 은고리는 두 반쪽으로 검 뿌리를 감싸며 손등 쪽으로 기울어 있고, 빛 고리의 틀은 검면을 따라 누워 있다. `scope01` 0→1에서 경첩 기둥이 올라오고, 고리가 아래에서 갈라져 두 날개처럼 양옆으로 올라가 위에서 맞물리며, 안쪽 고리가 일어선다. 0.77에서 맞물리고 작게 두 번 튄 뒤 1에서 멈춘다. `scope01`만의 함수라서 언제 끊어도 되감긴다.

## 구조
- `rapier.js` 검과 가드(드로 콜 2), `sweep.js` 관·땋기·잎 도구, `runes.js` 룬 14자, `env.js` 검이 비추는 전당, `hands.js`·`anatomy.js` 손, `poses.js` 손가락, `glove.js`·`sleeve.js`·`tex.js` 재질.
- 가까이 보기: `node tools/strip.mjs --clips 'arms_*' --vm --no-fast --texq 1 --size 1280x720 --every 2`. 동작 클립은 `lookdev`(포즈 대체)와 `debugView`(카메라)를 쓰며 `reset()`에서 풀린다.
