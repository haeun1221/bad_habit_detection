# SPEC – 나쁜 습관 교정기 기술 명세

> 무엇을 만드는지는 `PRD.md`(FR/NFR), 왜 그렇게 정했는지는 `DECISION.md`(DEC)를 따른다.
> 이 문서는 **어떻게 만드는지**를 정한다. 구현 중 이 문서와 다르게 만들어야 하면 먼저 이 문서를 고치고 DECISION.md에 기록한다.
> 라이브러리 API 이름(Electron, MediaPipe)은 구현 시 설치된 타입 정의로 확인한다(WORKFLOW 27). 랜드마크 번호와 blendshape 이름은 task-02에서 `@mediapipe/tasks-vision` 1.3.0의 연결 상수·wasm과 대조했고(4.2), task-03에서 녹화 픽스처의 실제 출력으로 확인했다.

---

## 1. 전체 구조

```
[감지 창 (숨김)]                         [메인 프로세스]                    [펫 창]         [대시보드 창]
 camera/  웹캠 → LandmarkProvider ─┐      electron/main                     windows/pet     windows/dashboard
          (MediaPipe | Mock)        │       - 창 생성·위치                    - SVG 펫         - 상태·시작/정지
 features/ 특징 계산 (순수)  ◀──────┘       - IPC 허브                        - 말풍선         - 감지 모드
 detectors/ 판정 상태 머신 (순수)           - settings.json / sessions/*.json - 드래그/클릭    - 리포트·제안
 session/  이벤트 → 알림·기록 ──── IPC ──▶  - 세션 기록·30일 정리  ── IPC ──▶                  ◀── IPC
 dev/     링 버퍼(개발 모드), 녹화 도구      - 오탐 스냅샷 저장(개발 모드)
```

- 메인 프로세스가 **유일한 저장소이자 IPC 허브**다. 렌더러끼리 직접 통신하지 않는다.
- 판정은 감지 창 안에서 끝낸다. 메인으로는 프레임이 아니라 **이벤트와 상태**만 보낸다.
- 순수 영역: `src/features`, `src/detectors`, `src/report`, `src/session/*.pure.ts`. Electron·DOM·MediaPipe import 금지(ESLint `no-restricted-imports`로 강제).

### 1.1 개발 실행과 개발 모드 (DEC-051)
두 가지를 나눈다. 이 문서에서 **"개발 실행"은 devBuild, "개발 모드"는 devMode**를 뜻한다.

| 이름 | 정의 | 바뀌는 때 | 노출 |
|---|---|---|---|
| **개발 실행** (`devBuild`) | `!app.isPackaged \|\| process.argv.includes('--dev')` (지금까지의 isDev) | 앱 실행 동안 고정 | preload `api.devBuild` (지금의 `api.isDev`를 이름만 바꿈), 메인 `isDevBuild()` |
| **개발 모드** (`devMode`) | 개발 실행 **그리고** 대시보드 스위치 켬 | 스위치로 켜고 끔. 기본 꺼짐, **저장하지 않음**(앱을 켤 때마다 꺼짐) | `devMode:get` / `devMode:changed`(6장), 메인 `isDevModeOn()` |

- 상태는 메인이 들고 있다(`electron/main/devMode.ts`, 순수 상태 객체 `createDevModeState(devBuild)`). 개발 실행이 아니면 `set(true)`를 해도 꺼짐 그대로다(설치본에서는 켤 수 없다).
- **개발 모드에서만**(스위치 켬): 습관별 말풍선 쌓기·확신도 표시·"아니에요" 버튼(DEC-021, DEC-030), 3초 링 버퍼, 좌표 녹화 도구 버튼, `ambiguous_mouth` 로그, 펫 "DEV" 표시(8.2). 끄면 개발 실행이어도 일반 실행과 똑같이 보이고 동작한다.
- **개발 실행 기준 그대로**(스위치와 무관): 네트워크 설정(dev 서버 origin 허용, netGuard 차단 로그, 1.3), CSP 미적용(DEC-034), preload `api.dev` 노출, dev IPC 핸들러 등록(6장), `BHD_USER_DATA_DIR`(7장), 대시보드 스위치 표시 여부. 이것들은 인프라라서 스위치로 바꾸지 않는다.
- preload는 개발 실행이면 `api.dev`·`api.devMode.set`을 노출하지만, 실제 기능(저장·스냅샷·녹화 창)은 메인이 devMode로 막는다(6장). 렌더러는 `devMode:get`/`devMode:changed`로 받은 값으로 화면을 바꾼다.
- 메인 → preload 명령줄 인자(`webPreferences.additionalArguments`, 상수는 `src/shared/ipc.ts`):
  - `DEV_ARG`(`--bhd-dev`): 개발 실행이면 모든 창에 넘긴다. preload가 `process.argv`로 읽어 `api.devBuild`로 쓴다.
  - `PLACEMENT_ARG`(`--bhd-placement=` 접두사, 예: `--bhd-placement=below`, lesson 004): **펫 창에만** 넘긴다. 값은 메인이 펫 창을 만들 때 `restorePosition`으로 정한 말풍선 방향이다. preload가 동기로 읽어(`process.argv`에 `--bhd-placement=below`가 있으면 `'below'`, 아니면 `'above'`) `api.pet.initialPlacement`로 노출한다. 펫 창의 첫 렌더가 처음부터 저장된 방향이 되게 한다(8.2). 이 인자가 없는 다른 창에서는 `'above'`.

### 1.2 테스트용 쿼리
| 쿼리 | 동작 |
|---|---|
| `?mock=<픽스처 이름>` | MediaPipe 대신 `MockProvider`가 픽스처 프레임을 픽스처 fps로 재생 |
| `?fast=1` | `thresholds.ts`의 시간 값(머무름, 쿨다운, 말풍선 표시, 얼굴 미인식 안내)에 0.1을 곱함 |
| `?dev=1` | 브라우저 하네스에서 **개발 실행 + 스위치 켬**과 같다(devBuild = true, devMode 시작값 = 켬). 스위치로 끌 수 있다 |
| `?devBuild=1` | 브라우저 하네스에서 **개발 실행 + 스위치 꺼짐**(Electron `npm run dev` 시작 상태와 같음). 스위치가 보이고 기본 꺼짐. DEC-051 e2e용 |
| `?placement=below` | 브라우저 하네스에서 메인의 `pet:layout { placement: 'below', seq }`를 흉내(DEC-050 e2e용). 없으면 `above`. 같은 값이 `api.pet.initialPlacement`(첫 렌더 방향, lesson 004)도 된다. 하네스에는 창 이동이 없으므로 방향만 정한다 |

- 둘 다 없으면 하네스는 설치본과 같다(devBuild = false, 스위치 없음, devMode 꺼짐). 하네스 메모리 api(`src/shared/api.ts`)도 `devMode:get|set|changed`와 같은 동작을 구현한다.
- 하네스 body 속성: `data-dev-build="true|false"`(개발 실행, `api.devBuild`. 이전 이름 `data-dev`), `data-dev-mode="on|off"`(지금 devMode. 감지 쪽 `createDetectorSession`이 `devMode:get`/`devMode:changed`로 갱신, 8.1과 같은 규칙). 그 밖에 `data-session-state`, `data-mock`, `data-fast`, `data-api`, `data-provider`.

- 하네스 전용 픽스처(task-06): `?mock=harness/<이름>`은 `src/dev/harness/fixtures.ts`의 `HARNESS_ONLY`에서 만든다. 현재 `harness/chinrest-and-nail`(턱 괴기 + 손톱이 함께 확정, 개발 모드 말풍선 2개 쌓기 e2e용, 장면은 `tests/fixtures/synthetic/build.ts`의 `chinRestAndNailScene`). 습관 두 개가 함께 확정되어 라벨 하나로 표현할 수 없으므로 `SYNTHETIC`에 넣지 않고 **혼동 행렬(9.2)에서 빠진다**.

### 1.3 외부 네트워크 차단 (DEC-035)
- 메인 프로세스가 모든 세션의 http/https/ws/wss 요청 중 허용 목록 밖의 요청을 취소한다. 허용 목록: `file:`, `devtools:`, `data:`, `blob:`, 개발 서버(localhost).
- 판단은 순수 함수 `isAllowedUrl`(`electron/main/netGuard.ts`)로 하고 unit 테스트로 검증한다. 막은 요청은 개발 실행에서만 로그로 남긴다(devBuild 기준, 스위치와 무관, DEC-051).
- 이유: `@mediapipe/tasks-vision` 1.3.0이 사용 지표(영상 아님)를 `odml.pa.googleapis.com`으로 보내려 하고, 이를 끄는 공개 옵션이 없다. PRD 제약(기기 안에서만 분석, 서버 없음)을 코드로 보장한다.
- 실제 모델 smoke e2e도 외부 요청을 차단한 채로 돈다.
- Electron smoke의 차단 확인(task-06): 빌드본 렌더러에서는 CSP(DEC-034)가 netGuard보다 먼저 막으므로, 렌더러 쪽은 `odml.pa.googleapis.com`이 들어간 **CSP 위반 콘솔 메시지**로 확인한다. CSP가 없는 경로는 메인에서 `session.defaultSession.fetch('https://odml.pa.googleapis.com/v1/log')`가 `ERR_BLOCKED_BY_CLIENT`로 실패하는지로 netGuard를 확인한다.

---

## 2. 폴더와 주요 파일

```
electron/main/index.ts            앱 시작, 창 3개 생성, 첫 실행 시 대시보드 열기
electron/main/windows.ts          창 생성·관리(DEC-002), 펫 위치 복원·드래그(movePet), pet:layout 보내기,
                                  펫 배치 handshake(숨김 → pet:layout → pet:layoutApplied → 보임, petLayoutApplied, lesson 004),
                                  closeRecorder(), allWindows() (8.2, 6장)
electron/main/petPlacement.ts     펫 위치·말풍선 방향 계산 (순수, Electron import 없음, 8.2)
electron/main/petLayoutGate.ts    펫 배치 handshake의 seq 상태 (순수, Electron import 없음, 8.2, lesson 004)
electron/main/devMode.ts          개발 모드 상태 createDevModeState(devBuild), 메인 상태 하나(initDevMode/getDevModeState),
                                  isDevBuild/isDevModeOn, rejectUnlessDevMode (순수, Electron import 없음, 1.1)
electron/main/ipc.ts              IPC 핸들러 등록
electron/main/store.ts            settings/sessions 파일 읽기·쓰기(임시 파일 → rename), 30일 정리
electron/main/fixtureStore.ts     녹화 픽스처 저장(개발 모드, 9장)
electron/main/netGuard.ts         외부 네트워크 차단, isAllowedUrl (1.3)
electron/preload/index.ts         contextBridge.exposeInMainWorld('api', ...)
src/shared/types.ts               Habit, Frame, HabitEvent, Session, Settings, Fixture 등 공통 타입
src/shared/ipc.ts                 IPC 채널 이름과 payload 타입
src/shared/api.ts                 window.api 또는 브라우저 하네스용 메모리 구현 선택
src/shared/mediapipe.ts           랜드마크 수·번호, 입술·얼굴 윤곽 목록, blendshape 이름 (순수 데이터, 4.2)
src/shared/fixtureFormat.ts       픽스처 검증·직렬화 (순수, 메인 저장과 tests/fixtures/load.ts 공용, 9장)
src/config/thresholds.ts          모든 기준값 (5장)
src/content/advice.ts             모든 사용자 문구 (제안 템플릿 adviceText, hourRangeLabel, disclaimer: 10장, task-07)
src/camera/webcam.ts              getUserMedia, 밝기 샘플링
src/camera/provider.ts            LandmarkProvider 인터페이스
src/camera/mediapipeProvider.ts   Face + Hand Landmarker, GPU→CPU 대체
src/camera/mockProvider.ts        픽스처 재생
src/camera/modelPaths.ts          모델·WASM 로컬 경로 (페이지 기준 ../../models/)
src/windows/detector/loop.ts      감지 루프(웹캠 + 공급자 → Frame, fps, Hand 격프레임, data-* 노출)
src/windows/detector/habitPipeline.ts  Frame → computeFeatures → 판정 → HabitState[] (4.3, task-03)
src/windows/detector/HabitStateView.tsx 습관별 data-habit-state 표시 (8.1, 하네스·녹화 도구·감지 창 공용)
src/features/*.ts                 특징 계산
src/detectors/*.ts                공통 상태 머신(stateMachine.ts), 신호·진행 분리 판정기(signalDetector.ts), 습관별 판정기,
                                  확신도 함수(confidence.ts), 손톱·입술 통합(combine.ts), 통합기(index.ts), 얼굴 미인식 이유
src/session/                      알림 쿨다운, 이벤트 조립, 세션 구간
src/report/                       리포트·제안 계산 (summary 등 task-06, peakHour·trend·topHabits·meetsCustomMinimum·buildAdvice task-07, 10장)
src/windows/detector|pet|dashboard/  각 창의 React 진입점
src/windows/dashboard/AdvicePanel.tsx  해결 방법 제안 영역 + 면책 문구 (8.3 5번, task-07)
src/windows/dashboard/theme.ts    대시보드 테마 토큰(다크/라이트 색)·모션 값·resolveTheme·contrastRatio·themeStyle (DOM import 없는 데이터·순수 함수, 8.3.1, task-08)
src/windows/dashboard/useTheme.ts 테마 선택(settings)·시스템 다크 여부·reduced-motion 구독 → 루트 속성·토큰 (8.3.1, task-08)
src/windows/dashboard/ThemeControl.tsx  테마 세그먼트(시스템/다크/라이트) (8.3.1, task-08)
src/windows/dashboard/Toast.tsx   토스트 (8.3.1 B3, task-08)
src/windows/useDevMode.ts         useDevMode(api) → [on, set]: devMode 지금 값 훅 (펫·대시보드 공용, 1.1, 8.2, 8.3)
src/dev/recorder/                 좌표 녹화 도구(별도 창, 개발 모드)
src/dev/ringBuffer.ts             최근 3초 프레임
src/dev/harness/                  브라우저 e2e용 단일 페이지(감지+펫+대시보드)
assets/models/                    face_landmarker.task, hand_landmarker.task, wasm/ (버전은 assets/models/VERSION.md)
scripts/copy-wasm.mjs             node_modules의 tasks-vision wasm을 assets/models/wasm/으로 복사 (npm run models:wasm)
tests/fixtures/load.ts            픽스처 읽기·검증 (fixtureFormat 사용)
tests/fixtures/synthetic/         합성 픽스처 생성 코드
tests/fixtures/recorded/          녹화 픽스처 JSON
tests/fixtures/false-positives/   개발 모드 "아니에요" 스냅샷
tests/unit/  tests/e2e/
```
- 모델·WASM 제공: `assets/`를 Vite `publicDir`로 써서 `/models/...`로 내보낸다(electron-vite 렌더러, 하네스 공통. 빌드하면 `out/renderer/models`). CDN 금지(DEC-003).

---

## 3. 공통 타입 (`src/shared/types.ts`)

```ts
type Habit = 'chinRest' | 'nailBiting' | 'lipBiting';
type Vec3 = [number, number, number];          // MediaPipe 정규화 좌표 (x, y: 0~1, z: 상대 깊이)

interface Frame {
  t: number;                                    // ms, 세션 시작 기준 아님. performance.now() 기반 단조 증가
  face: null | {
    landmarks: Vec3[];                          // 478점
    blendshapes: Record<string, number>;        // 이름 → 0~1
    matrix: number[] | null;                    // 4x4 얼굴 변환 행렬(16개, column-major — task-03에서 녹화 픽스처로 확인)
  };
  hands: { handedness: 'Left' | 'Right'; landmarks: Vec3[] }[];   // 0~2개, 21점. handedness는 MediaPipe 출력(피사체 기준) 그대로
  meta?: {
    brightness?: number; cameraError?: string;
    handsReused?: boolean;                      // DEC-056, 4.1: 공급자가 Hand 추론을 건너뛰고 직전 손 결과를 돌려준 프레임에만 true
  };
}

type Verdict = 'none' | 'candidate' | 'uncertain' | 'confirmed';
// none=아님, candidate=신호 있음·머무름 누적 중, uncertain=판단 보류, confirmed=확정

interface HabitState { habit: Habit; verdict: Verdict; confidence: number /*0~1*/; since: number }

interface HabitEvent {
  id: string; habit: Habit;
  startedAt: number; endedAt: number | null;    // epoch ms
  durationMs: number; confidence: number;       // 발생 동안 최대 확신도
  alerted: boolean;                              // 쿨다운 때문에 알리지 않았으면 false
  falsePositive?: true;                          // 개발 모드 "아니에요"
}

interface Segment { startedAt: number; endedAt: number | null; mode: 'all' | 'selected'; habits: Habit[] }
interface Session { id: string; startedAt: number; endedAt: number | null; segments: Segment[]; events: HabitEvent[] }

interface Settings {
  version: 1;
  detectionMode: 'all' | 'selected';
  selectedHabits: Habit[];
  petPosition: { x: number; y: number; displayId: number } | null;   // DIP. DEC-050부터 **펫 영역의 왼쪽 위**(창 왼쪽 위가 아님, 8.2)
  firstRunDone: boolean;
  theme: ThemePreference;                       // task-08, DEC-061. 기본 'system'
}

type ThemePreference = 'system' | 'dark' | 'light';   // 대시보드 테마 선택 (FR-22, 8.3.1)

type PetPlacement = 'above' | 'below';   // 말풍선이 펫 위(normal) / 아래(flipped). DEC-050, 8.2
```
- `theme`(task-08, DEC-061): 대시보드만 쓴다. `defaultSettings()`는 `'system'`. `mergeSettings`는 세 값 중 하나일 때만 반영하고 그 밖의 값은 무시한다. `Settings.version`은 1 그대로이며 theme가 없는 이전 파일은 `parseSettings`에서 `'system'`이 된다(마이그레이션 없음). 테마 변경은 세션 구간과 무관하다(아래 "세션 중 설정 변경"의 "다른 필드").
- `Frame.hands`는 **공급자 원본 그대로**다(DEC-058, lesson 008). MediaPipe가 한 프레임에 handedness가 같은 손을 둘 돌려주는 경우(같은 손을 한 번 더 잡은 "유령 손")도 그대로 들어 있고, 녹화 도구도 이 중복을 걸러 내지 않고 저장한다. 중복은 특징 계산 입구에서만 거른다(4.2). 그래서 녹화 픽스처를 재생해도 같은 규칙이 적용된다.
- `petPosition`의 뜻 변경(DEC-050): 창 위치만 저장하면 "창이 workArea 맨 위 + 말풍선 위"와 "창이 맨 위 + 말풍선 아래(펫이 맨 위)"를 구분할 수 없어서 펫 영역 위치를 저장한다. `Settings.version`은 1 그대로다. 이전에 저장된 값(창 왼쪽 위)은 그대로 펫 위치로 읽는다. 펫이 최대 200 DIP 위로 옮겨질 수 있지만 workArea 제한(8.2)으로 화면 안에 남는다(마이그레이션 없음).
- 세션 중 설정 변경(task-05, DEC-023·DEC-044): 모드나 감지 습관이 바뀔 때만 같은 세션에 새 구간을 연다(펫 위치 등 다른 필드는 구간과 무관). 결과가 감지 습관 0개가 되는 변경은 모드·선택만 이전 값으로 되돌리고 나머지 필드는 반영한다. 대시보드는 세션 중 남은 마지막 체크박스와, 선택 0개일 때 "선택" 라디오를 비활성화한다.

---

## 4. 판정 파이프라인

### 4.1 공급자
```ts
interface DetectOptions { reuseHands?: boolean }                 // true면 Hand 추론 건너뛰고 직전 손 결과 재사용

interface LandmarkProvider {
  load(onStatus: (s: ProviderStatus) => void): Promise<void>;   // 'loading' → 'ready' | 'gpu-failed-cpu' | 'error'. 실패면 'error' 후 reject
  detect(video: HTMLVideoElement | null, t: number, options?: DetectOptions): Frame;   // Mock은 video 무시
  close(): void;
  readonly frameIntervalMs?: number;   // 있으면 루프가 이 간격으로 detect (Mock: 픽스처 fps). 없으면 영상 프레임에 맞춤
  readonly needsCamera: boolean;       // Mock은 false
}
```
- MediaPipe: Face Landmarker(blendshape·변환 행렬 출력 켬, 얼굴 `model.numFaces`개), Hand Landmarker(손 `model.numHands`개), runningMode VIDEO. delegate GPU로 생성 시도 → 실패 시 CPU로 다시 생성하고 상태 `gpu-failed-cpu`.
- handedness는 MediaPipe 출력(피사체 기준) 그대로 저장한다. 영상은 좌우 반전하지 않고, 미리보기 화면만 거울처럼 보여 준다.
- 루프(`src/windows/detector/loop.ts`):
  - 웹캠 열기와 모델 로드를 함께 시작한다. 카메라를 못 열어도 루프는 돈다(얼굴 없음 + `meta.cameraError`). 모델 로드 실패면 `error`.
  - 예약: `frameIntervalMs`가 있으면 그 간격 타이머. 없으면 requestVideoFrameCallback과 `camera.framePollMs`(30ms) 타이머 중 먼저 오는 쪽. 감지 창은 숨김이라 rVFC가 멈출 수 있어 타이머가 받친다. `video.currentTime`이 직전과 같으면 그 tick은 건너뛴다(같은 프레임 두 번 처리 안 함).
  - 세션 상태 `running`은 모델 로드 직후가 아니라 **첫 프레임을 처리한 뒤**에 알린다(GPU 첫 추론이 수 초 걸릴 수 있음).
  - 처리 fps를 `perf.fpsWindowMs`마다 계산해 `perf.minFps` 미만이면 Hand 추론을 격프레임으로(`reuseHands`).
  - **손 재사용 표시 (DEC-056, lesson 007)**: `reuseHands`로 Hand 추론을 건너뛰고 직전 손 결과를 돌려준 프레임에만 MediaPipe 공급자가 `meta.handsReused = true`를 단다(3장). 쓰는 쪽은 좌표 비교로 재사용을 추측하지 않고 이 표시만 본다. 표시가 없거나 거짓이면 새로 추론한 손이다. 얼굴은 매 프레임 새로 추론하므로 표시 대상이 아니다. Mock 공급자는 픽스처의 `meta`를 그대로 내보낸다(9장). 이 표시를 쓰는 곳은 4.2(움직임 창), 4.3(판정기), 9장(녹화 저장)이다.
  - **녹화 도구와 감지 세션은 동시에 돌지 않는다 (DEC-055, lesson 007)**: 한 기기에서 MediaPipe를 두 창이 함께 돌리면 추론이 약 2배 느려진다(손 추론 프레임 다음 간격 p50 65~103ms, 혼자 돌 때 39ms). 그래서 처리 fps가 13~16으로 떨어지고 격프레임이 켜졌다 꺼졌다 한다.
    - 순수 흐름 `src/session/recorderGate.pure.ts`(`createRecorderGate`)를 메인(`electron/main/ipc.ts`)과 브라우저 하네스 메모리 api(`src/shared/api.ts`)가 같이 쓴다. 상태는 `RecorderCameraPayload = { inUse, stoppedSession }`(6장).
      - `cameraStart`: 감지 세션이 진행 중이면 대시보드 정지와 같은 경로(`SessionController.stop`, 기록 닫기·`detector:control stop`)로 멈추고 `stoppedSession = true`. `inUse = true`.
      - `cameraEnd`: `inUse = false`, `stoppedSession = false`. 감지는 다시 켜지 않는다.
      - `canStartSession`: `inUse`가 아니면 true. 상태가 실제로 바뀔 때만 알린다(`recorder:camera`).
    - 녹화 도구가 카메라·모델을 시작하면 진행 중인 감지 세션을 멈춘다. 세션 기록은 대시보드의 정지와 같게 닫는다(열린 이벤트 닫기, 4.4·7장).
    - 녹화 도구가 카메라를 쓰는 동안 대시보드의 감지 시작을 막는다(8.3). 메인의 세션 시작도 같은 조건에서 거부한다(`session:start` → false).
    - 녹화 도구가 카메라를 끄거나 창을 닫아도 감지는 **자동으로 다시 켜지지 않는다**(앱 실행 때 자동 감지 안 함과 같은 원칙). 사용자가 대시보드에서 다시 시작한다.
    - 화면 표시와 문구는 8.3·8.4, 문구는 `advice.ts`.
  - 상태는 `data-session-state`, `data-provider-status`, `data-fps`, `data-hands-every-other`, `data-camera-error`로 노출한다.
  - 감지 창이 `detector:control`을 받아 이 루프를 돌리는 연결은 task-05. task-02에서는 녹화 도구와 하네스가 쓴다.
- 밝기: `camera.brightnessSample`(64×36)로 줄인 캔버스의 평균 휘도를 `camera.brightnessIntervalMs`마다 `meta.brightness`(0~1)로 넣는다.
- 웹캠 요청 크기: `camera.width`×`camera.height`.
- 모델 경로: `src/camera/modelPaths.ts`가 페이지 URL 기준 `../../models/`(wasm/, face_landmarker.task, hand_landmarker.task)를 만든다. 개발 서버와 빌드본(file://) 모두 같은 상대 경로.

### 4.2 특징 계산 (`src/features`)
모든 거리는 **얼굴 너비**(랜드마크 234–454 거리)로 나눈 값이다. 얼굴이 없으면 특징은 null.

**얼굴 좌표계** (`faceZones.ts`): 원점 = 턱 끝(152), x축 = 234→454 방향, y축 = x축에 수직인 아래쪽(이마 → 턱), 단위 = 얼굴 너비. 머리가 기울어도(roll) 구역 판정이 같도록 얼굴에 붙인 좌표계다. 손 좌표도 이 좌표계로 바꿔서 쓴다.
- **가로세로비 보정**: MediaPipe 정규화 좌표는 x를 영상 너비, y를 영상 높이로 나눈 값이라 거리를 재기 전에 x에 `camera.width / camera.height`(웹캠 요청 크기, 현재 640×480 = 4:3 가정)를 곱한다. roll을 랜드마크로 계산할 때도 같다.
- **한계**: 실제 영상 크기가 `Frame`에 들어 있지 않다. 카메라가 요청과 다른 비율(예: 16:9)을 주면 구역과 roll이 틀어진다.

| 파일 | 출력 |
|---|---|
| `geometry.ts` | 거리, 점-다각형 포함, 다각형 확장, 흩어짐(spread) 등 기초 함수 |
| `smoothing.ts` | 랜드마크 떨림 보정, 좌표별 상태. **One Euro 필터로 확정**(`smoothing.oneEuro`: minCutoff 1Hz, beta 20, dCutoff 1Hz, DEC-003). EMA·없음은 비교용으로 `smoothing.kind`로 고를 수 있다. 얼굴 랜드마크와 손(handedness별) 랜드마크만 거르고 blendshape·행렬은 그대로. 얼굴·손이 사라지면 그 상태를 버린다 |
| `faceZones.ts` | 얼굴 좌표계와 구역: `innerMouth`, `lipOuter`(lipOutline 띠의 기준), `chinZone`, 얼굴 옆선 띠, 받침 구역(= chinZone 또는 옆선 띠) (아래 정의) |
| `headPose.ts` | 변환 행렬(column-major)에서 roll/pitch/yaw(도). roll > 0 = 머리 위쪽이 얼굴 +x 쪽(454 쪽)으로 기울어짐. 행렬이 없으면 roll만 234→454 선 기울기로, pitch/yaw는 null |
| `handShape.ts` | 손별(얼굴 좌표계): 손끝 5개, 손목, MCP 4개, 손바닥 중심(손목+MCP 4개 평균), 손가락 방향(손목→중지 MCP, 0° = 얼굴 위쪽), 엄지-검지 집기 거리(`pinch`), 엄지 끝·검지 끝 중점(`pinchMid`, task-04), 손 크기 |
| `motion.ts` | `MotionWindow`: 최근 `motion.windowMs` 동안 점의 흩어짐(`std`, x·y 분산 합의 제곱근), 방향 전환 횟수(`reversals`)와 초당 방향 전환(`reversalsPerSecond`). 표본이 `motion.minSamples`보다 적으면 null |
| `mouthActivity.ts` | (task-04) `MouthActivityWindow`: 최근 `talking.windowMs` 동안 `jawOpen` 표준편차(`jawOpenStd`) → 말하는 중(`talking` = jawOpenStd ≥ `talking.jawOpenStdMin`). 표본 부족이면 jawOpenStd null, talking false. blendshape가 없으면 jawOpen 0으로 본다 |
| `index.ts` | `createFeatureHistory(th)`, `computeFeatures(frame, history) → Features \| null` |

- **같은 handedness 손 중복 거르기 (DEC-058, lesson 008)**: `computeFeatures`는 보정 **전에**, 한 프레임에 handedness가 같은 손이 둘 이상이면 **첫 번째 손만** 남기고 나머지를 버린다. 새 기준값은 없다.
  - 이유: 보정기와 `FeatureHistory`의 손 움직임 창은 **handedness로 손을 구분한다**. 같은 handedness가 한 프레임에 두 번 들어오면 두 번째 손이 같은 필터를 같은 시각(dt = 0)에 다시 지나 첫 손 값이 그대로 복사되고, 움직임 창에도 같은 시각 표본이 두 번 들어간다. 그 결과 특징에 똑같은 손이 둘 생겨 손톱 판정이 같은 검지 끝을 두 번 세었다(nail-05 7~14s, `multiTip` 보류·`noTip`).
  - 측정이 하나를 둘로 만든 것은 관측이 아니다(DEC-006 "손끝 하나", DEC-007).
  - 첫 번째 손을 남기는 근거: 녹화에서 같은 handedness 손 둘인 프레임은 대부분 첫 번째 손이 더 크다(진짜 손, lesson 008 유령 손 진단 표).
  - 위치: 순수 특징 단계(공급자가 아님). 녹화 픽스처에 중복이 원본으로 남아 있기 때문이다(3장).
  - handedness가 다른 두 손은 그대로 둘이다.
  - 알려진 위험: 진짜 두 손이 모두 같은 handedness로 잘못 분류되면(neg-drinking처럼 두 손목이 멀리 떨어진 경우) 한 손을 잃는다. 이전에도 두 번째 손은 복사본으로 덮여 사라졌으므로 새 손실은 아니다. lesson 008 시뮬레이션(범위 밖 lip-01/02를 뺀 녹화 전부)에서 판정 결과가 바뀐 것은 nail-05 하나다. 같은 handedness 손 둘인 프레임은 녹화 10개에서 나왔다(chinrest-08 294, nail-05 140, chinrest-09 90, neg-drinking 79 등).
- `computeFeatures`는 얼굴이 없으면(또는 얼굴 좌표계를 못 만들면) **null**을 돌려주고 움직임 기록(머리·손·손끝·집기 중점·입 움직임)을 모두 비운다. 손이 없으면 `hands`가 빈 배열이다.
- `FeatureHistory`: 보정기 상태, 머리 움직임 창, 손(handedness별) 손바닥 움직임 창, 손별 손끝 5개 움직임 창(`tips`), 손별 집기 중점 움직임 창(`pinch`), 입 움직임 창(`mouth`). 호출 사이에 유지한다. 이번 프레임에 안 보인 손(handedness)의 창은 버린다. 손 창의 키가 handedness이므로 한 프레임에 같은 키는 한 번만 들어온다(위 중복 거르기, DEC-058).
- **손 재사용 프레임 (DEC-056, lesson 007)**: 4.1의 손 재사용 표시가 있는 프레임에서는 손 움직임 창(손바닥 `relMotion`, 손끝 `tips`, 집기 중점 `pinch`)에 **표본을 넣지 않는다**. 재사용한 손 좌표는 직전 프레임의 영상 좌표라서, 이 프레임의 얼굴 좌표계로 다시 바꾸면 머리가 움직인 만큼 손이 계단처럼 움직인 것처럼 보이기 때문이다(측정하지 않은 값을 관측으로 세지 않는다, DEC-006·007).
  - 손 창은 비우지도 않는다(재사용 손은 "안 보인 손"이 아니다). 창의 시간 범위(`motion.windowMs`)는 실제 표본 시각 기준 그대로다. 그래서 재사용 프레임의 손 움직임 값은 직전 창 그대로다.
  - 손 보정기: `FrameSmoother.smooth(frame, { handsReused })`는 손 필터를 진행하지 않고 그 handedness의 직전에 거른 손을 돌려준다(거른 적이 없으면 들어온 값 그대로).
  - 얼굴은 새로 추론한 값이므로 머리 움직임 창·입 움직임 창·보정기의 얼굴 상태는 평소대로 갱신한다.
  - 판정기가 쓰도록 `Features.handsReused: boolean`(= `frame.meta?.handsReused === true`)을 내보낸다(4.3).
  - 표시가 없는 예전 녹화의 프레임은 모두 새 관측으로 본다.
- `Features.headMotion`: 얼굴 중심(234·454 중점)의 흩어짐 / 얼굴 너비. `HandFeatures.relMotion`(머리-손 상대 이동): 얼굴 좌표계에서 손바닥 중심의 흩어짐. `HandFeatures.side`: 손바닥이 얼굴 중심선의 +x 쪽이면 +1, 아니면 −1. 둘 다 표본 부족이면 null.
- task-04에서 추가한 특징:
  - `HandFeatures.tipMotion: PointMotion[]`: 손끝 5개(엄지·검지·중지·약지·새끼) 각각의 움직임(얼굴 좌표계).
  - `HandFeatures.pinchMotion: PointMotion`: 집기 중점(`pinchMid`)의 움직임.
  - `PointMotion = { std: number | null; reversalsPerSec: number | null }`: 흩어짐(얼굴 너비)과 초당 방향 전환. 표본 부족이면 둘 다 null.
  - 방향 전환: x·y 중 범위가 큰 축으로 투영한 위치가 `motion.reversalStep`보다 크게 움직인 뒤 반대로 움직인 횟수. 이보다 작은 떨림은 세지 않는다.
  - `Features.mouth: MouthActivity` = `{ jawOpenStd, talking }`.

구역 정의(모두 얼굴 좌표계):
- `innerMouth`: 안쪽 입술 윤곽(78→308, `LIPS_INNER_*`) 다각형.
- `lipOuter`: 바깥 입술 윤곽(61→291, `LIPS_OUTER_*`) 다각형. **lipOutline 띠** = 이 윤곽 안이거나 윤곽선에서 띠 너비 이내(`inLipArea`, 기본 띠 너비 `zones.lipBand`, 호출하는 쪽이 다른 값을 넘길 수 있음).
- `chinZone`(턱 구역): 다음 두 부분을 이은 다각형.
  - 위 경계 = 아랫입술 바깥 윤곽 61→17→291(`LIPS_OUTER_LOWER`). 가운데는 아랫입술 아래부터, 양옆은 입꼬리 높이부터.
  - 턱선 = `FACE_OVAL`에서 턱 끝(152)부터 양쪽으로 이어지는 점 중 입꼬리(61·291) 평균 높이보다 아래인 것. 이 턱선을 입꼬리 사이 중점(높이 = 입꼬리 평균 높이)에서 바깥으로 `zones.chinBelow`만큼 넓힌다(아래로는 턱 끝 아래, 옆으로는 볼 아래쪽).
  - chinZone만으로는 입꼬리 높이보다 위(광대·볼 위쪽)가 들어가지 않는다. 그래서 아래 옆선 띠를 더한다.
- **얼굴 옆선 띠** (DEC-036, lesson 001): 옆선은 `FACE_OVAL`의 454 → 152 → 234 구간 **전체**(턱 끝을 지나는 아래쪽 윤곽, 끝점 포함)다. 손목·MCP 점이 **광대선(234·454 높이)보다 아래**에 있고, 옆선까지 거리가 `zones.sideBand` 이하이면 띠 안이다. 광대선 조건은 선이 아니라 **손 점**에 적용한다(`faceZones.ts`의 `inSideBand`). 윤곽 **안과 밖을 모두** 포함한다(손이 볼 위에 겹쳐 보여도, 윤곽 바깥에서 받쳐도 같음).
- **받침 구역** = chinZone **또는** 얼굴 옆선 띠. 턱 괴기의 받침 판정(4.3)은 이 구역을 쓴다.
- **접촉은 손끝이 아니라 손목·MCP로 잰다**: 받침 구역에 들어갔는지는 손목(0)과 MCP(5, 9, 13, 17)만 본다. 휴대폰을 든 손은 손끝이 얼굴 옆선에 닿기도 해서(neg-phone-tilt-02 손끝-윤곽 거리 p50 0.045) 손끝으로 재면 받침과 구분되지 않는다(lesson 001).

랜드마크 번호(task-02에서 tasks-vision 1.3.0의 FACE_OVAL·LIPS·HAND_CONNECTIONS 연결 상수와 대조, 상수는 `src/shared/mediapipe.ts`):
- 얼굴 너비 234/454, 턱 끝 152, 입꼬리 61/291.
- **안쪽 입술 윤곽**의 윗입술 중앙 13, 아랫입술 중앙 14. **바깥 입술 윤곽**의 윗입술 중앙 0, 아랫입술 중앙 17.
- 입술 윤곽 목록: 바깥 61→291(윗 `LIPS_OUTER_UPPER`, 아랫 `LIPS_OUTER_LOWER`), 안쪽 78→308(윗 `LIPS_INNER_UPPER`, 아랫 `LIPS_INNER_LOWER`). 얼굴 윤곽은 `FACE_OVAL`. `innerMouth`는 안쪽 윤곽, `lipOutline`은 바깥 윤곽으로 만든다.
- 손: 손목 0, 엄지 끝 4, 검지 끝 8, 중지 끝 12, 약지 끝 16, 새끼 끝 20, MCP 5/9/13/17.

blendshape: `mouthRollLower`, `mouthRollUpper`, `mouthPressLeft`, `mouthPressRight`, `jawOpen`. 52개 이름이 tasks-vision 1.3.0 wasm에 있는 것을 확인했다. 공급자는 index가 아니라 `categoryName`으로 읽는다.

task-03 확인 결과: 녹화 8개 모두 blendshape 52개 이름을 포함하고 사용하는 5개 이름이 있다. 변환 행렬은 column-major다(평행 이동이 12~14번, 3·7·11번이 0, 15번이 1). 행렬로 계산한 roll은 랜드마크 234→454 선 기울기와 평균 차이 2° 미만이다(unit).

### 4.3 습관 판정기 (`src/detectors`)
습관마다 같은 모양의 순수 상태 머신:

```ts
interface Detector { readonly habit: Habit; step(f: Features | null, t: number): HabitState }   // f = null: 얼굴 없음
// 내부: signal(f) → { match: boolean; ambiguous: boolean; confidence: number }
// 공통 상태 머신: detectors/stateMachine.ts의 HabitStateMachine(dwellMs, gapMs를 생성할 때 받음)

// task-04: 손톱·입술은 신호 계산과 상태 머신 진행을 나눈다 (detectors/signalDetector.ts)
interface SignalDetector<D> extends Detector {
  readonly last: D | null;    // 마지막 판단 근거 (reason 등, 개발 표시·테스트용)
  readonly dwellMs: number;   // 현재 candidate의 누적 머무름
  evaluate(f: Features | null): D;              // 신호만 계산 (상태 머신은 그대로)
  commit(signal: Signal, t: number): HabitState; // 상태 머신 한 프레임 진행 (통합기가 바꾼 신호를 넣을 수 있음)
  // step(f, t) = commit(evaluate(f), t)
}
```
- 판단 근거의 `reason`이 `noFace`·`noHand`이면 입력 없음이다(`NO_INPUT_REASONS`). 혼동 행렬은 이 프레임을 점수 보류(`uncertainOnly`)로 세지 않는다(9.2).
- 얼굴 없음(`f = null`)과 필요한 손 없음은 `NO_INPUT`(match=false, ambiguous=true, confidence 0) → **uncertain**(FR-07).
- 통합기(`detectors/index.ts`의 `createHabitDetectors`)와 감지 루프의 판정 단계(`habitPipeline.ts`: Frame → `computeFeatures` → `step`)는 `timing(fast)`의 기준값을 쓴다(`?fast=1`이면 머무름 1/10).
- `createHabitPipeline(options: { fast: boolean; habits?: readonly Habit[]; dev?: boolean | (() => boolean) })`: `dev`가 함수면 `ambiguous_mouth` 로그를 남길 때마다 그 함수로 지금 devMode를 읽는다(세션 중 스위치를 바꿀 수 있다, DEC-051). 감지 세션(`detectorSession.ts`)은 `dev: () => devMode`를 넘긴다. `boolean`이면 고정값, 없으면 꺼짐. `dev`가 없거나 `false`면 콜백 자체를 달지 않는다(카운터는 그대로 센다).

상태 전이(시간 값은 thresholds):
```
none ──match──▶ candidate ──match 프레임 사이 시간 누적이 dwell에 닿음──▶ confirmed
candidate / confirmed ──마지막 match 뒤 gap 넘게 match 없음──▶ none (발생 종료)
none / candidate 중 ambiguous 또는 얼굴·필요한 손 없음 ──▶ 표시 uncertain (머무름 누적 정지, candidate 단계는 gap 규칙대로 유지·종료)
confirmed 중 gap 이하의 끊김(아님·판단 보류·입력 없음 모두) ──▶ confirmed 유지
```
- `gap`(2초) 이하의 끊김은 같은 candidate/발생으로 본다. 끊김 길이는 **마지막 match 프레임**부터 잰다.
- **confirmed 동안 gap 이하의 끊김은 판단 보류·입력 없음을 포함해 confirmed로 유지한다**(같은 발생이 이어지는 중이라 `data-habit-state`가 깜빡이지 않게). task-05 이벤트 조립은 이 규칙을 전제로 한다.
- 머무름은 **연속한 match 프레임 사이의 시간만** 더한다. 끊김·보류 프레임 사이 시간은 더하지 않는다(끊김 뒤 첫 match 프레임은 0을 더함).
- candidate·confirmed의 `since`는 **candidate 시작 시각**이다(이벤트 `startedAt`, 지속 시간에 머무름 포함). none 단계의 `since`는 같은 표시(none/uncertain)가 이어지는 동안 유지되고 바뀌면 그 프레임 시각이다.
- `HabitState.confidence`는 **그 프레임의 signal 값**이다. 발생 동안의 최대값(`HabitEvent.confidence`)은 `eventAssembler`(task-05)가 계산한다.
- **손 재사용 프레임 (DEC-056, lesson 007, `detectors/index.ts`)**: `f.handsReused`가 참이고 **직전 프레임에 특징이 있었으면**(얼굴 있음), 통합기는 판정 신호를 새로 계산하지 않는다. 습관마다 **직전 프레임에 상태 머신에 넣은 신호**(통합기 `combineMouth` 적용 뒤의 match·ambiguous·confidence)를 이 프레임 시각으로 다시 넣는다(`commit(signal, t)`, 턱 괴기 판정기에도 `commit`을 더했다).
  - 머무름 시간과 gap은 평소대로 흐른다: 직전 신호가 match였으면 이 프레임도 match라 연속한 match 프레임 사이 시간을 더하고, 마지막 match 시각도 이 프레임으로 옮겨진다.
  - 세 판정기(턱 괴기·손톱·입술)에 모두 적용한다. 판단 근거(`last`)는 직전 것 그대로이고, ambiguous_mouth는 새로 세지 않는다(카운터·콜백 없음).
  - **얼굴 신호(머리 정지·말하는 중)도 새로 반영하지 않는다.** 얼굴 신호는 손 판정과 묶여 계산되어, 나누려면 손 좌표 신호(받침·손끝 깊이·집기 등)를 다시 계산해야 하기 때문이다. 특징 쪽의 얼굴·머리·입 창은 4.2대로 계속 갱신되므로, 다음 새 추론 프레임에서 반영된다.
  - 직전 프레임에 얼굴이 없었으면(`f = null` 다음 프레임, 세션 첫 프레임) 재사용 표시가 있어도 평소처럼 계산한다. 이 프레임 자체에 얼굴이 없으면(`f = null`) 평소대로 입력 없음이다.
  - 결과: 재사용 프레임이 match 사이를 이어 줘 끊김(gap)이 짧아진다. lip-06의 최대 머무름이 13fps 다운샘플 재생에서 11.1s(표시 없이 재생) → 19.7s(재사용 표시 적용)로 길어졌다(lesson 007 구현 측정). 저fps에서는 한 발생이 더 길게 이어질 수 있다.

**턱 괴기 (`chinRest.ts`)** — 손별 점수 합산. **받침(baseInZone)은 필수 조건**이고(DEC-037), 나머지 신호는 점수에 더한다:
| 신호 | 정의 (얼굴 좌표계) | 가중치 키 |
|---|---|---|
| baseInZone (받침, 필수) | 손목(0) 또는 MCP 4개(5, 9, 13, 17) 중 하나가 **받침 구역**(chinZone 또는 얼굴 옆선 띠, 4.2) 안. 손끝은 보지 않는다. **예외**: 그 손이 입술 집기 자세이면 받침으로 세지 않는다(아래 "집기 자세 예외", DEC-053, lesson 005) | `chinRest.w.baseInZone` (+) |
| wristBelowChin | 손목이 턱 끝(원점)보다 아래 | `chinRest.w.wristBelowChin` (+) |
| fingersUp | 손목→중지 MCP 방향이 얼굴 위쪽에서 `chinRest.fingersUpMaxDeg` 이내 | `chinRest.w.fingersUp` (+) |
| headTilt | roll × 손 쪽(`side`) ≥ `chinRest.minTiltDeg` (머리가 손 쪽으로 기울어짐) | `chinRest.w.headTilt` (+) |
| moveTogether | 머리-손 상대 이동(`relMotion`) ≤ `chinRest.maxRelMotion` (표본 부족이면 거짓) | `chinRest.w.moveTogether` (+) |
| tipOnly | 손끝 하나 이상이 innerMouth 안이거나 바깥 입술 윤곽에서 `chinRest.tipMouthBand` 이내, **그리고** 손목·MCP는 모두 그 띠(윤곽에서 `tipMouthBand`) 밖 | `chinRest.w.tipOnly` (−) |
- tipOnly의 띠는 `zones.lipBand`가 아니라 `chinRest.tipMouthBand`(0.13)다. 손끝만 턱·입에 대고 생각하는 자세의 손끝-입술 거리(녹화 0.075~0.098)를 덮도록 정했다.
- headTilt는 **절대 roll** 기준이다(사용자의 평소 기울기를 빼지 않음). lesson 001에서 평소 기울기는 오탐 원인이 아니었다(기준선을 빼도 neg-phone-tilt-02는 그대로 확정). 개인 캘리브레이션은 여유 시 기능으로 둔다(DEC-037).
- **받침 필수**: 받침이 없는 손은 점수를 `min(점수, scoreMatch − 1)`로 제한한다. 그래서 받침 없는 손은 판단 보류(ambiguous)까지만 가고 match가 되지 않는다. 보조 신호(wristBelowChin, fingersUp, headTilt, moveTogether)만으로 확정되면 안 된다(DEC-006의 핵심 조건은 가산점이 아니라 필수 조건).
- **집기 자세 예외** (DEC-053, lesson 005): 그 손이 입술 집기 자세이면(엄지-검지 끝 거리 ≤ `lip.pinchMax`, 그리고 두 끝의 중점이 입술 윤곽에서 `zones.lipBand` 이내, 움직임 조건 없음) 받침으로 세지 않는다. 손목·MCP가 받침 구역 안이어도 `baseInZone = false`이고, 위 받침 필수 규칙대로 점수가 `scoreMatch − 1`로 제한되어 확정 후보가 되지 못한다. 기준값은 입술 판정기와 같은 것을 쓰고 새 숫자는 만들지 않는다. 개발 표시용 `ChinRestSignals.pinchPosture`(boolean)로 원인을 보여 준다.
- 손 고르기: 손마다 받침 제한을 적용한 점수(받침 없으면 `min(점수, scoreMatch − 1)`)를 구하고, **그 점수가 가장 높은 손**을 쓴다. 동점이면 받침 있는 손을 쓴다(`chinRest.ts`). 받침 없는 손은 확정될 수 없으므로 정밀도는 같고, 받침 손이 2점 이하이고 받침 없는 손이 3점이면 판단 보류로 표시된다.
- match: 받침 있음 **그리고** 점수 ≥ `chinRest.scoreMatch` **그리고** 머리 정지(표본 부족이면 match 아님).
- 머리 정지 (DEC-054, lesson 006, `chinRest.ts`의 `isHeadSteady(headMotion, moveTogether, c)`): 머리 이동(`headMotion`) ≤ `chinRest.maxHeadMotion` **또는** (고른 받침 손이 moveTogether **그리고** `headMotion` ≤ `chinRest.maxHeadMotionTogether`). 손이 턱을 받친 채 머리와 함께 움직이는 것은 턱 괴기 행동 그대로다(DEC-006). tipOnly는 바꾸지 않았다(lesson 006 후보 A 불채택).
- ambiguous: `scoreUncertain` ≤ 점수 < `scoreMatch`(제한된 점수 포함). 점수가 `scoreMatch` 이상이어도 머리 정지 조건을 못 지키면 match도 ambiguous도 아니다.
- confidence: (점수 − scoreUncertain) / (양의 가중치 합 − scoreUncertain), 0~1로 자름.
- 판정기는 마지막 판단 근거(`last`: 이유 noFace/noHand/score, 점수, 신호)와 누적 머무름(`dwellMs`)을 개발 표시·테스트용으로 내놓는다.

> **알려진 문제**
> - 해결됨(lesson 001, DEC-036/037): 머리를 기울인 채 휴대폰을 10초 넘게 보면 턱 괴기로 확정되던 오탐(task-03 검수 3번). 받침 필수 조건으로 해결.
> - 해결됨(lesson 001, DEC-036/037): 광대·볼 위쪽을 받치는 자세(chinrest-04, chinrest-03 각도 B)가 확정되지 않던 문제. 받침 구역에 얼굴 옆선 띠를 더해 해결.
> - 해결됨(lesson 001 추가 녹화): 휴대폰을 턱 바로 아래에 대고 보는 자세(neg-phone-chin)는 확정되지 않는다. 받침 거리 최소 0.378(> 2 × `zones.sideBand`).
> - 해결됨(lesson 005, DEC-053): 입술을 집어 뜯는 손이 턱 괴기 받침으로 잡혀 교차 확정(lip-06)
> - 해결됨(lesson 006, DEC-054): 얼굴이 옆을 향한 턱 괴기를 놓침(chinrest-05, 06). 머리 정지 조건을 넓혀 해결. 남은 위험: 더 큰 각도의 녹화가 생기면 엄지 끝 tipOnly(lesson 006 후보 A)를 다시 본다.
> - 알려진 위험(lesson 007): chinrest-07(노트북 화면 젖힘, 왼손)은 엄지 끝–입술 거리 p50이 0.128로 `chinRest.tipMouthBand`(0.13) 경계에 걸려 tipOnly(−)가 켜졌다 꺼졌다 한다. 머무름이 끊겨 10.3s 대신 13.0s에 확정된다(확정은 됨). lesson 006 후보 A와 같은 원인이고 fps와 무관하다. 띠는 바꾸지 않았다.
> - 알려진 위험(lesson 007): 노트북 화면을 뒤로 젖히면 턱 끝이 화면 아래로 잘린다(턱 끝 y > 1인 프레임 chinrest-07 100%, chinrest-08 23%). 이 좌표는 MediaPipe가 추정한 값이지만 받침은 확정 프레임 모두에서 잡혔고 부정 오판도 없어 따로 처리하지 않는다. 안내 문구는 데이터가 생기면 다시 본다.

**작은 반복 움직임** (손톱과 입술 (b)의 공통 필수 조건, `confidence.ts`의 `repeatMotion`) — 점 하나의 `PointMotion`(4.2)으로 판단한다:
- **작음(필수)**: 흩어짐 ≤ `motionMax`. 과자 먹기처럼 손끝이 크게 드나드는 동작을 막는 상한이다.
- **반복**: 흩어짐 ≥ `motionMin` **또는** 방향 전환 ≥ `minReversals`/초. 정지한 손끝(가만히 대기)은 아님.
- 충족 = 작음 **그리고** 반복. 표본 부족(`std` null)이면 아님.
- 기준값은 손톱 `nail.*`, 입술 `lip.*`(motionMin, motionMax, minReversals)로 따로 둔다(현재 같은 값).

**경계선 공유 규칙 (DEC-040, lesson 002)**: 두 습관이 같은 경계선을 쓰면, 선 위(선 ± 띠)는 **어느 쪽의 핵심 조건으로도 세지 않는다**. 선 위의 점을 한쪽의 필수 조건이나 다른 쪽의 보류 근거로 쓰지 않는다(lesson 001 Prevention 7 "핵심 조건 필수화"와 함께 지킨다). 손톱·입술은 안쪽 입술선(innerMouth 경계) ± `zones.innerLineBand`를 "선 위"로 본다.
- 손끝 깊이(depth) = 손끝이 innerMouth 경계 **안쪽으로** 들어간 거리(얼굴 너비 단위). 다각형 밖이면 음수(바깥 거리의 부호 반대)로 본다.

**손톱 물어뜯기 (`nailBiting.ts`)** — 두 조건 모두 필수(DEC-006, lesson 001 Prevention 7, DEC-040):
- **입 안 손끝** = **모든 손의 손끝 5개 중** 깊이 ≥ `zones.innerLineBand`인 손끝. 선 위(다각형 안이어도 깊이 < 띠)는 입 안으로 세지 않는다(DEC-006 "들어가 있고").
- 손끝 하나: 입 안 손끝이 **정확히 하나**이고, **나머지 손끝이 모두 안쪽 입술선 바깥으로 띠보다 멀리**(깊이 < −`zones.innerLineBand`) 있다.
  - 입 안 손끝 0개 → 아님(`noTip`).
  - **입 안 손끝 2개 이상, 또는 입 안 손끝은 하나인데 다른 손끝이 선 위나 선 안에 있음(깊이 ≥ −띠) → 판단 보류**(`multiTip`, ambiguous, confidence 0). 손가락 여럿이나 음식을 집어 넣는 경우, 엄지·검지가 함께 입술선에 붙은(입술을 쥔) 자세다.
- 그 손끝(`tipMotion`)의 작은 반복 움직임(`nail.motionMin`·`nail.motionMax`·`nail.minReversals`). 없으면 아님(`still`).
- 얼굴 없음(`noFace`)·손 없음(`noHand`) → 입력 없음(uncertain, FR-07).
- confidence = 평균(가까움, 움직임 점수). 가까움 = 1 − (손끝–innerMouth 중심 거리 / innerMouth 중심에서 가장 먼 꼭짓점까지 거리), 0~1로 자름. 움직임 점수는 아래 "확신도" 참고. 손끝 하나가 아니면 0.
- 판단 근거의 `tipsInMouth`(깊이 ≥ `zones.innerLineBand`인 손끝 수)를 통합기가 쓴다. `tipsInMouth > 0`이면 어떤 손끝이 입 안에 들어간 것이다.
- `tipNearInnerMouth`(innerMouth 안이거나 바깥 `zones.boundaryMargin` 이내)는 **판정에 쓰지 않는다**(DEC-040). 개발 표시·신호 출력용으로 남겨도 된다.

**입술 깨물기/뜯기 (`lipBiting.ts`)** — DEC-010(하나의 습관), **DEC-038(MVP는 (b)만)**:
- (b) 집기 (MVP 판정 신호): 손마다 아래 셋이 모두 맞으면 match.
  - 엄지-검지 끝 거리(`pinch`) ≤ `lip.pinchMax`. 입술을 집으면 두 손끝 사이에 입술이 끼어 거리가 0이 되지 않는다(5장).
  - 집기 중점(`pinchMid`)이 lipOutline 띠 안: 바깥 입술 윤곽 안이거나 윤곽선에서 `zones.lipBand` 이내.
  - 집기 중점(`pinchMotion`)의 작은 반복 움직임(`lip.motionMin`·`lip.motionMax`·`lip.minReversals`).
  - 손이 둘이면 match인 손을 먼저, 그다음 확신도가 높은 손을 쓴다.
- (a) 손 없음: 입 근처(바깥 입술 윤곽에서 `lip.handNearMouth` 이내)에 손 점(손끝·손목·MCP)이 없고, max(mouthRollLower, mouthRollUpper, 평균 mouthPress) ≥ `lip.blendshapeMin`.
  - **MVP에서 끈다(DEC-038)**: thresholds 스위치 `lip.noHandEnabled = false`. 코드와 기준값은 남겨 둔다. 끄면 (a)는 match도 확신도도 내지 않는다(blendshape 값은 개발 표시용으로 계산만 한다).
  - 끈 이유: lip-01(말아 넣기)·lip-02(아랫입술 물기)에서 mouthRollLower 최대 0.01, mouthPress 최대 0.41인데 물 마시기(neg-drinking)는 mouthPress 0.83이라, lip-02를 확정하면서 물 마시기를 막는 값이 없었다. 개인 캘리브레이션(여유 시)과 함께 다시 시도한다.
- **말하는 중**(`Features.mouth.talking`)이면 (a)·(b)와 상관없이 match = false, ambiguous = true(uncertain), **confidence 0**(`talking`).
- 얼굴 없음(`noFace`) → 입력 없음(uncertain).
- `lip.noHandEnabled`가 false(MVP, DEC-038)이면 손 없음(`noHand`)도 입력 없음(uncertain, FR-07)이다. 이 검사는 말하는 중 검사보다 먼저 한다.
- confidence = (b) 평균(집기 거리 점수, 중점-입술 거리 점수, 움직임 점수). (a)를 켜면 (a)의 blendshape 초과 정도와 (b) 중 큰 값.

**확신도 (`confidence.ts`, DEC-030)** — 손톱·입술은 조건마다 충족 정도(0~1)를 내고 평균한다. h = `confidence.atThreshold`(0.5):
- "x ≤ limit" (`atMostScore`): x = 0이면 1, x = limit이면 h, limit을 넘으면 h·limit/x.
- "x ≥ min" (`atLeastScore`, 최대값 full): x = min이면 h, x = full이면 1, min보다 작으면 h·x/min.
- 범위 조건(작은 반복 움직임): 충족하면 1, 아니면 흩어짐이 범위에서 벗어난 정도(`inRangeScore`, 위 두 식).

**통합기 (`detectors/index.ts`의 `createHabitDetectors` + `combine.ts`)**:
- 감지 대상이 아닌 습관(선택 감지 모드)은 detector를 만들지 않고 none으로 고정. 출력은 항상 `HabitState[]` 3개.
- **손톱과 입술이 둘 다 감지 대상일 때만** 손톱·입술 통합(`combineMouth`)을 쓴다: 두 판정기의 `evaluate`를 먼저 부르고, 통합한 신호로 각각 `commit`한다. 하나만 대상이면 그 판정기만 `step`한다(통합 없음).
- **ambiguous_mouth (DEC-017 Note, DEC-040, DEC-059)**: 입술 (b) 집기가 match이고, **그리고** 아래 셋 중 하나이면 → 손톱·입술 둘 다 match = false, ambiguous = true(uncertain), confidence는 원래 값 유지.
  1. 손톱도 match
  2. **어떤 손끝이든** 깊이 ≥ `zones.innerLineBand`(입 안 손끝, DEC-040)
  3. **(DEC-059, lesson 008) 집는 손의 검지 끝 깊이 ≥ −`zones.boundaryMargin`**: 입술 판정기가 고른 집기 손(match인 손)의 검지 끝(8)이 안쪽 입술선 바깥 `boundaryMargin` 이내이거나 선 안쪽이다. 집기 손이 아닌 손의 손끝은 이 조건에 쓰지 않는다. 깊이는 위 경계선 공유 규칙의 손끝 깊이와 같은 값이다.
  - 3의 행동 근거(DEC-006): 입술은 "엄지·검지를 모은 채 **바깥** 입술 윤곽 근처", 손톱은 "손끝 하나가 입 **안쪽** 구역"이다. 집는 검지 끝이 안쪽 입술선(앞니 가장자리)에 있으면 두 정의 사이라 어느 쪽으로도 세지 않는다. 경계선 공유 규칙을 입술 쪽에도 적용한 것이다.
  - 3의 데이터 근거: 입술 match 프레임 중 이 자세의 비율이 손톱 녹화(nail-03·04·05) 80~100%, 입술 녹화(lip-03·04·06·07·08) 7~22%다. lip-05만 71%로 손톱 쪽과 겹친다.
  - 3은 match를 보류로 바꾸기만 하므로 새 확정을 만들 수 없다(부정 → 습관 0은 구조적으로 유지, DEC-007).
  - 처음 SPEC 규칙("둘 다 match이거나, 손끝이 경계 근처면")을 문자 그대로 쓰면 손톱을 물 때 손끝이 늘 경계 근처라 손톱이 보류되어 손톱 재현율이 67%로 떨어졌다. 그래서 **입술 (b) match를 전제 조건**으로 좁혔다(task-04).
  - task-04의 "손끝이 경계에서 `zones.boundaryMargin` 이내(`tipNearInnerMouth`)" 조건은 **삭제했다**(lesson 002). 입술을 집는 손끝은 거의 언제나 안쪽 입술선 위에 있어서, 이 조건이 lip-05 집기 match 197프레임 중 100프레임을 보류시켰다. 선 위의 손끝은 보류 근거가 아니다(경계선 공유 규칙).
  - **lesson 008(DEC-059)에서 위 삭제를 "집는 손의 검지 끝 하나"에 한해 되돌렸다**(조건 3). 모든 손·모든 손끝을 보는 `tipNearInnerMouth`는 여전히 판정에 쓰지 않는다. 그 결과 lip-05 자세는 다시 보류된다(아래 알려진 위험).
  - 입술 (a)는 입 근처에 손이 없을 때만 나오므로 손톱과 겹치지 않는다.
- ambiguous_mouth 카운터(메모리): 프레임 수(`frames`)와 구간 수(`episodes`, 아님 → 애매함으로 바뀐 횟수). 구간이 시작될 때 `onAmbiguousMouth` 콜백을 부른다(개발 모드 로그: 감지 창 console, devMode가 켜져 있을 때만 출력. 카운터는 늘 센다). 손톱·입술 둘 다 대상일 때만 센다.

> **알려진 위험 (task-04)**
> - 과자 먹기(neg-snack)의 **집기 자세 중점 움직임 여유가 거의 없다**: 최소 0.029 vs `lip.motionMax` 0.03. 입 안 손끝 하나의 움직임은 여유가 크다(> 2 × `nail.motionMax`, 9.2).
> - 입술에 손끝을 대고 생각하기(neg-lip-touch)와 손톱 물기는 **구역(innerMouth 안으로 `zones.innerLineBand` 이상 들어갔는지, DEC-040)으로만** 갈린다. 손끝이 innerMouth 안으로 들어가는 자세로 생각하면 움직임 조건만 남는다.
> - nail-01의 첫 확정이 21.9s로 늦다(확정은 되지만 실제 사용에서 알림이 늦을 수 있다).
> - 입술 양성 녹화(범위 안)는 lip-03~05 **3개**다(lip-01/02는 범위 밖). `lip.pinchMax` 아래 경계는 여전히 lip-03 하나로 정해졌다(5장).
>
> **알려진 위험 (lesson 002, DEC-040)**
> - 손톱을 물면서 엄지를 입술선에 붙이는 자세는 `multiTip` 판단 보류된다(nail-03 손톱 match 프레임의 약 10%). 정밀도 우선(DEC-007)으로 받아들인다.
> - nail-01 첫 확정이 약 2s 늦어진다(21.9s → 약 24.0s, 위의 task-04 위험과 겹침).
> - 입술을 넓게 쥔 자세(엄지-검지 거리 0.15~0.21, `lip.pinchMax` 초과)는 **입술로도 세지 않는다**. 이번 수정은 그 구간을 손톱으로 세지 않게만 한다(lip-05 손톱 최대 머무름 2.24s → 약 0.3s).
> - `zones.innerLineBand` 통과 범위의 아래 경계(0.005)는 **lip-05 녹화 하나로** 정해졌다(근거 약함). 입술 녹화를 더 모으면 다시 확인한다.
>
> **알려진 위험 (lesson 007, DEC-057 → DEC-059로 대체됨)**
> - (해소, DEC-059) lesson 007에서는 "손톱을 물면서 엄지를 입술에 대는 자세"(nail-04 7~15s: 엄지 깊이 −0.027, 검지 −0.008, 엄지-검지 거리 0.07~0.10)가 입술 (b) 필수 조건을 모두 채워 10.8s에 입술로 확정됐고, 기준값을 바꾸지 않고 9.2의 알려진 오탐으로 두었다(DEC-057). lesson 008에서 손톱 "잘게 물어뜯기" 녹화(nail-05)와 화면을 젖힌 입술 녹화(lip-07·08)를 받아 다시 판단했고, 통합기 조건 3(집는 검지 끝 깊이 ≥ −`zones.boundaryMargin`)으로 이 자세를 ambiguous_mouth로 보류한다. nail-04 → 입술 머무름은 약 0.9s, nail-05 → 입술은 약 0.6s다. 알려진 오탐 목록은 비었다(9.2).
> - 같은 자세에서 검지가 입 안으로 띠 이상 들어가면 손톱 `multiTip` 보류(lesson 002 위험), 선 근처면 ambiguous_mouth 보류다. 둘 다 세지 않는다.
>
> **알려진 위험 (lesson 008, DEC-058·059)**
> - **안쪽 입술선 바로 위를 집어 뜯는 입술 자세(lip-05)는 세지 않는다**(재현율 비용). lip-05는 최대 머무름 약 1.2s로 판단 보류가 되고, 9.2의 "알려진 미검출" 목록에 둔다. 입술 녹화 재현율은 5/6(83%, 목표 70% 이상)이다. lesson 002에서 lip-05를 살린 부분을 이 자세에 한해 되돌린 것이다.
> - **입술 확정이 0.1~3.4s 늦어진다**: lip-03 5.2 → 5.3s, lip-04 3.2 → 3.5s, lip-06 3.5 → 5.6s, lip-07 4.6 → 8.0s(가장 큼), lip-08 3.4 → 5.1s. 실제 사용에서 입술 알림이 늦을 수 있다.
> - **`zones.boundaryMargin` 통과 범위가 0.015~0.03으로 좁다**(5장). 아래는 nail-04(0.01이면 nail-04 → 입술 머무름 2.2s로 margin 실패), 위는 lip-08(0.04면 lip-08 놓침).
> - **같은 쪽 손이 둘로 잘못 분류되면 한 손을 잃을 수 있다**(DEC-058, 4.2). 진짜 두 손이 모두 같은 handedness로 나오면 두 번째 손은 판정에 쓰이지 않는다.
> - **손톱 "잘게 물어뜯기"는 재현율 여유가 얇다**: 손끝이 안쪽 입술선 위에 머무는 비율이 높아(nail-05 손이 입 근처인 프레임의 43%가 선 위, 손끝 깊이 p50 0.010 = 띠와 같음) 경계선 공유 규칙(DEC-040)대로 그 프레임은 손톱으로 세지 않는다. nail-05 확정(16.6s)은 1.6~1.9s 끊김을 `gapMs`(2s)로 이어 붙인 데 기대고 있다(첫 구간만으로는 머무름 2.7s). 손톱 녹화가 더 생기면 다시 본다.
> - 저fps(13fps 격프레임) 재생에서 경계에 있는 양성은 확정이 조금 늦어진다(DEC-056 적용 후 13개 모두 확정: lip-05 5.6 → 5.6s, chinrest-06 23.4 → 24.2s, lip-06 3.5 → 4.0s). 재사용 프레임에서 판정 신호는 직전 것을 이어 가지만 특징의 얼굴·머리 창은 계속 갱신한다(1단계 분석 시뮬레이션은 머리 창까지 멈춰 lip-05를 놓쳤다). 정밀도(부정 → 습관 0, 교차 오판 0)는 모든 저fps 시나리오에서 유지된다(9.2 저fps 재생 테스트).
>   - lesson 008(DEC-058·059) 시뮬레이션의 저fps 결과: lip-05는 저fps에서도 놓치고(최대 머무름 1.3s, 알려진 미검출), lip-07 8.3s, lip-08 5.7s, nail-05 14.1s에 확정된다. 부정 → 습관 0, 교차 0, margin 실패 0.

**얼굴 미인식 이유 (`faceVisibility.ts`)** — 얼굴 없음이 `faceNotice.afterMs`(10초) 이상일 때만 이유 하나 반환:
| 우선순위 | 조건 | 이유 키 |
|---|---|---|
| 1 | `meta.cameraError` 있음 | `cameraUnavailable` |
| 2 | 밝기 < `faceNotice.blockedBrightness` | `cameraBlocked` |
| 3 | 밝기 < `faceNotice.darkBrightness` | `tooDark` |
| 4 | 마지막 얼굴 중심이 테두리 `faceNotice.edgeMargin` 안 | `outOfFrame` |
| 5 | 마지막 얼굴 너비 < `faceNotice.minFaceWidth` | `tooFar` |
| 6 | 그 밖 | `notDetected` |

### 4.4 이벤트와 알림 (`src/session`)
- `eventAssembler.pure.ts`: HabitState 흐름 → HabitEvent 시작/갱신/종료.
- `alertPolicy.pure.ts`: confirmed 진입 시 같은 습관의 마지막 알림 후 `alert.cooldownMs`(60초)가 지났으면 알림, 아니면 `alerted=false`로 기록만.
  - 유지 중 재알림(lesson 009, DEC-070): 같은 습관이 confirmed로 이어지는 동안에도 마지막 알림 뒤 쿨다운이 지날 때마다 다시 알린다(`eventAssembler`의 `repeat` 출력 → 감지 창이 `detector:alert`만 보냄). 세션 이벤트(통계 횟수)는 확정 진입 1회만 기록하고 `alerted`도 바꾸지 않는다.
  - 녹화 도구(개발 모드, lesson 009): 녹화 도구가 판정해 confirmed인 습관도 같은 정책(`confirmedAlerts`, 설정한 알림 간격, 재알림 포함)으로 `detector:alert`를 보낸다. 메인은 녹화 창에서 왔고 개발 모드이며 녹화 도구가 카메라를 쓰는 중일 때만 펫으로 넘긴다. 세션 기록은 하지 않는다(DEC-055로 세션이 멈춰 있음).
- 감지 창은 `detector:event`(시작·종료)와 `detector:alert`를 메인으로 보낸다. 메인은 세션에 기록하고 펫 창에 `pet:alert`를 보낸다.
- 발생 끝 시각(task-05, DEC-045): min(마지막 confirmed 프레임, confirmed가 아니게 된 첫 프레임 − `gapMs`), 시작보다 앞서지 않게. 정지·감지 습관 변경 때 감지 창은 열린 발생을 마지막 confirmed 프레임으로 닫아 보낸다. 메인 정지는 열린 이벤트를 정지 시각으로 먼저 닫아 저장하고, 뒤이어 온 종료 이벤트로 방금 끝난 세션(lastSession)의 같은 id 이벤트를 교정한다.
- 쿨다운 범위(task-05, DEC-048): 알림 정책은 감지 창이 살아 있는 동안 하나다. 정지·재시작·감지 습관 변경으로 초기화되지 않고, 앱을 다시 켜면 초기화된다.
- 오탐 표시(task-06, 개발 모드 "아니에요"): `sessionController.markFalsePositive(eventId)`가 진행 중 세션, 없으면 lastSession에서 그 id의 이벤트에 `falsePositive: true`를 붙이고 바로 저장한다(찾으면 true). 감지 창은 이 표시를 모르므로, 나중에 온 같은 id의 갱신·종료 이벤트에는 `onDetectorEvent`가 `keepFalsePositive`로 표시를 다시 붙인다(진행 중 세션·lastSession 어느 쪽에 표시돼 있어도). 그래서 오탐 이벤트는 늦게 끝나도 리포트에서 계속 빠진다(10장).

> **알려진 한계 (task-05 리뷰, 그대로 둠 — DEC-049)**
> - 정지 직후 즉시 재시작 경합: 정지 뒤 감지 창의 flush 종료 이벤트가 메인에 닿기 전에 새 세션이 시작되면, 그 이벤트가 새 세션에 upsert된다(`onDetectorEvent`가 진행 중 세션을 먼저 본다). 이전 세션은 정지 시각으로 닫힌 값이 남는다. 고치지 않는다(DEC-049). 고친다면: 이벤트 id가 진행 중 세션에 없고 lastSession에 있으면 lastSession으로 보내기.

---

## 5. 기준값 (`src/config/thresholds.ts`)

```ts
export const thresholds = {
  dwellMs: { chinRest: 10_000, nailBiting: 3_000, lipBiting: 3_000 },
  gapMs: 2_000,
  alert: { cooldownMs: 60_000, balloonMs: 5_000, maxStacked: 3, stackGapDip: 8 },
  talking: { windowMs: 1_000, jawOpenStdMin: 0.08 },
  perf: { minFps: 15, fpsWindowMs: 1_000 },
  camera: { width: 640, height: 480, brightnessSample: { width: 64, height: 36 }, brightnessIntervalMs: 1_000, framePollMs: 30 },
  model: { numFaces: 1, numHands: 2 },
  recorder: { countdownMs: 3_000, maxMs: 30_000, coordDecimals: 4, blendshapeDecimals: 3 },
  zones: { lipBand: 0.06, chinBelow: 0.25, sideBand: 0.15 /* 통과 범위 0.05~0.25 */,
          innerLineBand: 0.01 /* 통과 범위 0.005~0.013 (lesson 007 nail-04 이후, DEC-040 Note) */, boundaryMargin: 0.02 /* 집는 검지 끝 보류, 통과 범위 0.015~0.03, DEC-059 */ },
  motion: { windowMs: 1_000, minSamples: 3, reversalStep: 0.01 },
  smoothing: { kind: 'oneEuro', oneEuro: { minCutoffHz: 1, beta: 20, dCutoffHz: 1 }, ema: { alpha: 0.5 } },
  chinRest: { w: { baseInZone: 2, wristBelowChin: 1, fingersUp: 1, headTilt: 1, moveTogether: 1, tipOnly: -3 },
              scoreMatch: 4, scoreUncertain: 3, minTiltDeg: 5, maxHeadMotion: 0.05,
              fingersUpMaxDeg: 75, maxRelMotion: 0.02, tipMouthBand: 0.13,
              maxHeadMotionTogether: 0.2 /* 통과 범위 0.10 이상, DEC-054 */ },
  nail: { motionMin: 0.003, motionMax: 0.03, minReversals: 2 },
  lip: { noHandEnabled: false /* (a) 스위치, DEC-038 */, handNearMouth: 0.35, blendshapeMin: 0.5,
         pinchMax: 0.12 /* 통과 범위 0.10~0.18 */, motionMin: 0.003, motionMax: 0.03, minReversals: 2 },
  confidence: { atThreshold: 0.5 },
  faceNotice: { afterMs: 10_000, blockedBrightness: 0.03, darkBrightness: 0.15, edgeMargin: 0.05, minFaceWidth: 0.12 },
  pet: { windowDip: { width: 160, height: 320 }, petAreaDip: 120 /* DEC-050 */, clickMaxMoveDip: 5,
         layoutRevealTimeoutMs: 300 /* lesson 004 */ },
  report: { minDetectMinutes: 10, minCount: 3, prevSessionMinMinutes: 5, secondHabitMinRatio: 0.3, topN: 2, retentionDays: 30,
            weekDays: 7, sessionBucketMinutes: 5 /* task-06 */ },
  dev: { snapshotMs: 3_000 },
  session: { autosaveMs: 30_000 /* DEC-041 */ },
  fastFactor: 0.1,
} as const;
export function timing(fast: boolean) { /* FAST_SCALED_PATHS(dwellMs.*, alert.cooldownMs, alert.balloonMs, faceNotice.afterMs)에만 fastFactor 적용한 사본 반환 (DEC-033) */ }
```
초기값이다. 숫자는 이 파일에만 둔다. 조정은 가벼운 수정 절차(WORKFLOW 16).
- 예외(task-08, DEC-061): 대시보드의 색·모션 시간 같은 **화면 값**은 판정·동작값이 아니므로 이 파일에 넣지 않고 `src/windows/dashboard/theme.ts` 한 곳에 둔다(8.3.1). 크기·간격(DIP)은 지금처럼 CSS에 둔다. `?fast=1`은 화면 모션을 줄이지 않는다.
- `perf.fpsWindowMs`, `camera.*`, `model.*`, `recorder.*`는 판정 기준값이 아니라 동작값이지만, 숫자 규칙에 따라 이 파일에 둔다(task-02). `?fast=1`은 이 값들을 줄이지 않는다.
- `camera.framePollMs`: 숨김 창에서 rVFC가 멈출 때 다음 프레임을 확인하는 타이머 간격(4.1).
- `recorder`: 녹화 카운트다운, 최대 길이, 저장 시 좌표·blendshape 반올림 자릿수(9장).
- task-03에서 바뀌거나 추가된 값(근거와 스윕 범위는 `docs/reports/task-03.md`):
  - `chinRest.maxHeadMotion` 0.02 → 0.05: 자연스러운 작은 움직임을 놓치지 않도록(양성 유지 구간 p90 0.041).
  - `chinRest.tipMouthBand` 0.13(새 키): tipOnly 판정의 입 띠 너비(4.3).
  - `chinRest.fingersUpMaxDeg` 75(새 키): "손가락이 위를 향함" 각도.
  - `chinRest.maxRelMotion` 0.02(새 키): "머리와 손이 함께 움직임"의 상대 이동 상한.
  - `motion.minSamples` 3(새 키): 움직임 통계(흩어짐·방향 전환)를 내는 최소 표본 수.
  - `smoothing.*`(새 키): 보정 필터 종류와 파라미터(4.2, DEC-003). `ema`는 비교용.
- lesson 001에서 추가된 값:
  - `zones.sideBand` 0.15(새 키): 얼굴 옆선 띠 너비(4.2, DEC-036/037). 녹화 11개가 모두 맞는 범위는 0.05~0.25다. 양성 받침 거리 최대 0.107보다 0.04 넉넉하고, 0.25면 neg-scratching 머무름이 2.0s → 2.8s로 늘어난다.
- task-04에서 바뀌거나 추가된 값(근거와 분포는 `docs/reports/task-04.md`):
  - `lip.pinchMax` 0.08 → 0.12: 입술을 집으면 두 손끝 사이에 입술이 끼어 거리가 0이 되지 않는다(lip-03 집기 거리 p50 0.113). 녹화 통과 범위 0.10~0.18. 0.10 미만이면 lip-03을 놓치고, 0.20이면 nail-01이 입술로 확정된다. **아래 경계는 lip-03 녹화 하나로 정해졌다**(근거 약함, 4.3 알려진 위험).
  - `lip.motionMin`·`lip.motionMax`·`lip.minReversals`(새 키): 입술 (b) 집기 중점의 작은 반복 움직임(4.3). 현재 `nail.*`과 같은 값.
  - `lip.noHandEnabled` false(새 키): 입술 (a) 손 없이 깨물기 스위치(DEC-038). `handNearMouth`·`blendshapeMin`은 다시 켤 때를 위해 남긴다.
  - `motion.reversalStep` 0.01(새 키): 방향 전환을 셀 때 무시하는 떨림 크기(얼굴 너비, 4.2).
  - `confidence.atThreshold` 0.5(새 키): 손톱·입술 확신도에서 기준값과 딱 같은 값의 충족 정도(4.3 확신도).
  - `nail.*`은 값 그대로, 의미를 "흩어짐 ≤ motionMax 필수, 그 위에 흩어짐 ≥ motionMin 또는 방향 전환 ≥ minReversals/초"로 정했다(4.3 작은 반복 움직임). 녹화 실측(입 안 손끝 하나인 프레임의 흩어짐): 양성 p10 0.004~0.007, p50 0.007~0.013, 과자 먹기 p10 0.12.
- lesson 002에서 바뀌거나 추가된 값(근거와 시뮬레이션은 `docs/lessons/002-lip-pinch-held-as-nail.md`, DEC-040):
  - `zones.innerLineBand` 0.01(새 키): 안쪽 입술선 위로 보는 띠의 너비(4.3 경계선 공유 규칙). 손톱의 입 안 손끝은 깊이 ≥ 이 값, "손끝 하나"는 나머지 손끝이 선 바깥으로 이 값보다 멀리, ambiguous_mouth는 깊이 ≥ 이 값인 손끝이 있을 때. 녹화가 모두 맞는 통과 범위 0.005~0.0175의 가운데 값이다(lesson 007: nail-04를 넣으면 0.005~0.013, DEC-040 Note). 아래 경계는 lip-05(0.003이면 lip-05 놓침), 위 경계는 nail-03(0.02이면 엄지가 선 근처라 nail-03 놓침)으로 정해졌다. 실측: 손톱 match 프레임의 입 안 손끝 깊이 p50 손톱 녹화 0.026~0.032, 입술 녹화 0.004~0.012.
  - `zones.boundaryMargin` 0.02: 값은 그대로. **판정(손톱·통합기)에서는 빠지고** 9.2의 "손끝-입 안쪽 경계 margin" 신호 여유 테스트에만 쓴다. `tipNearInnerMouth`도 판정에 쓰지 않는다. (lesson 008에서 바뀜, 아래)
- lesson 008에서 바뀐 쓰임(근거와 시뮬레이션은 `docs/lessons/008-ghost-hand-nibbling-pinch.md`, DEC-059):
  - `zones.boundaryMargin` 0.02: 값은 그대로, **다시 판정에 쓴다**. 통합기 ambiguous_mouth 조건 3 "입술 집기 match ∧ 집는 손의 검지 끝 깊이 ≥ −`boundaryMargin`"(4.3)이다. 9.2의 "손끝-입 안쪽 경계 margin" 신호 테스트에도 계속 쓴다. `tipNearInnerMouth`(모든 손끝)는 여전히 판정에 쓰지 않는다.
  - 통과 범위 **0.015~0.03**: 아래 경계는 nail-04(0.01이면 nail-04 → 입술 머무름 2.2s로 교차 margin 실패, 0.015면 1.3s), 위 경계는 lip-08(0.04면 lip-08 놓침, 머무름 2.4s). 0.02는 범위 안의 기존 값이다. `zones.innerLineBand` × 0.5 / × 1.25에서도 결과가 같다.
  - 새 키는 없다(DEC-058의 손 중복 거르기도 숫자가 없다).
- task-05에서 추가된 값: `session.autosaveMs` 30000(새 키, DEC-041): 진행 중 세션 자동 저장 간격(7장). 동작값이며 `?fast=1`로 줄이지 않는다.
- task-06에서 추가된 값(동작값, `?fast=1`로 줄이지 않는다):
  - `report.weekDays` 7(새 키): "최근 7일" 탭이 포함하는 날짜 수(오늘 포함). 기간 = (오늘 − (weekDays − 1)일)의 자정 ~ now(10장 `rangeBounds`).
  - `report.sessionBucketMinutes` 5(새 키): 세션 상세 타임라인 한 칸의 길이(분, 10장 `sessionTimeline`).
- task-06 검수 반영(DEC-050)에서 추가된 값(동작값):
  - `pet.petAreaDip` 120(새 키): 펫 창 안에서 펫이 차지하는 띠의 높이(DIP, 창 너비 전체). 말풍선 자리 = `pet.windowDip.height − pet.petAreaDip`(200). 펫 CSS 크기(`.pet` 120×120)와 같아야 한다. CSS에는 이 숫자를 직접 쓰지 말고 React에서 style로 넘기거나, CSS를 바꾸면 이 값도 같이 바꾼다.
- lesson 004에서 추가된 값(동작값, `?fast=1`로 줄이지 않는다):
  - `pet.layoutRevealTimeoutMs` 300(새 키): 메인이 펫 창을 숨긴(opacity 0) 뒤 펫 창이 `pet:layoutApplied`로 답하지 않으면 이 시간(ms) 뒤에 강제로 다시 보인다(8.2 배치 handshake의 안전장치).
- lesson 006에서 추가된 값(근거는 `docs/lessons/006-chinrest-side-angle-missed.md`, DEC-054):
  - `chinRest.maxHeadMotionTogether` 0.2(새 키): 고른 받침 손이 moveTogether일 때 허용하는 머리 이동 상한(4.3 머리 정지). chinrest-05/06의 끊김 프레임(점수 충족·받침·moveTogether인데 머리 이동 > `maxHeadMotion`) 머리 이동 p90은 0.113 / 0.207이고, 부정 녹화에는 이런 프레임이 0이다. 통과 범위는 0.10 이상이다(0.10이면 chinrest-06이 10.1s로 아슬아슬). neg-drinking 머리 이동 0.391보다 작다.
- `motion.windowMs`, `talking.windowMs`, `gapMs`, `dev.snapshotMs`는 판정 결과를 바꾸므로 `?fast=1`로 줄이지 않는다.

---

## 6. IPC (`src/shared/ipc.ts`)

| 채널 | 방향 | payload | 용도 |
|---|---|---|---|
| `settings:get` / `settings:set` | dashboard·pet → main (invoke) | `Settings` / `Partial<Settings>` | 설정 읽기·쓰기 |
| `settings:changed` | main → 모든 창 | `Settings` | 변경 알림 |
| `session:start` / `session:stop` | dashboard → main (invoke) | – → `boolean` / – | 세션 시작·정지. start는 시작했으면 true, 이미 진행 중·감지 습관 0개·대시보드 외 창·**녹화 도구 카메라 사용 중**(DEC-055)이면 false (DEC-043) |
| `session:get` | 모든 앱 창 → main (invoke) | – → `SessionStatePayload` | 창을 연 직후 지금 상태 한 번 읽기 (DEC-043) |
| `session:state` | main → 모든 창 | `{ state: 'idle'|'loading'|'running'|'error', providerStatus, fps }` | 상태 표시 |
| `detector:control` | main → detector | `{ cmd: 'start'|'stop', habits: Habit[] }` | 감지 제어 |
| `detector:status` | detector → main (send) | `{ providerStatus, fps, sessionState? }` | 로딩·성능. 메인이 감지 창에서 온 마지막 값을 보관하고, 세션 중이면 `session:state`로 전달한다. `sessionState`가 있으면 state(loading/running/error)를 갱신, 없으면 유지. 세션이 없을 때 온 값은 상태를 바꾸지 않는다 (DEC-042) |
| `detector:event` | detector → main | `HabitEvent` | 발생 시작·갱신·종료 |
| `detector:alert` | detector → main | `{ eventId, habit, confidence }` | 알림 |
| `detector:faceNotice` | detector → main (send) → dashboard (push) | `FaceNoticeReason | null` | 얼굴 미인식 안내. 메인이 마지막 값을 보관하고 대시보드에 전달한다. 대시보드 페이지가 로드될 때마다(`did-finish-load`, `onDashboardLoaded`) 마지막 값을 한 번 보낸다(나중에 연 대시보드도 지금 안내를 받는다) |
| `pet:alert` | main → pet | `{ eventId, habit, confidence }` | 말풍선 |
| `pet:drag` | pet → main (send) | `{ phase: 'start'|'move'|'end', screenX, screenY }` | 창 이동. start에 **펫 위치**(펫 영역 왼쪽 위)·포인터를 기억하고, move·end마다 메인이 `placePet`(8.2)으로 창 위치와 말풍선 방향을 정해 `setContentBounds`(위치 + 160×320 크기)로 옮긴다. 포인터에 가장 가까운 디스플레이의 workArea로 제한(8.2). 방향이 바뀌면 창을 숨긴 채 옮기고 `pet:layout`을 보낸다(8.2 배치 handshake, lesson 004). 방향이 같으면 `setContentBounds`만 한다 |
| `pet:layout` | main → pet (push) | `{ placement: PetPlacement, seq: number }` (`'above'|'below'`, seq는 메인이 보낼 때마다 1씩 늘린다) | 말풍선 방향(DEC-050, 8.2). 메인이 펫 창 로드 때마다(`did-finish-load`) 지금 값을 한 번 보내고, 드래그로 **바뀔 때만** 다시 보낸다(복원 결과는 펫 창을 만들 때 정해져 로드 때 보내는 값에 들어간다). **보내기 전에 메인은 펫 창을 `setOpacity(0)`으로 숨긴다**(lesson 004, 순서는 8.2). preload는 이 채널을 처음부터 구독해 **마지막 값을 기억**하고, `api.pet.onLayout(cb)`는 기억한 값이 있으면 구독 즉시 `cb`를 한 번 부른 뒤 이후 값을 전달한다(React가 구독하기 전에 온 값을 놓치지 않게). 펫 창의 첫 렌더는 `api.pet.initialPlacement`(시작 인자 `PLACEMENT_ARG`, 1.1)로 그린다 |
| `pet:layoutApplied` | pet → main (send) | `{ seq: number, placement: PetPlacement }` | 펫 창이 받은 `pet:layout`의 배치를 그렸다는 답(lesson 004). 펫은 새 배치를 커밋한 뒤 `requestAnimationFrame` 2번 뒤에 보낸다. `placement`는 그 순간 펫 루트의 `data-placement`(검증·로그용). preload `api.pet.layoutApplied(payload)`. 메인은 **펫 창에서 온 것만** 받는다. **최신 seq**면 `setOpacity(1)`로 다시 보이고, 오래된 seq나 이미 처리한 seq(중복)는 무시한다. 숫자가 아닌 seq는 어떤 seq와도 같지 않게(NaN) 처리해 무시한다. 안전장치: 답이 없으면 `thresholds.pet.layoutRevealTimeoutMs`(300) 뒤 메인이 강제로 다시 보인다 |
| `pet:click` | pet → main | – | 대시보드 열기/포커스 |
| `pet:mouseRegion` | pet → main | `{ interactive: boolean }` | 클릭 통과 전환 |
| `devMode:get` | 모든 앱 창 → main (invoke) | – → `boolean` | 개발 모드(devMode, 1.1) 지금 값. 창을 연 직후 한 번 읽는다. 설치본은 늘 false |
| `devMode:set` | dashboard → main (invoke) | `boolean` → `boolean` | 스위치 켜기/끄기. 결과는 처리 뒤 devMode 값. 대시보드가 아닌 창에서 온 요청이면 바꾸지 않고 **지금 값을 그대로**(켜져 있으면 true) 돌려준다. 개발 실행이 아니면 `set(true)`도 꺼짐 그대로라 늘 false다. 값이 실제로 바뀌었을 때만 `devMode:changed`를 보낸다. 핸들러는 개발 실행과 상관없이 등록되고, preload의 `api.devMode.set`만 개발 실행에서 노출한다 |
| `devMode:changed` | main → 모든 창 (push) | `boolean` | 개발 모드 변경 알림(감지·펫·대시보드·녹화 창) |
| `dev:falsePositive` | pet → main (invoke) | `{ eventId, habit }` → `SaveFixtureResult` | 오탐 처리 + 스냅샷 저장(개발 모드 전용). 순서: `markFalsePositive`(4.4) → `dev:snapshot`으로 링 버퍼 받기 → `buildFalsePositiveFixture`(`src/dev/falsePositive.ts`) → `saveFalsePositiveFixture`(`fixtureStore.ts`, 같은 이름이면 덮어쓰지 않고 `exists`). 결과는 스냅샷 저장 결과다(펫이 아닌 창이거나 **devMode가 꺼져 있으면** `{ ok: false, error: 'notDev' }`, 이때 오탐 표시도 하지 않는다) |
| `dev:snapshot` | main → detector (push) / detector → main (send), **같은 채널 이름** | 요청 `{ requestId }` / 응답 `{ requestId, frames: Frame[] }` | 링 버퍼 3초(개발 모드 전용). Electron에는 메인 → 렌더러 invoke가 없어서 requestId로 요청과 응답을 짝짓는다(`SnapshotRequestPayload`/`SnapshotReplyPayload`). 감지 창이 없거나 응답 전에 destroyed되면 `[]`. **타임아웃은 없다**(알려진 한계 8.2). 응답은 감지 창에서 온 것만 받는다 |
| `dev:openRecorder` | dashboard → main (send) | – | 좌표 녹화 도구 창 열기 (개발 모드 전용) |
| `dev:recorderCamera` | recorder → main (invoke) | `{ inUse: boolean }`(`RecorderCameraRequest`) → `RecorderCameraPayload` | 녹화 도구 카메라·모델 시작(`true`: 진행 중 감지 세션을 멈춤)/끔(`false`) (DEC-055, 4.1). 결과는 바뀐 뒤 상태. 개발 실행에서만 등록·노출(preload `api.dev.recorderCamera(inUse)`, `DevApi.recorderCamera`). **녹화 창에서 온 것만** 처리하고 다른 창이면 지금 상태만 돌려준다. devMode가 꺼져 있으면 시작은 거부(지금 상태 반환)하고 끔은 받는다 |
| `recorder:get` | 모든 앱 창 → main (invoke) | – → `RecorderCameraPayload` | 녹화 도구 카메라 사용 상태. 창을 연 직후 한 번 읽는다(`api.recorder.get()`). 제한 없음 |
| `recorder:camera` | main → 모든 창 (push) | `RecorderCameraPayload = { inUse: boolean; stoppedSession: boolean }` | 상태가 바뀔 때만(`api.recorder.onChanged(cb)`). `inUse`: 녹화 도구가 카메라·모델을 쓰는 중(감지 시작 막힘). `stoppedSession`: 카메라를 시작하면서 진행 중이던 감지 세션을 멈췄음(카메라가 꺼지면 지움). 녹화 창이 `closed`되면(알림 없이 닫힘·devMode 꺼짐으로 닫힘 포함) 메인이 `cameraEnd`로 처리하고 알린다(`windows.ts` `onRecorderClosed`) |
| `dev:saveFixture` | recorder → main (invoke) | `Fixture` → `SaveFixtureResult` | 녹화 픽스처 저장 (개발 모드 전용, 9장). 결과 `{ ok: true, path, frames }` 또는 `{ ok: false, error: 'invalid'|'invalidName'|'exists'|'io'|'notDev', detail? }` |
| `report:get` | dashboard → main (invoke) | `{ range: 'today'|'7d' }` → `Session[]` | 리포트 원본. 기간의 날짜 파일들 + 진행 중 세션(`withCurrentSession`, 10장)에서 **기간 안에 시작한 세션**(`startedAt ≥ from`)만 준다. `range`가 `'7d'`가 아니면 `'today'`. 대시보드가 아닌 창이면 `[]` |
| `records:clear` | dashboard → main (invoke) | – | 전체 삭제: 세션 파일 전부 삭제(설정은 남김), 진행 중 세션의 이벤트를 비움(구간은 남김), lastSession도 비움 (DEC-047) |

preload는 채널마다 타입이 있는 함수만 노출한다(`api.settings.get()` 등). 임의 채널 send 함수를 노출하지 않는다.
- 메인은 보낸 창(`event.sender`)을 확인해 정해진 창에서 온 요청만 처리한다(pet:click·pet:drag·pet:mouseRegion·pet:layoutApplied·dev:falsePositive는 펫, detector:status·event·alert·faceNotice와 dev:snapshot 응답은 감지 창, session:start·stop·records:clear·report:get은 대시보드, settings:set은 대시보드·펫, dev:openRecorder·devMode:set은 대시보드, dev:saveFixture·dev:recorderCamera는 녹화 창). settings:get·session:get·devMode:get·recorder:get은 제한 없음.
- 개발 모드 관련 두 단계(DEC-051, 1.1):
  - **등록·노출은 개발 실행 기준**: 개발 실행이 아니면(설치본) `dev:openRecorder`, `dev:saveFixture`, `dev:recorderCamera`, `dev:falsePositive`, `dev:snapshot`(응답) 핸들러를 등록하지 않는다. `recorder:get`·`recorder:camera`와 `api.recorder`는 늘 있다(설치본에서는 늘 `{ inUse: false, stoppedSession: false }`). preload의 `api.dev`(`falsePositive`, `onSnapshotRequest` 포함)와 `api.devMode.set`도 개발 실행에서만 노출한다. `api.devMode.get`·`api.devMode.onChanged`는 늘 노출한다(설치본에서는 false만 온다).
  - **실제 동작은 devMode 기준**: 개발 실행이어도 devMode가 꺼져 있으면 메인은 `dev:falsePositive`·`dev:saveFixture`에 `{ ok: false, error: 'notDev' }`를 돌려주고(오탐 표시·파일 쓰기 없음), `dev:openRecorder`는 무시하며, `dev:snapshot` 요청을 보내지 않는다.
  - devMode가 꺼지면 메인은 열린 녹화 도구 창을 닫는다(`closeRecorder()`, `windows.ts`).
- 메인 IPC 핸들러의 devMode 검사는 `isDevModeOn()` 하나로 한다(창마다 따로 판단하지 않는다). `dev:falsePositive`·`dev:saveFixture`의 거부 결과는 `rejectUnlessDevMode(isDevModeOn())`(꺼져 있으면 `{ ok: false, error: 'notDev' }`, 켜져 있으면 `null` = 계속 진행)로 만든다.
- 메인 devMode 상태(`electron/main/devMode.ts`): `index.ts`가 앱 시작 때 `initDevMode(devBuild)`로 한 번 만들고, `ipc.ts`는 `getDevModeState()`로 같은 상태 객체(`DevModeState`: `devBuild`, `get()`, `set(on)`, `onChange(cb)`)를 받아 `devMode:get|set`을 처리한다. `onChange`에서 꺼짐이면 `closeRecorder()`를 부르고, `allWindows()`(`windows.ts`, 열려 있는 앱 창 전부)에 `devMode:changed`를 보낸다.
- `pet:drag`의 end에서 메인이 제한까지 적용한 **실제 펫 위치**(`{ x, y, displayId }`, 펫 영역 왼쪽 위)를 `setSettings({ petPosition })`으로 저장한다(8.2, DEC-050).

---

## 7. 저장 (`electron/main/store.ts`)
- 위치: `app.getPath('userData')/settings.json`, `.../sessions/YYYY-MM-DD.json`(그날 시작한 세션 배열, 날짜는 로컬 시각).
- 쓰기: `*.tmp`에 쓴 뒤 rename. 세션은 시작·이벤트 종료·구간 변경·정지 때 바로 저장, 진행 중에는 `session.autosaveMs`(30초)마다 마지막 저장 뒤 변경이 있을 때만 저장 (DEC-041).
- 앱 시작 시: 오늘을 포함해 `retentionDays`개 날짜보다 오래된 파일 삭제, `endedAt=null`인 세션은 마지막 이벤트 시각으로 닫음.
- 앱 종료(`before-quit`) 시 진행 중 세션을 정지 처리 후 저장.
- 기록 전체 삭제(`records:clear`): 6장 표와 DEC-047.
- 테스트용 userData 격리(DEC-046): 환경변수 `BHD_USER_DATA_DIR`가 있으면 ready 전에 `app.setPath('userData', …)`로 바꾼다. `app.isPackaged`면 무시한다. e2e가 실제 기록을 건드리지 않게 한다.

> **보관 기간 (task-05 후속, 해결)**: 앱 시작 정리는 "오늘 − (`retentionDays` − 1)일의 자정"보다 앞 날짜 파일을 지워서, 오늘을 포함해 정확히 `retentionDays`(30)개 날짜만 남긴다.
- 오탐 스냅샷(개발 모드): `<프로젝트 루트>/tests/fixtures/false-positives/<YYYYMMDD-HHmmss>-<habit>.json`(시각은 로컬), 픽스처 형식(9장) + `kind: 'false-positive'`, `label: { habit, expected: 'negative' }`. 녹화와 같은 반올림·t 0부터(`buildRecordedFixture` 재사용). 같은 이름이 있으면 덮어쓰지 않는다(`exists`).
- 오탐 표시 저장(task-06): "아니에요"로 표시한 이벤트는 그 세션 파일에 `falsePositive: true`로 바로 저장된다. 늦게 온 같은 id의 갱신·종료 이벤트도 표시를 유지한 채 저장된다(4.4 `keepFalsePositive`).

---

## 8. 창별 동작

### 8.1 감지 창
- `show: false`, `backgroundThrottling: false`. 세션 시작 명령을 받으면 웹캠·모델을 연다. 정지 시 카메라 트랙을 끄고 공급자 close.
- DOM 속성: `<body data-session-state="idle|loading|running|error">`, 습관별 `data-habit-state="<habit>:<verdict>"`(항목마다 `data-habit`, `data-confidence`도, `HabitStateView.tsx`).
- 개발 모드 판정 표시(task-03): 녹화 도구와 브라우저 하네스가 `habitPipeline`으로 판정을 돌려 **"판정 상태 (개발)"**와 습관별 `data-habit-state`를 보여 준다. 녹화 도구는 턱 괴기 점수·누적 머무름도 보여 준다. 알림·기록은 하지 않는다.
- 감지 창은 task-03에서 `data-habit-state` 자리(모두 none)만 있다. 세션 시작 명령으로 감지 루프 + 판정을 돌리는 실제 연결은 task-05.
- 링 버퍼(DEC-051): 감지 창은 `devMode:get`으로 시작값을 읽고 `devMode:changed`를 구독한다. devMode가 켜져 있을 때만 3초 링 버퍼를 만들어 프레임을 넣는다. 꺼지면 링 버퍼를 비우고 버린다(좌표가 메모리에 남지 않게). 켜진 뒤의 프레임부터 다시 쌓는다. `dev:snapshot` 요청이 devMode 꺼짐 상태에서 오면(경합) `frames: []`로 답한다.
- devMode 노출: 감지 세션(`createDetectorSession`)이 지금 devMode를 body `data-dev-mode="on|off"`로 노출한다(감지 창과 하네스 body 모두, 1.2). 세션을 만들 때 바로 `off`로 쓰고, 구독을 먼저 하고 `devMode:get`을 읽으며, get 응답 전에 `devMode:changed`가 왔으면 get 응답으로 덮지 않는다. 판정 단계에는 `dev: () => devMode`를 넘긴다(4.3).

### 8.2 펫 창
- 160×320 DIP, transparent, frame 없음, alwaysOnTop, skipTaskbar, resizable false, focusable false. 창 크기는 말풍선 방향과 상관없이 늘 같다(DEC-050).
- 레이아웃(DEC-050): 창 안은 **펫 영역**(창 너비 × `pet.petAreaDip` 120 DIP, 펫 SVG 약 120×120 DIP가 가운데)과 **말풍선 자리**(나머지 `pet.windowDip.height − pet.petAreaDip` = 200 DIP) 두 띠다.
  - `above`(normal): 말풍선 자리가 위, 펫 영역이 창 맨 아래. 지금까지의 레이아웃.
  - `below`(flipped): 펫 영역이 창 맨 위, 말풍선 자리가 그 아래.
  - 펫 창 루트(`data-testid="pet-view"`)에 `data-placement="above|below"`를 노출한다. 방향은 메인이 정해 `pet:layout`(6장)으로 알린다. 펫 창은 스스로 판단하지 않는다.
  - 펫 영역 DOM: `.pet-area`(`data-testid="pet-area"`)가 펫 버튼(`.pet`, `data-testid="pet"`)과 "DEV" 표시를 감싼다. 높이(`pet.petAreaDip`)는 `.pet-area`에, 버튼 크기(`petAreaDip` × `petAreaDip`)는 `.pet`에 React 인라인 style로 넘긴다(CSS에 숫자를 직접 쓰지 않는다, 5장 `petAreaDip` 설명).

**클릭 통과 (lesson 003)**
- 기본 `setIgnoreMouseEvents(true, { forward: true })`. 포인터 아래 요소가 `[data-interactive]` 안이면 `pet:mouseRegion { interactive: true }`, 아니면 false. 판정은 `document.elementFromPoint`/이벤트 target의 `closest('[data-interactive]')`다.
- **hit 영역은 칠해진 도형 기준이고 요소 박스가 아니다.**
  - 펫: 버튼(`.pet`)과 바깥 `<svg>`(`.pet-svg`)는 `pointer-events: none`. 캐릭터 도형(몸통·귀·배·눈 등)만 `pointer-events: visiblePainted`. 이벤트는 도형에서 버튼으로 버블링되므로 `onPointerDown`/`onClick`/`setPointerCapture`(버튼 `currentTarget`)는 그대로 쓴다. **(DEC-065 이후)**: 마리모 PNG로 바뀌어 hit 영역은 포즈별 투명 타원 5개(`.pet-hit-shape`, `pointer-events: fill`, 몸통·팔 둘·발 둘, `src/windows/pet/petPose.ts`의 `petHitShapes`)다. 새싹과 투명 여백은 통과.
  - **그림자(`.pet-shadow`)는 hit 대상이 아니다**(`pointer-events: none`). 그림자는 캐릭터가 아니다.
  - "DEV" 표시(아래)도 hit 대상이 아니다(`pointer-events: none`).
  - 말풍선(`.balloon`, 둥근 사각형)은 박스와 보이는 모양이 거의 같으므로 박스가 hit 영역이다. 말풍선 사이 간격, 말풍선 자리의 빈 곳, 말풍선 컨테이너(`.balloons`) 자체는 통과한다(컨테이너는 `pointer-events: none`, 말풍선만 `auto`).
  - 펫 영역의 빈 곳(버튼 박스의 네 모서리, 귀 사이, 몸통 양옆)은 통과한다.
- 드래그 중(포인터 캡처)에는 interactive를 유지한다.
- OS 수준 통과(뒤 창이 실제로 눌리는지)는 Playwright로 확인할 수 없어 사용자 검수 항목이다. 브라우저 hit test는 하네스 e2e로 확인한다(11장).

**드래그·클릭·위치**
- 드래그/클릭: pointerdown 위치 기록 → 이동 거리 < `clickMaxMoveDip`로 pointerup이면 클릭, 아니면 드래그. 드래그 중 메인이 창을 옮기고 end에 위치를 저장한다(6장 `pet:drag`).
- 위치 계산은 순수 함수(`electron/main/petPlacement.ts`, Electron import 없음)로 한다. 기준은 **펫 위치**(펫 영역 왼쪽 위, DIP)다. 창 위치는 펫 위치와 방향에서 나온다. 창 크기는 인자로 받지 않고 `thresholds.pet.windowDip`을 쓴다.
  - export 타입: `Point { x, y }`, `Size { width, height }`, `DisplayArea { id, workArea }`, `Placed { window: Point; placement: PetPlacement; pet: Point }`(창 위치, 말풍선 방향, 제한까지 적용한 실제 펫 위치).
  - `balloonAreaDip()`: 말풍선 자리 높이 = `windowDip.height − petAreaDip`(200). 아래 식의 "200"은 모두 이 값이다.
  - `clampToWorkArea(pos, size, workArea)`, `overlapArea(a, b)`: 보조 함수(창 자르기, 사각형 겹친 넓이).
  - `placementFor(petY, workArea)`: 펫 위 말풍선 자리(`windowDip.height − petAreaDip`)가 workArea 위쪽 안에 들어가면 `'above'`, 아니면 `'below'`. 식: `petY − (windowDip.height − petAreaDip) ≥ workArea.y` 이면 `'above'`.
  - `windowFromPet(pet, placement)`: `above`면 창 = (pet.x, pet.y − (windowDip.height − petAreaDip)), `below`면 창 = (pet.x, pet.y)(펫이 창 맨 위).
  - `petFromWindow(window, placement)`: `windowFromPet`의 반대. 메인은 드래그 start에 지금 창 위치와 지금 방향으로 시작 펫 위치를 구한다.
  - `placePet(pet, workArea) → Placed`: 방향을 정하고 → 창 위치를 만들고 → **창 전체를 workArea 안으로 자른다**(`clampToWorkArea`, 지금 규칙 그대로, 창이 workArea보다 크면 왼쪽·위를 맞춤) → 자른 창에서 실제 펫 위치를 다시 계산해 돌려준다.
  - 그래서 `above`면 창 위쪽이 workArea 위쪽 끝에 닿을 때 펫은 그보다 200 DIP 아래가 한계지만, `below`면 펫이 창 맨 위에 있으므로 **펫도 workArea 맨 위까지** 갈 수 있다. 아래쪽 끝은 두 방향 모두 창 아래가 workArea 아래에 닿을 때까지다.
  - 펫 위치가 경계를 지날 때 펫 자체는 포인터를 그대로 따라가고(펫 위치는 연속), 창만 200 DIP 옮겨지며 말풍선이 반대편으로 간다.
- 드래그 위치(`dragPosition(startPet, startPointer, pointer, workArea) → Placed`): 시작 **펫 위치** + (지금 포인터 − 시작 포인터)를 `placePet`에 넣는다. workArea는 **포인터에 가장 가까운 디스플레이**(`screen.getDisplayNearestPoint`)의 것. move·end마다 다시 계산하고, 방향이 바뀌면 창을 숨긴 채 옮기고 `pet:layout`을 보낸다(아래 **배치 handshake**). 저장 값은 `placePet`이 돌려준 실제 펫 위치 `{ x, y, displayId }`(DIP).
- 위치 복원(`restorePosition(saved: Point | null, displays: readonly DisplayArea[], fallbackWindow: Point) → Placed`, size 인자 없음): 저장 값이 없거나 저장된 펫 위치의 **펫 영역 사각형**(창 너비 × `petAreaDip`)이 어떤 디스플레이 workArea와도 겹치지 않으면 기본 위치(창 왼쪽 위 = `fallbackWindow`, 방향 `above`, 펫 = `petFromWindow(fallbackWindow, 'above')`). `fallbackWindow`는 메인이 `petDefaultPosition(주 디스플레이 workArea)`(`windowOptions.ts`, workArea 오른쪽 아래에 **창**이 여백 16 DIP로 붙는 자리)로 넘긴다. 겹치면 가장 많이 겹치는 디스플레이의 workArea로 `placePet`을 적용한다(방향 결정과 제한이 드래그와 같다). 복원 결과의 방향은 펫 창을 만들 때 `PLACEMENT_ARG`(1.1)로 넘기고, 펫 창 로드 때 `pet:layout`으로도 보낸다.
- 메인 연결(`electron/main/windows.ts`): `createPetWindow(saved)`가 `restorePosition`으로 창 위치와 방향을 정하고(지금 방향은 메인 모듈 변수), 펫 창을 `opacity: 0`으로 만들며(`petWindowOptions(preload, devBuild, position, placement)`, `additionalArguments`에 `PLACEMENT_ARG` + 방향), `did-finish-load`마다 배치 handshake를 한다. `movePet(payload)`가 `pet:drag`를 처리한다(start: `petFromWindow`로 시작 펫 위치, move·end: `dragPosition` → 방향이 같으면 `setContentBounds(위치 + windowDip)`, 방향이 바뀌면 배치 handshake(그 안에서 `setContentBounds`), end면 `{ ...placed.pet, displayId }` 반환).

**배치 handshake (lesson 004)**
- 원칙: **창 위치와 창 안 배치는 숨김 상태에서 함께 바꾼다.** 새 창 위치 + 옛 배치(펫이 200 DIP 어긋난 자리)가 화면에 보이지 않게 한다. 펫이 잠깐(한두 프레임, 최대 `layoutRevealTimeoutMs`) 사라지는 것은 허용한다.
- 언제: (1) 드래그로 방향이 바뀔 때, (2) 펫 페이지가 로드될 때마다(`did-finish-load`, 개발 중 새로고침 포함).
- 순서(메인 `hidePetAndSendLayout`, 펫 `PetView`):
  1. 메인: `win.setOpacity(0)`
  2. 메인: `setContentBounds(위치 + windowDip)` (드래그일 때만. 로드 때는 창을 옮기지 않는다)
  3. 메인: `pet:layout { placement, seq }` 보내기(새 seq), 안전장치 타이머(`thresholds.pet.layoutRevealTimeoutMs`) 시작. 이미 숨김 중이면 새 seq만 기다리고 타이머도 새로 건다
  4. 펫: 받은 `placement`로 렌더 → 커밋 뒤 `requestAnimationFrame` 2번(1번째는 다음 페인트 직전, 2번째는 그 페인트 뒤) → `pet:layoutApplied { seq, placement: 루트의 data-placement }`. 그 사이 더 새 `pet:layout`이 오면 이전 답은 취소한다(rAF 취소)
  5. 메인: 최신 seq의 applied면 타이머를 끄고 `win.setOpacity(1)`. 오래된 seq·중복 applied는 무시. 답이 없으면 타이머가 그 seq를 아직 기다리는 경우에만 `setOpacity(1)`(오래된 타이머는 무시)
- 숨김 중의 다른 드래그 이동도 그대로 반영한다(창만 움직이고 보이지 않는다).
- seq 상태는 순수 모듈 `electron/main/petLayoutGate.ts`(Electron import 없음)가 정한다. `LayoutGate { seq, pending: number | null }`(`pending`이 null이면 보이는 상태).
  - `initialGate()` → `{ seq: 0, pending: null }`. 펫 창을 만들 때마다 처음 상태로 되돌린다.
  - `beginLayout(gate)` → 다음 seq를 만들고 그 seq를 기다린다(`{ seq: seq + 1, pending: seq + 1 }`).
  - `layoutApplied(gate, seq) → GateStep { gate, reveal }`: `pending`과 같은 seq면 `reveal: true`와 `pending: null`, 아니면(오래된 seq, 이미 보임) 그대로 `reveal: false`.
  - `layoutTimeout(gate, seq)`: `layoutApplied`와 같은 규칙(그 seq를 아직 기다리면 다시 보임).
  - `isHidden(gate)`: `pending !== null`.
- 시작 시(첫 렌더):
  - 펫 창을 `opacity: 0`으로 만든다. **`show: false`는 쓰지 않는다**: 숨긴 창에서는 `requestAnimationFrame`이 멈춰 applied를 보낼 수 없다.
  - 펫 렌더러의 첫 상태는 `api.pet.initialPlacement`(1.1 `PLACEMENT_ARG`)다. `pet:layout`을 받기 전(seq 없음)에는 applied를 보내지 않는다.
  - 로드가 끝나면 위 순서(창 이동 없음)로 handshake를 거친 뒤 보인다.
- DOM: 펫 루트에 `data-initial-placement="above|below"`(첫 렌더 방향 = `api.pet.initialPlacement`, 이후 바뀌지 않음)를 노출한다. `data-placement`는 지금 방향이다.
- 순서 로그(개발 실행 전용, 테스트용): 11.2.

**말풍선** (순수 로직 `src/windows/pet/balloonModel.ts`)
  - 일반 실행(DEC-016): 말풍선 1개. 표시 중 새 알림 → 줄 추가, 표시 시간 재시작. 줄 순서는 도착 순. **같은 습관이 다시 오면 줄을 늘리지 않고 그 줄만 갱신**한다(이벤트 id·확신도, 자리는 그대로, task-06). "일반 실행"은 devMode 꺼짐을 뜻한다(개발 실행 + 스위치 꺼짐 포함, DEC-051).
  - 개발 모드(DEC-030, devMode 켬): 습관마다 1개, 최대 3개, 간격 8 DIP. `balloonModel`이 돌려주는 목록 순서는 confidence 내림차순(같으면 먼저 온 것이 앞)이고 방향과 상관없이 같다. 같은 습관이 다시 오면 그 말풍선 갱신(확신도·이벤트·표시 시간) 후 다시 정렬. 새 습관이 와서 `maxStacked`(3)를 넘으면 **가장 먼저 온 말풍선(order가 가장 작은 것)을 뺀다**(새로 온 것은 남긴다, task-06). 말풍선마다 타이머·hover 유지. "아니에요" 버튼 → 그 말풍선을 바로 닫고(`dismiss`) `dev:falsePositive`(응답을 기다리지 않음, 결과는 콘솔 로그).
  - 방향별 배치(DEC-050):
    - `above`: 말풍선을 펫 바로 위부터 위로 쌓는다. 화면 위에서 아래로 목록 순서(확신도 높은 것이 맨 위, DEC-030 그대로). 꼬리는 **펫에 가장 가까운 말풍선**(맨 아래)에 붙고 아래(펫 쪽)를 향한다.
    - `below`: 말풍선을 펫 바로 아래부터 아래로 쌓는다. **확신도가 높은 말풍선이 펫에 가장 가깝게**(펫 쪽부터 내림차순) 온다. 펫이 위에 있으므로 화면 위에서 아래로도 목록 순서와 같다. 꼬리는 펫에 가장 가까운 말풍선(맨 위)에 붙고 **위**(펫 쪽)를 향한다.
    - 일반 실행의 말풍선 1개도 같은 규칙(위/아래, 꼬리 방향)을 따른다.
    - 말풍선이 떠 있는 동안 방향이 바뀌면 말풍선 상태(목록·타이머·hover)는 그대로 두고 배치만 바꾼다.
  - devMode가 바뀌면(`devMode:changed`) 떠 있는 말풍선을 모두 지우고(`emptyBalloons`) 새 모드로 시작한다(일반 ↔ 개발 모양이 섞이지 않게).
  - hover(DEC-020): 마우스를 올린 말풍선은 사라지지 않는다. **마우스를 떼면 그때부터 표시 시간(`balloonMs`)을 다시 센다**(`setHover`, task-06).
  - DOM: 루트 `data-balloon-count`, `data-placement`, `data-initial-placement`(위 배치 handshake), `data-dev="true|false"`(**devMode** 값, 개발 실행 여부가 아님), 말풍선마다 `data-habit`, `data-confidence`. 꼬리가 붙은 말풍선은 `data-tail="down|up"`.
- **"DEV" 표시**(DEC-051): devMode가 켜져 있으면 펫 영역에 작은 "DEV" 글자 표시(`data-testid="dev-badge"`)를 붙인다. 꺼져 있으면 요소를 그리지 않는다. 문구 "DEV"는 `advice.ts`에 둔다. hit 대상이 아니다. 펫 창은 `devMode:get`으로 시작값을 읽고 `devMode:changed`를 구독한다(`useDevMode`, 아래 8.3).

> **알려진 한계 (task-06, 그대로 둠)**
> - "아니에요"의 `dev:snapshot` 요청에는 타임아웃이 없다. 감지 창이 살아 있는데 응답하지 않으면 `dev:falsePositive`가 끝나지 않는다(감지 창이 없거나 destroyed되면 빈 프레임으로 끝난다).
> - 링 버퍼 프레임이 0개면(예: 감지를 한 번도 돌리지 않음) 픽스처 검증이 실패해 저장은 `invalid`로 실패하지만, 그 전에 한 오탐 표시(`markFalsePositive`)는 남는다.
> - 파일 이름이 초 단위(`<YYYYMMDD-HHmmss>-<habit>`)라 같은 초에 같은 습관으로 두 번 누르면 두 번째는 `exists`로 저장되지 않는다(오탐 표시는 됨).
> - 배율이 다른 모니터 여러 대에서 드래그하면, 디스플레이 경계에서 DIP 좌표 변환 차이로 창 위치가 튈 수 있다.
>
> **알려진 한계 (lesson 004)**
> - opacity 0(숨김) 동안 드래그 입력(포인터 캡처)이 끊기지 않는지는 실제 마우스로 확인하지 않았다. e2e는 `pet:drag`를 직접 보내므로 확인할 수 없다(사용자 검수 항목).
> - 경계에서 빠르게 왕복하면 방향이 바뀔 때마다 새 seq로 다시 숨기므로, 숨김 시간이 길어진다(왕복하는 동안 펫이 계속 안 보일 수 있다).
- 펫 캐릭터 (DEC-065): 사용자가 만든 마리모 PNG 3장(`src/windows/pet/images/marimo-idle|greet|alert.png`, 원본 `assets/pet/기본·인사·주의.png`를 공통 495×495로 자름). 포즈 우선순위 alert(말풍선 표시 중) > greet(클릭·드래그 중과 뗀 뒤 600ms) > idle, `data-pet-pose`. 전환은 세 장을 겹친 crossfade 220ms + greet 들썩·alert 튀어오름·idle 복귀(값은 `petPose.ts`의 `petMotion`), reduced-motion이면 즉시 교체.

### 8.2.1 펫 배경 효과 (task-09, FR-23, DEC-067)
- 범위: 펫 이미지 외곽 빛(CSS `filter`)과 바닥 그림자만. 기포·숨쉬기·마우스 반응 등 움직임 없음. 판정·감지·펫 위치·드래그·포즈 전환은 그대로.
- 값은 `src/config/petEffects.ts` 한 곳(아래 표 값 그대로). 선택지 이름(자동 / 밝은 배경 / 어두운 배경)과 설명 문구는 `src/content/advice.ts`.

| 효과 | 외곽 빛 (`filter`) | 바닥 그림자 |
|---|---|---|
| light | `drop-shadow(0 0 1.5px rgba(255,255,255,0.9)) drop-shadow(0 2px 4px rgba(0,0,0,0.25))` | 있음: `rgba(0,0,0,0.28)`, blur 2px, 펫 너비의 70%, 높이 6px |
| dark | `drop-shadow(0 0 5px rgba(166,215,133,0.6)) drop-shadow(0 2px 4px rgba(0,0,0,0.5))` | 없음 |

- task-11(DEC-069, 사용자 요청)에서 그림자 값을 줄였다(이전: drop-shadow `0 4px 8px`, 바닥 그림자 blur 4px·높이 10px). 근거: 펫 영역 120 DIP에서 idle 발바닥 = 458/495 = 92.5% = 111 DIP → 창 아래 여백 9 DIP. drop-shadow 아래 끝 ≈ 오프셋 2 + blur 4 = 6 DIP, 바닥 그림자 아래 끝 ≈ 높이/2 3 + blur×2 4 = 7 DIP, 둘 다 9 이하. 배율(8.2.2)을 곱하면 여백도 같은 비율이라 모든 배율에서 들어간다.

- 초록 배경(green: light와 같은 filter, 바닥 그림자 `rgba(0,0,0,0.45)`)은 보류(시간 부족, 사용자 결정 2026-12-14). 이번에는 만들지 않는다.

- 타입: `PetEffectPreference = 'auto' | 'light' | 'dark'`, `PetEffect = 'light' | 'dark'`, `Settings.petEffect?: PetEffectPreference`(없으면 `'auto'`).
- 순수 함수 `resolvePetEffect(pref: PetEffectPreference, osDark: boolean): PetEffect` — `src/shared/petEffect.ts`(Electron·브라우저 API import 금지, `src/config/petEffects.ts`와 타입만 import). auto → osDark ? dark : light, 나머지는 그대로.
- 흐름: 메인이 `settings.petEffect` + `nativeTheme.shouldUseDarkColors`로 `resolvePetEffect`를 불러 펫 창에 IPC로 보낸다(시작 시, 설정 변경 시, `nativeTheme.on('updated')` 시 — 자동일 때 OS 테마 변경을 바로 반영). 대시보드는 기존 settings 저장 IPC로 `petEffect`를 바꾼다.
- 펫 창 루트 DOM: `data-pet-effect="light|dark"`. 대시보드 선택 UI는 task-11부터 "펫 설정" 패널 안(8.2.2)으로 옮긴다. 옵션 테스트 id `pet-effect-option-auto|light|dark`는 유지, 드롭다운 `pet-effect-select`는 없앤다.
- 창 크기: 외곽 빛(최대 5px)·그림자(아래 2px + blur 4px)·바닥 그림자(높이 6px + blur 2px, 배율 1 기준이며 배율을 곱한다, 8.2.2)가 120 DIP 창 안에서 잘리면 창 여백만 늘린다. 이미지 크기·화면상 펫 위치·클릭 통과 도형(DEC-050)·말풍선 기준점은 바뀌지 않게 한다(창 원점이 바뀌면 같은 양만큼 보정).

### 8.2.2 펫 설정 (task-11, FR-24, DEC-069)
- **UI**: 대시보드의 기존 "펫 배경 효과" 드롭다운 자리에 "펫 설정" 버튼(개발 모드 알약과 같은 모양, `data-testid="pet-settings-button"`, `aria-expanded`). 누르면 마리모 톤 카드 팝오버(`pet-settings-panel`, `role="dialog"`)가 버튼 아래에 열린다. 바깥 클릭·Esc로 닫힘. 항목:
  1. 배경 효과: 자동 / 밝은 / 어두운 (세그먼트, `pet-effect-option-*`, 동작은 8.2.1 그대로)
  2. 크기: `<input type="range">` 80~160, 20 단위(80/100/120/140/160, DEC-070), 기본 100, 값 표시 "100%"(`pet-scale-slider`)
  3. 알림 간격: 1분 / 5분 / 10분 / 30분 (세그먼트, `alert-interval-option-60000|300000|600000|1800000`, DEC-070)
  4. 움직임: 가만히 / 돌아다니기 (세그먼트, `pet-motion-option-still|wander`)
  - 문구는 `advice.ts`, 색·간격은 대시보드 토큰(8.3.1). reduced-motion 규칙(NFR-22) 그대로.
- **Settings 추가**(모두 선택적, 없으면 기본값): `petScale?: number`(0.8~1.6), `alertIntervalMs?: number`, `petMotion?: 'still' | 'wander'`. `version`은 1 그대로.
- **기준값** (`thresholds.ts`, 5장에 추가):
  - `pet.scale: { min: 0.8, max: 1.6, step: 0.2, default: 1 }` (DEC-070: 0.1 → 0.2)
  - `alert.intervalOptionsMs: [60_000, 300_000, 600_000, 1_800_000]`, 기본은 `alert.cooldownMs`(60_000). 예전 선택지(30초·3분) 저장값은 무효 → 기본 1분 (DEC-070)
  - `pet.wander: { speedDipPerSec, tickMs, maxDtMs, walkMinMs, walkMaxMs, pauseMinMs, pauseMaxMs }` — 20 DIP/s, 16ms, 한 틱 최대 100ms, 3000~8000ms 걷기, 1500~4000ms 멈춤 (DEC-070 검수 반영 2·3)
- **순수 함수** (Electron·브라우저 API import 금지, unit 테스트):
  - `normalizePetScale(v: unknown): number` — 숫자가 아니면 기본, min~max로 자르고 가장 가까운 step 구간으로(같은 거리면 위쪽: 0.9 → 1.0, 1.3 → 1.4).
  - `petGeometry(scale) → { windowDip: Size; petAreaDip: number; balloonAreaDip: number }` — `petAreaDip = round(120×s)`, `windowDip.width = max(160, round(160×s))`, `balloonAreaDip = 200`(고정), `windowDip.height = petAreaDip + 200`. 펫 영역은 창 너비 가운데(펫 정사각형 가로 위치 = (창 너비 − petAreaDip)/2).
  - `electron/main/petPlacement.ts`의 함수들은 `thresholds.pet.windowDip` 대신 `petGeometry` 결과를 인자로 받는다(`placementFor`, `windowFromPet`, `petFromWindow`, `placePet`, `dragPosition`, `restorePosition`, `petDefaultPosition`). 배율 1이면 지금 결과와 같아야 한다(기존 unit 그대로 통과).
  - `rescalePet(pet: Point, from: Geometry, to: Geometry, workArea) → Placed` — 펫 영역 아래 가운데를 고정하고 새 크기로 `placePet`.
  - `alertCooldownMs(intervalMs: unknown, fast: boolean): number` — 선택지에 있으면 그 값, 아니면 `alert.cooldownMs`. fast면 1/10(기존 규칙).
  - `nextWander(state, dtMs, bounds, rand: () => number) → WanderState` (`src/shared/petWander.ts`) — `state = { x, dir: -1|1, phase: 'walk'|'pause', remainingMs }`, `bounds = { minX, maxX }`(펫 창이 workArea 안에 있는 x 범위). walk면 x += dir×speed×dt, 끝에 닿으면 그 끝에 맞추고 방향을 바꾸고 pause로. remainingMs가 0 이하가 되면 phase를 바꾸고 새 길이를 `rand`로 min~max에서 고른다(pause → walk일 때 방향도 `rand`로). x는 항상 bounds 안.
- **배율 흐름**: 슬라이더 `input` → 구간 값이 실제로 바뀔 때만 `pet:previewScale`(저장 안 함, 메인이 창 크기·위치를 다시 계산해 바로 반영) / `change` → 저장된 값과 다를 때만 기존 settings 저장 IPC로 `petScale` 저장(DEC-070). 메인은 `rescalePet` → `setContentBounds`, 방향이 바뀌면 배치 handshake(8.2). 펫 창에는 `pet:geometry { scale, petAreaDip }`로 알리고, 펫 창은 펫 영역·이미지·hit SVG(viewBox 0~100이라 자동)·그림자 px(× scale)를 그 값으로 그린다. 말풍선 글자·말풍선 자리 200 DIP는 그대로.
- **알림 간격 흐름**: 감지 창이 settings에서 `alertIntervalMs`를 읽고(시작 시·변경 시) `alertCooldownMs`로 쿨다운을 정한다. 판정기·머무름·확신도는 바꾸지 않는다.
- **돌아다니기 흐름** (메인): `petMotion === 'wander'`이면 `tickMs`마다 `nextWander` → x만 바꿔 `setContentBounds`(y·방향 그대로). bounds는 펫이 있는 디스플레이의 workArea(기본 위치가 주 모니터 작업 표시줄 바로 위라 기본은 아래쪽을 따라 걷는다). 멈춤 조건: 드래그 중(`pet:drag` start~end), 말풍선 표시 중(펫 창이 `pet:busy { balloon: boolean }`을 보냄, 말풍선 개수 0 ↔ 1+ 바뀔 때만). 드래그 end 뒤에는 놓은 위치에서 새 상태(`phase: 'pause'`)로 이어간다. 대시보드가 숨겨지거나 감지가 꺼져도 걷기는 계속한다.
- **위치 저장**: 걷는 틱마다 저장하지 않는다. 저장은 드래그 end(기존)와 wander → still 전환 때 한 번. 다시 실행하면 저장된 위치에서 시작한다.
- **펫 창 DOM**: 루트에 `data-pet-scale="0.8"~"1.6"`(소수 한 자리 문자열), `data-pet-motion="still|wander"`, `data-pet-facing="left|right"`(DEC-070).
- **포즈와 걷기 모션 (DEC-070)**: 포즈는 순수 함수 `petPose({ balloonCount, greeting, motion, walking })`(`src/windows/pet/petPose.ts`).
  - 우선순위: 말풍선 → `alert`. 누르고 있음·드래그(뗀 뒤 greetHoldMs 포함) → 가만히 `greet`(인사), 돌아다니기 `stand`(서있는자세). 그 밖: 가만히 `idle`, 돌아다니기 걷는 중 `walk`, 멈춘 동안 `stand`.
  - 메인은 걷는 중·방향이 바뀔 때만 `pet:walk { walking, dir }`(메인 → 펫)를 보낸다(멈춤·가만히 전환·창 다시 로드 때 포함).
  - 그림: `assets/pet/서있는자세.png`·`왼쪽으로걸어감.png`(794×1123)를 기존 세 장과 같은 방식(배율 없이 495×495 자르기, 기존 자리 (150,265), 새 두 장은 발이 잘리지 않게 (150,270))으로 `marimo-stand.png`, `marimo-walk-*.png`로 만든다. 포즈 간 크기 맞춤(`petPoseBody`)에 stand·walk 추가.
  - walk = 왼쪽으로걸어감을 부위 레이어 5장(몸통+새싹, 뒤팔, 앞팔, 뒷다리, 앞다리, 같은 495 캔버스)으로 나눈 것. 몸통 원(중심 (239,261), 반지름 160 px, 가장자리 3 px 전환) 마스크로 나눈다. 뒤팔·다리 레이어는 몸통 바깥 픽셀만 담고, 관절 쪽 안쪽 연장(최대 20 px)은 팔다리 자기 가장자리 픽셀을 반사해 채워 몸통 레이어 아래에 숨긴다(몸통 털을 쓰지 않음). 앞팔(그림 오른쪽, 몸 위에 겹쳐 그려짐)은 팔 타원 윤곽만 몸통 위 레이어로 자르고, 앞팔이 빠진 몸통 자리는 좌우 대칭 자리 털로 덮어 경계를 섞는다(검수 반영 2).
  - 모션: CSS keyframes. 팔·다리는 관절(어깨·엉덩이, `walkJoints`)을 transform-origin으로 ±각도 회전, 팔과 다리는 반대 위상(뒤팔↔앞다리 같은 위상), 몸은 걸음마다 위아래(bob). 값은 `petMotion.walk { periodMs: 1100, armDeg: 12, legDeg: 14, bobDip: 3 }`, 이동 속도 `pet.wander.speedDipPerSec` 20, 틱 16ms(실제 경과 시간, 한 틱 최대 100ms, 반올림 위치가 바뀔 때만 창 이동, 검수 반영 3). 오른쪽으로 걸을 때 레이어 묶음과 hit 타원을 좌우 반전. reduced-motion이면 흔들기·bob 끔.
- **범위 밖**: 말풍선 크기 배율, 여러 모니터 넘나들기, 판정·감지.

### 8.3 대시보드 창
일반 창(약 960×720 DIP). 펫 클릭 시 열기, 이미 열려 있으면 `show()` + `focus()`. 첫 실행이면 자동으로 열고 `firstRunDone=true`.

위에서 아래 순서:
1. **상태 바**: 모델 상태(로딩 중/준비됨/감지 중/정지/오류/CPU 사용 중), fps, 시작·정지 버튼, 얼굴 미인식 안내 1줄, **개발 모드 스위치**(DEC-051).
   - 스위치는 개발 실행(`api.devBuild`)일 때만 그린다. 설치본에는 요소 자체가 없다.
   - DOM: `data-testid="dev-mode-switch"`(체크박스 또는 `role="switch"`, 접근 가능한 이름은 `advice.ts`의 문구 "개발 모드"), 상태는 `data-dev-mode="on|off"`. 기본 `off`(앱을 켤 때마다, 저장 안 함).
   - 바꾸면 `devMode:set`을 부르고, 화면 값은 응답과 `devMode:changed`로 받은 값으로 정한다(낙관적 갱신 안 함).
   - 펫·대시보드는 공용 훅 `useDevMode(api) → [on, set]`(`src/windows/useDevMode.ts`)을 쓴다. 시작값 false, `devMode:changed`를 먼저 구독한 뒤 `devMode:get`을 읽고, get 응답 전에 변경 알림이 왔으면 get 응답으로 덮지 않는다. `set(next)`는 `api.devMode.set?.(next)`의 응답으로만 화면 값을 바꾼다(`set`이 없는 설치본에서는 아무것도 하지 않는다).
   - 좌표 녹화 도구 버튼(`dev:openRecorder`)은 devMode가 켜져 있을 때만 보인다.
   - 세션 중에도 바꿀 수 있다. 세션·판정·기록에는 영향이 없다(말풍선 모양, 링 버퍼, "아니에요"만 바뀐다).
   - **녹화 중 감지 시작 막기 (DEC-055, 4.1, `SessionControls.tsx`)**: 녹화 도구 카메라 상태(`RecorderCameraPayload`, 6장)는 `recorder:camera`를 먼저 구독한 뒤 `recorder:get`으로 읽는다(나중에 연 대시보드도 지금 값을 받는다). 시작값은 `{ inUse: false, stoppedSession: false }`.
     - `inUse`이면 시작 버튼을 비활성화하고 이유 1줄 `data-testid="recorder-blocks-start"`(`dashboardText.recorderBlocksStart`)를 보여 준다. 녹화 도구가 카메라를 끄거나 창을 닫으면 버튼만 다시 활성화된다(감지는 자동으로 켜지지 않음).
     - `stoppedSession`이면 녹화 도구가 감지를 멈췄다는 1줄 `data-testid="recorder-stopped"`(`dashboardText.recorderStoppedSession`)를 보여 준다. 이 안내는 **녹화 도구 카메라가 꺼질 때 지운다**. 카메라를 쓰는 동안에는 감지를 시작할 수 없으므로 다음 감지 시작보다 늘 먼저다.
     - 두 안내는 조건이 거짓이면 `hidden`이다(요소는 남음).
     - 상태 바 DOM: `data-recorder-camera="in-use|off"`, `data-recorder-stopped="true|false"`(e2e가 sleep 없이 기다리는 속성).
2. **감지 모드**: 전체/선택 라디오, 선택 시 습관 체크박스 3개. 선택 0개면 시작 버튼 비활성 + 안내. 세션 중 변경 즉시 반영(새 구간).
3. **오늘 현황**: 습관별 오늘 횟수 카드 3개(감지하지 않은 습관은 "감지 안 함" 표시). "감지 안 함"은 그날 기록이 아니라 **현재 설정**(`effectiveHabits(detectionMode, selectedHabits)`, 설정을 읽기 전에는 3개 모두 감지)으로 정한다(`TodayCards.tsx`, task-06). DOM: `data-testid="today-<habit>"`, `data-count`, `data-detecting`.
4. **리포트**: 기간 탭(오늘/최근 7일). 습관별 횟수·총 지속 시간·1회 평균 막대 차트와 표(시간당 횟수 포함, 감지 시간 0이면 "감지 안 함"), 시간대 타임라인(0~23시 1시간 막대, 습관별 색). 오늘 세션 목록(최근 것 먼저) → 선택하면 `report.sessionBucketMinutes`(5분) 단위 타임라인. **시간대 타임라인과 세션 목록은 탭과 상관없이 오늘 기준**이고(`todayData`), 탭은 표·막대 차트의 기간만 바꾼다(`ReportPanel.tsx`, task-06).
5. **해결 방법 제안**: 10장 규칙. 아래에 면책 문구(`AdvicePanel.tsx`, task-07).
   - 리포트 기간 탭을 따른다: `range`와 같은 기간의 리포트 데이터(오늘 = `todayData`, 최근 7일 = 7일 데이터)로 `buildAdvice(data.sessions, range, data.now)`를 부른다. 리포트를 다시 읽을 때 같이 다시 계산된다.
   - DOM:
     - 영역 `data-testid="advice"`: `data-range="today|7d"`, `data-state="loading|empty|ready"`(데이터 읽기 전 `loading`, 제안 0개 `empty`, 그 밖 `ready`), `data-count`(제안 습관 수). `empty`이면 `adviceText.noHabits` 문구.
     - 습관마다 `data-testid="advice-<habit>"`: `data-personalized="true|false"`. 안에 맞춤일 때만 `data-testid="advice-custom"`(목록, 제목 `customHeading`), 항상 `data-testid="advice-general"`(목록 2개, 제목 `generalHeading`), 맞춤이 아닐 때만 `data-testid="advice-more"`.
     - 면책 `data-testid="disclaimer"`: 영역 맨 아래, 상태와 상관없이 항상 표시.
6. **기록 전체 삭제** 버튼(확인 단계는 앱 안 확인, 브라우저 confirm 사용 안 함). task-08 B2부터 확인은 모달(`<dialog>`), B3부터 완료 알림은 토스트(8.3.1).

리포트 다시 읽기(task-06, `useReport.ts`): 대시보드는 `report:get`으로 오늘·최근 7일 두 기간을 늘 함께 읽는다. 다시 읽는 때: 처음 열 때, 기간 탭 변경, `session:state` 알림을 받을 때(감지 중에는 fps 갱신마다 약 1초 간격), 창 포커스(`focus`), 기록 삭제 직후. 리포트 계산의 now는 읽은 시각(`Date.now()`)이다. 이벤트·세션 변경을 따로 알리는 push 채널은 없다.

### 8.3.1 디자인·테마 (task-08, FR-22, NFR-22, DEC-061, DEC-062)

> **현재 기준 (DEC-066, 2026-12-14)**: 이 절의 테마 선택(시스템/다크/라이트, `resolveTheme`, `theme-control`, 라이트 토큰)과 토큰 표는 **대체되었다**. 지금 대시보드는 사용자 목업 `docs/design/marimo-tone/Dashboard.dc.html` 한 가지 디자인이고, 값은 `src/windows/dashboard/theme.ts`가 기준이다(1400×960 디자인 크기, zoom 맞춤 `data-scale`, Noto Sans KR 번들, 습관 색 #8FCB7A/#E8C07D/#F2A6A6, 오늘 현황 `today-vs-yesterday`). 아래 내용 중 모션(B1~B3), 모달·토스트, reduced-motion, 두 화면(home/report) 구조는 유지된다.

> **구현 반영 (task-08, 2026-12-14)**: 아래 표의 토큰 이름은 CSS 변수로 kebab-case로 쓴다(`--surface2`, `--text-muted`, `--accent-text`, `--on-accent`, `--habit-chin-rest` 등, 모션은 `--motion-segment`/`--motion-modal`/`--motion-toast-in`/`--motion-toast-out`, 거리 `--modal-rise`는 `--motion-*` 밖). `dashboardMotion`에는 이번 범위(B1~B3) 값만 둔다. `themeStyle(tokens, motion, reduced)` 인자 3개. reduce에서 토스트는 움직임만 0이고 유지 2s는 같다. 감지 모드·오늘 현황 줄은 flex-wrap(약 696 DIP보다 좁으면 세로). 상태 카드 안내 줄은 CSS `order`로 첫 줄 아래(DOM 순서 유지). **검수 반영**: 테마 세그먼트 2칸(다크/라이트, 'system' = 미선택 → OS 따름). 토큰 값은 theme.ts가 기준(다크 = Figma 실측, 라이트 = 연두·ink 중심 재구성, 새 토큰 textMuted2 = 카드 안 요소 위 보조 글자). 모양 값 `dashboardShape`(막대 4, 토스트 아래 24)·`dashboardMotion.toastRiseDip`(16). 글꼴 'Pretendard' 우선, 번들은 사용자 승인 후. 토스트 위치·거리는 검수 반영 때 `theme.ts`로 옮겼다. **검수 반영 2**: 간격은 `theme.ts`의 `dashboardSpacing` → `--space-*` 변수(4의 배수 단위, 키트 카드 패딩·요소 간격 24·세그먼트 안쪽 3을 따르고 페이지 여백 32·카드 사이 24로 축소). 카드 바깥 2.5px 테두리만 두고 카드 안 요소 테두리는 없앤다(구분은 면 색·간격, 포커스 링은 유지). 해결 방법 제안의 습관 표시는 기호 `◼`(advice.ts `adviceText.habitMark`, 본문 글자색 고정). 오늘 현황 습관 이름은 본문 글자색. 시작·정지 버튼과 상태 알약은 같은 굵기 `--weight-status`(600). 시간대 차트는 폭 100%(최대 860), 막대 차트 3개 각 256. **검수 반영 3 (DEC-064)**: 대시보드는 기본 화면(`home-view`)과 리포트 화면(`report-view`) 두 화면이고 루트에 `data-dashboard-view="home|report"`. 이동 버튼 `open-report`·`back-home`. 기본 화면은 Figma Cover 레이아웃(docs/design/dashboard-reference.md "Cover 레이아웃 실측")을 `fluidDip()` clamp로 줄여 쓴다. 새 토큰 `card`(칸 배경). 습관 색은 민트·하늘·라일락(다크 #86E5C2/#4A9BE6/#C3A8FF, 라이트 #1A7F60/#2563B0/#A06CE0). 문구 `homeText`. **검수 반영 4**: 앱 표시 이름 "Mo’ Steady"(advice.ts `appTitle`, 창 제목 포함; package.json·저장소 이름은 그대로). 기본 화면 제목 두 줄 "Mo’" / "Steady"(연두), 설명 "마리모처럼 천천히, 더 꾸준히 자라나는 AI 습관 케어 펫", 기존 감지 설명은 감지 모드 칸 안(`modeDescription`). 상태 줄 = [시작/정지] → "모델 상태 : " + 상태 알약 → fps (같은 높이·굵기). 개발 모드는 테마 세그먼트 아래 오른쪽 정렬 토글 스위치(투명 checkbox role=switch, 같은 testid). **검수 반영 5**: 개발 모드는 알약 토글 버튼(꺼짐 surface2·흰 글자, 켜짐 연두·ink·점). 대시보드 창 기본 화면은 테마·개발 모드 영역을 오른쪽 위에 띄우고(흐름에서 뺌) 본문을 창 전체 높이 정가운데에. 두 열 아래 공통 하단 줄: 왼쪽 녹화 도구(개발 모드), 오른쪽 리포트 보기(같은 줄). 마리모 포즈별 정렬 보정 `petPoseAlign`(idle 기준 몸통 위·아래·가로 중심 일치, hit 타원도 같은 보정). 한국어 줄바꿈 keep-all.
참고: `docs/design/dashboard-reference.md`(키트의 색 근사값·배치·모션 값). **문구·아이콘·레이아웃을 복제하지 않는다.** 펫·감지·녹화 도구 창은 범위 밖이다(바뀌지 않음). 위 1~6번의 기능과 DOM은 그대로 두고 모양과 배치만 바꾼다.

구분: **A = 필수**, **B = 미룰 수 있음**(번호가 우선순위). B를 어디까지 할지는 task 시작 때 사용자가 정한다(task-08 문서).

**배치 (A)**: 한 페이지 세로 스크롤, 카드 그리드. 최상위 탭은 쓰지 않는다(DEC-062).
> **DEC-070 (task-11 검수 반영)**: 기본 화면 상태 칸은 안내 줄(cameraHint, `status-hint`)이 위, 그 아래 [감지 시작/정지] + 모델 상태 줄(같은 row-gap). 녹화·얼굴 미인식 알림 줄은 그 아래.
```
┌ 헤더: 제목 h1(대시보드 창만) ························ 테마 [시스템 | 다크 | 라이트] ┐
├ 상태 카드(전체 폭): 모델 상태 알약 · fps · [감지 시작/정지] · (개발) 개발 모드 스위치   │
│    cameraHint 1줄 / 녹화 안내 2줄(hidden 규칙 그대로) / 얼굴 미인식 안내                │
├ 감지 모드 카드(좁은 열) ──┬── 오늘 현황 카드(넓은 열, 습관 카드 3개)                  │
├ 리포트 카드(전체 폭): 제목 + 기간 세그먼트 [오늘 | 최근 7일] / 표 / 지표 차트 3개 /     │
│    오늘 시간대별 / 오늘 세션 칩 → 고르면 세션 상세                                     │
├ 해결 방법 카드(전체 폭): 습관 항목들 + 면책                                            │
├ 기록 관리 줄: [기록 전체 삭제]   (개발 모드) [좌표 녹화 도구 열기]                     │
└ (떠 있음) 토스트: 화면 아래 가운데                                                     ┘
```
- DOM 순서와 화면 위→아래 순서는 지금과 같다: 상태 → 감지 모드 → 오늘 현황 → 리포트 → 해결 방법(+면책) → 기록 삭제. 감지 모드와 오늘 현황만 한 줄에 나란히 두고, 루트 콘텐츠 폭이 좁으면(약 720 DIP 미만) 세로로 쌓는다.
- 리포트와 해결 방법은 각각 전체 폭이고 해결 방법이 리포트 **아래**다(e2e가 상자 위치를 비교한다).
- 카드: 둥근 모서리 약 14 DIP, 그림자 없이 `surface` 밝기로 층을 나눈다. 카드 사이 간격 일정(약 16 DIP). 카드 제목은 굵게. 강조 숫자(오늘 현황 횟수 등)는 `accentText`, 습관 구분은 습관 색 점/막대.
- 상태 카드: 모델 상태를 알약(pill)으로. running이면 `accent` 면 + `onAccent` 글자, loading은 `surface2`, error는 `danger` 면 + `onDanger`. 지금의 상태 바 배경색 바꾸기(`.status-bar[data-session-state=…]`)는 이 알약으로 대신한다. 시작 버튼은 `accent` 면(주 동작), 정지는 `danger` 면.
- 선택 감지 습관 3개는 칩 모양(A): `<label>` 칩 안에 **진짜 체크박스를 보이게** 둔다(`appearance` 변경은 가능하지만 크기 0·투명·화면 밖 숨기기는 금지, e2e `.check()`가 눌러야 한다). 선택된 칩은 `accent` 면. 전체/선택 라디오도 진짜 라디오를 보이게 두고 `accent-color` 토큰을 쓴다.
- 대시보드 창(`main[data-testid='dashboard']`)은 페이지 전체(여백 포함)가 테마 배경이다(흰 테두리 없음). 브라우저 하네스에서는 대시보드 루트 상자만 테마를 입는다(펫·감지 표시는 그대로).
- 지표 차트 3개(270 DIP)와 타임라인(860 DIP) 크기는 그대로 두고, 960 DIP 창에서 가로 스크롤이 생기지 않게 카드 안쪽 여백을 맞춘다.
- 글꼴은 지금(`'Segoe UI', 'Malgun Gothic'`) 그대로. 글꼴 파일을 추가하지 않는다.

**컴포넌트 선택 (DEC-062)**
| 키트 컴포넌트 | 결정 | 어디에 | 근거 | 구분 |
|---|---|---|---|---|
| 탭(최상위) | 안 씀 | – | 주 용도는 상태·오늘 현황을 한눈에 보고 바로 시작/정지. 탭은 한 번 더 누르게 하고, 해결 방법이 리포트 기간을 따르는 관계(5번)를 가린다. 기존 e2e도 한 화면 동시 표시를 전제 | – |
| 세그먼트 | 씀 | 리포트 기간(오늘/최근 7일), 테마 선택 | 같은 데이터를 다른 기간으로 보기 = 키트 쓰임 그대로. 지금의 알약 탭을 바꾼다 | 모양 A, 선택 배경 이동 B1 |
| 모달 | 씀 | 기록 전체 삭제 확인 | 되돌릴 수 없는 삭제를 화면 가운데에서 한 번 더 확인. 네이티브 `<dialog>` `showModal()`로 포커스 가두기·Esc·딤을 새 의존성 없이 | B2 |
| 토스트 | 씀 | 기록 삭제 완료 | 짧은 결과 알림 = 키트 쓰임. 테마 변경은 화면이 바로 바뀌므로 토스트 없음 | B3 |
| 칩 | 씀 | 선택 감지 습관 | 여러 개 선택 = 키트 쓰임 | 모양 A, 채움·체크 모션 B4 |
| 배지 | 선택 | 오늘 현황 숫자가 바뀔 때 살짝 커짐 | 감지 중 새 확정을 알아채기 쉬움 | B5 |
| 아코디언 | 추천 안 함 | (하게 되면) 해결 방법 습관 항목, **기본 펼침** | 제안은 최대 2개, 항목당 5~6줄이라 접을 이유가 적다. 기본 접힘이면 맞춤 제안을 놓친다 | B6 |
| 스낵바(실행취소) | 안 씀 | – | 기록 삭제는 파일을 바로 지워 되돌릴 수 없다(DEC-047) | – |
| 툴팁 | 안 씀 | – | 아이콘만 있는 버튼이 없다. Recharts 툴팁은 색만 테마로 | – |
| 스켈레톤 | 안 씀 | – | 리포트는 로컬 IPC로 거의 바로 읽힌다. 다시 읽는 동안에는 이전 값을 유지한다 | – |
| 차트 막대 높이 애니메이션 | 안 씀 | – | 감지 중 약 1초마다 다시 읽어 막대가 계속 다시 움직인다. `isAnimationActive={false}` 유지 | – |

**테마 선택과 저장 (A, DEC-061)**
- 선택값은 `Settings.theme`(3장). 해석은 순수 함수 `resolveTheme(pref: ThemePreference, systemDark: boolean): 'dark' | 'light'`(`theme.ts`): `system`이면 `systemDark`, 아니면 pref 그대로.
- `systemDark`는 `matchMedia('(prefers-color-scheme: dark)')`이고 `change`를 구독한다(앱을 켠 채 Windows 앱 모드를 바꾸면 system일 때 바로 따름). 메인은 `nativeTheme.themeSource`를 바꾸지 않는다.
- 저장은 기존 `settings:set({ theme })`(새 IPC 없음). 화면 값은 SessionControls의 `update`와 같은 규칙: 로컬에 바로(낙관적으로) 반영하고, 응답이나 `settings:changed` 값으로 확정, 요청 번호로 늦게 온 이전 응답은 무시, 실패하면 `settings:get`으로 되돌린다.
- 설정을 읽기 전 첫 그림은 `system` 기준이다.
- 훅 `useTheme(api)`(`useTheme.ts`)가 `{ pref, setPref, theme, tokens, reducedMotion }`을 돌려준다. 루트가 한 번 부르고, 차트 등 하위 컴포넌트는 React context로 `tokens`를 받는다(훅을 여러 번 불러 구독을 늘리지 않는다).

**토큰 (A)**: `theme.ts`의 `themeTokens: Record<'dark' | 'light', ThemeTokens>`가 **유일한 색 정의**다.
- 대시보드 루트가 `themeStyle(tokens, motion)`(순수 함수, 토큰 → `{ '--bg': '#111113', … }`)을 React 인라인 style로 넣는다. `dashboard.css`는 `var(--…)`만 쓰고 색 hex·rgb를 직접 쓰지 않는다(하네스 전용 `.harness-*` 줄은 예외). CSP는 이미 `style-src 'unsafe-inline'`을 허용한다(DEC-034).
- Recharts는 SVG 속성에 `var()`를 쓸 수 없으므로 같은 `tokens` 객체의 값을 props로 넘긴다(막대 `fill`, `CartesianGrid` stroke, 축 tick 색, `Tooltip`의 `contentStyle`·`labelStyle`·`itemStyle`, `cursor`, `Legend` 글자색). prop 이름은 설치된 recharts 타입 정의로 확인한다(WORKFLOW 27).
- 지금의 `habitColors.ts`는 토큰의 `habit` 항목으로 옮긴다(파일은 지우거나 토큰을 다시 내보내기만 한다). 습관 색은 두 테마에서 따로 정한다.
- 루트 요소에 `color-scheme: dark | light`를 준다(스크롤바·체크박스·`<dialog>` 기본 색이 맞게).
- 시작값(키트 근사값 기준. 아래 대비 테스트를 통과하는 범위에서 generator가 조정할 수 있고, 검수 후 조정은 가벼운 수정):

| 토큰 | 쓰임 | dark | light |
|---|---|---|---|
| `bg` | 페이지 배경 | #111113 | #F5F6F2 |
| `surface` | 카드 | #1C1C1F | #FFFFFF |
| `surface2` | 카드 안 요소(표 머리, 세그먼트 바탕, 칩, 세션 칩) | #2A2A2E | #ECEEE8 |
| `border` | 필요한 곳의 1px 선(표 줄, 모달 카드) | #3A3A3F | #D9DCD3 |
| `text` | 본문·제목 | #F2F2F2 | #16161A |
| `textMuted` | 보조 문구, 표 머리, 축 글자 | #A0A0A6 | #5C5F57 |
| `accent` | 연두 **면**(선택 세그먼트, 칩 채움, running 알약, 시작 버튼) | #C8F06A | #C8F06A |
| `onAccent` | accent 면 위 글자 | #111113 | #16161A |
| `accentText` | 글자 강조(오늘 현황 숫자, 선택된 텍스트 강조) | #C8F06A | #4F6B00 |
| `accentBorder` | 선택 상태 테두리, 포커스 링 | #C8F06A | #4F6B00 |
| `danger` | 정지·삭제 확인 버튼 면 | #FF6B5A | #B3412F |
| `onDanger` | danger 면 위 글자 | #111113 | #FFFFFF |
| `dangerText` | "기록 전체 삭제" 같은 글자 버튼, 경고 글자 | #FF8A7A | #B3412F |
| `warnBg` / `warnText` | 얼굴 미인식·녹화 안내 | #3A3016 / #F5D48A | #FFF3D6 / #7A4B00 |
| `overlay` | 모달 딤 | rgba(0, 0, 0, 0.6) | rgba(22, 22, 26, 0.4) |
| `chartGrid` | 차트 격자선 | #3A3A3F | #D9DCD3 |
| `habit.chinRest` / `nailBiting` / `lipBiting` | 습관 색(차트 막대, 점) | #F2B84B / #6FA0F0 / #F07A93 | #B7791F / #3D6DB8 / #B8475F |

- **연두 글자 금지(라이트)**: CSS에서 `color: var(--accent)`를 쓰지 않는다(글자 강조는 늘 `--accent-text`). 다크에서는 `accentText`가 연두라 결과적으로 키트처럼 연두 숫자가 된다.
- **선택 상태는 색 면만으로 나타내지 않는다**: 선택된 세그먼트·칩은 `accent` 면 + `accentBorder` 테두리(또는 굵은 글자)를 함께 쓴다. 라이트에서 연두 면은 흰 카드와 대비가 낮기 때문이다(NFR-22의 3:1은 `accentBorder`가 맡는다).
- 포커스: `:focus-visible`에 `accentBorder` 2 DIP 외곽선. 마우스 클릭에는 보이지 않는다.

**대비 (A, NFR-22)**: `contrastRatio(a, b)`(`theme.ts`, WCAG 상대 휘도 공식, `#RRGGBB`만)로 unit 테스트한다. 두 테마 모두:
- 4.5 이상: `text`/`bg`, `text`/`surface`, `text`/`surface2`, `textMuted`/`surface`, `textMuted`/`surface2`, `accentText`/`bg`, `accentText`/`surface`, `onAccent`/`accent`, `onDanger`/`danger`, `dangerText`/`surface`, `warnText`/`warnBg`
- 3 이상: `accentBorder`/`bg`, `accentBorder`/`surface`, 습관 색 3개 각각/`surface`
- 라이트: `accentText` ≠ `accent`, `contrastRatio(accent, surface)` < 3(연두가 흰 바탕 글자로는 못 쓴다는 것을 테스트로 남김)

**모션 (B, DEC-062)**: 값은 `theme.ts`의 `dashboardMotion` 한 곳. 루트 인라인 style의 CSS 변수(`--motion-segment` 등, ms 단위 문자열)로 넣고 CSS는 변수만 쓴다. JS 타이머(토스트)도 같은 객체를 읽는다.

| 이름 | 값 | easing | 쓰임 | 구분 |
|---|---|---|---|---|
| `segmentMs` | 350 | ease-in-out | 세그먼트 선택 배경(thumb)이 옆으로 이동. 칸 너비가 같은 세그먼트에서 `transform: translateX(칸 번호 × 100%)` | B1 |
| `modalMs` / `modalRiseDip` | 300 / 12 | ease-out | 모달: 딤 페이드 + 카드가 12 DIP 아래에서 올라오며 페이드인. 닫힘은 모션 없이 바로 | B2 |
| `toastInMs` / `toastHoldMs` / `toastOutMs` | 350 / 2000 / 250 | ease-out / – / ease-in | 토스트: 아래에서 올라옴 → 유지 → 페이드아웃 후 제거. 키트는 유지 1.4s지만 한국어 문장을 읽을 시간으로 2s(가벼운 수정 대상) | B3 |
| `fastMs` | 200 | ease-out | 칩 채움·체크, 버튼 hover 색 전환 | B4 |
| `badgePopMs` / `badgePopScale` | 200 / 1.08 | ease-out | 오늘 현황 숫자가 바뀔 때 살짝 커졌다 돌아옴(같은 값으로 다시 그릴 때는 안 함) | B5 |
| `accordionMs` | 350 | ease-in-out | 아코디언 펼침 + 아이콘 45° 회전 | B6 |

- **reduced motion (A)**: `matchMedia('(prefers-reduced-motion: reduce)')`를 구독해 루트 `data-motion="reduce|full"`. `reduce`면 `themeStyle`이 모든 `--motion-*` 값을 `0ms`로 넣는다. CSS에도 안전장치로 `@media (prefers-reduced-motion: reduce)`에서 대시보드 루트 아래 transition·animation을 끈다. 토스트는 reduce에서도 보였다가 유지 시간 뒤 사라진다(움직임만 없음).
- 토스트·모달의 열림/닫힘은 React 상태와 타이머로 정하고 `transitionend`/`animationend`에 기대지 않는다(0ms면 이벤트가 오지 않을 수 있다).
- 테마를 바꿀 때 색 전환 애니메이션은 넣지 않는다(바로 바뀜).

**모달 (B2)**: `ClearRecords.tsx`
- "기록 전체 삭제"(`records-clear`) → `<dialog data-testid="records-clear-dialog">`를 `showModal()`로 연다. 안: 제목(`reportText.clear`), 설명(`reportText.clearConfirm`), `records-clear-cancel`(처음 포커스, 안전한 쪽), `records-clear-confirm`(`danger`).
- Esc(`cancel` 이벤트)와 취소는 닫고 아무것도 지우지 않는다. 배경 클릭으로는 닫지 않는다. 처리 중(busy)에는 두 버튼 비활성.
- 확인 성공 → 닫고 `data-cleared="true"`(지금 규칙 그대로, 다음 `records-clear` 클릭 때 false) → 토스트(B3). 실패는 지금처럼 콘솔 로그, 모달은 열린 채.
- B2를 하지 않으면 지금의 인라인 확인을 테마 색만 입혀 둔다.

**토스트 (B3)**: `Toast.tsx`
- `data-testid="toast"`, `role="status"`, 화면 아래 가운데 `position: fixed`, **`pointer-events: none`**(아래 버튼 클릭을 막지 않는다. e2e가 바로 다음 버튼을 누른다).
- 지금 쓰는 곳은 기록 삭제 완료(`reportText.cleared`) 하나. 떠 있는 동안 새 토스트가 오면 내용을 바꾸고 유지 시간을 다시 센다. 사라지면 요소를 제거한다.
- 지금의 인라인 `.clear-done` 문구는 토스트로 옮긴다(B3를 하지 않으면 그대로 둔다).

**DOM (A, 테스트가 기다리는 속성)**
- 대시보드 루트: `DashboardContent`가 맨 바깥에 `<div className="dash" data-testid="dashboard-root" data-theme="dark|light" data-theme-pref="system|dark|light" data-motion="full|reduce">`를 그린다. 대시보드 창과 하네스 모두 이 요소가 있다.
- `DashboardContent`는 선택 prop `title`(있으면 헤더에 h1)과 `footer`(기록 관리 줄 옆에 붙일 요소)를 받는다. `DashboardApp`은 `title={appTitle}`, `footer`로 녹화 도구 버튼을 넘긴다. 하네스는 넘기지 않는다(하네스에 h1이 둘 생기지 않게). 대시보드 창의 h1은 지금처럼 하나이고 글자는 `appTitle`이다.
- 테마 세그먼트: `role="radiogroup"`(`aria-label` = `themeText.label`) `data-testid="theme-control"` `data-theme-pref`. 버튼 3개 `role="radio"` `aria-checked` `data-testid="theme-option-system|dark|light"`.
- 리포트 기간 세그먼트: 지금 `role="tablist"`/`role="tab"`/`aria-selected`/`data-testid="report-tab-today|7d"`를 그대로 둔다. B1의 이동 배경은 `data-testid="report-range-thumb"`(장식, `aria-hidden`).
- 문구는 모두 `advice.ts`: 새로 `themeText = { label: '화면 테마', system: '시스템', dark: '다크', light: '라이트' }`. 모달·토스트는 기존 `reportText.clear`·`clearConfirm`·`clearYes`·`clearNo`·`cleared`를 쓴다.

**유지 목록 (e2e가 기대는 것, 바꾸지 않는다)**
| 어디 | 지킬 것 |
|---|---|
| 대시보드 창 | `main[data-testid="dashboard"]`, h1 하나(글자 `appTitle`) |
| 상태 | `status-bar`의 `data-session-state`·`data-provider-status`·`data-fps`·`data-recorder-camera`·`data-recorder-stopped`. `session-start`/`session-stop`(둘 중 하나만 그림, 비활성 규칙 그대로). `dev-mode-switch`(개발 실행에서만, 클릭 가능한 체크박스, `data-dev-mode`). `open-recorder`(devMode에서만). `recorder-blocks-start`·`recorder-stopped`·`face-notice`(`hidden` 규칙, `data-face-notice`) |
| 감지 모드 | `detection-mode`의 `data-mode`, `mode-all`·`mode-selected`(라디오 `.check()`), `habit-check-<habit>`(체크박스 `.check()`/`.uncheck()`, 보이고 가려지지 않음), `select-hint`(선택 0개일 때만 존재) |
| 오늘 현황 | `today-<habit>`의 `data-count`·`data-detecting` |
| 리포트 | `report`의 `data-range`·`data-total`, `report-tab-today`·`report-tab-7d`(클릭), `report-<habit>`의 `data-count`·`data-total-ms`·`data-avg-ms`, `chart-count`·`chart-total`·`chart-avg`, `chart-hourly`(안에 보이는 `svg`), `session-list`·`session-item`(`data-count`)·`chart-session` |
| 해결 방법 | `advice`의 `data-range`·`data-state`·`data-count`, 글자 `adviceText.noHabits`, `advice-<habit>`의 `data-personalized`, `advice-general`의 `li` 글자, `advice-more` 글자, `advice-custom`, `disclaimer`(보이고 글자 `disclaimer`). 위치: `advice-<habit>` 상자 위 ≥ `report` 상자 아래, `disclaimer` 위 ≥ 항목 상자 아래 |
| 기록 삭제 | `clear-records`의 `data-cleared`, `records-clear`·`records-clear-confirm`·`records-clear-cancel`(클릭) |
| 하네스 | `main[data-testid="harness"]`, body `data-*` 전부, 펫 DOM(`pet-view` 등)은 대시보드 루트 밖이고 테마를 입지 않는다 |
- 떠 있는 요소(토스트, 닫힌 모달)는 위 요소의 클릭을 가리면 안 된다.

**알려진 한계 (task-08)**
- 창 제목 표시줄(Windows 기본 테두리)은 OS 앱 모드 색을 따른다. 앱 테마를 OS와 다르게 고르면 제목 표시줄만 다른 색이다(DEC-061).
- 대시보드 창을 열 때 설정을 읽기 전 첫 그림은 system 기준이라, 저장값이 OS와 다르면 아주 잠깐 반대 색이 보일 수 있다. 창 바탕색도 아직 흰색 기본값이다. 줄이려면 B7: 메인이 대시보드 창을 만들 때 저장된 theme(system이면 `nativeTheme.shouldUseDarkColors`, 읽기만)로 `backgroundColor`를 `bg` 토큰 값으로 준다(`theme.ts`의 토큰을 import, 메인은 DOM 없음).

### 8.4 좌표 녹화 도구 창 (개발 모드, `src/dev/recorder`)
- 대시보드의 녹화 도구 버튼(devMode 켬)으로 연다. 자기 창에서 웹캠과 Face·Hand 모델을 따로 열고 4.1 루프로 좌표를 받아 9장 형식으로 저장한다. 판정 표시는 8.1 "판정 상태 (개발)".
- **감지 세션과 동시 실행 금지 (DEC-055, 4.1)**:
  - "카메라·모델 시작"을 누르면 `api.dev.recorderCamera(true)`(`dev:recorderCamera`, 6장)로 알린다. 메인은 감지 세션이 진행 중이면 대시보드 정지와 같은 경로로 멈추고(세션 기록 닫기, 감지 창 카메라·공급자 close) `recorder:camera`로 대시보드에 알린다(8.3).
  - 응답의 `stoppedSession`이 참이면 녹화 도구 화면에 1줄 `data-testid="recorder-stopped-session"`(`devText.recorder.stoppedSession`)을 보여 준다.
  - 카메라를 끄면 `api.dev.recorderCamera(false)`로 알린다. 창을 닫을 때는 창이 알리지 않는다. 메인이 녹화 창 `closed`(destroy, devMode 꺼짐으로 닫힘(6장 `closeRecorder()`), 렌더러 종료 포함)에서 사용 끝(`cameraEnd`)으로 처리한다(`windows.ts` `onRecorderClosed`). 메인은 대시보드 시작 버튼만 다시 풀고 감지를 다시 켜지 않는다.
- 상태 줄: 공급자 상태(GPU/CPU), 처리 fps, 손 격프레임 중이면 `handsEveryOther` 문구(`advice.ts`).
- 녹화 메모에 적을 것(lesson 007 Prevention 3): 화면 각도·자세, 손. 저장 파일에는 손을 재사용한 프레임에 `meta.handsReused: true`가 들어간다(9장).

---

## 9. 픽스처 형식

```json
{
  "version": 1,
  "name": "recorded/chinrest-01",
  "kind": "synthetic | recorded | false-positive",
  "label": { "habit": "chinRest | nailBiting | lipBiting | null", "expected": "positive | negative" },
  "note": "왼손으로 왼쪽 턱 받침, 15초",
  "fps": 15,
  "frames": [ /* Frame[] (3장), t는 0부터 */ ]
}
```
- 타입: `Fixture`, `FixtureLabel`, `FIXTURE_VERSION`은 `src/shared/types.ts`.
- 검증·직렬화: `src/shared/fixtureFormat.ts`(순수). 메인의 녹화 저장(`electron/main/fixtureStore.ts`)과 `tests/fixtures/load.ts`가 같이 쓴다. 검증 항목: version, 필수 필드, kind·label 값, positive면 habit 필수, fps > 0, 프레임 비어 있지 않음, 얼굴 478점·손 21점·손 최대 2개, matrix null 또는 16개, t는 0부터 단조 증가.
- **손 재사용 표시 (DEC-056)**: 프레임 `meta.handsReused`(선택, 3장·4.1)로 저장한다. 녹화 도구는 `meta`를 그대로 저장한다. 선택 필드라 `version`은 1 그대로이고, 표시가 없는 예전 녹화는 모든 프레임을 새 관측으로 본다. 검증(`fixtureFormat.ts`)은 값이 있으면 boolean인지만 본다. Mock 공급자는 `meta`를 그대로 내보내 4.2·4.3 규칙이 재생에서도 적용된다.
  - 표시 없이 찍힌 저fps 녹화(chinrest-07·08, nail-04)는 **표시를 채워 넣지 않는다**(표시 없음 = 새 관측). 재사용 프레임의 손 좌표가 직전과 같지만 좌표 비교로 재사용을 추측하지 않는다(4.1). 이 세 녹화는 다시 다운샘플하지도 않는다(9.2).
- 저장 형식: 머리 필드는 들여쓰기, **프레임마다 한 줄**(git diff를 읽기 쉽게).
- 녹화 저장 값: 좌표(랜드마크·행렬)는 소수 `recorder.coordDecimals`(4)자리, blendshape·밝기는 `recorder.blendshapeDecimals`(3)자리로 반올림. t는 녹화 시작 기준 정수 ms. `fps`는 실제 평균 처리 fps(반올림, 최소 1).
- 녹화 저장 위치: `<프로젝트 루트>/tests/fixtures/recorded/<이름>.json`. 이름은 `recorded/` + 소문자·숫자·하이픈(`RECORDED_NAME_PATTERN`). 같은 이름 파일이 있으면 **덮어쓰지 않고 오류**(`exists`).
- 합성: `tests/fixtures/synthetic/build.ts`의 생성 함수(기본 얼굴 + 손 배치 + 시간에 따른 움직임)로 테스트 안에서 만든다. JSON 파일로 커밋하지 않는다.
- 녹화: `src/dev/recorder`로 만든 JSON을 `tests/fixtures/recorded/`에 커밋한다(좌표만, 영상 없음).
- 판정 기대값: 양성 픽스처는 해당 습관이 최소 1번 confirmed, 다른 습관은 confirmed 0. 음성 픽스처는 모든 습관 confirmed 0.

### 9.1 녹화 목록 (NFR-09)
| 이름 | 기대 |
|---|---|
| chinrest-01~03 (왼손/오른손/주먹) | chinRest positive |
| chinrest-04 (광대·볼 위쪽 받침, DEC-036) | chinRest positive |
| chinrest-05 (왼손, 정면이 아닌 각도 포함, lesson 006) | chinRest positive |
| chinrest-06 (오른손, 정면이 아닌 각도 포함, lesson 006) | chinRest positive |
| chinrest-07 (노트북 화면을 뒤로 젖힘, 왼손, 13fps, 감지 세션 동시 실행 상태로 녹화, lesson 007) | chinRest positive |
| chinrest-08 (노트북 화면을 뒤로 젖힘(녹화 메모), 오른손, 16fps, lesson 007) | chinRest positive |
| chinrest-09 (화면을 더 젖혀 턱·손 일부가 화면 밖으로 잘림, 20fps, DEC-055 후 녹화, lesson 008) | chinRest positive |
| nail-01 (검지 손톱을 앞니 사이에 넣고 갉작), nail-02 (엄지 손톱), nail-03 (반대 손 중지·약지) | nailBiting positive |
| nail-04 (처음 이름 lip-07. 화면을 젖힌 채 손톱 잘게 물어뜯기, 16fps, lesson 007) | nailBiting positive (lesson 007의 알려진 입술 오탐은 DEC-059로 해소) |
| nail-05 (손톱 잘게 물어뜯기 추가 녹화, 21fps, DEC-055 후 녹화, lesson 008) | nailBiting positive |
| lip-03 (엄지·검지 끝으로 입술 가장자리를 집고 작게 뜯기) | lipBiting positive |
| lip-04 (입술 손으로 뜯기 ver2, lesson 002) | lipBiting positive |
| lip-05 (입술 손으로 뜯기 ver3, 안쪽 입술선 가까이 집기, lesson 002) | lipBiting positive, **알려진 미검출**(DEC-059, 9.2) |
| lip-06 (손을 입술 앞쪽에 두고 뜯기, lesson 005) | lipBiting positive |
| lip-07 (새 녹화. 화면을 더 젖힌 채 입술 뜯기, 23fps, lesson 008. lesson 007의 첫 lip-07은 nail-04로 이름을 바꿨다) | lipBiting positive |
| lip-08 (화면을 더더 젖힌 채 입술 뜯기, 19fps, lesson 008) | lipBiting positive |
| lip-01 (손 없이 입술 말아 넣기), lip-02 (윗니로 아랫입술 물기) | lipBiting positive, **범위 밖 양성**(DEC-038, 9.2) |
| neg-fingertip (손끝만 턱·입에 대고 생각하기) | negative |
| neg-lip-touch (손끝으로 아랫입술을 가만히 만지며 생각하기, task-04) | negative |
| neg-phone (휴대폰 보기) | negative |
| neg-phone-tilt, neg-phone-tilt-02 (머리를 기울인 채 휴대폰 보기, lesson 001) | negative |
| neg-phone-chin (휴대폰을 턱 바로 아래에 대고 보기, lesson 001 추가) | negative |
| neg-talking (말하기) | negative |
| neg-drinking (물 마시기) | negative |
| neg-scratching (얼굴 긁기) | negative |
| neg-snack (과자를 손으로 집어 먹기, task-04) | negative |
- 입술 양성 중 MVP 판정 범위 안의 녹화는 lip-03, lip-04, lip-05, lip-06 **4개**로(lip-06은 lesson 005. lesson 008에서 lip-07·08이 더해져 6개, 아래) NFR-09의 "습관별 양성 3개"를 채운다(lesson 002). lip-01/02는 범위 밖 양성(DEC-038)이라 개수에 넣지 않는다. 집기 중점–innerMouth 거리 p50이 lip-03 0.081, lip-04 0.051, lip-05 0.018로 집는 위치가 서로 다르다.
- lesson 007 녹화(chinrest-07·08, nail-04)는 DEC-055 이전에 녹화 도구와 감지 세션이 동시에 돈 상태로 찍혀 저fps(13~16)이고 손 재사용 프레임이 들어 있다(chinrest-07 144/340, chinrest-08 82/488, nail-04 100/477). 저fps 조건 녹화로 그대로 쓴다(DEC-055 Consequences). 턱 괴기 양성은 8개(01~08), 손톱 양성은 4개(01~04)가 된다.
- lesson 008 녹화(chinrest-09, lip-07, lip-08, nail-05)는 DEC-055 이후 감지 세션을 끈 채 찍었다(19~23fps). 이 녹화들은 다른 원본 녹화와 같이 저fps 다운샘플 재생 대상이다(9.2). 범위 안 녹화는 턱 괴기 양성 9개(01~09), 손톱 양성 5개(01~05), 입술 양성 6개(03~08, 그중 lip-05는 알려진 미검출), 부정 10개다.
  - 화면 젖힘 입술 녹화 lip-07·08은 안쪽 입술선 위를 집지 않는다(입술 match 프레임 중 집는 검지 끝이 선 위·안인 비율 17%·5%). 그래서 DEC-059 보류 뒤에도 확정된다(늦어짐: 4.3 알려진 위험).
  - nail-05는 같은 handedness 손 둘인 프레임이 140개(7.1~13.8s)이고 재사용 손 표시 프레임이 23개다. DEC-058 없이는 확정되지 않는다.
- 녹화 신호 표에 새 녹화마다 적는 것(lesson 007 Prevention 3, lesson 008 Prevention 2): 프레임 간격 p50(fps), 재사용 손 프레임 수(`meta.handsReused`로 셈), **같은 handedness 손 둘인 프레임 수**, 턱 끝 y > 1 비율, 녹화 도구 GPU/CPU 상태, 감지 세션 켜짐 여부(DEC-055 이후 녹화는 늘 꺼짐).

### 9.2 혼동 행렬
`tests/unit/detectors.fixtures.test.ts`가 모든 픽스처(합성 + 녹화 + 오탐 스냅샷)를 재생해 행(기대: chinRest/nailBiting/lipBiting/negative) × 열(예측: 같은 4개 + `uncertainOnly`)의 표를 콘솔에 출력하고, 습관별 정밀도·재현율(픽스처 단위)과 부정 픽스처를 습관으로 판정한 횟수를 계산한다. 결과는 task 보고서(`docs/reports/task-0N.md`)에 붙인다.
- 예측: 픽스처에서 confirmed가 1번이라도 나온 습관(여러 개면 각각 셈). 없으면 `uncertainOnly` 또는 negative.
- 대상에서 빠지는 것: 하네스 전용 픽스처 `harness/*`(1.2, task-06). `SYNTHETIC`과 `tests/fixtures/recorded/`에 없으므로 이 테스트가 읽지 않는다.
- `uncertainOnly`: **점수가 애매해서(ambiguous) 판단 보류한 프레임**이 있었던 픽스처. 얼굴·손이 없어서 보류한 프레임만 있으면 `uncertainOnly`가 아니라 negative로 센다.
- 검증 규칙(lesson 001에서 추가, 녹화 픽스처 대상):
  - 부정 픽스처를 습관으로 판정한 횟수 0(부정 → chinRest confirmed 0 포함).
  - **margin 단언**: 부정 녹화마다 턱 괴기 최대 머무름 < `dwellMs.chinRest`의 절반(현재 5s). 확정만 안 되면 통과가 아니라, 확정까지 여유가 있어야 한다.
  - **신호 margin**: 양성 턱 괴기 녹화(chinrest-01~06, 05·06은 lesson 006)의 받침 거리(손목·MCP 5점과 얼굴 옆선 띠의 기준선 = `FACE_OVAL` 454→152→234 구간 사이의 최소 거리, 프레임별) p90 < `zones.sideBand`, 휴대폰 부정 녹화(이름이 `neg-phone`으로 시작: neg-phone, neg-phone-tilt, neg-phone-tilt-02, neg-phone-chin)의 받침 거리 최소 > 2 × `zones.sideBand`.
- **범위 밖 양성** (DEC-038, task-04): MVP가 판정하지 않기로 한 동작의 양성 녹화(현재 녹화 lip-01, lip-02와 합성 synthetic/lip-roll). 픽스처 라벨은 그대로 두고 테스트에서 범위 밖으로 지정한다.
  - 습관별 정밀도·재현율(정확도 집계)에서 뺀다. 혼동 행렬에는 따로 표시한다.
  - 대신 **다른 습관으로 오판하지 않는지**는 계속 확인한다: 다른 습관 confirmed 0, 아래 교차 머무름 margin도 적용한다.
- task-04에서 추가한 검증 규칙(녹화 픽스처 대상):
  - **부정·교차 머무름 margin**: 모든 녹화에서 기대 습관이 아닌 습관(부정 녹화는 습관 3종 모두)의 최대 머무름 < 그 습관 `dwellMs`의 절반(턱 괴기 5s, 손톱·입술 1.5s).
  - **손끝-입 안쪽 경계 margin**: 손끝을 입에 대기만 하는 부정 녹화(neg-lip-touch, neg-fingertip)에서, 손끝이 모두 innerMouth 밖인 프레임의 손끝–innerMouth 경계 최소 거리 > 2 × `zones.boundaryMargin`.
  - **과자 먹기 움직임 margin**: neg-snack에서 innerMouth 안 손끝이 정확히 하나인 프레임의 그 손끝 흩어짐 최소 > 2 × `nail.motionMax`. 집기 자세 중점 흩어짐 최소도 출력한다(단언 없음, 현재 여유가 거의 없음: 4.3 알려진 위험).
  - **확신도 비교**(DEC-039, 확정된 순간끼리): 양성 픽스처(범위 밖 제외)의 확정 시점 확신도는 0 < c ≤ 1, 부정 픽스처는 확정 0.
  - **참고 단언**(손톱·입술): 양성 녹화의 확정 시점 확신도 최소 > 부정 녹화의 프레임 확신도 최대.
  - **알려진 한계**: 턱 괴기는 참고 단언이 성립하지 않는다. `HabitState.confidence`가 프레임 순간값(4.3)이라 확정 시점 값이 부정 녹화의 순간 최대보다 낮을 수 있다. 턱 괴기는 비교 결과를 출력만 하고 단언하지 않는다. 발생 단위 최대 확신도(`HabitEvent.confidence`, task-05)로 비교할지는 나중에 정한다.
- lesson 002에서 추가한 검증 규칙(녹화 픽스처 대상, DEC-040):
  - 혼동 행렬에 lip-04, lip-05를 포함한다. 입술 재현율 3/3, 교차 오판 0(회귀 테스트, 수정 전 코드에서는 실패). 교차 머무름 margin은 기존대로(lip-05 → 손톱 약 0.3s < 1.5s). (lesson 008에서 바뀜: lip-05는 알려진 미검출이 되어 재현율 단언에서 따로 보고한다. 아래 lesson 008 묶음)
  - **기준값 흔들기**: `zones.innerLineBand`를 0.5배(0.005), 1.25배(0.0125)로(lesson 007에서 1.5배 → 1.25배: nail-04로 통과 범위가 0.005~0.013으로 좁아짐, DEC-040 Note) 바꿔 녹화를 다시 재생해도 **녹화 혼동 행렬의 확정 결과(픽스처별 confirmed 습관)가 기본값과 같아야** 한다. 한 녹화에 맞춘 값이면 여기서 드러난다. 단 위쪽 1.25배(0.0125)는 통과 범위 상한 0.013과 0.0005 차이라 사실상 **경계값 확인**이다(여유를 보는 흔들기가 아님. 손톱 녹화가 늘어 범위가 넓어지면 배수를 다시 본다). 테스트 안에서만 값을 바꾸고 `thresholds.ts`의 값은 고치지 않는다(바꾸는 방법은 generator가 코드 구조에 맞춰 정한다).
  - **신호 출력**(단언 없음): 녹화별로 입 안 손끝이 하나인 프레임(match 여부 무관)의 손끝 깊이와 다른 손끝 거리(입 안 손끝을 뺀 나머지 중 안쪽 입술선에 가장 가까운 것의 부호 거리, 바깥 +)의 p50을 표로 출력한다. 새 녹화가 들어올 때 비교한다.
- lesson 005에서 추가한 검증 규칙(녹화 픽스처 대상, DEC-053):
  - 혼동 행렬에 lip-06을 포함한다.
  - lip-06 → chinRest 최대 머무름 < 확정 머무름 × 0.25
  - 턱 괴기 양성 녹화의 match 손 중 집기 자세 0
- lesson 006에서 추가한 검증 규칙(녹화 픽스처 대상, DEC-054):
  - 혼동 행렬에 chinrest-05, chinrest-06을 포함하고, 둘 다 턱 괴기로만 확정된다(다른 습관 confirmed 0). 턱 괴기 양성 녹화는 6개(01~06)다.
  - 부정 녹화의 턱 괴기 최대 머무름 < 확정 머무름 × 0.5 (특히 neg-scratching, neg-fingertip, neg-snack, neg-phone*, neg-drinking).
- lesson 007에서 추가한 검증 규칙(녹화 픽스처 대상, DEC-055·056·057):
  - 혼동 행렬에 chinrest-07, chinrest-08, nail-04를 포함한다. chinrest-07·08은 턱 괴기로만 확정된다.
  - **알려진 오탐 목록 (DEC-057)**: 테스트 안에 `{ 녹화 이름, 잘못 확정되는 습관, 근거 DEC }` 목록을 둔다. lesson 007 때는 `nail-04 → lipBiting (DEC-057)` 하나였고, **lesson 008(DEC-059)부터 비어 있다**. 목록과 아래 처리 규칙(구조)은 그대로 둔다.
    - 목록에 있는 (녹화, 습관) 조합은 정밀도 집계와 교차 오판 0 단언, 교차 머무름 margin 단언에서 **빼고 따로 표로 보고한다**(혼동 행렬에는 표시를 붙여 그대로 보여 준다).
    - 같은 녹화의 나머지는 계속 단언한다: 기대 습관 확정(nail-04 → 손톱, 재현율에 포함), 목록에 없는 다른 습관 confirmed 0(nail-04 → 턱 괴기 0)과 그 머무름 margin.
    - **알려진 오탐이 사라지면 테스트가 실패해서 알린다**(목록에서 지우라는 메시지). 목록은 조용히 낡지 않게 한다.
    - 목록에 넣는 것은 DEC로 결정한 경우만이다. 부정 녹화(neg-*)는 목록에 넣을 수 없다(부정 → 습관 0은 예외 없이 단언).
    - `innerLineBand` 흔들기 단언(lesson 002)도 알려진 오탐 조합을 뺀 확정 결과로 비교한다(nail-04의 입술 확정이 띠 값에 따라 바뀌는지는 출력만).
  - **저fps 다운샘플 재생 테스트**: 기존 녹화 원본 **23개**(lesson 008 녹화 4개가 더해져 **27개**. 범위 밖 lip-01/02와 이미 저fps인 chinrest-07·08, nail-04 제외)를 13fps로 줄이고, 루프의 `HandSkipPolicy` 순서(손 추론 → 재사용 → 추론 …)대로 격프레임마다 직전 손 결과를 재사용하며 손 재사용 표시를 단 프레임 열을 만들어 재생한다.
    - **정밀도만 단언**한다: 부정 → 습관 0, 교차 오판 0(알려진 오탐 목록 제외), 부정 녹화의 턱 괴기 최대 머무름 < 확정 머무름 × 0.5.
    - 재현율·확정 시각은 표로 출력만 한다. DEC-056 적용 후 13개 모두 확정된다(4.3 알려진 위험).
    - 이미 저fps로 찍힌 녹화(chinrest-07·08, nail-04)는 다시 줄이지 않고 원본(표시 없음)만 혼동 행렬에서 재생한다.
    - 다운샘플 함수: `tests/fixtures/downsample.ts`의 `downsampleFixture(fixture, { fps, handsEveryOther })`(테스트 보조 코드, 루프의 `HandSkipPolicy`를 그대로 씀). 테스트는 `tests/unit/detectors.fixtures.test.ts`의 lesson 007 묶음.
  - **손 재사용 unit**(4.2·4.3, `tests/unit/handsReused.test.ts`, `provider.test.ts`): 재사용 표시 프레임은 손 움직임 창 표본 수를 늘리지 않고 머리 창은 는다. 얼굴만 움직이고 손 좌표가 같은 재사용 프레임이 이어져도 손끝 흩어짐이 생기지 않는다(표시가 없으면 생김). 재사용 프레임에서 판정기는 직전 match를 잇고 머무름이 늘어 확정까지 간다. 직전에 얼굴이 없었으면 평소대로 계산한다. 공급자는 재사용 프레임에만 표시를 단다.
  - **녹화 도구·감지 동시 실행 금지**(`tests/unit/recorderGate.test.ts`, Electron e2e 1개): 감지 중 녹화 도구 카메라 시작 → 감지 idle·기록 닫힘·감지 창 카메라 꺼짐·시작 버튼 비활성·메인 `session:start` false → 녹화 창이 알림 없이 닫혀도 버튼만 풀리고 감지는 다시 켜지지 않는다.
  - **이름과 라벨이 다른 녹화는 확인 후 투입**: 파일 이름의 습관(chinrest-/nail-/lip-/neg-)과 `label`이 다르면 테스트가 실패하고 이름을 알려 준다. 이런 녹화는 사용자에게 실제 행동을 확인받고 이름이나 라벨을 고친 뒤 혼동 행렬에 넣는다(lesson 007, lip-07 → nail-04).
- lesson 008에서 추가·바꾼 검증 규칙(녹화 픽스처 대상, DEC-058·059):
  - 혼동 행렬에 chinrest-09, lip-07, lip-08, nail-05를 포함한다. 각각 기대 습관으로만 확정된다(lip-05 제외 입술 양성 5개, 손톱 양성 5개 모두 확정, 다른 습관 confirmed 0). 부정 픽스처를 습관으로 판정한 횟수 0.
  - **교차 머무름 margin**은 예외 없이 그대로 단언한다(nail-05 → 입술 약 0.6s, nail-04 → 입술 약 0.9s, lip-05 → 손톱 약 0.3s < 1.5s). margin 예외 목록은 만들지 않는다.
  - **알려진 오탐 목록은 비어 있다**(위 lesson 007 묶음의 구조 유지). nail-04 → 입술이 다시 확정되면 목록에 없는 교차 오판이라 실패한다.
  - **알려진 미검출 목록 (DEC-059)**: 테스트 안에 `{ 녹화 이름, 놓치는 습관, 근거 DEC }` 목록을 둔다. 지금은 `lip-05 → lipBiting (DEC-059)` 하나다.
    - 목록의 (녹화, 습관) 조합은 **재현율 집계와 양성 확정 단언(기대 습관 확정, DEC-039 양성 확정 시점 확신도)에서 빼고 따로 표로 보고한다**. 혼동 행렬에는 표시를 붙여 그대로 보여 준다.
    - 출력에는 재현율을 **포함 값과 제외 값 둘 다** 적는다(예: 입술 녹화 포함 5/6, 제외 5/5).
    - 같은 녹화의 나머지는 계속 단언한다: 다른 습관 confirmed 0과 교차 머무름 margin(lip-05 → 손톱).
    - **알려진 미검출이 사라지면(그 녹화가 그 습관으로 확정되면) 테스트가 실패해서 알린다**(목록에서 지우고 DEC를 갱신하라는 메시지). 목록은 조용히 낡지 않게 한다.
    - 목록에 넣는 것은 DEC로 결정한 경우만이다. 정밀도 단언(부정 → 습관 0, 교차 오판 0)에는 영향이 없다.
  - **재현율 단언**: 알려진 미검출을 뺀 녹화 양성은 모두 확정된다. 포함 값도 습관별 70% 이상(DEC-019)이다(입술 5/6 = 83%).
  - **기준값 흔들기에 `zones.boundaryMargin`을 더한다**: 0.015(× 0.75), 0.03(× 1.5)로 바꿔 녹화를 다시 재생해도 녹화 혼동 행렬의 확정 결과(알려진 오탐 조합만 뺀 픽스처별 confirmed 습관. 알려진 미검출은 빼지 않으므로 흔들기 값에서 lip-05가 확정되어도 실패한다 — 더 엄격한 쪽)가 기본값과 같아야 한다. 두 값 모두 통과 범위 0.015~0.03의 **양 끝**이라 사실상 경계값 확인이다(5장). `innerLineBand` 흔들기와 같은 방법으로 테스트 안에서만 바꾼다.
  - **저fps 다운샘플 재생**: lesson 008 녹화 4개도 대상이다. 단언은 기존대로 정밀도만(부정 → 습관 0, 교차 오판 0, 부정 턱 괴기 머무름). 출력 표에 알려진 미검출 표시를 붙인다.
  - **유령 손 unit**(4.2): 같은 handedness 손 둘(검지 끝 거리 약 0.05, 손목 거리 약 0.4)을 넣으면 특징의 손은 하나(첫 번째)다. 검지 끝 하나가 입 안이면 손톱의 입 안 손끝 수가 1이다(`multiTip`이 아님). 그 시각의 손 움직임 창 표본은 한 번만 들어간다. handedness가 다른 두 손은 그대로 둘이다.
  - **통합기 unit**(4.3 조건 3, 합성): 집기 match + 집는 검지 끝 깊이 −0.015 → ambiguous_mouth. 깊이 −0.03 → 입술 match. 집기 손이 아닌 손의 손끝 깊이 −0.015 → 영향 없음.
- 실행: vitest 5는 통과한 테스트의 콘솔 출력을 숨기므로 표를 보려면 `--silent=false`가 필요하다.
  `npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false`

---

## 10. 리포트와 해결 방법 제안 (`src/report`)

순수 함수, 입력은 `Session[]`과 `now`. `falsePositive` 이벤트는 모두 제외.

| 함수 | 내용 |
|---|---|
| `rangeBounds(range, now)` | 기간 `[from, now)`. 오늘 = 오늘 로컬 자정, 최근 7일 = (오늘 − (`report.weekDays` − 1)일)의 로컬 자정 (task-06) |
| `detectTimeByHabit(sessions, now, from?, to?)` | 구간별로 습관이 감지 대상이었던 시간(ms) 합. 열린 구간은 now까지, `[from, to)`로 잘라서 센다 |
| `summary(sessions, range, now)` | 습관별 횟수, 총 지속, 1회 평균, 감지 시간, 시간당 횟수(분모 = detectTimeByHabit). 이벤트는 시작 시각이 from 이후면 센다 |
| `hourlyTimeline(sessions, day)` | day가 속한 로컬 날짜의 0~23시 습관별 횟수 (이벤트 시작 시각 기준) |
| `sessionTimeline(session, now)` | 세션 시작부터 `report.sessionBucketMinutes`(5분) 단위 습관별 횟수(이벤트 시작 시각 기준). 진행 중 세션은 now까지, 최소 1칸 |
| `sessionsOnDay(sessions, day)` | 그 로컬 날짜에 시작한 세션, 최근 것 먼저 (대시보드 세션 목록, task-06) |
| `peakHour(sessions, habit)` | 가장 많은 1시간 구간(0~23, 로컬, 이벤트 시작 시각 기준). 여러 날의 기록은 시각별로 합산한다. 동점이면 이른 시각, 0회면 null (task-07) |
| `trend(prev, cur, habit, now)` | 직전 세션 대비 시간당 횟수 증감률 `(cur − prev) / prev`(예: −0.3 = 30% 줄어듦). `now`는 진행 중 구간의 끝(진행 중 세션의 감지 시간을 now까지 센다). null 조건은 아래 (task-07) |
| `topHabits(summary)` | 횟수 많은 순 상위 `report.topN`(2)개, 0회 습관 제외. 2위 이하는 `그 습관 횟수 / 1위 횟수 >= report.secondHabitMinRatio`(0.3)일 때만 남긴다 (task-07) |
| `meetsCustomMinimum(habitSummary)` | 맞춤 제안 최소 조건(NFR-15): 그 습관 감지 시간(`detectMs`) ≥ `report.minDetectMinutes`(10분) 그리고 횟수 ≥ `report.minCount`(3) (task-07) |
| `buildAdvice(sessions, range, now)` | 아래 규칙으로 `AdviceItem[]`. 빈 배열 = 모든 습관 0회 (task-07) |

task-06에서 정한 세부(`src/report/index.ts`, `electron/main/ipc.ts`의 `sessionsFor`):
- 입력 세션(`report:get`): 기간의 날짜 파일(`sessions/YYYY-MM-DD.json`, 로컬 날짜)을 읽고, 메인 메모리의 진행 중 세션을 `withCurrentSession`(`src/session/sessionRecord.pure.ts`)으로 겹친다. 같은 id면 진행 중 값(저장 전 열린 이벤트 포함)으로 바꾸고 없으면 붙인 뒤 시작 시각 순으로 정렬한다. 그다음 **기간 안에 시작한 세션**(`startedAt ≥ from`)만 남긴다. 그래서 어제 시작해 자정을 넘긴 세션은 자정 뒤 이벤트가 있어도 "오늘"에서 빠진다(최근 7일에는 들어간다).
- 지속 시간(`eventDurationMs`): 끝난 이벤트는 `durationMs`, 진행 중 이벤트(`endedAt` null)는 max(`durationMs`, now − 시작)로 now까지 센다.
- 시간당 횟수: 감지 시간이 0이면 `perHour = null`이고 화면은 "감지 안 함"(`advice.ts`의 `reportText.perHour`)을 보여 준다. 0회와 구분한다.
- 날짜·시각은 모두 로컬 시각(사용자 PC 시간대) 기준이다.

제안 규칙(습관별, task-07에서 정한 세부 포함):
- **기간**: 제안은 리포트 기간 탭(오늘/최근 7일)을 따른다. `buildAdvice`는 `summary(sessions, range, now)`로 횟수·감지 시간·1회 평균을 구하고, 기간 안에 시작한 세션(`startedAt ≥ from`)만 시간대·직전 세션 비교에 쓴다.
- **제안할 습관**: `topHabits(summary)`의 순서대로 습관마다 `AdviceItem` 하나.
- **맞춤 제안 조건**: `meetsCustomMinimum`. "감지 10분 이상"은 기간 안에서 **그 습관의 감지 시간**(DEC-023 분모, `detectTimeByHabit`)으로 판단한다. 선택 감지에서 빠진 시간은 세지 않는다.
- 조건 충족 → **맞춤 제안** 문장 최대 3개(이 순서) + 일반 해결 방법 2개:
  1. 가장 많은 시간대: `peakHour(기간 안 세션, habit)`가 null이 아니면 `adviceText.peakHour(habit, hour)`
  2. 1회 평균 지속 시간: `adviceText.avgDuration(habit, avgMs)` (항상)
  3. 직전 세션 대비: `trend`가 null이 아니면 `adviceText.trend(change)`. 반올림한 퍼센트가 0이면 "비슷한 편이에요", 음수면 "줄었어요", 양수면 "늘었어요"
- 조건 미충족 → 일반 해결 방법 2개 + `adviceText.moreData`("기록이 더 쌓이면 맞춤 제안을 보여드려요").
- 모든 습관 0회(빈 배열) → `adviceText.noHabits`("아직 감지된 습관이 없어요")만.
- **직전·지금 세션**: 기간 안에 시작한 세션을 시작 시각 순으로 정렬한 마지막 두 개(마지막 = 지금, 그 앞 = 직전). 세션이 1개면 비교 문장 없음.
- **`trend`가 null인 경우**: 직전 세션에서 그 습관의 감지 시간 < `report.prevSessionMinMinutes`(5분), 직전 세션에서 그 습관 0회(시간당 0 → 비율 불가), 지금 세션에서 그 습관의 감지 시간 0.
  - 지금 세션도 그 습관의 감지 시간이 `report.prevSessionMinMinutes`(5분) 이상이어야 한다. 미만이면 null (짧은 세션의 과장된 증감률 방지, DEC-052). 세션별 시간당 횟수는 그 세션의 오탐 제외 이벤트 수 × 1시간 / 그 습관 감지 시간이다.
- **`AdviceItem`**: `{ habit, personalized, facts: { peakHour, avgMs, trend } | null, custom: string[], general: readonly string[], moreData: string | null }`. 맞춤이 아니면 `facts = null`, `custom = []`, `moreData = adviceText.moreData`. 맞춤이면 `moreData = null`.
- **일반 해결 방법**: `adviceText.generalTips[habit]`, 습관마다 정확히 2개(타입 `readonly [string, string]`). 손톱·입술: ① 습관 반전 훈련(알아차리기 → 1분 경쟁 반응, 사용자 문구에는 이 용어를 쓰지 않고 행동으로 풀어 쓴다) ② 손을 바쁘게 하는 도구 + 손톱 다듬기/립밤 관리(DEC-013). 말투는 `advice.ts` 맨 위 "말투 기준" 주석을 따른다(질문형·명령형 금지). 턱 괴기: ① 모니터·의자 높이 ② 정기 휴식.
- 문장은 모두 `src/content/advice.ts`의 `adviceText` 템플릿으로 만든다: `heading`, `noHabits`, `moreData`, `customHeading`("내 기록으로 본 패턴"), `generalHeading`("시도해 볼 방법"), `generalTips`, `peakHour(habit, hour)`, `avgDuration(habit, avgMs)`(`formatDuration` 사용), `trend(change)`.
- 시간대 표시 `hourRangeLabel(hour)`(`advice.ts`): 12시간제 "오전/오후 h~h+1시". 예: 15 → "오후 3~4시", 0 → "오전 12~1시", 11 → "오전 11~12시", 23 → "오후 11~12시".
- 면책 문구(`advice.ts`의 `disclaimer`, FR-18)는 제안 영역 아래에 항상 표시(0회·로딩 중 포함).

---

## 11. 테스트 전략 (WORKFLOW 1장 요약)

| 종류 | 도구 | 범위 | 언제 |
|---|---|---|---|
| static | tsc, ESLint(순수 영역 import 제한 포함) | 전체 | reviewer |
| unit | Vitest | features, detectors(합성+녹화 픽스처), session, report, balloonModel, store(임시 폴더) | generator는 파일 하나, reviewer는 전체 |
| e2e Mock | Playwright(브라우저, `src/dev/harness`, `?mock=&fast=1`) | 화면 흐름 | task 끝에 1회 |
| e2e 실제 모델 smoke | Playwright(브라우저, Chromium 가짜 카메라 기본 패턴, URL `?dev=1&fast=1`) | 모델 로딩 → running → 얼굴 미인식 안내 | task 끝에 1회 |
| e2e Electron smoke | Playwright `_electron` | 펫 창 표시 → 클릭 → 대시보드 열림 | task 끝에 1회 |

- Playwright `workers: 1` 고정, 고정 대기 금지, `data-*` 속성을 기다린다.
- 실제 모델 smoke는 얼굴이 없는 가짜 카메라로 돈다(영상 파일 불필요). 판정 정확도는 unit에서만 본다.
  - task-06부터 URL에 `fast=1`을 붙인다: 얼굴 미인식 안내 대기(`faceNotice.afterMs`)가 10초 → 1초가 되어, 상태 바의 `data-testid="face-notice"`의 `data-face-notice`가 `cameraBlocked|tooDark|notDetected` 중 하나가 되는지 확인한다. 모델 로딩·fps 측정은 `fast`의 영향을 받지 않는다(5장).
- 하네스 전용 픽스처 `harness/chinrest-and-nail`(1.2)은 e2e에서만 쓰고 혼동 행렬(9.2)에는 넣지 않는다.
- Electron smoke의 외부 요청 차단 확인 방법은 1.3(DEC-035)을 본다.
- 브라우저 하네스는 감지·펫·대시보드 컴포넌트를 한 페이지에 띄우고 `src/shared/api.ts`의 메모리 구현으로 연결한다.

### 11.1 task-06 검수 반영 테스트 (lesson 003, DEC-050, DEC-051)
e2e는 모두 기존 하네스 e2e 파일에 테스트를 더하는 방식으로, task 끝 전체 e2e 1회 안에서 돈다. Electron smoke는 늘리지 않는다(WORKFLOW 7).

| 근거 | 종류 | 확인 내용 |
|---|---|---|
| lesson 003 Prevention | e2e 하네스 | 펫 버튼(`.pet`) 박스의 **네 모서리 근처 점**(각 모서리에서 안쪽으로 몇 DIP)에서 `document.elementFromPoint(x, y)?.closest('[data-interactive]')`가 `null`. **몸통 중심**은 `[data-interactive]` 안. **그림자 위 점**은 `null`. 말풍선이 떠 있을 때 **말풍선 자리의 빈 영역**(`above`면 말풍선 위쪽, 쌓인 말풍선 사이 간격)은 `null`, 말풍선 안 점은 `[data-interactive]` 안 |
| DEC-050 | unit (`tests/unit/petPlacement.test.ts`) | `placementFor`: 경계 바로 위·정확히 경계·바로 아래(`petY − 200`이 workArea.y보다 1 작음/같음/1 큼). `placePet`: `above`/`below` 창 위치, 창 전체가 workArea 안(clamp), `below`에서 펫 y = workArea.y 가능, `above`에서 펫 최소 y = workArea.y + 200, 아래쪽 끝 clamp, workArea가 창보다 작을 때 왼쪽·위 맞춤, 경계를 넘을 때 펫 위치 연속. `dragPosition`: 위로 끌어 경계를 지나면 방향이 `below`로 바뀜. `restorePosition`: 겹침 없음 → 기본 위치(`above`), 저장 위치가 화면 맨 위 → `below`, 다중 디스플레이에서 가장 많이 겹치는 디스플레이 선택. 숫자는 `thresholds`에서 읽는다 |
| DEC-050 | unit (`tests/unit/balloonModel.test.ts`) | 개발 모드 목록 순서가 confidence 내림차순(같으면 먼저 온 것)이고 방향과 무관함. 펫에 가장 가까운 말풍선 = `above`면 목록 마지막, `below`면 목록 첫째(배치 헬퍼를 순수 함수로 두면 그것을 테스트, 예: `nearestToPet(list, placement)`) |
| DEC-050 | e2e 하네스 | 하네스에서 펫 방향을 `below`로 바꾸는 방법(하네스 메모리 api가 `pet:layout`을 흉내, 예: `?placement=below` 쿼리)으로 `data-placement="below"` → 알림 뒤 말풍선이 펫 아래에 있고(말풍선 top ≥ 펫 bottom) 꼬리 말풍선의 `data-tail="up"` |
| DEC-051 | unit (`tests/unit/devMode.test.ts`) | `createDevModeState(false)`(설치본): 시작 false, `set(true)` 뒤에도 false, 변경 알림 없음. `createDevModeState(true)`: 시작 false, `set(true)` → true·알림 1회, 같은 값 다시 set → 알림 없음 |
| DEC-051 | e2e 하네스 | `?devBuild=1&mock=<손톱 양성>&fast=1`: 스위치 `data-dev-mode="off"`, `dev-badge` 없음, 펫 `data-dev="false"` → 알림 뒤 일반 말풍선이고 `false-positive` 버튼 없음 → 스위치 켬 → `data-dev-mode="on"`, `dev-badge` 보임, 다음 알림은 개발 말풍선(확신도 표시 + "아니에요"). `?dev=1`은 시작부터 켜짐, 쿼리가 없으면 스위치 없음 |
| DEC-051 | static/unit | 설치본 조건: preload가 `api.dev`·`api.devMode.set`을 devBuild일 때만 노출하는지(코드 읽기, reviewer), 메인 dev 핸들러가 devMode 꺼짐이면 `notDev`를 돌려주는지(핸들러 판단을 순수 함수로 빼면 unit, 아니면 reviewer 코드 확인) |

- 펫 창의 OS 수준 클릭 통과와 실제 드래그로 화면 맨 위까지 가는지는 사용자 검수 항목이다(Playwright로 확인 불가).

### 11.2 lesson 004 배치 handshake 테스트
테스트에 sleep을 쓰지 않는다. 순서는 아래 로그와 DOM 속성으로 확인한다.

- **하네스 메모리 api**(`src/shared/api.ts`): 메인과 같은 seq handshake를 흉내 낸다. 숨김은 하네스에서 의미가 없으므로 seq 응답만 맞춘다.
  - `api.pet.onLayout(cb)`: 구독할 때마다 seq를 1 늘려 `{ placement, seq }`를 비동기로 한 번 보낸다(`placement`는 `?placement`, 1.2).
  - `api.pet.initialPlacement`: `?placement` 값(없으면 `above`).
  - `api.pet.layoutApplied({ seq })`: 마지막으로 보낸 seq와 같을 때만 기록한다(오래된 seq 무시).
  - `records.layoutAppliedSeq()`: 받은 최신 seq의 applied. 0이면 아직 없음.
- **순서 로그**(개발 실행 전용, 테스트용): 메인이 `isDevBuild()`일 때만 `globalThis.__bhdPetLayoutLog`(메인 프로세스 전역 배열, 항목 타입 `PetLayoutLogEntry`, `windows.ts` export)에 남긴다. e2e는 `app.evaluate`로 읽는다. 설치본에서는 남기지 않는다.
  - 드래그 start마다 배열을 새로 시작한다.
  - 항목 `{ type, seq, placement?, opacity?, by? }`. `type`은 `hide`·`bounds`·`send`·`applied`·`ignored`·`show`.
    - `hide`·`send`: `placement`는 메인의 새 방향. `applied`: `placement`는 펫이 보낸 값(그때의 `data-placement`). `ignored`: 무시한 applied.
    - `hide`·`show`: `opacity`는 직후 `getOpacity()`. `show`: `by`는 `'applied'`(펫의 답) 또는 `'timeout'`(안전장치).

| 근거 | 종류 | 확인 내용 |
|---|---|---|
| lesson 004 | unit (`tests/unit/petLayoutGate.test.ts`) | 오래된 seq의 applied 무시, 중복 applied 무시, 그 seq의 타임아웃이면 다시 보임, 오래된 타이머 무시, applied 뒤 타임아웃 무시 |
| lesson 004 | e2e electron (`펫 드래그` 테스트에 추가) | 경계를 넘는 드래그 above → below, below → above, 다시 above → below마다 로그 순서가 hide(opacity 0) → bounds → send → applied(`placement` = 새 값) → show(`by: 'applied'`, opacity 1). hide와 applied 사이에 show가 없다. below로 저장 후 재실행: 펫 루트 `data-initial-placement="below"`(첫 렌더부터 below), 로드 handshake도 같은 순서 |
| lesson 004 | e2e 하네스 | `?placement=below`: 펫 루트 `data-initial-placement="below"` |

- 사용자 검수: 실제 화면에서 경계를 천천히 오르내릴 때 어긋난 펫이 보이지 않는지, below로 두고 재실행할 때 다른 자리에 잠깐 보이지 않는지, 숨김 중에도 드래그가 끊기지 않는지(8.2 알려진 한계).

### 11.3 task-07 해결 방법 제안 테스트
| 근거 | 종류 | 확인 내용 |
|---|---|---|
| NFR-15, DEC-025 | unit (`tests/unit/advice.test.ts`) | 최소 조건 경계: 감지 9분·3회 → 일반 + "기록이 더 쌓이면", 10분·3회 → 맞춤, 10분·2회 → 일반. 감지 시간은 그 습관을 감지한 시간(선택 감지에서 빠진 시간 제외). 일반 해결 방법은 습관마다 2개 |
| FR-17 | unit | 맞춤 문장: 세션 1개면 시간대·평균 2개, 직전 세션과 비교 가능하면 증감 문장이 셋째. 증감 문장 "줄었어요/늘었어요/비슷한 편이에요". falsePositive 제외 |
| FR-17 | unit | `hourRangeLabel` 형식("오후 3~4시" 등), `peakHour` 문장에 시간대·습관 이름 포함. `peakHour`: 최다 구간, 동점이면 이른 시각, 0회 null |
| NFR-16 | unit | `trend`: 직전 세션 감지 4분 → null, 5분 → 증감률, 지금 세션 감지 2분·4분 → null, 5분 → 증감률(DEC-052), 직전 0회 → null, 진행 중 세션은 now까지 감지 시간. `buildAdvice`: 직전 4분이면 증감 문장 없음 |
| NFR-17 | unit | `topHabits`: 2위 = 1위×0.3 → 2개, 미만 → 1개, 최대 2개·횟수 순, 0회 제외 |
| NFR-18 | unit | 모든 습관 0회 → 빈 배열. 어제 세션은 "오늘" 제안에 없고 "최근 7일"에 들어간다 |
| FR-17, FR-18 | e2e 하네스 (`synthetic/chinrest`) | 시작 전 `advice` `data-state="empty"` + `noHabits` + 면책 표시 → 턱 괴기 확정 1회 → `ready`, `data-count="1"`, `advice-chinRest` `data-personalized="false"`, 일반 2개 + `advice-more`, `advice-custom` 없음. 배치: 리포트 아래 → 제안 → 면책. 7일 탭으로 바꾸면 `data-range="7d"` |

- 맞춤 제안이 실제 화면에 뜨는 경우(감지 10분 이상)는 e2e로 확인하지 않는다(unit에서만). 사용자 검수 항목이다.

### 11.4 task-08 대시보드 디자인·테마 테스트
판정 로직은 바뀌지 않으므로 혼동 행렬은 대상이 아니다(reviewer의 unit 전체 실행에 들어 있는 혼동 행렬 결과가 이전과 같으면 된다). e2e는 기존 파일에 테스트를 더하고, Electron smoke는 **새 테스트를 만들지 않고** 기존 테스트에 몇 줄만 더한다(WORKFLOW 7). sleep 금지.

| 근거 | 종류 | 확인 내용 |
|---|---|---|
| DEC-061 | unit (`tests/unit/segments.test.ts`의 `settings` describe, 저장 왕복은 `tests/unit/store.test.ts`) | `defaultSettings().theme === 'system'`. theme 없는 version 1 파일 → `'system'`. `mergeSettings`: `'dark'`·`'light'`·`'system'` 반영, `'blue'`·숫자·null은 무시(이전 값 유지). store 쓰기 → 새 store 읽기에서 `'dark'` 유지. 테마만 바꾸는 `setSettings`는 세션 구간을 늘리지 않는다 |
| DEC-061 | unit (`tests/unit/theme.test.ts`) | `resolveTheme` 6가지(pref 3 × systemDark 2). `contrastRatio('#000000', '#FFFFFF')` = 21, 같은 색 = 1. 8.3.1 대비 표의 쌍 전부(두 테마). 라이트 `accentText` ≠ `accent`. `themeStyle`: 모든 토큰이 `--` 변수로 나오고, reduce면 `--motion-*`가 모두 `0ms` |
| FR-22 | e2e 하네스 | `page.emulateMedia({ colorScheme: 'dark' })` → `?mock=synthetic/chinrest&fast=1` → `dashboard-root` `data-theme-pref="system"`·`data-theme="dark"` → `emulateMedia({ colorScheme: 'light' })` → `data-theme="light"`(시스템 따라감) → `theme-option-dark` 클릭 → `data-theme="dark"`, `data-theme-pref="dark"`, `theme-option-dark` `aria-checked="true"` → 루트 계산된 `background-color`가 `themeTokens.dark.bg`와 같음 → `theme-option-light` → `data-theme="light"`, 배경이 `themeTokens.light.bg`. 하네스 메모리 api는 새로고침하면 처음으로 돌아가므로 저장 유지는 Electron에서 확인 |
| NFR-22 | e2e 하네스 | `emulateMedia({ reducedMotion: 'reduce' })` → `data-motion="reduce"`, 루트의 `--motion-segment` 계산값 `0ms`(B1을 했으면 `report-range-thumb`의 `transition-duration`이 `0s`) → `no-preference`로 바꾸면 `data-motion="full"`(B1이면 `0.35s`) |
| B2·B3 (했을 때) | e2e 하네스 | 기존 "펫 말풍선·리포트" 테스트의 삭제 흐름이 모달로 그대로 통과. 새로: `records-clear` → `records-clear-dialog` 보임 → Esc → 닫힘, `data-cleared="false"`, 기록 그대로 → 다시 열어 확인 → `toast` 보이고 글자 `reportText.cleared` → 토스트가 사라짐(요소 0개, 기본 expect 대기 안) |
| FR-22 저장 | e2e Electron (기존 "1차 실행"에 추가) | 대시보드에서 `theme-option-dark` 클릭 → `readSettings()?.theme`가 `'dark'`가 될 때까지 poll, `dashboard-root` `data-theme="dark"` |
| FR-22 저장 | e2e Electron (기존 "펫 클릭 → 대시보드 열림"에 추가) | 2차 실행에서 펫 클릭으로 연 대시보드의 `dashboard-root`가 `data-theme="dark"`·`data-theme-pref="dark"` |
| 회귀 | e2e 전체 | 8.3.1 유지 목록의 기존 테스트 전부 그대로 통과(테스트 수정 없이. B2로 삭제 흐름이 바뀌어도 testid가 같으므로 고치지 않는다) |

- 사용자 검수(눈으로): 두 테마의 색감·배치, 라이트에서 글자 대비, 세그먼트·모달·토스트 모션 속도, Windows 설정 > 접근성 > 시각 효과 > "애니메이션 효과" 끔에서 모션이 멈추는지, 제목 표시줄 색 차이(알려진 한계).

---

## 12. FR → task 매핑

| task | FR | NFR |
|---|---|---|
| 01 골격 | FR-09(창만), FR-11(열기만) | – |
| 02 카메라·공급자·녹화 | FR-02, FR-20, FR-21 | NFR-05, NFR-09, NFR-20 |
| 03 특징 + 턱 괴기 | FR-04, FR-07(일부) | NFR-01, 03, 06~08 |
| 04 손톱 + 입술 | FR-05, FR-06, FR-07 | NFR-01, 03, 04, 06~08 |
| 05 세션·저장·모드 | FR-01, FR-03, FR-14, FR-19 | NFR-02, NFR-19 |
| 06 펫·대시보드 | FR-08, FR-09~13, FR-15, FR-16 | NFR-10~14, 18, 21 |
| 07 제안·마무리 | FR-17, FR-18 | NFR-15~17 |
| 08 대시보드 디자인·다크 모드 | FR-22 (FR-01~03, 08, 15~19 화면 재배치, 기능 그대로) | NFR-22 |
| 09 펫 배경 효과 (DEC-067) | FR-23 | – |
| 10 Windows 설치 파일 (DEC-068, 13장) | – (FR 동작 그대로, 패키징만) | NFR 보안·네트워크 차단 항목 유지 확인 |
| 11 펫 설정 (DEC-069, 8.2.2) | FR-24 (FR-23 UI 이동) | – |
| 12 시스템 트레이 (DEC-071, 14장) | FR-25 | – |

---

## 13. Windows 설치 파일 (task-10, DEC-068)

### 13.1 빌드
- `npm run dist` = `electron-vite build` → `electron-builder --win nsis --x64`. 결과 `release/MoSteady-Setup-<version>.exe`와 `release/win-unpacked/`.
- 설정은 `electron-builder.yml` 한 곳(package.json `build` 키 대신). 값:

| 키 | 값 |
|---|---|
| appId / productName | `com.mosteady.app` / `Mo’ Steady` |
| directories.output | `release` |
| files | `out/**`(main·preload·renderer)만. `src`, `tests`, `docs`, `dev` 하네스, 픽스처 제외 |
| extraResources / asarUnpack | **둘 다 쓰지 않음**(task-10 결정): 모델·WASM은 Vite publicDir로 `out/renderer/models`에 들어가 `app.asar` 안에서 렌더러가 `file://` 상대 경로로 읽는다(packaged e2e로 확인). `electronDist: node_modules/electron/dist`로 설치된 Electron 사용 |
| win.target / icon | `nsis` x64 / `build/icon.png`(마리모 기본 포즈, 256×256 이상) |
| nsis | `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, `createDesktopShortcut: true`, `createStartMenuShortcut: true`, `deleteAppDataOnUninstall: false`, `artifactName: MoSteady-Setup-${version}.${ext}` |
| 서명·게시 | 없음 (`publish: null`, 서명 설정 없음) |

### 13.2 설치본에서 지킬 것
- 경로: 모델·WASM·글꼴(Noto Sans KR woff2)·펫 PNG가 `app.asar` 또는 `resources/` 안에서 로드된다. 개발 경로(`process.cwd()`, 상대 `../assets`) 의존이 있으면 `app.isPackaged`일 때 `process.resourcesPath` 기준으로 바꾼다. 외부(CDN) 요청 0.
- CSP(DEC-034)·netGuard·`contextIsolation: true`·`nodeIntegration: false` 그대로. WASM 로드에 필요한 CSP 값이 빌드본 CSP와 같아야 한다.
- 설치본 기본 실행(`app.isPackaged`, `--dev` 없음): 녹화 도구, 개발 모드 스위치, "아니에요" 버튼이 보이지 않고 dev IPC 핸들러가 등록되지 않는다(DEC-051 그대로). `BHD_USER_DATA_DIR` 무시.
- userData 폴더 이름을 보고서에 적는다(개발 실행과 다르면 그 사실도). 제거해도 userData는 남는다.

### 13.3 테스트
| 근거 | 종류 | 확인 내용 |
|---|---|---|
| DEC-068 | e2e Electron (`--project=packaged`, 새 파일 1개 `tests/e2e/packaged.spec.ts`) | `release/win-unpacked/Mo’ Steady.exe`(실제 exe 이름은 빌드 결과로 확인)를 `_electron.launch({ executablePath })`로 실행 → 펫 창·대시보드 창 로드, 대시보드에 개발 모드 스위치·녹화 도구 버튼 없음, 감지 창 `data-habit-state` 존재. `release/`가 없으면 skip(일반 `test:e2e`에 넣지 않음) |
| DEC-068 | 수동 검수 | 설치 마법사 → 바로가기 2개 → 실행 → 카메라 감지 시작(실제 모델 로드) → 제거 후 userData 남음 |

---

## 14. 시스템 트레이 (task-12, FR-25, DEC-071)

### 14.1 구성
- 파일: `electron/main/tray.ts`(Tray 생성·갱신, Electron API), `src/shared/trayMenu.ts`(순수: 상태 → 메뉴 모델, 회색조 변환). 순수 파일은 Electron·브라우저 API import 금지.
- 생성: `app.whenReady` 뒤 창 생성 다음에 1개. `before-quit`에서 `destroy()`. 개발·설치본 모두.
- 아이콘: `build/icon.png`를 16×16(`nativeImage.resize`, 고DPI는 32 포함 가능)으로. 설치본은 `files`가 `out/**`뿐이므로 main 번들에 들어가는 방식으로 가져온다(electron-vite `?asset` import 등, 문서 확인 후 결정, 추측 금지). packaged에서 빈 아이콘이면 실패로 본다.
- 감지 상태 아이콘: `running` → 원래 아이콘, 그 밖 → `toGrayscaleBgra(buffer)`(순수, 알파 유지, 휘도 0.299/0.587/0.114) 결과를 `createFromBitmap`. 두 이미지는 처음 한 번 만들어 둔다.

### 14.2 메뉴 모델 `trayMenuModel(input)`
입력 `{ session: SessionStateName, canStart: boolean, petVisible: boolean }` → 항목 배열 `{ id, label, enabled, checked? , type }`.

| id | 라벨(advice.ts `trayText`) | 보임·활성 |
|---|---|---|
| `toggleSession` | `running`·`loading` → "감지 정지", 그 밖 → "감지 시작" | 시작일 때 `enabled = canStart`, 정지는 항상 활성 |
| `openDashboard` | "대시보드 열기" | 항상 |
| `togglePet` | "펫 보이기" (checkbox) | `checked = petVisible` |
| (separator) | | |
| `quit` | "종료" | 항상 |

- 툴팁 `trayTooltip(session)`: `${appTitle} - ${sessionStateText[session]}`(`Mo’ Steady - 감지 중` 등). 문구는 `src/content/advice.ts`에만.
- 클릭: `click`(좌) → `popUpContextMenu()`, 우클릭은 `setContextMenu`로 같은 메뉴, `double-click` → `openDashboard()`.
- 동작: `toggleSession`은 ipc.ts의 시작·정지 핸들러 본문을 `startSessionFromUi()`/`stopSessionFromUi()`로 빼서 대시보드 IPC와 트레이가 같이 부른다(`canStartSession` 검사 포함). `openDashboard`는 windows.ts의 기존 함수. `quit` → `app.quit()`.

### 14.3 갱신
- 세션 상태 push(`emitState` → `broadcast`) 때, 녹화 도구 카메라 상태가 바뀔 때, 펫 보이기가 바뀔 때 `refreshTray()`: 메뉴 다시 만들기(`Menu.buildFromTemplate`) + `setImage` + `setToolTip`. 같은 입력이면 다시 만들지 않는다.

### 14.4 펫 보이기/숨기기
- windows.ts에 `setPetVisible(on)`/`isPetVisible()`. 메모리 상태만(저장 안 함). 숨기면 `pet.hide()` + 돌아다니기 멈춤, 보이면 `showInactive()` + 재개.
- 배치 handshake(DEC-050, `hidePetAndSendLayout`)가 끝나 펫을 다시 보이는 자리에서 `petVisible === false`면 보이지 않는다(lesson 004 회귀 주의).
- 숨긴 동안 온 알림: 기본은 표시하지 않음(창이 숨겨져 말풍선도 안 보임). 질문 Q1.

### 14.5 대시보드 닫기·종료
- 대시보드 X는 지금과 같다(창 파괴, 앱은 펫·감지 창으로 계속 실행). `window-all-closed` 동작 그대로.
- 종료는 트레이 "종료"만. 기존 `before-quit` 정리(`disposePetWindowTimers`, `shutdownSessionHost`) 그대로 + 트레이 destroy.

### 14.6 테스트
| 근거 | 종류 | 확인 내용 |
|---|---|---|
| FR-25 | unit `tests/unit/trayMenu.test.ts` | 상태 4종 × canStart × petVisible → 토글 라벨·enabled·checked, 항목 순서, 툴팁 문구, `toGrayscaleBgra`(R=G=B, 알파 그대로, 길이 같음) |
| FR-25 | e2e Electron smoke(기존 파일에 단언 1~2개) | 개발 빌드에서만 main이 `globalThis.__bhdTrayState = { exists, tooltip, items }`를 둔다(`app.isPackaged`면 두지 않음). `electronApp.evaluate`로 읽어 트레이 존재·툴팁 "정지"·`toggleSession` 라벨 "감지 시작" 확인. 노출이 막히면 unit으로 대신하고 보고서에 적는다 |
| 회귀 | e2e 전체 | 기존 테스트 수정 없이 통과. packaged e2e(`--project=packaged`)는 실행 시 트레이가 있어도 그대로 통과해야 한다 |
- 보안 설정(contextIsolation, sandbox, netGuard, CSP) 변경 없음. 새 IPC 채널 없음.
