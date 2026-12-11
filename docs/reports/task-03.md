# task-03 보고서 – 특징 계산 + 턱 괴기 판정

- **날짜**: 2026-12-11 (Asia/Seoul)
- **결과**: PASS (reviewer 1회, 차단 0건 / 주의 9건)
- **소요**: 14:53 시작 → generator 14:53~15:11(17.5분) → reviewer 15:13~15:15(2.5분) → 기록·커밋. 예상 40~90분
- **특이 사항**: 작업 트리에서 `docs/SPEC.md`가 삭제된 상태로 발견됨(누가 지웠는지 사용자 확인 중). generator와 reviewer는 `git show HEAD:docs/SPEC.md`로 읽었고, 이번 커밋에는 삭제를 포함하지 않음. SPEC 반영은 복구 뒤 진행

## 단계별 결과
| 단계 | 결과 | 근거 |
|---|---|---|
| typecheck / lint | PASS | reviewer 각 1회 |
| unit | PASS 87/88 (1 skip: 녹화 픽스처가 있으면 빠지는 테스트) | reviewer 1회 (`--silent=false`, 혼동 행렬 출력 포함) |
| e2e 전체 | PASS 7/7 | generator 1회, 21.5s (하네스 판정 연결 1.8s, Mock 재생 8.2s, 실제 모델 5.0s, Electron 0.4s) |

## 혼동 행렬 (녹화 8개, chinRest 평가)
| 기대 \ 예측 | chinRest | nailBiting | lipBiting | negative | uncertainOnly |
|---|---|---|---|---|---|
| chinRest | 3 | 0 | 0 | 0 | 0 |
| nailBiting | 0 | 0 | 0 | 0 | 0 |
| lipBiting | 0 | 0 | 0 | 0 | 0 |
| negative | 0 | 0 | 0 | 2 | 3 |

- chinRest: **정밀도 100%, 재현율 100%** (TP 3, FP 0, FN 0)
- **부정 픽스처를 chinRest로 판정한 횟수 0** (합성 5, 녹화 5)
- 합성 + 녹화 전체: chinRest 5/0/0, negative 0/7/3
- uncertainOnly = 점수가 애매해서 판단 보류한 프레임만 있었던 픽스처 (알림·기록 없음)
- nailBiting, lipBiting은 task-04에서 평가

## 픽스처별 결과
| 픽스처 | 예측 | 첫 확정 | 최대 확신도 | 최대 머무름 | 점수 보류 / 입력 없음 (프레임) |
|---|---|---|---|---|---|
| chinrest-01 (왼손 손바닥) | chinRest | 10.1s | 1.00 | 29.2s | 0 / 0 |
| chinrest-02 (오른손 손바닥) | chinRest | 10.1s | 1.00 | 28.5s | 0 / 0 |
| chinrest-03 (왼손 주먹) | chinRest | 10.1s | 0.67 | 24.5s | 86 / 0 |
| neg-fingertip | negative | – | – | 2.2s | 0 / 0 |
| neg-phone | uncertainOnly | – | – | 0 | 488 / 0 |
| neg-talking | negative | – | – | 0 | 0 / 892 (손 없음) |
| neg-drinking | uncertainOnly | – | – | 0 | 21 / 284 |
| neg-scratching | uncertainOnly | – | – | 2.3s | 224 / 0 |

양성 3개 모두 각도를 바꾸는 동안에도 끊김이 2초 이하라서 발생 1개로 이어짐. chinrest-03은 각도 B(주먹이 입꼬리보다 위쪽 볼)에서 점수 3으로 떨어져 판단 보류가 됨. 과적합을 막으려고 이 자세에 맞춰 넓히지 않음.

## 조정한 기준값 (모두 thresholds.ts)
| 키 | 값 | 이유 (DEC-006) | 통과 범위(스윕) |
|---|---|---|---|
| `chinRest.maxHeadMotion` | 0.02 → **0.05** | 자연스러운 작은 움직임을 놓치지 않기 위함. 양성 유지 구간 p90이 0.041, 0.02면 chinrest-02 프레임 43% 탈락 | 0.02~1 |
| `chinRest.tipMouthBand` | **0.13** (새 키) | "손끝만 입에 대는 자세 제외". 생각하는 자세의 손끝-입술 거리가 0.075~0.098 | 0.08~0.17 |
| `chinRest.fingersUpMaxDeg` | 75 (새 키) | "손가락이 위를 향함" 각도 정의 | 30~180 (판별력 거의 없음) |
| `chinRest.maxRelMotion` | 0.02 (새 키) | "머리와 손이 함께 움직임". 양성 p50 0.003, 긁기 0.037 | 0.005~1 |
| `motion.minSamples` | 3 (새 키) | 움직임 통계의 최소 표본 수 | – |
| `smoothing.*` | One Euro 1Hz, β=20 | DEC-003 (EMA와 비교) | 판정 결과는 모든 설정에서 같음 |
| 그대로 둔 값 | 가중치, scoreMatch 4, scoreUncertain 3, minTiltDeg 5, chinBelow 0.25 | | scoreMatch 4~5 |

## 신호 분리 여유 (녹화 기준)
- **점수**: 양성 01·02는 100% 프레임이 4점 이상, 03은 82%. 부정에서는 neg-scratching 105프레임과 neg-fingertip 56프레임이 4점 이상까지 올라감 → **점수만으로는 완전히 갈리지 않음**
- **시간**: 부정 최대 머무름 2.3s 대 확정 기준 10s → **실제 분리는 머무름 시간이 담당** (여유 약 7.7s)
- **머리 이동**: 양성과 부정 분포가 겹쳐 판별력이 낮음

## smoothing 비교 (DEC-003 확정 근거)
단위 ×1e-3 얼굴 너비. 떨림은 2차 차분 평균, 오차는 5프레임 중심 평균과의 RMS(전체 / 빠른 상위 10%).

| 필터 | 떨림 | 오차 |
|---|---|---|
| raw | 6.83 | 7.01 / 19.6 |
| EMA α=0.3 | 2.62 | 32.5 / 71.5 |
| EMA α=0.7 | 5.61 | 18.1 / 38.4 |
| **One Euro 1Hz β=20 (채택)** | **1.86** | **6.72 / 18.3** |

## task-02에서 넘긴 확인
- blendshape: 녹화 8개 모두 52개 이름 포함. 5개 사용 이름 확인
- 변환 행렬: column-major 확인. roll = −atan2(m1, m0), 랜드마크 기울기와 평균 차이 2° 미만 (unit)
- `?fast=1`: `timing(fast)`로 판정기에 연결됨 (unit + 하네스 e2e)

## 실행한 테스트와 횟수
| 누가 | 테스트 | 횟수 |
|---|---|---|
| generator | features / chinRest / detectors.fixtures / thresholds / fixtures-loader | 2 / 2 / 2 / 1 / 1 |
| generator | typecheck / lint | 3 / 2 |
| generator | 전체 e2e | **1** |
| generator | 분석 스크립트 (신호 분포·스윕·smoothing 비교, 커밋 안 함) | 약 10회, 각 10초 이하 |
| reviewer | typecheck / lint / unit | 각 1 |

녹화 8개(약 70MB) 로드 0.43s, 재생 0.28s.

## reviewer 주의 사항 (일반화 위험 – 사용자 결정 필요 항목 포함)
1. **기준값을 정한 데이터로 그대로 평가함**: 한 사람, 카메라 하나, 녹화 8개. 100%는 학습 정확도로 봐야 함. 양성이 3개라 하나만 놓쳐도 재현율이 67%가 됨
2. **headTilt가 절대 roll을 씀**: 사용자 기본 자세가 −6°라서 한쪽 손에는 +1점이 사실상 공짜로 붙음. neg-phone(점수 3)에 신호 하나만 더해지면 확정 가능 → 실사용 정밀도 위험
3. **fingersUp, wristBelowChin은 판별력이 거의 없음**: neg-phone 프레임의 75%가 판단 보류 (알림·기록은 없음)
4. **가로세로비를 요청한 640×480으로 가정**: 실제 카메라가 16:9를 주면 구역과 roll이 틀어짐. 실제 영상 크기를 Frame에 넣지 않음
5. 상태 머신: confirmed 중 2초 이하 끊김(보류·입력 없음 포함)은 confirmed를 유지함 → SPEC 반영, task-05 이벤트 조립의 전제
6. `Detector.step(Features | null, t)`, chinZone 위 경계 정의, tipMouthBand → SPEC 반영 필요
7. 감지 창 실제 연결은 task-05. 지금 실제 웹캠 판정은 **녹화 도구의 개발 표시**에서 확인
8. "손 없음 → 보류" unit이 얼굴 없음만 검사함 (손 없음은 neg-talking 재생으로 간접 확인)
9. DEC-003 비교 근거 → 이 보고서와 DEC-003에 기록함

## 사용자 검수 포인트
1. `npm run dev` → 펫 클릭 → 대시보드 "좌표 녹화 도구 열기 (개발)" → "카메라·모델 시작". 상태 영역의 **"판정 상태 (개발)"**와 "턱 괴기 점수 · 머무름"을 확인
   - 턱을 괴고 10초쯤 지나면 "확정"이 되는지
   - 손끝만 턱이나 입에 대고 생각하는 자세에서 머무름이 쌓이지 않는지
   - **휴대폰을 보는 자세와 머리를 기울인 채 휴대폰을 보는 자세**에서 확정되지 않는지 (주의 2 확인)
2. 주먹으로 볼 위쪽(입꼬리보다 위)을 받치는 자세는 지금 "판단 보류"가 됨. 이 자세도 턱 괴기로 볼지
