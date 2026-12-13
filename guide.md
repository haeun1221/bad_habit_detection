# guide.md — 다른 컴퓨터에서 이어서 작업하기

> 작성: 2026-12-11 17:45 (Asia/Seoul). 이 컴퓨터에서 task-05 도중에 멈춘 상태를 그대로 옮겨 이어 가기 위한 안내.

## 1. 지금 상태 (멈춘 지점)

- task-01~04 완료(검수 통과). lesson 001·002 완료. 결정 DEC-001~040.
- **task-05 (세션 기록·저장, 감지 모드, 감지 시작/정지) 진행 중에 멈춤.** 마지막 커밋은 "wip(task-05)"이다.
  - 진행 내용은 PROGRESS.md "현재 상태"와 아래 "task-05 이어서 하기"를 본다.
  - WIP 커밋이라 typecheck, lint, 테스트가 깨져 있을 수 있다.
- 자세한 규칙: `CLAUDE.md`, `docs/WORKFLOW.md`. 요구사항: `PRD.md`. 설계: `docs/SPEC.md`. 결정: `DECISION.md`.

## 2. 필요한 프로그램

| 프로그램 | 이 컴퓨터의 버전 | 비고 |
|---|---|---|
| Windows | 11 | 대상 OS. 노트북 웹캠 필요(검수용) |
| Node.js | v26.14.0 | 이 컴퓨터는 fnm으로 설치. 같은 메이저 버전 권장 |
| npm | 11.21.3 | Node에 포함 |
| Git | 아무 최신 버전 | |
| Claude Code | 최신 | 에이전트(planner/generator/reviewer)와 명령(/task, /lesson, /quick-fix)은 저장소의 `.claude/`에 들어 있음 |

## 3. 처음 한 번: 환경 세팅

```bash
# 1) 저장소 받기
git clone https://github.com/haeun1221/bad_habit_detection.git
cd bad_habit_detection

# 2) 패키지 설치 (package-lock.json 그대로, 버전 고정)
npm ci

# 3) MediaPipe wasm 복사 (assets/models/wasm/ — 이미 커밋돼 있지만 버전 확인 겸 다시 실행해도 됨)
npm run models:wasm

# 4) Playwright 브라우저 (e2e용, 처음 한 번)
npx playwright install chromium
```

- 모델 파일(`assets/models/*.task`, `wasm/`)은 **저장소에 포함**돼 있다. 따로 받을 필요 없다. 버전과 sha256은 `assets/models/VERSION.md`.
- 앱은 실행 중에 외부 네트워크를 쓰지 않는다(DEC-035). 설치 단계에서만 npm 네트워크가 필요하다.
- `.env` 같은 비밀 파일은 없다. 만들지 않는다.

## 4. 잘 되는지 확인

```bash
npm run typecheck
npm run lint
npm run test:unit        # 혼동 행렬 포함, 수 초
npm run test:e2e         # 빌드 + e2e 7개, 약 20초~1분 (결과: test-results/e2e-results.json)
npm run dev              # 앱 실행: 펫 → 클릭 → 대시보드
```

- task-05 WIP 때문에 위 명령 일부가 실패할 수 있다. 이 경우 task-05를 이어서 고치면서 확인한다.
- task-04까지만 확인하고 싶으면: `git checkout e167ffa` 로 확인 후 `git checkout main` 으로 돌아온다.
- 혼동 행렬 표 보기: `npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false`
- 녹화 도구: `npm run dev` → 펫 클릭 → 대시보드 "좌표 녹화 도구 열기 (개발)" → "카메라·모델 시작".

## 5. 막혔을 때

| 증상 | 해결 |
|---|---|
| e2e 웹서버가 멈춤 | `node_modules/.vite/lock/` 안의 잠금 파일에 적힌 PID가 실제 vite 프로세스가 아니면 그 파일을 지운다 |
| 실제 모델 e2e가 아주 느림(50초 이상) | `npm run dev` 등 다른 작업을 끄고 `npx playwright test --project=model` 만 다시 실행 |
| 펫 창 크기가 160×320이 아님 | 디스플레이 배율 문제. 이미 `setContentSize`로 보정돼 있음(task-01) |
| `npm ci` 실패 | Node 메이저 버전을 26으로 맞춘다 |
| e2e가 `Process failed to launch!` / `spawn UNKNOWN`, 이벤트 로그에 Device Guard·Smart App Control 차단 | Windows 보안 → 앱 및 브라우저 컨트롤 → 스마트 앱 컨트롤 끄기 후 재부팅 (`node_modules`의 electron.exe·Playwright Chromium이 미서명이라 막힘) |

## 6. Claude Code로 이어서 작업하기

새 컴퓨터의 Claude Code는 이 컴퓨터의 대화 기억을 모른다. 저장소의 문서가 전부다. 첫 메시지로 아래처럼 말하면 된다.

```
CLAUDE.md, docs/WORKFLOW.md, PROGRESS.md, guide.md를 읽고 task-05를 이어서 진행해줘.
task-05는 중간에 멈춘 WIP 커밋 상태야. 먼저 무엇이 되어 있고 무엇이 남았는지 확인한 다음 /task 05 절차(generator → reviewer 1개 → 보고서 → 커밋 → 검수 대기)로 마무리해줘.
```

이 컴퓨터에서 Claude가 따르던 작업 약속 (CLAUDE.md에도 있음):
- 한국어로 답한다. 단계마다 현재 시각과 예상 시간을 말한다.
- 브랜치 없이 main에 바로 커밋한다(DEC-031). 새 의존성은 사용자 승인 후.
- 사용자 검수 전에는 다음 task로 넘어가지 않는다.
- 판정 기준값을 바꿀 때는 행동 정의 근거, 통과 범위, 여유(margin)를 보고한다. 한 녹화에 맞춘 값은 피한다(lesson 001·002).

## 7. task-05 이어서 하기

문서: `docs/tasks/task-05.md`(만들 것 1~8, 완료 조건), `docs/SPEC.md` 3장·4.4·6·7·8.3.
멈춘 시각 17:43. generator 약 9분 작업. **typecheck 통과, unit 4개 파일 통과. lint·e2e는 돌리지 않음.**

**작성 완료 (만들 것 1~8 모두 코드는 있음)**
- 1~3 순수 로직 `src/session/`: eventAssembler, alertPolicy, segments, sessionRecord, settings, sessionController (`*.pure.ts`) — unit 통과
  - 발생 단위 확신도 = 확정 프레임 확신도의 최대(DEC-039)
- 4 `electron/main/store.ts`(settings.json, sessions/YYYY-MM-DD.json, 임시 파일→rename, 30일 정리, 미종료 세션 닫기, records:clear) — unit 통과. 30초 자동 저장은 `electron/main/sessionHost.ts`, 종료 저장은 `electron/main/index.ts` before-quit
- 5 IPC(main 핸들러, preload, `src/shared/ipc.ts`, `src/shared/api.ts`) — **실행 확인 안 함**
- 6 대시보드 `src/windows/dashboard/SessionControls.tsx`, `dashboard.css` — **화면 확인 안 함**
- 7 자동 감지 없음, 첫 실행이면 대시보드 자동 열기 — **실행 확인 안 함**
- 8 하네스 메모리 api 연결 `src/dev/harness/HarnessApp.tsx` — **실행 확인 안 함**
- 감지 창 `src/windows/detector/DetectorApp.tsx`, `detectorSession.ts` — **실제 카메라·모델로 확인 안 함**

**깨졌을 가능성이 높은 것**
- `tests/e2e/electron.smoke.spec.ts`: 첫 실행 시 대시보드가 자동으로 열리게 바뀌어서 "처음엔 대시보드 없음" 확인이 실패할 것. 또 userData를 격리하지 않아 **지금 돌리면 실제 사용자 폴더에 settings.json이 생김**. 고치기 전에는 `--project=electron`을 돌리지 말 것
- `tests/e2e/harness.spec.ts` 기존 4개: 시작 흐름이 한 단계 비동기로 바뀜. 통과 예상이지만 미확인

**남은 순서**
1. `npm run lint` → 수정
2. `tests/e2e/harness.spec.ts`에 추가
   - `?mock=synthetic/chinrest&fast=1`: 시작 → body `data-session-state="running"` → `data-habit-state`에 `chinRest:confirmed` → 정지 → `idle`, 세션 종료(endedAt)·이벤트 `alerted` 확인
   - 선택 감지 모드에서 0개 선택 → 시작 버튼 비활성 + 안내(`select-hint`)
3. `tests/e2e/electron.smoke.spec.ts` 수정
   - 임시 폴더를 환경변수 `BHD_USER_DATA_DIR`로 넘김(코드에 이미 hook 있음), 실행 인자 `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`(실제 카메라 금지)
   - 1차 실행: 대시보드 자동 열림 → 선택 모드 → 시작 → 체크 변경 → 정지 → 세션 파일에 구간 2개·endedAt, 감지 창 `data-camera="off"` → 다시 시작한 채 앱 종료 → endedAt 확인
   - 2차 실행: 대시보드 자동으로 안 열림, 모드·선택 유지 → 기존 펫 클릭 테스트
4. 하네스 e2e 먼저(`npx playwright test --project=harness`) → typecheck → 전체 e2e 1회
5. reviewer 1개 → `docs/reports/task-05.md` → PROGRESS → 커밋 → 사용자 검수

**SPEC에 반영할지 정할 것 (generator가 SPEC과 다르게 한 점, planner 몫)**
1. 새 키 `thresholds.session.autosaveMs` 30000
2. `DetectorStatusPayload.sessionState?` 추가
3. 새 invoke 채널 `session:get`, `session:start`가 boolean 반환
4. 세션 중 감지 습관을 0개로 만드는 변경은 거부(마지막 체크박스·"선택" 라디오 비활성) — DEC-023 취지, SPEC에 없음
5. 발생 끝 시각 = confirmed가 아니게 된 첫 프레임 − gapMs(마지막 confirmed 프레임보다 늦지 않게). 정지 시 마지막 confirmed 프레임
6. 테스트용 userData 격리 hook `BHD_USER_DATA_DIR`가 프로덕션 코드에 있음 (보안 검토 필요: 설치본에서 막을지)
7. `records:clear`는 진행 중 세션의 이벤트도 비움(구간은 남김)
8. 쿨다운은 감지 창이 살아 있는 동안 세션을 넘어 이어짐

저장 형식(좌표·영상 없음):
- settings.json: `{ version: 1, detectionMode, selectedHabits[], petPosition, firstRunDone }`
- sessions/YYYY-MM-DD.json: `Session[]` = `{ id, startedAt, endedAt, segments[{ startedAt, endedAt, mode, habits }], events[{ id, habit, startedAt, endedAt, durationMs, confidence, alerted }] }`

그다음: task-06(펫 말풍선, 대시보드 리포트, 얼굴 미인식 안내), task-07(해결 방법, 면책, 마무리).

## 8. 남은 위험·메모 (task-04·lesson 002 보고서 요약)

- 입술은 MVP에서 "손으로 집어 뜯기"만 판정(DEC-038). 손 없이 깨물기는 `lip.noHandEnabled: false`로 꺼져 있음.
- 새 기준값 `zones.innerLineBand`(DEC-040)는 녹화 lip-05와 nail-03 하나씩으로 범위가 정해짐. 입술 녹화가 늘면 다시 확인.
- 실제 모델이 GPU가 아닌 CPU(XNNPACK)로 동작함. 원인 미확인.
- 녹화 픽스처(`tests/fixtures/recorded/`)는 좌표만 담은 JSON이다(영상 없음).
