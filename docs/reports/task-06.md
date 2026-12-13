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
