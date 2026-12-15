# render — HDR 렌더 파이프라인·후처리·톤매핑·뷰모델 패스 (post-v1)

소유: post. ARCHITECTURE §3.render 구현. 스텁(캔버스에 바로 ACES)을 교체했다. §3.render의 필드는 전부 그대로 유지한다.
결정론: 시간 의존 상태(필름 그레인 시드, 왜곡 물결, 저체력 맥동, 워드 테두리 흐름)는 전부 `ctx.time.t`/`ctx.time.frame`에서 얻는다.
`Math.random`/`Date.now`는 쓰지 않는다. 광원은 만들지 않는다. 머티리얼·렌더 타깃·LUT는 모두 부팅 때 만든다.

## 파일

| 파일 | 역할 |
| --- | --- |
| `index.js` | `createRender(ctx)`: 렌더러 설정(선형 출력, NoToneMapping, PCFShadowMap, 캡처 모드), §3.render API, `prewarm()`, `?scale=` |
| `pipeline.js` | 프레임 그래프: HDR MSAA 타깃, 깊이 복사, GTAO, 뷰모델 단계, 블룸 체인, 합성. `DEFAULTS`(룩 상수) |
| `shaders.js` | 전화면 패스 GLSL: 복사, AO 양방향 블러, 블룸 다운/업, 최종 합성 |
| `lut.js` | 절차 3D LUT를 CPU에서 굽는다(48³, HalfFloat, log2 입력). 그레이드와 톤 곡선을 한 텍스처에 담는다. `GRADE`, `makeTransform`, `bakeGradeLUT` |
| `compat.js` | 디스플레이 기준으로 출력하는 ShaderMaterial(lighting 광선·후광)을 선형으로 되돌리는 shim |
| `shots.js` | `post_combat_glow`, `post_ads`, `post_screen_fx_seq` |
| `playtest.js` | `post_pipeline`: 계약 필드, HDR 타깃 형식, 화면 효과 픽셀 반응, 왜곡 투영, LUT 곡선, 프로그램 증가 0, 패스 드로우 콜 |

## 프레임 그래프 (`pipeline.render`)

1. **월드 → `sceneRT`**: RGBA16F(HalfFloat), MSAA×4, `DepthTexture(UnsignedInt)`.
   - 렌더러는 `outputColorSpace = LinearSRGBColorSpace`, `toneMapping = NoToneMapping`으로 둔다. 그래서 prewarm과 실제 프레임이 **같은 프로그램 변형**을 쓴다.
   - `__useRenderToTexture = false`로 MSAA FBO를 쓰고 끝에 blit으로 resolve하는 경로를 강제한다.
   - 투명 센티널 메시가 투명 객체 직전에 `onBeforeRender`에서 MSAA 깊이를 `depthRT`로 blit한다. drawRange가 0이라 드로우 콜은 늘지 않는다. vfx 소프트 파티클은 이 텍스처를 `sceneDepth.texture`로 읽는다.
2. **GTAO**(three/addons `GTAOShader`): 반 해상도, 법선은 깊이에서 재구성, 12샘플, magic-square 노이즈. 이어서 5×5 양방향 블러를 하고, 합성 단계에서 깊이를 보며 업샘플한다. 하늘(클리어 값)은 ao=1이다.
3. **뷰모델**: 같은 MSAA 버퍼에서 copy-quad로 resolve된 월드를 다시 깐다(alpha 0). 깊이를 클리어하고 손·무기를 그린다(alpha 1). 이 단계는 `resolveDepthBuffer=false`라서 깊이 텍스처에는 **월드 깊이**가 남는다.
   - r187은 resolve 직후 MSAA 색 첨부를 invalidate한다. 그래서 복사가 필요하다.
   - 합성은 alpha를 마스크로 써서 뷰모델에는 AO를 적용하지 않는다.
4. **블룸**(Jimenez / CoD AW 방식): 13탭 다운샘플 6단, 텐트 업샘플 5단에 scatter lerp를 쓴다(에너지 정규화).
   - 1단은 노출을 적용한 뒤 soft-knee 임계값, Karis 평균, clamp 48을 거친다. 여기에 임계값을 적용하지 않은 성분(veil 0.06)을 조금 더해 할레이션을 만든다.
5. **합성 → 캔버스**: 아래 순서로 처리한다.
   1. 왜곡 굴절
   2. 가장자리 색수차
   3. CAS식 적응 샤픈
   4. ADS 주변부 블러 / 순간이동 방사 블러
   5. AO
   6. 노출, 에너지 보존 블룸
   7. 게임플레이 그레이딩
   8. 비네트
   9. **3D LUT**(톤 곡선과 그레이드)
   10. 피해·워드 오버레이
   11. 필름 그레인, 삼각 디더

### 에너지 보존 블룸
`col += I·(bloom − conserve·(thr(col) + veil·col))`. 블룸으로 퍼진 만큼의 에너지를 원래 픽셀에서 `conserve`(0.5) 비율로 빼므로, 밝은 광원이 번지면서 전체 밝기가 커지지 않는다.

### 톤 곡선 + 그레이드 (`lut.js`)
입력은 노출을 적용한 장면 선형값의 log2를 [−12.5, 6.5]로 정규화한 값이다. LUT 한 번 조회(trilinear)로 아래 체인 전체를 적용한다.

1. 화이트 밸런스
2. AP1 ColorCorrect(UE4 방식, 그림자/중간/하이라이트별 채도·대비·게인·오프셋)
3. 청색 보정 0.6
4. **UE4 FilmToneMap**: ACES 계열 toe/shoulder. slope 0.88, toe 0.45, shoulder 0.26
5. 청색 보정 역변환
6. 디스플레이 split-tone
7. sRGB OETF

색 방향은 다음과 같다.
- 그림자: 약간 차갑고 채도가 낮다(0.82).
- 중간톤: 웜 뉴트럴(채도 0.9, 대비 1.06).
- 하이라이트: 따뜻하다(게인 1.06/1.0/0.9). 채도를 1.12로 올려 불꽃이 하얗게 날아가지 않게 했다.

굽는 데 약 0.12 s가 걸린다. 분위기 전환에는 `setGrade()`를 쓰고, 매 프레임 호출은 금지다.

### 화면 효과 (`ctx.render.fx`)

| 입력 | 처리 |
| --- | --- |
| `damage` | 가장자리를 피색으로 곱해 어둡게 하고 붉게 물들인다. 각도별 로브가 천천히 움직여 평평한 띠가 생기지 않는다 |
| `lowHealth` | 장면 선형 단계에서 채도를 0.62 줄이고, 비네트 +0.38, 가장자리를 붉게 맥동(7.4 rad/s)시킨다 |
| `blink` | 중심 방사 블러 8탭(가장자리 위주), 채도 −0.25, 가장자리 푸른 기운, 색수차 증가 |
| `ward` | 장면을 차가운 색조로 곱하고(최대 0.55) 화면 테두리를 푸르게 흐르게 한다(게인 0.85) |
| `ads` | 비네트 +0.22, 주변부 골든앵글 12탭 블러(최대 7 px). 중앙 28%는 선명하게 유지한다 |
| `hitFlash` | 톤 곡선 앞에서 ×(1+2.2·v)로 과노출시키고, 약한 백색 베일(0.12)을 더한다 |
| `flash` | 노출 +0.18 EV(지팡이 시전 섬광) |
| `exposureBias` | ±EV |
| `shake` | 카메라는 건드리지 않는다. 색수차만 키운다(×(1+3·shake)) |
| `distortions` | 월드 구를 화면 uv로 투영한다(최대 16개, 카메라 뒤쪽이나 너무 가까운 것은 제외). 충격파 띠, 렌즈 볼록, 반짝임 물결로 굴절하고 굴절 전면에는 분산을 준다. 월드 깊이로 가림을 검사한다 |

## 공개 API (`ctx.render`) — §3.render에 더한 것

| 이름 | 설명 |
| --- | --- |
| `features` | `{ damageVignette: true, softParticleDepth: true, distortions: true }`. HUD는 `damageVignette`를 보고 자체 비네트를 끈다 |
| `sceneDepth` | `{ texture: DepthTexture, near, far, width, height }`. 투명 객체 직전의 월드 깊이. 크기는 **RT 픽셀** 기준이다(`width`/`height`와 같다) |
| `width`, `height` | 렌더 타깃 픽셀 크기(`?scale=` 반영). `cssWidth`/`cssHeight`는 캔버스 CSS 크기 |
| `renderScale` | 라이브 모드에서만 `?scale=0.25..2`. 캡처 모드는 1 |
| `settings` | `DEFAULTS`의 사본. 노출, AO, 블룸, 비네트, 색수차, 샤픈, 그레인을 실시간으로 바꿀 수 있다 |
| `grade`, `setGrade(over)` | LUT 그레이드. 덮어쓰고 다시 굽는다. 구역 객체는 한 단계까지 병합한다 |
| `enabled` | `{ ao, bloom, softDepth }` 패스 토글. 끄면 드로우 콜이 줄고, 프로그램은 늘지 않는다 |
| `fxOverride` | 샷·디버그용. 매 렌더 직전에 fx 위에 병합한다(모든 writer보다 뒤) |
| `debugView` | 0 끔, 1 AO, 2 블룸, 3 뷰 깊이 띠 |
| `pipeline`, `stats` | 내부 객체, `{ samples, lutSize, bloomLevels, maxDistortions, passCalls, linearized }` |

## 출력 규약 (다른 소유자에게 중요)
- 모든 장면 셰이더는 **장면 선형 HDR**을 쓴다. 톤매핑과 sRGB 인코딩은 합성 패스에서 한 번만 한다.
  - 내장 머티리얼은 그대로 맞는다. `<tonemapping_fragment>`는 NoToneMapping이라 아무 일도 하지 않고, `<colorspace_fragment>`는 Linear라 아무 일도 하지 않는다.
  - 자체 ShaderMaterial은 선형값을 내야 한다.
- 디스플레이 기준 값을 내는 셰이더는 `compat.js`가 prewarm 때 첫 컴파일 전에 디코드 줄을 붙인다. 그래서 프로그램이 추가로 생기지 않는다.
  - 대상: `lighting:shafts`(게인 2.2), `lighting:halos`(1.0)
  - 붙이는 처리: clamp 0..1, sRGB→linear, 게인
  - 소유자가 선형으로 바꾸고 `material.userData.linearOutput = true`를 두면 shim은 그 머티리얼을 건너뛴다.
- 그림자: r187에서 `PCFSoftShadowMap`이 없어졌다. 지금까지는 첫 그림자 렌더 때 PCF로 바뀌면서 조명을 받는 프로그램이 모두 한 번씩 다시 컴파일됐다. 이제 처음부터 `PCFShadowMap`을 요청한다.

## 수치

- **프로그램 수**: 스텁 99(env_* 샷, PCFSoftShadowMap 경고 포함) → **50~51**. 예산은 90 이하이고, 모든 샷에서 lateProgramCompiles 0이다.
  - 원인 1: Soft→PCF 전환으로 인한 재컴파일이 없어졌다.
  - 원인 2: RT와 캔버스의 출력 변형이 하나로 합쳐졌다.
- **파이프라인이 더하는 드로우 콜**(프레임당):

  | 패스 | 콜 |
  | --- | --- |
  | AO(GTAO + 블러) | 2 |
  | 블룸(다운 6 + 업 5) | 11 |
  | 합성 | 1 |
  | 뷰모델 복사 | 1 |
  | 합계 | 뷰모델 있으면 15, 없으면 14 |

  깊이 blit과 MSAA resolve는 드로우 콜이 아니다. env_* 샷 기준으로 스텁 대비 +15 내외다(예: env_courtyard_hero 265 → 280).
- LUT 굽기는 부팅 때 약 0.12 s다.

## 튜닝 결정 (`DEFAULTS`)

| 항목 | 값과 근거 |
| --- | --- |
| 노출 | 1.4. 장면 휘도 중앙값은 0.02~0.04, p99는 0.25~0.47이다. 달빛 돌이 읽히면서 화로·촛불 하이라이트가 shoulder에 걸치는 값이다 |
| toe | 0.45. UE 기본값 0.55는 회랑 정원이 뭉개졌다 |
| AO | 강도 1, 반경 1 m, 26~60 m에서 페이드, 밝은 픽셀은 보호한다. 은은하게 접지감을 주는 정도로 맞췄다 |
| 블룸 | 강도 0.45, 임계값 0.8, knee 0.6, scatter 0.72, 보존 0.5, veil 0.06 |
| 룩 | 비네트 0.26, 색수차 0.0042(모서리 uv), 샤픈 0.32, 그레인 0.028(밝은 곳은 줄인다) |
| 안티앨리어싱 | MSAA×4(하드웨어)와 CAS 샤픈. 와이어·첨탑 실루엣은 MSAA로 충분했다. SMAA/FXAA는 패스 비용 대비 얻는 것이 작아 넣지 않았다 |

## 검증 (post-v1)
- `npx vite build` 통과
- `node tools/playtest.mjs` 전 시나리오 통과(`post_pipeline` 포함)
- `node tools/capture.mjs --items post` 10샷 0 오류, late 0

## 요청 / 알려진 문제
- **lighting**: `lighting:shafts`/`lighting:halos`를 선형 출력으로 바꾸고 `userData.linearOutput = true`를 표시해 달라. 그러면 shim의 이름 매칭을 지울 수 있다. 광선 게인 2.2는 nave/dais 샷에 맞춘 임시 값이다.
- **vfx**: `sceneDepth`(투명 직전 월드 깊이, RT 픽셀 크기)와 `fx.distortions` 소비가 동작한다. 왜곡 세기는 strength 0.8~1에서 띠의 진폭이 약 반경의 24%다.
- **hud**: `features.damageVignette = true`다. 피해·저체력 비네트는 post가 그리므로 HUD의 자체 비네트는 꺼 둔다.
- 알려진 문제:
  - 스테인드글라스처럼 매우 밝은 채색 발광체는 shoulder에서 약간 탈색된다(필름 곡선의 특성).
  - 블룸 1단 다운샘플과 합성은 전 해상도 HDR을 여러 번 읽는다(13탭, 색수차·샤픈 탭). 4K 라이브에서는 `?scale=`로 낮추는 것을 권한다.
