# task-06 보고서 – 펫 말풍선·드래그, 개발 모드 "아니에요", 대시보드 현황·리포트, 얼굴 미인식 안내

- **날짜**: 2026-12-13 (Asia/Seoul)
- **결과**: PASS (reviewer 2회: 1차 FAIL(CSP 예외가 DEC-034와 다름) → 예외 제거·SPEC 반영 → 2차 PASS, 차단 0건)
- **소요**: 19:34 시작 → 20:06 기록·커밋, 약 32분 (예상 2.5h)
  - 승인 19:34: recharts 3.11.3, DEC-034 CSP는 빌드본에만 적용
  - generator 19:35~19:53 (18분): 만들 것 1~7, recharts 설치, CSP 빌드 주입
  - reviewer 1차 19:54~19:57: **FAIL**. CSP에 data:/blob: 예외 3개가 기록 없이 들어감. 주의: SPEC 미반영 다수
  - generator 수정 19:58~19:59 (CSP 예외 제거) + planner 19:58~20:00 (SPEC 반영). 둘은 병렬로 진행
  - reviewer 2차 20:01~20:03: **PASS**

## 단계별 결과
| 단계 | 결과 | 근거 |
|---|---|---|
| typecheck / lint | PASS | reviewer 2차 각 1회 |
| unit | PASS 244/245 (1 skip: 녹화가 있으면 빠지는 테스트) | reviewer 2차 1회, 4.5s |
| e2e 전체 | PASS 14/14 (harness 8, electron 5, model 1), 30.4s | generator 수정 후 19:59 1회 |
| CSP | 빌드된 HTML 4개의 메타가 `RENDERER_CSP`와 같음. 실제 모델 running, 위반 0, 차트 표시 | electron e2e 1차 실행 |

## 실행한 테스트와 횟수
| 명령 | 횟수 | 비고 |
|---|---|---|
| unit 파일 하나씩 (report 12, faceVisibility 11, balloonModel 11, falsePositive 6, petPlacement 4, store·segments·thresholds 30) | 각 1 | generator |
| harness `-g task-06` | 1 | 2/2 |
| 전체 e2e | 3 | 1회차 10/14 (선택자 strict 오류 2, DEC-035 테스트 1) → 실패만 다시 돌려 통과 → 2회차 14/14 → CSP 수정 후 3회차 14/14 |
| `--project=electron` | 2 | 실패 재실행 1, CSP 수정 후 1 |
| `--project=model` | 1 | CSP 수정 후 |
| typecheck / lint | generator 3 / 3, reviewer 2 / 2 | 모두 통과 |
| `npm run test:unit` 전체 | reviewer 2 | 각 약 5s |

- 예산(전체 e2e 1회)을 넘긴 이유: 1회차 실패 수정 후 재확인 1회, reviewer FAIL(CSP)을 수정한 뒤 재확인 1회

## 혼동 행렬
해당 없음 (판정 task 아님). 판정 코드는 바뀌지 않았다. `detectors.fixtures.test.ts`의 단언이 모두 통과했다: 부정 픽스처를 습관으로 판정한 횟수 0, 교차 오판 0, 정밀도 ≥ 90%, 재현율 ≥ 70%. 하네스 전용 픽스처 `harness/chinrest-and-nail`은 혼동 행렬에서 뺐다.

## 완료 조건
- [x] unit: balloonModel(일반·개발), faceVisibility(우선순위 6개, 10초), report(분모, falsePositive 제외, 시간대·5분 경계)
- [ ] 펫 바깥 투명 영역 클릭이 뒤 창으로 통과 — **사용자 확인 필요**
- [x] 드래그 후 재실행 시 같은 위치, workArea 제한 (electron e2e는 `api.pet.drag`를 직접 호출. 실제 포인터와 5 DIP 구분은 사용자 확인)
- [x] 개발 모드 "아니에요" → 리포트에서 빠지고 스냅샷이 로더 검증 통과 (하네스 + unit. 실제 Electron의 파일 저장 경로는 사용자 확인)
- [x] e2e 하네스: 말풍선 1 → 0 → 리포트 1회 / `?dev=1` 두 습관 → 말풍선 2개, 위쪽 확신도가 더 큼
- [x] 보고서, main 커밋

## 결정·문서
- DEC-034 확정과 구현: 빌드본에만 CSP 적용. `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`
- 새 의존성: recharts 3.11.3 (exact). lock에 recharts 의존 트리 38개 추가. react-is는 peer 의존성
- SPEC 1.2, 1.3, 4.4, 5, 6, 7, 8.2, 8.3, 9.2, 10, 11장에 구현 세부 반영 (새 기준값 `report.weekDays`, `report.sessionBucketMinutes`)
- DEC-035 e2e 변경: 렌더러 요청은 CSP 위반으로 막히는지, 메인 요청은 `session.fetch`가 ERR_BLOCKED_BY_CLIENT로 막히는지 확인한다

## 남은 위험 (SPEC 8.2 알려진 한계 포함)
1. "아니에요" 스냅샷 요청에 타임아웃이 없다 (개발 모드 전용)
2. 프레임이 0개면 저장은 실패하지만 오탐 표시는 남는다. 같은 초에 같은 습관으로 두 번 누르면 두 번째는 저장되지 않는다
3. 배율이 다른 모니터를 여러 대 쓰면 드래그가 튈 수 있다
4. CSP 위반 감시가 detector·dashboard 페이지의 로드 이후만 본다 (펫 창과 초기 로드는 보지 않는다)
5. 감지 중 대시보드가 약 1초마다 리포트를 다시 읽는다
6. 하네스 두 습관 픽스처가 fast 타이밍(600ms)에 기댄다. thresholds를 바꾸면 깨질 수 있다
7. Electron e2e가 5개로 늘었다 (WORKFLOW 7은 smoke 1개)

## 검수 반영 1회차 (2026-12-13 22:44~23:09)
- **사용자 검수**: 2(드래그·재실행 위치), 3(말풍선), 4("아니에요" 저장), 5(대시보드)는 통과. 1(클릭 통과)은 기능 오류. 추가 요청 2건: 화면 맨 위 배치, 개발 모드 스위치
- **처리**
  - lesson 003 (`docs/lessons/003-pet-click-through-box.md`): 펫 hit 영역을 버튼 박스가 아닌 칠해진 도형으로 바꿈
  - DEC-050: 화면 위쪽에서는 말풍선을 펫 아래로 뒤집음. `petPosition`은 펫 영역 기준으로 저장
  - DEC-051: 개발 모드 스위치. 개발 실행에서만 보이고, 기본 꺼짐, 저장 안 함. DEV 표시를 붙이고, 끄면 녹화 도구 창을 닫음
- **소요**: 약 25분
  - 분석·오답 노트·DEC 22:44~22:45
  - planner(SPEC) 22:45~22:49
  - generator 22:49~23:00 (11분)
  - reviewer 23:01~23:03
  - SPEC 동기화(planner) 23:04~23:06
  - 정리 23:09
- **reviewer**: FAIL. 다만 원인은 코드가 아니었음
  - 사용자가 저장 확인용으로 "아니에요"를 눌러 만든 `false-positives/20261213-222708-nailBiting.json`이 DEC-039 참고 단언(손톱 확신도 0.91 > 0.73)을 깨뜨림
  - 메인 세션이 이 파일을 빼고 `detectors.fixtures.test.ts`를 돌려 18/18 통과를 확인함
  - 사용자 요청으로 파일을 삭제함(확정 판단 오류가 아닌 저장 확인용)
  - 3건의 코드는 차단 문제 없음
- **테스트**
  - unit 파일: petPlacement 15, devMode 5, balloonModel 14
  - harness 1회 12/12
  - 전체 e2e 1회 **18/18** (harness 12, electron 5, model 1, 44.3s)
  - reviewer: typecheck·lint 통과, unit 263 통과 / 1 실패(위 파일) / 1 skip. 파일을 지운 뒤 실패한 파일만 다시 돌려 18/18 통과
- **커밋**: 23fac97(lesson·DEC), 0e513b3(SPEC), 6ef53b4(코드), 8faea8b(SPEC 동기화)
- **남은 사용자 확인**
  - OS 수준 클릭 통과
  - 펫을 화면 맨 위로 끌 수 있는지, 그때 말풍선이 아래에 뜨는지
  - 스위치를 켜고 끌 때의 모양
- **주의**
  - `pointer-events: none` 버튼의 포인터 캡처는 임시 테스트와 electron 드래그 e2e로만 간접 확인함
  - below 위치에서 개발 말풍선 3개가 200 DIP를 넘으면 아래가 잘림

## 검수 반영 2회차 – lesson 004 (2026-12-13 23:44~23:55)
- **재검수**: 1회차 반영 3건(클릭 통과, 화면 맨 위 배치, 개발 모드 스위치) 모두 통과. 새 지적은 말풍선 방향이 바뀔 때 펫이 200 DIP 어긋난 자리에 잠깐 보이는 문제
- **원인**: `movePet`이 창을 먼저 옮기고(`setContentBounds`) 그다음 `pet:layout`을 보내서, 렌더러가 다시 그리기 전 한두 프레임 동안 "새 창 위치 + 옛 배치"가 보임. 시작할 때도 첫 상태가 above로 고정돼 있었음
- **수정** (`docs/lessons/004-pet-flip-ghost-frame.md`)
  - 순서: opacity 0 → 창 이동 → `pet:layout{seq}` → 렌더러가 그린 뒤 `pet:layoutApplied{seq}` → opacity 1
  - 최신 seq만 받고, 응답이 없으면 300ms 뒤 강제로 보임
  - 시작 방향은 `--bhd-placement=` 인자로 첫 렌더 전에 전달
- **소요**: 약 11분
  - 오답 노트 23:44
  - generator 23:44~23:50 (6분)
  - reviewer·planner(SPEC) 병렬 23:51~23:53
  - 기록 23:55
- **테스트**
  - unit petLayoutGate 7/7
  - electron 1회 5/5
  - 전체 e2e 1회 **18/18** (44.4s)
  - reviewer: typecheck·lint 통과, unit 270/271 (1 skip)
- **reviewer**: PASS(조건부). 차단 없음. 주의 사항:
  - 300ms 타임아웃 경로는 unit만 검증함
  - 로드 실패 시 창이 opacity 0에 남음(영향 없음)
  - 설치본에서 `--dev`로 실행하면 순서 로그가 켜짐
- **사용자 확인**
  - 경계를 오르내릴 때 어긋난 펫이 보이지 않는지(잠깐 사라지는 것은 허용)
  - 화면 맨 위에 둔 채 재실행했을 때 시작 깜박임이 없는지
  - 숨김 중에도 실제 마우스 드래그가 끊기지 않는지

## 최종 검수 (2026-12-13)
- lesson 004 재검수 통과. task-06 완료
