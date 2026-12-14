# guide.md — 다른 컴퓨터에서 이어서 작업하기

> 갱신: 2026-12-14 18:00 (Asia/Seoul). task-08~10과 검수 반영까지 GitHub(main)에 올린 상태.
> 어느 컴퓨터든(새 PC든, 예전에 받아 둔 노트북이든) 2장 → 3장 순서로 맞추고, 6장의 첫 메시지로 Claude Code를 시작하면 이어서 작업할 수 있다.

## 1. 지금 상태

- **MVP task 01~07: 구현·사용자 검수 통과.** 여유 기능 **task-08 대시보드 디자인, task-09 펫 배경 효과, task-10 Windows 설치 파일: 구현·reviewer PASS, 사용자 검수 대기.** lesson 001~008 완료. 결정 DEC-001~068.
- 앱 이름 **Mo’ Steady** (부제 "마리모처럼 천천히, 더 꾸준히 자라나는 AI 습관 케어 펫").
- 기능: 웹캠 감지(턱 괴기, 손톱 물어뜯기, 입술 집어 뜯기) → 마리모 펫 말풍선 → 대시보드.
  - 펫: 사용자가 그린 마리모 PNG 3자세(기본·인사·주의, `src/windows/pet/images/`, DEC-065). 배경 효과 자동/밝은/어두운(드롭다운, DEC-067).
  - 대시보드: 사용자 목업 "마리모 톤" 하나만(다크/라이트 선택 없음, DEC-066). 기본 화면 + 리포트 화면. 1400×960 기준으로 창에 맞춰 확대·축소. 오늘 현황에 "어제보다 N회".
  - 글꼴 Noto Sans KR·Pretendard를 앱에 포함(외부 요청 없음).
  - 설치 파일: `npm run dist` → `release/MoSteady-Setup-0.1.0.exe`(약 136MB, git 제외). 사용자별 설치, 바로가기, 제거해도 기록 유지(DEC-068).
- 테스트: unit 423 통과(1 skip). e2e 기본 26개(harness 19, electron 6, model 1) + 설치본 1개(`--project=packaged`, `release/win-unpacked` 필요). 녹화 픽스처: chinrest 9, nail 5, lip 8, 부정 10. 혼동 행렬은 `KNOWN_MISSES`(lip-05) 외 정밀도 100%.
- 진행·측정: `PROGRESS.md`. 규칙: `CLAUDE.md`, `docs/WORKFLOW.md`. 요구사항: `PRD.md`. 설계: `docs/SPEC.md`. 결정: `DECISION.md`. 보고서: `docs/reports/`. 오답 노트: `docs/lessons/`. 디자인 목업: `docs/design/marimo-tone/`.

## 2. 컴퓨터 준비하기 (약 10~15분)

먼저 아래 "필요한 프로그램"을 설치한다. 그다음 상황에 맞는 A 또는 B 하나만 한다.

### A. 처음 받는 컴퓨터 (저장소가 없음)

```bash
git clone https://github.com/haeun1221/bad_habit_detection.git
cd bad_habit_detection
npm ci                              # package-lock.json 그대로 설치 (글꼴·electron-builder 포함)
npx playwright install chromium     # e2e용 브라우저, 처음 한 번
```

### B. 예전에 받아 둔 컴퓨터 (저장소가 있음, 예: 기존 노트북)

```bash
cd bad_habit_detection              # 기존 저장소 폴더
git status                          # 커밋 안 한 변경 확인
#   변경이 있으면 보관해 둔다:  git stash push -u -m "before-sync"
git checkout main
git pull origin main
git log --oneline -1                # 최신 커밋이 GitHub과 같은지 확인
npm ci                              # 의존성이 바뀌었을 수 있으니 꼭 다시
npx playwright install chromium     # 이미 있으면 바로 끝남
```

- `git pull`이 충돌을 내면: 그 컴퓨터에서 따로 커밋한 것이 있다는 뜻이다. 내용을 보관하고 `git reset --hard origin/main`으로 맞출지 Claude와 상의한다(되돌릴 수 없는 명령이므로 먼저 확인).

### 공통으로 알아 둘 것

- 모델·wasm(`assets/models/`), 글꼴, 마리모 이미지는 저장소에 들어 있다. 따로 받을 필요 없다.
- **옮겨지지 않는 것**
  - 감지 기록·설정: 컴퓨터마다 `%APPDATA%\bad-habit-detection`에 따로 쌓인다. 옮기려면 이 폴더(`settings.json`, `sessions\`)를 직접 복사한다.
  - 설치 파일(`release/`): git에 없다. 필요하면 그 컴퓨터에서 `npm run dist`로 다시 만든다.
  - Claude Code의 대화와 자동 메모리: 컴퓨터마다 따로다. 대신 작업 규칙은 `CLAUDE.md`·`docs/WORKFLOW.md`·이 문서에 모두 있다.
- `assets/models/wasm/vision_wasm_internal.js`가 `git status`에 "수정됨"으로 뜰 수 있다. 줄바꿈(LF/CRLF) 차이뿐이니 커밋하지 않는다. 신경 쓰이면 `git checkout -- assets/models/wasm/vision_wasm_internal.js`.
- `.env` 같은 비밀 파일은 없고 만들지 않는다.
- 스마트 앱 컨트롤(Windows 11)이 켜져 있으면 e2e·`npm run dist`가 막힌다(4장).
- 새 컴퓨터의 웹캠은 화질·각도가 다르다. 처음에 턱 괴기·손톱·입술을 한 번씩 해 보고, 이상하면 녹화 도구로 녹화해 두었다가 `/lesson`으로 처리한다.

### 필요한 프로그램

| 프로그램 | 지금 쓰는 버전 | 비고 |
|---|---|---|
| Windows | 11 | 웹캠 필요 |
| Node.js | v26.14.0 | `node -v`로 확인. 메이저 26이 아니면 `npm ci`가 실패할 수 있음 |
| npm | 11.21.3 | |
| Git, Claude Code | 최신 | 에이전트·명령(/task, /lesson, /quick-fix)은 저장소 `.claude/`에 있음 |

## 3. 잘 되는지 확인 (약 5분)

```bash
npm run typecheck
npm run lint
npm run test:unit        # 혼동 행렬 포함, 약 6초
npm run test:e2e         # 빌드 + e2e 26개, 약 1.5~2.5분 (결과: test-results/e2e-results.json)
npm run dist             # (선택) 설치 파일, 약 2.5분 → release/
npx playwright test --project=packaged   # (선택) 설치본 smoke, dist 뒤에
npm run dev              # 앱 실행: 펫 클릭 → 대시보드 → 감지 시작
```

- e2e의 Electron 테스트는 임시 폴더를 userData로 쓴다(`BHD_USER_DATA_DIR`). 실제 사용자 폴더를 건드리지 않는다. **예외: packaged 테스트는 설치본이라 실제 `%APPDATA%\bad-habit-detection`에 "첫 실행 완료"만 남길 수 있다**(세션 기록은 건드리지 않음).
- 혼동 행렬 표 보기: `npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false`
- 브라우저 하네스(카메라 없이 화면 확인): `npm run dev`와 **다른 터미널**에서 `npx vite --config vite.harness.config.mts --port 5199` → `http://localhost:5199/dev/harness/index.html?mock=synthetic/chinrest&fast=1&dev=1`
- 개발 모드(녹화 도구, "아니에요", DEV 배지): 대시보드 오른쪽 위 "개발 모드" 알약(개발 실행에서만 보임, 기본 꺼짐). 켜면 [좌표 녹화 도구 열기]가 [리포트 보기]와 같은 줄 왼쪽 끝에 나온다.

## 4. 막혔을 때

| 증상 | 해결 |
|---|---|
| e2e·`npm run dist`가 `Process failed to launch!` / `spawn UNKNOWN`, "앱 일부가 차단되었습니다" 알림 | Windows 보안 → 앱 및 브라우저 컨트롤 → 스마트 앱 컨트롤 끄기 (미서명 electron.exe·NSIS·설치본이 막힘). 끄면 다시 켜기 어려울 수 있음 |
| 설치 파일 실행 시 "Windows의 PC 보호" | 코드 서명이 없어서 뜸. **추가 정보 → 실행** |
| `npm ci` 실패 | Node 메이저 버전을 26으로 맞춘다 |
| e2e 웹서버가 멈춤 / 하네스 vite가 안 뜸 | `node_modules/.vite/lock/`의 잠금 파일에 적힌 PID가 실제 vite가 아니면 그 파일을 지운다 |
| 실제 모델 e2e가 아주 느림(50초 이상) | 다른 작업을 끄고 `npx playwright test --project=model`만 다시 |
| 펫 창 크기가 이상함 | 디스플레이 배율 문제. `setContentSize`로 보정돼 있음 |
| Claude가 말하는 시각이 이상함 | Git Bash의 `date`/`TZ=Asia/Seoul date`가 틀린 값을 줄 때가 있다. PowerShell `Get-Date`로 확인하게 한다 |

## 5. 다음 작업과 추천

순서(DEC-068): task-08 디자인 → task-09 펫 배경 효과 → task-10 설치 파일 → **task-11 시스템 트레이** → 개인 캘리브레이션 → AI 습관 코치. 이번 세션 실측은 에이전트 작업만 task당 8~30분, 검수 반영 4~15분이었다.

| 순서 | 작업 | 내용 | 예상 (검수 포함) | 위험 |
|---|---|---|---|---|
| 0 | **task-08·09·10 사용자 검수** | `docs/reports/task-08~10.md`의 검수 포인트. 특히 설치본: 설치·바로가기·실제 카메라 감지·개발 기능 숨김·제거 후 기록 유지. 펫 배경 효과: 재실행 후 유지, Windows 다크/라이트 전환 반영 | 20~30분 | 낮음 |
| 1 | **task-11 시스템 트레이** | 알림 영역 아이콘(마리모 `build/icon.png` 재사용 가능). 우클릭 메뉴: 감지 시작/정지, 대시보드 열기, 펫 보이기/숨기기, 종료. 아이콘으로 감지 상태 표시. Electron 기본 기능(새 의존성 없음). planner로 SPEC·`docs/tasks/task-11.md`부터 | 1~1.5시간 | 낮음 |
| 2 | 펫 배경 효과 "초록 배경" | DEC-067에서 보류. 값은 SPEC 8.2.1에 남아 있음 | 20분 | 낮음 |
| 3 | 개인 캘리브레이션 | 처음 30초 "평소 자세" 등록 → 판정 기준을 개인에 맞춤. 손 없이 입술 깨물기(DEC-038) 재시도 | 2~3시간 + 녹화 | 높음: 판정 로직 변경, 오탐 위험 |
| 4 | AI 습관 코치 | 대시보드 채팅. Claude API로 집계 통계만 보내 질문에 답함 | 3~4시간 | 높음: "네트워크 없음" 원칙 예외(DEC-035·CSP), API 키·요금, SDK 의존성 승인 |

- 설치 파일 배포: 지금은 `release/`에 만들기만 한다(GitHub Release 업로드 안 함). 다른 사람에게 줄 때는 파일을 직접 전달. 스마트 앱 컨트롤이 켜진 PC에서는 실행 불가 — 근본 해결은 코드 서명 인증서(유료).
- 버전을 올리려면 `package.json`의 `version`을 바꾼 뒤 `npm run dist`.

## 6. Claude Code 첫 메시지

새 컴퓨터의 Claude Code는 이전 대화를 모른다. 저장소 문서가 전부다. 2~3장을 마친 뒤 첫 메시지로:

```
CLAUDE.md, docs/WORKFLOW.md, PROGRESS.md, guide.md를 읽어줘.
task-01~10은 구현됐고 task-08·09·10은 내 검수 대기야. 검수 결과는 따로 알려 줄게.
다음은 guide.md 5장대로 task-11 시스템 트레이야. planner로 SPEC과 docs/tasks/task-11.md를 먼저 쓰고, /task 11 절차(generator → reviewer 1개 → 보고서 → 커밋 → 검수 대기)로 진행해줘.
```

Claude가 따르던 작업 약속 (CLAUDE.md에도 있음):
- 한국어로 답한다. 단계마다 현재 시각과 예상 시간을 말한다(시각은 PowerShell `Get-Date`).
- 브랜치 없이 main에 바로 커밋한다(DEC-031). 새 의존성은 사용자 승인 후.
- 사용자 검수 전에는 다음 task로 넘어가지 않는다. 예상의 2배를 넘기면 알리고 묻는다.
- 판정 기준값을 바꿀 때는 행동 정의 근거, 통과 범위, 여유(margin)를 보고한다. 한 녹화에 맞춘 값은 피한다(lesson 001·002·006).
- 작업이 끝나면 `git push origin main`으로 GitHub에 올린다(사용자가 요청할 때).
- 사용자는 시간이 부족한 경우가 많다: 테스트 예산을 지키고, 스크린샷·추가 측정은 꼭 필요할 때만.
- 디자인 값: 대시보드 색·간격·크기는 `src/windows/dashboard/theme.ts`, 펫 모션은 `src/windows/pet/petPose.ts`, 펫 배경 효과는 `src/config/petEffects.ts`.

## 7. 남은 위험·메모

- 입술은 "손으로 집어 뜯기"만 판정(DEC-038). 손 없이 깨물기는 `lip.noHandEnabled: false`.
- 옆 각도 턱 괴기(lesson 006, DEC-054): chinrest-06은 30초 녹화 중 23.4초에 확정되어 여유가 크지 않다. 더 큰 각도에서는 놓칠 수 있다. 넓힌 "머리와 손이 함께 움직임" 조건은 부정 녹화로 아직 충분히 확인되지 않았다(5장 선택 작업).
- 입술 집기 손은 턱 받침으로 세지 않는다(lesson 005, DEC-053).
- 맞춤 제안의 직전 세션 비교는 지금·직전 세션 모두 그 습관 감지 5분 이상일 때만(DEC-052).
- 실제 모델이 GPU가 아닌 CPU(XNNPACK)로 동작. 원인 미확인(동작에는 문제없음).
- 정지 직후 바로 재시작하는 경합은 고치지 않고 두기로 함(DEC-049).
- 녹화 픽스처는 좌표만 담은 JSON(영상 없음). `tests/fixtures/false-positives/`는 비어 있다.
- 같은 손잡이(handedness) 손이 둘이면 첫 손만 쓴다(lesson 008, DEC-058). 집는 검지 끝이 입보다 앞이 아니면 입술 판정 보류(DEC-059). lip-05는 알려진 놓침(`KNOWN_MISSES`).
- 이 숫자 보기 아이디어(PRD 7장 5번)는 검토 후 보류.
- 펫 배경 효과: e2e는 속성 존재만 확인 → 메인→펫 IPC 도착·재실행 후 유지는 사용자 검수로 확인.
- 대시보드 창 기본 크기: 작업 영역의 62.5%(1400:960 비율), `theme.ts` `workAreaRatio`.
- 설치본 userData = 개발 실행과 같은 `%APPDATA%\bad-habit-detection`(productName 미지정). 설치본에서도 `--dev`로 개발 실행 가능(그대로 둠).
