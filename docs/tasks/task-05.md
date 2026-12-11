# task-05 세션 기록·저장, 감지 모드, 감지 시작/정지

- **예상**: 2h · **의존**: task-04
- **관련**: FR-01, FR-03, FR-14, FR-19, NFR-02, NFR-03, NFR-19, DEC-023, DEC-024, DEC-026, DEC-027
- **SPEC**: 3장(Session, Settings), 4.4, 6장, 7장, 8.3(1~2번 영역)

## 목표
판정 결과를 이벤트로 묶어 세션에 저장하고, 대시보드에서 감지 시작/정지와 감지 모드를 제어한다.

## 만들 것
1. `src/session/eventAssembler.pure.ts`: HabitState 흐름 → HabitEvent(시작 시각 = candidate 시작, gap 2초, 최대 confidence).
2. `src/session/alertPolicy.pure.ts`: 습관별 쿨다운 60초, 쿨다운 중 확정은 `alerted=false`로 기록.
3. `src/session/segments.pure.ts`: 모드·선택 변경 → 구간 닫고 새 구간.
4. `electron/main/store.ts`: settings.json, sessions/YYYY-MM-DD.json, 임시 파일 → rename, 30초 주기 저장, 시작 시 30일 정리·미종료 세션 닫기, 종료 시 저장. `records:clear`.
5. IPC: `settings:*`, `session:start|stop|state`, `detector:control|status|event|alert`.
6. 대시보드 상태 바와 감지 모드 영역(SPEC 8.3 1~2): 모델 상태, fps, 시작/정지 버튼, 전체/선택 라디오, 체크박스, 선택 0개면 시작 비활성 + 안내.
7. 앱 실행 시 자동 감지 안 함, 첫 실행이면 대시보드 자동 열기(`firstRunDone`).
8. 하네스에 같은 흐름 연결(메모리 api).

## 범위 밖
말풍선, 리포트 차트, 제안, 얼굴 미인식 안내.

## 완료 조건
- [ ] unit: eventAssembler(gap·병합), alertPolicy(쿨다운·습관별 독립), segments, store(임시 폴더에서 쓰기·읽기·30일 정리·미종료 세션 닫기)
- [ ] 감지 모드와 선택이 재실행 후에도 유지
- [ ] 세션 중 모드 변경 시 같은 세션에 구간 2개
- [ ] 정지·앱 종료 시 세션 `endedAt` 저장, 카메라 꺼짐
- [ ] e2e(하네스, mock 턱 괴기 픽스처, fast): 시작 → `data-session-state="running"` → `data-habit-state="chinRest:confirmed"` → 정지 → `idle`
- [ ] `docs/reports/task-05.md`, main 커밋

## 테스트 실행 예산
generator: 해당 unit 파일 하나씩. e2e 끝에 1회. reviewer: static + unit 전체.

## 사용자 검수 포인트
- 시작/정지 버튼과 상태 표시가 알기 쉬운지
- 선택 감지 모드 UI, 0개 선택 시 안내
