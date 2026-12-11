# task-04 보고서 – 손톱 + 입술 판정, 말하는 중·보류 처리

- **날짜**: 2026-12-11 (Asia/Seoul)
- **결과**: PASS (reviewer 2회: 1차 FAIL → DEC-039 결정·수정 → 2차 PASS, 차단 0건 / 주의 5건)
- **소요**: 16:18 시작 → 17:05 기록·커밋, 약 47분 (예상 3h)
  - generator 16:18~16:44 (26분): 입술 재현율 33%로 목표 미달 → 멈추고 보고
  - 사용자 결정 DEC-038 (입술 (a) "손 없이 깨물기" MVP 제외) → generator 수정 16:50~16:53, planner SPEC 반영 (병렬, 2.5분)
  - reviewer 1차 16:53~16:55: **FAIL** (턱 괴기 확신도 조건 0.67 < 1.00, 승인 기록 없음)
  - 사용자 결정 DEC-039 (확신도 비교는 확정된 순간끼리) → generator 수정 17:00~17:01
  - reviewer 2차 17:01~17:02: **PASS**

## 단계별 결과
| 단계 | 결과 | 근거 |
|---|---|---|
| typecheck / lint | PASS | reviewer 2차 각 1회 |
| unit | PASS 151/152 (1 skip: 녹화가 있으면 빠지는 테스트), `it.fails` 0 | reviewer 2차 1회, 3.2s |
| e2e 전체 | PASS 7/7, 78.5s | generator 1회 16:42 (model smoke 53.8s: 다른 작업과 겹침) |
| e2e 하네스 | PASS 4/4, 12.7s | 17:01 재실행. 16:43 이후 렌더러 판정 경로 변경을 덮음 |
| e2e model | PASS 1/1, 8.7s | 메인 세션 17:00 단독 실행 (로드 2.2s, 8.8fps, CPU, 텔레메트리 2건 차단). 결과 파일 없음 |

- electron 프로젝트는 16:42 빌드 기준. 이후 변경은 펫·대시보드·네트워크와 무관

## 혼동 행렬 (녹화 20개, 범위 밖 양성 2개 제외)
| 기대 \ 예측 | chinRest | nailBiting | lipBiting | negative | uncertainOnly |
|---|---|---|---|---|---|
| chinRest | 4 | 0 | 0 | 0 | 0 |
| nailBiting | 0 | 3 | 0 | 0 | 0 |
| lipBiting | 0 | 0 | 1 | 0 | 0 |
| negative | 0 | 0 | 0 | 3 | 7 |

- chinRest 정밀도·재현율 100% (TP 4), nailBiting 100% (TP 3), lipBiting 100% (TP 1)
- **부정 녹화 10개를 습관으로 판정한 횟수 0, 습관 사이 교차 오판 0**
- 범위 밖 양성 (DEC-038, 집계 제외): lip-01 → negative, lip-02 → negative
- 합성 + 녹화: chinRest 7, nailBiting 4, lipBiting 2 모두 100%, negative 10 / uncertainOnly 10, 범위 밖 3개(lip-roll, lip-01, lip-02) 확정 없음
- uncertainOnly = 점수가 애매해서 판단 보류한 프레임만 있었던 픽스처 (알림·기록 없음)

## 녹화별 결과
| 녹화 | 턱 괴기 | 손톱 | 입술 |
|---|---|---|---|
| chinrest-01~04 | 10.1s 확정 | 머무름 0 | 머무름 0 |
| nail-01 | 머무름 0.2s | 21.9s 확정 (늦음, 손끝이 입 안 구역에 있는 프레임 54%) | 0 |
| nail-02 | 1.9s | 3.3s 확정, 3회 | 0 |
| nail-03 | 2.7s | 3.2s 확정 | 0 |
| lip-01 / lip-02 (범위 밖) | 입력 없음 | 입력 없음 | 확정 없음 |
| lip-03 | 0 | 머무름 0.2s | 5.3s 확정 |
| neg-snack | 0.3s | 0 (손끝 여럿 → 보류) | 0 |
| neg-lip-touch | 0 | 0 | 0 |
| neg-talking | 입력 없음 | 입력 없음 | 입력 없음(손 없음) |
| neg-drinking, neg-fingertip, neg-phone 계열 4개, neg-scratching | 최대 2.2s | 0 | 0 |

## 확신도 (DEC-039)
| 습관 | 양성 확정 시점 최소 | 부정 프레임 최대 | 단언 |
|---|---|---|---|
| chinRest | 0.67 | 1.00 (neg-scratching 한 프레임, 확정 아님) | 확정 시점 0 < c ≤ 1만 (참고 단언 제외) |
| nailBiting | 0.75 | 0.53 | 참고 단언 통과 |
| lipBiting | 0.92 | 0.70 | 참고 단언 통과 |

## 여유 단언 (lesson 001 방식)
- 부정·교차 최대 머무름 < 각 dwell 절반: 최대 nail-03 → 턱 괴기 2.7s (한도 5s), lip-03 → 손톱 0.2s (한도 1.5s)
- 손끝–입 안쪽 경계 최소 거리: neg-lip-touch 0.056, neg-fingertip 0.053 > 0.04
- 과자 먹기 입 안 손끝 하나 흩어짐 최소 0.065 > 2 × nail.motionMax 0.06

## 조정한 기준값
| 키 | 값 | 이유 · 통과 범위 |
|---|---|---|
| lip.pinchMax | 0.08 → 0.12 | 입술을 집으면 손끝 사이에 입술이 낌 (lip-03 p50 0.113). 범위 0.10~0.18, 아래 경계는 lip-03 하나로 정해짐 |
| lip.motionMin / motionMax / minReversals | 0.003 / 0.03 / 2 (새 키) | 손톱과 같은 값 |
| lip.noHandEnabled | false (새 키) | DEC-038 |
| motion.reversalStep | 0.01 (새 키) | 방향 전환에서 무시할 떨림 |
| confidence.atThreshold | 0.5 (새 키) | 기준값과 같을 때의 충족 정도 |

## 결정
- DEC-038: 입술은 MVP에서 "손으로 집어 뜯기"만 판정 (blendshape가 손 없이 깨물기에 반응하지 않음: mouthRollLower 최대 0.01, mouthPress lip-02 0.41 < 물 마시기 0.83)
- DEC-039: 확신도 비교는 확정된 순간끼리
- DEC-017 Note: ambiguous_mouth는 입술 집기 match일 때만 따짐 (문자 그대로면 손톱 재현율 67%)

## 실행한 테스트와 횟수
| 테스트 | 횟수 |
|---|---|
| 판정기별 unit (nail, lip, combine, features, chinRest 등) | 파일별 1~3회 |
| 혼동 행렬 테스트 | generator 4회 (46s ×2, 2.6s ×2) |
| typecheck / lint | generator 여러 회, reviewer 각 2회 |
| unit 전체 | reviewer 2회 |
| 전체 e2e | 1회 |
| 하네스 e2e | 2회 |
| model e2e | 1회 (메인 세션) |

## 남은 위험 (reviewer 주의)
1. 입술 양성 녹화가 lip-03 하나뿐. pinchMax 아래 경계도 그 하나로 정해짐 (NFR-09 미달). 집어 뜯기 녹화 추가 권장
2. 과자 먹기의 집기 자세 움직임 여유 없음 (0.029 vs 0.03). 지금은 프레임이 이어지지 않아 막힘
3. 입술에 손끝을 대는 자세와 손톱은 입 안쪽 구역으로만 갈림 (움직임으로는 구분 안 됨)
4. nail-01 첫 확정 21.9s로 늦음
5. 실제 모델이 CPU(XNNPACK)로 동작. GPU 미사용 원인 미확인

## 사용자 검수 방법
`npm run dev` → 펫 클릭 → 대시보드 "좌표 녹화 도구 열기 (개발)" → "카메라·모델 시작". "판정 상태 (개발)"에 손톱·입술 줄이 보인다.
1. 손톱을 앞니로 물고 작게 움직이면 약 3초 뒤 "손톱 물어뜯기: 확정"
2. 엄지·검지로 입술 가장자리를 집어 뜯으면 약 3초 뒤 입술 확정
3. 말하면서 입술을 집으면 "말하는 중(보류)", 확정 안 됨
4. 과자 먹기, 손끝으로 입술 만지기, 물 마시기에서 아무것도 확정되지 않음
5. 손을 내리면 입술 줄이 "손 없음(보류)", 손 없이 깨물기는 "판정 꺼짐(참고값)"으로 표시
