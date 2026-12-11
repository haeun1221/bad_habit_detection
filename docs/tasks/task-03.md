# task-03 특징 계산 + 턱 괴기 판정

- **예상**: 2.5h · **의존**: task-02, 녹화 픽스처(chinrest 3개, neg 5개)
- **관련**: FR-04, FR-07(얼굴·손 없음 보류), NFR-01, NFR-03, NFR-06~08, DEC-004~007, DEC-015
- **SPEC**: 4.2, 4.3(공통 상태 머신, 턱 괴기), 5장, 9장

## 목표
순수 함수로 특징을 계산하고, 공통 상태 머신 위에 턱 괴기 판정기를 만든다. 혼동 행렬로 정확도를 확인한다.

## 만들 것
1. `src/features/`: geometry, smoothing(One Euro 기본, 녹화 픽스처로 EMA와 비교 후 확정 → DEC-003 갱신), faceZones, headPose, handShape, motion, index(computeFeatures).
2. `src/detectors/stateMachine.ts`: none/candidate/uncertain/confirmed 전이, dwell, gap(SPEC 4.3).
3. `src/detectors/chinRest.ts`: 점수 합산, match/ambiguous/confidence.
4. `src/detectors/index.ts`: 활성 습관 목록을 받아 detector를 실행하는 통합기 뼈대(손톱·입술은 task-04에서 추가).
5. 감지 창에 연결: 프레임 → 특징 → 판정 → `data-habit-state` 갱신(알림·기록은 task-05/06).
6. 합성 픽스처: 턱 받침(손목·MCP가 턱 아래, 머리 기울기), 손끝만 턱, 손이 얼굴 옆을 지나감, 짧은 턱 받침(9초).
7. `tests/unit/detectors.fixtures.test.ts`: 모든 픽스처 재생 → 혼동 행렬 출력, 정밀도·재현율 계산.

## 범위 밖
손톱·입술 판정, 이벤트 저장, 알림, 확신도 기반 말풍선 정렬(값만 출력).

## 완료 조건
- [ ] 순수 영역에 금지 import 없음(lint)
- [ ] 모든 숫자는 thresholds.ts에 있음
- [ ] 합성: 10초 이상 턱 받침 → confirmed, 9초 → confirmed 아님, 손끝만 → none/uncertain, 2초 이하 끊김 → 같은 발생
- [ ] 녹화: chinRest 정밀도 ≥ 90%, 재현율 ≥ 70% (픽스처 단위)
- [ ] **부정 픽스처를 chinRest로 판정한 횟수 0**
- [ ] 혼동 행렬과 조정한 기준값을 `docs/reports/task-03.md`에 기록, main 커밋

## 테스트 실행 예산
generator: 구현 중 `features.test.ts`, `chinRest.test.ts` 하나씩, 혼동 행렬 테스트는 기준값 조정 시에만. e2e는 끝에 1회(판정 정확도는 e2e로 보지 않음). reviewer: static + unit 전체.

## 사용자 검수 포인트
- 개발 모드에서 실제로 턱을 괴었을 때 `data-habit-state`가 10초 뒤 confirmed가 되는지(대시보드 개발 표시)
- 생각하며 손끝을 턱에 대는 자세가 세지지 않는지
