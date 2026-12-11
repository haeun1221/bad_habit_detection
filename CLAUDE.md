# CLAUDE.md

## 개요
노트북 웹캠으로 나쁜 습관 3가지(턱 괴기, 손톱 물어뜯기, 입술 깨물기/뜯기)를 기기 안에서 감지하고,
항상 맨 위에 떠 있는 데스크톱 펫이 말풍선으로 알려 주는 Windows 데스크톱 앱 "나쁜 습관 교정기".
대시보드에서 통계 리포트와 해결 방법 제안을 보여 준다. 영상 저장·서버·로그인·DB 없음.

- 요구사항: `PRD.md` (FR/NFR 번호는 다시 매기지 않는다)
- 결정과 근거: `DECISION.md`
- 작업 규칙(테스트 예산, 절차, 에이전트 역할): `docs/WORKFLOW.md` — **작업 전 반드시 읽는다**
- 진행 상황과 측정 시간: `PROGRESS.md`

## 기술 스택
- Electron + Vite + React + TypeScript(strict), 템플릿은 task-01에서 확정(DEC-014)
- 창 3개: 감지 창(숨김, backgroundThrottling: false) / 펫 창(투명·테두리 없음·alwaysOnTop·skipTaskbar) / 대시보드 창
- IPC: preload + contextBridge만. contextIsolation: true, nodeIntegration: false
- `@mediapipe/tasks-vision`: Face Landmarker + Hand Landmarker, VIDEO 모드, GPU 우선·실패 시 CPU
- 모델·WASM은 `assets/models`에 포함, 버전 고정 (CDN 금지). Object Detector 사용 안 함
- Recharts, Vitest, Playwright, ESLint + tsc

## 폴더 구조
```
electron/
  main/            메인 프로세스: 창 생성, IPC, 파일 저장(userData)
  preload/         contextBridge API
src/
  camera/          웹캠, 랜드마크 공급자(MediaPipe / Mock)
  features/        특징 계산 (순수 함수)
  detectors/       습관 판정기 (순수 상태 머신)
  session/         세션·이벤트 기록
  report/          리포트·제안 계산 (순수 함수)
  windows/
    detector/      감지 창
    pet/           펫 창 (SVG 캐릭터, 말풍선)
    dashboard/     대시보드 창
  shared/          공통 타입, IPC 채널 타입, api 선택(Electron / 브라우저 하네스)
  dev/             좌표 녹화 도구, 3초 링 버퍼, harness/(브라우저 e2e 페이지) — 개발 모드 전용
  config/thresholds.ts   모든 판정 기준값
  content/advice.ts      말풍선·안내·해결 방법 문구
assets/models/     MediaPipe 모델, WASM
tests/
  fixtures/        synthetic/(생성 코드), recorded/, false-positives/
  unit/
  e2e/
docs/
  WORKFLOW.md  SPEC.md  tasks/  lessons/  reports/
.claude/
  agents/          planner, generator, reviewer
  commands/
```

## 명령어 (task-01에서 확정, electron-vite)
```bash
npm run dev                         # 개발 실행 (electron-vite dev: 렌더러 dev 서버 + Electron)
npm run build                       # 빌드 (electron-vite build → out/main, out/preload, out/renderer)
npm run preview                     # 빌드 결과로 실행
npm run typecheck                   # tsc --noEmit -p tsconfig.json
npm run lint                        # eslint . (순수 영역 import 금지 규칙 포함)
npm run test:unit                   # vitest run (tests/unit 전체)
npx vitest run tests/unit/<file>    # 파일 하나만
npm run test:e2e                    # electron-vite build 후 playwright test (workers: 1)
                                    #   결과: test-results/e2e-results.json
npx playwright test --project=harness    # 브라우저 하네스 e2e만 (실패 재실행용)
npx playwright test --project=electron   # Electron smoke만 (먼저 npm run build)
npx playwright test --project=model      # 실제 MediaPipe 모델 smoke만 (가짜 카메라, 외부 네트워크 차단)
npm run models:wasm                 # tasks-vision wasm을 assets/models/wasm/으로 복사 (버전: assets/models/VERSION.md)
```
- 하네스 개발 서버: `npx vite --config vite.harness.config.mts --port 5199` → `http://localhost:5199/dev/harness/index.html?mock=<픽스처>&fast=1&dev=1`
- Playwright 브라우저 설치(처음 한 번): `npx playwright install chromium`

## 핵심 규칙
1. `src/features`, `src/detectors`, `src/report`는 Electron·브라우저 API·MediaPipe를 import하지 않는다.
2. 판정 기준값은 `src/config/thresholds.ts`에만. 코드에 숫자를 직접 쓰지 않는다.
3. 사용자에게 보이는 문구(말풍선, 얼굴 미인식 안내, 해결 방법, 면책)는 `src/content/advice.ts`에만.
4. 판정 결과는 확정 / 판단 보류 / 아님. 보류는 알림·기록하지 않는다 (정밀도 우선).
5. 습관은 위치가 아니라 행동으로 판정한다 (DEC-006). 고개 숙임으로 추측하지 않는다.
6. 휴대폰 사용은 감지하지 않는다. 입술 깨물기/뜯기는 하나의 습관이다.
7. 영상은 저장하지 않는다. 좌표는 개발 모드 스냅샷과 녹화 도구에서만 저장한다.
8. "아니에요" 버튼은 개발 모드 전용이고 `tests/fixtures/false-positives/`에 바로 저장한다 (DEC-021).
   말풍선: 일반 실행은 한 말풍선에 줄바꿈(DEC-016), 개발 모드는 습관마다 따로 세로로 쌓고 확신도 높은 것이 맨 위(DEC-030).
9. 크기·거리는 DIP(논리 픽셀)로 적는다.
10. 설정과 세션은 메인 프로세스가 userData의 JSON으로 저장한다. 렌더러는 IPC로만 접근한다.
11. 판정·세션 상태는 `data-habit-state`, `data-session-state` DOM 속성으로 노출한다. 테스트에 sleep 금지.
12. Mock 모드 `?mock=<픽스처>`, 가속 `?fast=1`(머무름·쿨다운 1/10).
13. 라이브러리 API는 추측하지 않는다. 타입 정의나 문서를 확인한다. 새 의존성은 사용자 승인 후.
14. 결정은 바로 DECISION.md에, 진행은 PROGRESS.md에 기록한다.
15. 브랜치를 만들지 않고 main에 바로 커밋한다 (DEC-031).

## 작업 흐름
1. 시작 시 `date`로 현재 시각(Asia/Seoul)을 확인하고, PROGRESS.md의 측정값으로 예상 시간을 말한다.
2. planner가 `docs/SPEC.md`와 `docs/tasks/task-0N.md`를 쓴다 (task 최대 7개, WIP = 1).
3. generator가 task 하나를 구현한다. 구현 중에는 해당 unit 테스트 하나만, 끝날 때 전체 e2e 1회.
4. reviewer(1개)는 static + unit 전체만 실행하고 e2e 결과는 읽기만 한다. PASS/FAIL과 근거를 보고한다.
5. 결과를 `docs/reports/task-0N.md`와 PROGRESS.md에 기록하고 커밋한다.
6. 사용자 검수 전에는 다음 task로 넘어가지 않는다.
7. 검수 지적 분류: 가벼운 수정(색·간격·문구·thresholds 값)은 generator가 바로 수정. 기능 오류는 `docs/lessons/`에 오답 노트 → generator → reviewer.
8. 예상의 2배를 넘기면 사용자에게 알리고 계속할지 묻는다.
9. 명령: `/task 01`(task 진행), `/quick-fix <내용>`(가벼운 수정), `/lesson <내용>`(기능 오류). 에이전트 정의는 `.claude/agents/`.

상세 규칙은 `docs/WORKFLOW.md`, 결정은 `DECISION.md`를 본다.
