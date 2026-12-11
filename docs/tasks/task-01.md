# task-01 프로젝트 골격, 창 3개, IPC, e2e 시간 측정

- **예상**: 2h · **의존**: 없음
- **관련**: FR-09(창만), FR-11(열기만), DEC-001, DEC-002, DEC-014, DEC-026(뼈대), WORKFLOW 10
- **SPEC**: 1장, 2장, 6장, 8장(창 옵션), 11장

## 목표
빈 기능으로도 창 3개가 뜨고 IPC가 오가며, 테스트 3종(static/unit/e2e)이 돌아가는 골격을 만든다.
이후 예상 시간의 근거가 될 e2e 소요 시간을 측정한다.

## 만들 것
1. Vite 기반 Electron 템플릿 확정: electron-vite 우선 설치·확인 → DEC-014를 Accepted로 갱신(선택 이유, 버전).
2. TypeScript strict, ESLint(순수 영역 `src/features|detectors|report`에서 electron·DOM 전역·`@mediapipe/*` import 금지 규칙 포함), Vitest, Playwright(`workers: 1`).
3. `package.json` 스크립트: `dev`, `build`, `typecheck`, `lint`, `test:unit`, `test:e2e`. CLAUDE.md 명령어 절을 실제 값으로 갱신.
4. 창 3개(DEC-002 옵션 그대로)
   - 감지 창: 숨김, 빈 페이지, `data-session-state="idle"`.
   - 펫 창: 160×320 DIP, 투명·테두리 없음·항상 위·작업표시줄 없음, 임시 원(또는 간단한 SVG) 하나, 주 디스플레이 workArea 오른쪽 아래.
   - 대시보드 창: 빈 페이지 "나쁜 습관 교정기" 제목. 펫 클릭(`pet:click`) 시 열기/포커스.
5. preload + contextBridge, `src/shared/ipc.ts`에 채널 타입 정의(SPEC 6장 전체 이름만, 핸들러는 `pet:click`만 구현).
6. `src/shared/api.ts`: Electron이면 `window.api`, 아니면 메모리 구현(브라우저 하네스용) 뼈대.
7. `src/dev/harness/` 빈 페이지 + `?mock`, `?fast`, `?dev` 쿼리 파싱 유틸(`src/shared/query.ts`).
8. `src/config/thresholds.ts`(SPEC 5장 값 그대로)와 `timing(fast)` + unit 테스트.
9. `src/content/advice.ts` 뼈대(PRD의 말풍선·얼굴 미인식 문구).
10. 테스트
    - unit: `tests/unit/thresholds.test.ts` (fast 적용 시 머무름·쿨다운·말풍선·얼굴 미인식 안내만 1/10, DEC-033).
    - e2e Mock 자리: `tests/e2e/harness.spec.ts` — 하네스 페이지가 `data-session-state="idle"`을 표시.
    - e2e Electron smoke: `tests/e2e/electron.smoke.spec.ts` — 펫 창 표시 → 펫 클릭 → 대시보드 창 열림.
    - 실제 모델 smoke는 task-02에서 추가(모델이 아직 없음). 측정은 task-02에서.

## 범위 밖
카메라, MediaPipe, 판정, 저장, 드래그, 말풍선, 대시보드 내용.

## 완료 조건
- [ ] `npm run dev`로 창 3개 동작(펫 표시, 펫 클릭 시 대시보드 열림·이미 열려 있으면 포커스)
- [ ] `contextIsolation: true`, `nodeIntegration: false`, 감지 창 `backgroundThrottling: false`
- [ ] typecheck, lint, unit 통과. 순수 영역 import 금지 규칙이 위반 예시에서 에러를 내는 것 확인
- [ ] e2e 2개 통과, **Mock(하네스) e2e 1회와 Electron smoke 1회 소요 시간**을 PROGRESS.md에 기록
- [ ] DEC-014 확정, CLAUDE.md 명령어 갱신
- [ ] `docs/reports/task-01.md` 작성, main에 커밋

## 테스트 실행 예산
generator: 구현 중 `thresholds.test.ts`만, 끝에 전체 e2e 1회. reviewer: static + unit 전체.

## 승인 필요 (설치 전 사용자에게 목록 제시)
electron, electron-vite(또는 대안), vite, react, react-dom, typescript, @types/react, @types/react-dom, vitest, @playwright/test, eslint 및 TS/React 플러그인.

## 사용자 검수 포인트
- 펫 자리 표시가 오른쪽 아래 작업표시줄 위에 뜨는지, 작업표시줄에 아이콘이 없는지
- 펫 바깥 투명 영역 뒤의 창이 가려 보이지 않는지(클릭 통과는 task-06)
