# guide.md — 기존 노트북에서 이어서 작업하기

> 작성: 2026-12-14 01:45 (Asia/Seoul). 데스크톱에서 task-05~07과 검수 반영을 모두 끝내고 GitHub에 올린 상태.
> 기존 노트북에는 task-05 도중(커밋 `64e1e90 wip(task-05)`)까지만 있다. 아래 순서대로 최신 상태로 맞추고 이어서 작업한다.

## 1. 지금 상태

- **MVP task 01~07 모두 구현, 사용자 검수 통과.** lesson 001~006 완료. 결정 DEC-001~054.
- 기능: 웹캠 감지(턱 괴기, 손톱 물어뜯기, 입술 집어 뜯기) → 펫 말풍선 → 대시보드(오늘 현황, 리포트, 해결 방법 제안, 면책). 세션은 userData에 JSON으로 저장.
- 테스트: unit 312 통과(1 skip), e2e 19개(harness 13, electron 5, model 1). 녹화 픽스처 25개(chinrest 6, nail 3, lip 6(범위 밖 2), neg 10). 혼동 행렬(녹화): 세 습관 모두 정밀도·재현율 100%, 부정 → 습관 0.
- 진행·측정: `PROGRESS.md`. 규칙: `CLAUDE.md`, `docs/WORKFLOW.md`. 요구사항: `PRD.md`(여유 기능은 7장). 설계: `docs/SPEC.md`. 결정: `DECISION.md`. 보고서: `docs/reports/`. 오답 노트: `docs/lessons/`.

## 2. 기존 노트북을 최신으로 맞추기 (약 10~15분)

노트북에는 이미 저장소가 있으므로 **clone이 아니라 pull**로 받는다.

```bash
cd bad_habit_detection          # 기존 저장소 폴더

# 1) 노트북에 커밋 안 한 변경이 있는지 확인
git status

#    - 아무것도 없으면 2)로.
#    - 변경이 있으면: task-05 WIP 시절의 수정이라 데스크톱 결과로 대체된다. 혹시 몰라 보관만 해 둔다.
git stash push -u -m "laptop-before-sync"

# 2) 최신 받기 (노트북의 main이 64e1e90이면 fast-forward로 끝난다)
git checkout main
git pull origin main
git log --oneline -1            # 최신 커밋이 "docs: guide.md for laptop handoff" 근처인지 확인

# 3) 패키지 다시 설치 — task-06에서 recharts가 추가됐으므로 꼭 실행
npm ci

# 4) Playwright 브라우저 (노트북에 이미 있으면 바로 끝남)
npx playwright install chromium
```

- `git pull`이 충돌을 내면: 노트북에서 WIP 이후 직접 커밋한 것이 있다는 뜻이다. 그 내용을 따로 보관하고 `git reset --hard origin/main`으로 맞추는 것을 Claude와 상의한다(되돌릴 수 없는 명령이므로 먼저 확인).
- 모델·wasm(`assets/models/`)은 저장소에 들어 있다. 따로 받을 필요 없다.
- `assets/models/wasm/vision_wasm_internal.js`가 `git status`에 "수정됨"으로 뜰 수 있다. 줄바꿈(LF/CRLF) 차이뿐이니 커밋하지 않는다. 신경 쓰이면 `git checkout -- assets/models/wasm/vision_wasm_internal.js`.
- `.env` 같은 비밀 파일은 없고 만들지 않는다.

### 필요한 프로그램

| 프로그램 | 데스크톱 버전 | 비고 |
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
npm run test:e2e         # 빌드 + e2e 19개, 약 50초 (결과: test-results/e2e-results.json)
npm run dev              # 앱 실행: 펫 클릭 → 대시보드 → 감지 시작
```

- e2e의 Electron 테스트는 임시 폴더를 userData로 쓴다(`BHD_USER_DATA_DIR`). 실제 사용자 폴더를 건드리지 않으니 안심하고 돌려도 된다.
- 혼동 행렬 표 보기: `npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false`
- 브라우저 하네스(카메라 없이 화면 확인): `npm run dev`와 **다른 터미널**에서 `npx vite --config vite.harness.config.mts --port 5199` → `http://localhost:5199/dev/harness/index.html?mock=synthetic/chinrest&fast=1&dev=1`
- 개발 모드(녹화 도구, "아니에요", DEV 배지): 대시보드의 "개발 모드" 스위치(개발 실행에서만 보임, 기본 꺼짐).
- 노트북 웹캠은 화질·각도가 데스크톱과 다르다. 처음에 턱 괴기·손톱·입술을 한 번씩 해 보고, 이상하면 녹화 도구로 녹화해 두었다가 lesson으로 처리한다.

## 4. 막혔을 때

| 증상 | 해결 |
|---|---|
| e2e가 `Process failed to launch!` / `spawn UNKNOWN`, 이벤트 로그에 Device Guard·Smart App Control 차단 | Windows 보안 → 앱 및 브라우저 컨트롤 → 스마트 앱 컨트롤 끄기 → 재부팅 (미서명 electron.exe·Chromium이 막힘) |
| `npm ci` 실패 | Node 메이저 버전을 26으로 맞춘다 |
| e2e 웹서버가 멈춤 / 하네스 vite가 안 뜸 | `node_modules/.vite/lock/`의 잠금 파일에 적힌 PID가 실제 vite가 아니면 그 파일을 지운다 |
| 실제 모델 e2e가 아주 느림(50초 이상) | 다른 작업을 끄고 `npx playwright test --project=model`만 다시 |
| 펫 창 크기가 이상함 | 디스플레이 배율 문제. `setContentSize`로 보정돼 있음 |
| Claude가 말하는 시각이 이상함 | Git Bash의 `date`/`TZ=Asia/Seoul date`가 틀린 값을 줄 때가 있다. PowerShell `Get-Date`로 확인하게 한다 |

## 5. 다음 작업과 추천 (가용 시간 4시간)

후보는 PRD 7장 "여유 시 기능" 4개다. 예상 시간은 **사용자 검수 시간을 포함한** 값이다. 참고로 지금까지 실측은 에이전트 작업만 task당 10~30분, 검수 반영(quick-fix·lesson) 5~10분이었고, 실제 시간은 대부분 사용자 검수·녹화에 들었다.

> 2026-12-14 바뀜(DEC-060): 사용자 요청으로 **task-08 대시보드 디자인·다크 모드**를 먼저 하고, 트레이는 task-09, 설치 파일은 task-10으로 한 칸씩 밀었다.

| 순서 | 작업 | 내용 | 예상 (검수 포함) | 위험 |
|---|---|---|---|---|
| 0 | **task-08 대시보드 디자인·다크 모드** | Figma 키트 색감·카드 배치, 시스템 따름/다크/라이트 선택·저장, 세그먼트·모달·토스트(CSS 모션만, 새 의존성 없음). 문서: `docs/tasks/task-08.md`, SPEC 8.3.1 | A+B1~B3 약 2시간 (A만 1.5시간) | 낮음: 판정 로직을 건드리지 않음. 디자인 검수 회차가 늘 수 있음 |
| 1 | **task-09 시스템 트레이** | 알림 영역 아이콘. 우클릭 메뉴: 감지 시작/정지, 대시보드 열기, 펫 보이기/숨기기, 종료. 아이콘으로 감지 상태 표시. Electron 기본 기능(새 의존성 없음) | 1~1.5시간 | 낮음 |
| 2 | **task-10 Windows 설치 파일(.exe)** | 더블클릭 설치, 시작 메뉴 실행. 패키징 도구(electron-builder 등) **의존성 승인 필요**. 모델·wasm 포함 확인, 설치본에서 `BHD_USER_DATA_DIR`·개발 모드가 막히는지 확인 | 1.5~2시간 | 중간: 코드 서명이 없어 SmartScreen "알 수 없는 게시자" 경고. Smart App Control이 켜진 PC에서는 막힐 수 있음 |
| 3 | 개인 캘리브레이션 | 처음 30초 "평소 자세" 등록 → 판정 기준을 개인에 맞춤. 손 없이 입술 깨물기(DEC-038) 재시도 | 2~3시간 + 녹화 | 높음: 판정 로직 변경, 녹화 추가 필요, 오탐 위험 |
| 4 | AI 습관 코치 | 대시보드 채팅. Claude API Tool Calling으로 집계 통계만 보내 질문에 답함 | 3~4시간 | 높음: "네트워크 없음" 원칙 예외(DEC-035·CSP 수정), API 키·요금, SDK 의존성 승인 |

### 추천: **디자인(task-08) → 트레이(task-09) → 설치 파일(task-10)**

- 디자인(약 1.5~2h) + 트레이(약 1~1.5h) + 설치 파일(약 1.5~2h) = 약 4~5.5h. 가용 4시간이면 디자인과 트레이까지 하고 설치 파일은 다음 기회로 넘기거나, 디자인을 A(필수)만 하고 B(모션 일부)를 미룬다.
- 둘 다 판정 로직을 건드리지 않아 지금의 정밀도(오탐 0)를 그대로 지킨다. 매일 쓰는 편의가 바로 좋아진다.
- 캘리브레이션과 AI 코치는 4시간 안에 검수까지 끝내기 어렵다. 다음 기회로 넘긴다.
- 시간이 남으면(선택): lesson 006 reviewer 주의 사항 보강 — "손을 얼굴에 댄 채 고개를 크게 돌리기" 부정 녹화(`neg-hand-turn` 같은 이름)를 녹화 도구로 찍어 턱 괴기 오탐이 없는지 확인. 녹화 1개 + 혼동 행렬 1회, 약 15분.
- 설치 파일 작업에서 경고 때문에 막히면 거기서 멈추고 `npm run dev`/`npm run preview`로 쓰는 것으로 정리해도 된다.

## 6. Claude Code 첫 메시지

노트북의 Claude Code는 데스크톱 대화를 모른다. 저장소 문서가 전부다. 2~3장을 마친 뒤 첫 메시지로:

```
CLAUDE.md, docs/WORKFLOW.md, PROGRESS.md, guide.md를 읽어줘.
MVP task-01~07은 검수까지 끝났고, 오늘 가용 시간은 4시간이야.
guide.md 5장 추천대로 task-08 대시보드 디자인·다크 모드부터 진행하자(문서는 이미 있음: docs/tasks/task-08.md).
/task 08 절차(generator → reviewer 1개 → 보고서 → 커밋 → 검수 대기)로 해줘. 그다음 task-09 시스템 트레이는 planner로 SPEC과 docs/tasks/task-09.md를 먼저 써줘.
```

Claude가 따르던 작업 약속 (CLAUDE.md에도 있음):
- 한국어로 답한다. 단계마다 현재 시각과 예상 시간을 말한다(시각은 PowerShell `Get-Date`).
- 브랜치 없이 main에 바로 커밋한다(DEC-031). 새 의존성은 사용자 승인 후.
- 사용자 검수 전에는 다음 task로 넘어가지 않는다. 예상의 2배를 넘기면 알리고 묻는다.
- 판정 기준값을 바꿀 때는 행동 정의 근거, 통과 범위, 여유(margin)를 보고한다. 한 녹화에 맞춘 값은 피한다(lesson 001·002·006).
- 작업이 끝나면 `git push origin main`으로 GitHub에 올린다(사용자가 요청할 때).

## 7. 남은 위험·메모

- 입술은 "손으로 집어 뜯기"만 판정(DEC-038). 손 없이 깨물기는 `lip.noHandEnabled: false`.
- 옆 각도 턱 괴기(lesson 006, DEC-054): chinrest-06은 30초 녹화 중 23.4초에 확정되어 여유가 크지 않다. 더 큰 각도에서는 놓칠 수 있다. 넓힌 "머리와 손이 함께 움직임" 조건은 부정 녹화로 아직 충분히 확인되지 않았다(5장 선택 작업).
- 입술 집기 손은 턱 받침으로 세지 않는다(lesson 005, DEC-053).
- 맞춤 제안의 직전 세션 비교는 지금·직전 세션 모두 그 습관 감지 5분 이상일 때만(DEC-052).
- 실제 모델이 GPU가 아닌 CPU(XNNPACK)로 동작. 원인 미확인(동작에는 문제없음).
- 정지 직후 바로 재시작하는 경합은 고치지 않고 두기로 함(DEC-049).
- 녹화 픽스처는 좌표만 담은 JSON(영상 없음). `tests/fixtures/false-positives/`는 비어 있다.
