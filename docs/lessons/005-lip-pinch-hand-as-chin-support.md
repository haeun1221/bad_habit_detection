# 005 – 입술을 집어 뜯는 손이 턱 괴기 받침으로 잡힘 (lip-06)

- **날짜**: 2026-12-14 (Asia/Seoul)
- **발견**: task-07 검수 중 사용자 실사용. 손을 입술 앞쪽에 두고 엄지·검지로 입술을 뜯자 입술 확정과 함께 **턱 괴기도 확정**됨. 녹화 `tests/fixtures/recorded/lip-06.json`(30fps, 메모 "손을 입술 앞쪽에 두고 뜯기")
- **관련**: FR-04, FR-06, DEC-006(행동으로 판정), DEC-036/037(받침 필수), DEC-038, lesson 001, lesson 002, SPEC 4.3(턱 괴기)

## Problem
- 입술 뜯기 자세가 턱 괴기 match로 잡힌다. 실제 사용에서는 자세를 오래 유지해 턱 괴기 머무름 10s(`dwellMs.chinRest`)를 넘겨 확정됐다(교차 오판, 정밀도 원칙 위반).
- 녹화 재생(13s 안팎)에서는 확정까지는 가지 않지만 **턱 괴기 최대 머무름 4.8s**로, 교차 여유 한도(확정 머무름 × 0.5 = 5.0s)에 0.2s 차이로 걸쳐 있다.
- 재현: `npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false` → `recorded/lip-06 → chinRest 최대 머무름 4.8s (한도 5.0s)`

## Root Cause
`src/detectors/chinRest.ts` `handSignals`(48~61행)는 입술을 집는 손도 "받침 손"으로 본다.

1. **받침(baseInZone)**: 입술 앞의 손은 손목·MCP가 chinZone과 얼굴 옆선 띠 안에 들어간다. lip-06 턱 괴기 match 184프레임이 모두 이 상태다(chinZone 184, sideBand 184).
2. **손끝 감점(tipOnly −3)이 꺼진다**: tipOnly는 "손끝이 입 구역에 있고 **손목·MCP는 모두 그 띠 밖**"일 때만 켜진다(51~52행, 59행). 손 전체가 입술 앞에 있으면 MCP도 입술 윤곽에서 `tipMouthBand`(0.13) 안에 들어간다. 그래서 `baseInMouth`가 참이 되고 감점이 사라진다. lip-06 match 184프레임 모두 MCP-입술 거리 p50 0.114로 0.13 안이다.
3. 그 결과 점수는 받침 2 + 손목 아래 1 + 손가락 위 1 + 함께 움직임 1 = 5 ≥ `scoreMatch` 4가 된다. 이 손은 같은 프레임에 **입술 (b) 집기**를 하고 있다(184프레임 중 147프레임은 같은 손이 입술 match).
4. DEC-006은 "위치가 아니라 행동"으로 판정한다는 원칙이다. 그런데 턱 괴기 쪽에는 "이 손은 지금 다른 행동(입술 집기)을 하고 있다"는 조건이 없다.

## 신호 실측 (녹화 23개)
집기 자세 = 손별로 엄지-검지 끝 거리(`hand.pinch`) ≤ `lip.pinchMax`(0.12) **그리고** 두 끝의 중점(`pinchMid`)이 입술 윤곽에서 `zones.lipBand`(0.06) 이내. 입술 (b)의 자세 조건과 같고, 움직임 조건은 뺐다.

| 녹화 | 턱 괴기 match | 그중 match 손이 집기 자세 |
|---|---|---|
| chinrest-01 / 02 / 03 / 04 | 719 / 667 / 729 / 584 | **0 / 0 / 0 / 0** |
| lip-06 | 184 | **166** |
| neg-snack | 19 | 2 |
| nail-02 / nail-03 / neg-scratching / neg-fingertip | 70 / 73 / 85 / 55 | 0 |

- 턱 괴기 양성 4개에는 집기 자세가 **한 프레임도 없다**(match 손의 집기 중점–입술 거리 p10 0.235 이상). 재현율에 영향이 없다.
- lip-06 턱 괴기 match의 90%(166/184)가 집기 자세다. 나머지 18프레임은 흩어져 있어 머무름이 크게 쌓이지 않을 것으로 예상한다(generator가 재생으로 확인).

## Solution
**입술 집기 자세인 손은 턱 괴기 받침이 될 수 없다** (DEC-053).

1. `handSignals`에서 그 손이 집기 자세이면 `baseInZone = false`로 본다. 받침이 없으므로 기존 DEC-037 규칙대로 점수가 `scoreMatch − 1`로 깎이고, 확정 후보가 되지 못한다(판단 보류까지만).
   - 집기 자세 판정은 입술 판정기와 **같은 기준값**(`lip.pinchMax`, `zones.lipBand`)을 쓴다. 새 숫자는 만들지 않는다.
   - 같은 계산을 두 판정기에서 쓰도록 `src/features` 또는 `src/detectors`에 순수 함수 하나(예: `isLipPinchPosture(f, hand, th)`)로 뽑고, `lipBiting.ts` `pinchOf`도 이 함수를 쓴다(동작 변화 없음).
2. 개발 표시(`ChinRestSignals`)에 `pinchPosture: boolean`을 추가해 녹화 도구의 디버그 문구에서 원인을 볼 수 있게 한다(문구는 advice.ts `devText.chinRestDebug`).
3. 기준값은 바꾸지 않는다.

## Prevention
- `tests/unit/chinRest.test.ts`: 받침 구역 안에 있는 손이 집기 자세이면 match가 아니고 `supported === false`라는 단위 테스트를 추가한다. 집기 거리가 `pinchMax`보다 크거나, 중점이 입술 띠 밖이면 기존대로 받침이라는 테스트도 추가한다.
- `tests/unit/detectors.fixtures.test.ts`: lesson 005 재발 방지 묶음을 추가한다.
  - `recorded/lip-06`이 혼동 행렬에 있는지 확인한다.
  - lip-06 → chinRest 최대 머무름이 확정 머무름 × 0.25(2.5s) 미만인지 확인한다(기존 0.5 한도보다 엄격하게).
  - 턱 괴기 양성 녹화의 match 프레임 중 집기 자세 0인지 확인한다(규칙이 재현율을 해치지 않음).
- 혼동 행렬 전체를 1회 실행한다. 부정 → 습관 0, 교차 오판 0, 정밀도 ≥ 90%, 재현율 ≥ 70%가 유지되는지 본다.

## Verification
2026-12-14 01:07~01:12. generator 1회, reviewer 1회 **PASS** (차단 1건은 검토 중 메인 세션이 한 문구 되돌리기 때문이었다. typecheck·lint 재실행으로 해소).

- 구현: `src/detectors/lipPinch.ts`(집기 자세 순수 함수, 입술 판정기와 공유), `chinRest.ts` `baseInZone = !pinchPosture && …`, 개발 표시 `pinchPosture`
- lip-06 → 턱 괴기 최대 머무름 **4.8s → 0.3s** (한도 2.5s). 예측 lipBiting만, 교차 오판 0
- 턱 괴기 양성 녹화 4개 확정 유지, 받침 구역 안 집기 자세 프레임 0
- 혼동 행렬(녹화): chinRest 4/0/0, nailBiting 3/0/0, lipBiting 4/0/0 (TP/FP/FN) → 정밀도·재현율 모두 100%. 부정 → 습관 0
- 실행: chinRest unit 1회 22/22, 혼동 행렬 1회 21/21, unit 전체 303/304(1 skip), typecheck·lint, 전체 e2e 1회 19/19 (47.9s)
