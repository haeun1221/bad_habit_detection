# 006 – 얼굴이 옆을 향하면 턱 괴기를 놓침 (chinrest-05, chinrest-06)

- **날짜**: 2026-12-14 (Asia/Seoul)
- **발견**: lesson 005 재검수 중 사용자 실사용. 정면에서는 턱 괴기가 잘 잡히지만, 얼굴이 왼쪽이나 오른쪽을 향하면 잘 감지되지 않는다. 새 녹화 `tests/fixtures/recorded/chinrest-05.json`(왼손, 30fps, 30s)과 `chinrest-06.json`(오른손, 31fps, 30s). 메모: "정면이 아닌 각도 포함"
- **관련**: FR-04, DEC-006, DEC-036/037(받침 필수), DEC-053, SPEC 4.3(턱 괴기 tipOnly, match의 머리 정지 조건), SPEC 424행(`maxHeadMotion` 0.02 → 0.05)

## Problem
- 두 녹화 모두 턱 괴기로 **확정되지 않는다**. 최대 머무름은 chinrest-05 6.2s, chinrest-06 4.3s로, 확정 기준 10s에 못 미친다.
- 혼동 행렬 단언 2개가 실패한다.
  - 녹화 턱 괴기 재현율 4/6 = 67% < 70%
  - DEC-039 양성 확정 시점 확신도 > 0 (chinrest-05에 확정이 없음)
- 재현: `npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false`

## Root Cause
녹화를 프레임 단위로 풀어 보면, 받침(baseInZone)은 거의 늘 잡힌다. 그런데 두 가지가 번갈아 match를 끊는다.

1. **엄지 끝이 입술 띠에 들어가 tipOnly(−3)가 켜진다** (`src/detectors/chinRest.ts` `handSignals`, tipOnly)
   - 얼굴이 돌아가면 턱선을 감싼 엄지가 2D 화면에서 입술 윤곽 가까이 겹쳐 보인다. 엄지 끝–입술 거리 p50은 chinrest-05 0.073, chinrest-06 0.083으로 `chinRest.tipMouthBand` 0.13 안에 들어간다.
   - 받침이 있는데 tipOnly 때문에 탈락한 프레임: chinrest-05 167, chinrest-06 278. **모두 엄지(손끝 index 0)만 원인**이다. 이 구간의 |yaw| p50은 17.5°와 25.6°다.
   - 기존 턱 괴기 양성(01~04)은 이런 프레임이 0이고 |yaw| p90이 10° 이하다. 정면 녹화만 있어서 지금까지 드러나지 않았다.
   - tipOnly는 손끝만 턱이나 입에 댄 "생각하는 자세"(neg-fingertip)를 막으려고 넣은 신호다. neg-fingertip에서 tipOnly를 켜는 손끝은 **검지(index 1)만** 496프레임이다.
2. **점수는 충분한데 머리 정지 조건에서 떨어진다** (`chinRest.ts` 107~108행, `still = headMotion ≤ chinRest.maxHeadMotion`)
   - 점수 충족 프레임 중 머리 움직임으로 탈락한 프레임: chinrest-05 363/729, chinrest-06 312/643. 이때 headMotion p50은 0.074와 0.113으로 한도 0.05를 넘는다.
   - 같은 프레임에서 moveTogether(머리-손 상대 이동 ≤ `maxRelMotion`)는 참이다. 즉 **손으로 턱을 받친 채 머리와 손이 함께 움직인다**(각도를 바꾸며 녹화). 지금은 "머리가 움직이면 무조건 아님"이라 이 경우까지 끊긴다.
   - 탈락 구간이 `gapMs` 2s를 넘으면 머무름이 0으로 돌아간다(`stateMachine.ts` 51~53행). 그래서 10s가 쌓이지 않는다.
   - 기존 양성에서 이 조건으로 탈락한 프레임: 01 19, 02 33, 03 2, 04 2.

## 신호 실측 (녹화 25개)
| 녹화 | 받침 + tipOnly 프레임 (원인 손끝) | 점수 충족 중 머리 움직임 탈락 (headMotion p50) |
|---|---|---|
| chinrest-01~04 | 0 | 19 / 33 / 2 / 2 |
| chinrest-05 | 167 (엄지만) | 363 (0.074) |
| chinrest-06 | 278 (엄지만) | 312 (0.113) |
| neg-fingertip | 496 (검지만) | 0 |
| neg-scratching | 122 (엄지 107, 검지 66, 중지 3) | 7 (0.052) |
| neg-drinking | 2 | 2 (0.391) |
| neg-lip-touch | 595 (검지) | 0 |
| neg-snack | 85 (엄지 61, 검지 85) | 0 |
| 손톱·입술 양성 | 다수 (엄지·검지 함께, 손끝이 입 안) | 0 |

## Solution (후보, generator가 녹화 재생으로 고른다)
정밀도가 우선이다. 아래 후보를 녹화 25개와 합성 픽스처로 재생해 보고, **완료 조건을 모두 지키는 가장 작은 변경**을 고른다. 새 기준값이 필요하면 `thresholds.ts`에 두고, 근거가 된 실측값을 주석으로 단다.

- **A. tipOnly에서 엄지 끝의 기준을 따로 둔다.**
  - 엄지 끝은 innerMouth 안이거나 입술 윤곽에서 더 좁은 띠(예: `zones.lipBand` 0.06) 이내일 때만 tipOnly 근거로 센다.
  - 검지~새끼 끝은 지금처럼 `tipMouthBand` 0.13을 쓴다.
  - 확인할 것: neg-scratching의 엄지 107프레임이 풀려도 확정이 생기지 않는지(검지 66프레임은 그대로 감점됨), neg-snack과 neg-lip-touch에 확정이 없는지.
- **B. 머리 정지 조건을 "머리가 정지했거나, 받침 손이 머리와 함께 움직임"으로 바꾼다.**
  - `still = headMotion ≤ maxHeadMotion || (moveTogether && headMotion ≤ 새 상한)`
  - 새 상한은 chinrest-05/06의 headMotion 분포와 부정 녹화(neg-drinking 0.39 등)를 보고 정한다.
  - 확인할 것: 휴대폰 부정 녹화(neg-phone*, lesson 001)와 neg-scratching, neg-drinking에 확정이 없는지.
- A만으로 두 녹화가 확정되면 B는 하지 않는다. 둘 다 필요하면 둘 다 한다.
- **결정: B만 적용 (DEC-054)**. `chinRest.maxHeadMotionTogether` 0.2, `isHeadSteady(headMotion, moveTogether, c)`. A는 0.04~0.08 어느 값에서도 chinrest-05를 확정하지 못했고, neg-scratching 턱 괴기 머무름을 3.9~4.4s로 늘려 채택하지 않았다.

## 완료 조건
- 녹화 턱 괴기 6개(01~06)가 모두 확정된다. 최소 05·06이 확정되고 재현율 ≥ 70%여야 한다.
- 부정 녹화와 합성 부정 → 습관 확정 0, 교차 오판 0, 정밀도 ≥ 90%.
- 다른 습관 녹화와 부정 녹화의 턱 괴기 최대 머무름 < 확정 머무름 × 0.5 (기존 교차 여유 한도). 특히 neg-scratching, neg-fingertip, neg-snack.
- lesson 001(휴대폰), lesson 005(lip-06, 2.5s 미만)의 재발 방지 단언이 그대로 통과한다.

## Prevention
- `tests/unit/chinRest.test.ts`: 바뀐 규칙의 단위 테스트를 추가한다.
  - B: 머리가 움직여도 moveTogether이고 상한 이하면 match다. moveTogether가 아니면 match가 아니다.
- `tests/unit/detectors.fixtures.test.ts`: lesson 006 재발 방지 묶음을 추가한다.
  - chinrest-05와 06이 혼동 행렬에 있고 턱 괴기로 확정된다.
  - 부정 녹화의 턱 괴기 최대 머무름이 한도 안이다.

## Verification
2026-12-14 01:27~01:33. generator 1회, reviewer 1회 **PASS** (차단 0) (후보 시험 2회 → B 구현).

| 녹화 | 수정 전 | 수정 후 (B 0.2) |
|---|---|---|
| chinrest-05 | 미확정, 최대 6.2s | 14.5s에 확정 (최대 24.2s) |
| chinrest-06 | 미확정, 최대 4.3s | 23.4s에 확정 (최대 15.9s) |
| neg-scratching / neg-fingertip / neg-snack | 2.0 / 2.2 / 0.3s | 그대로 |
| neg-phone* / neg-drinking / lip-06 | 0 / 0 / 0.3s | 그대로 |

- 녹화 혼동 행렬: 턱 괴기 6/6, 손톱 3/3, 입술 4/4, 정밀도·재현율 100%. 부정 → 습관 0, 교차 오판 0
- 실행: chinRest unit 27/27, 혼동 행렬 1회 23/23, typecheck·lint, 전체 e2e 1회 19/19 (약 48s)
- 남은 위험: chinrest-06은 상한 0.10이면 10.1s로 아슬아슬하다. 더 큰 각도의 녹화가 생기면 tipOnly(A)를 다시 본다.
