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

### 1.1 개발 모드
- `isDev = !app.isPackaged || process.argv.includes('--dev')`. 메인이 판단해 preload API(`api.isDev`)로 알린다.
- 개발 모드에서만: "아니에요" 버튼, 말풍선 분리 배치(DEC-030), 3초 링 버퍼, 좌표 녹화 도구, `ambiguous_mouth` 로그.

### 1.2 테스트용 쿼리
| 쿼리 | 동작 |
|---|---|
| `?mock=<픽스처 이름>` | MediaPipe 대신 `MockProvider`가 픽스처 프레임을 픽스처 fps로 재생 |
| `?fast=1` | `thresholds.ts`의 시간 값(머무름, 쿨다운, 말풍선 표시, 얼굴 미인식 안내)에 0.1을 곱함 |
| `?dev=1` | 브라우저 하네스에서 개발 모드 흉내 |

### 1.3 외부 네트워크 차단 (DEC-035)
- 메인 프로세스가 모든 세션의 http/https/ws/wss 요청 중 허용 목록 밖의 요청을 취소한다. 허용 목록: `file:`, `devtools:`, `data:`, `blob:`, 개발 서버(localhost).
- 판단은 순수 함수 `isAllowedUrl`(`electron/main/netGuard.ts`)로 하고 unit 테스트로 검증한다. 막은 요청은 개발 모드에서만 로그로 남긴다.
- 이유: `@mediapipe/tasks-vision` 1.3.0이 사용 지표(영상 아님)를 `odml.pa.googleapis.com`으로 보내려 하고, 이를 끄는 공개 옵션이 없다. PRD 제약(기기 안에서만 분석, 서버 없음)을 코드로 보장한다.
- 실제 모델 smoke e2e도 외부 요청을 차단한 채로 돈다.

---

## 2. 폴더와 주요 파일

```
electron/main/index.ts            앱 시작, 창 3개 생성, 첫 실행 시 대시보드 열기
electron/main/windows.ts          창 옵션(DEC-002), 펫 위치 복원·제한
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
src/content/advice.ts             모든 사용자 문구
src/camera/webcam.ts              getUserMedia, 밝기 샘플링
src/camera/provider.ts            LandmarkProvider 인터페이스
src/camera/mediapipeProvider.ts   Face + Hand Landmarker, GPU→CPU 대체
src/camera/mockProvider.ts        픽스처 재생
src/camera/modelPaths.ts          모델·WASM 로컬 경로 (페이지 기준 ../../models/)
src/windows/detector/loop.ts      감지 루프(웹캠 + 공급자 → Frame, fps, Hand 격프레임, data-* 노출)
src/windows/detector/habitPipeline.ts  Frame → computeFeatures → 판정 → HabitState[] (4.3, task-03)
src/windows/detector/HabitStateView.tsx 습관별 data-habit-state 표시 (8.1, 하네스·녹화 도구·감지 창 공용)
src/features/*.ts                 특징 계산
src/detectors/*.ts                공통 상태 머신(stateMachine.ts), 습관별 판정기, 통합기(index.ts), 얼굴 미인식 이유
src/session/                      알림 쿨다운, 이벤트 조립, 세션 구간
src/report/                       리포트·제안 계산
src/windows/detector|pet|dashboard/  각 창의 React 진입점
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
  meta?: { brightness?: number; cameraError?: string };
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
  petPosition: { x: number; y: number; displayId: number } | null;   // DIP
  firstRunDone: boolean;
}
```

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
| `handShape.ts` | 손별(얼굴 좌표계): 손끝 5개, 손목, MCP 4개, 손바닥 중심(손목+MCP 4개 평균), 손가락 방향(손목→중지 MCP, 0° = 얼굴 위쪽), 엄지-검지 집기 거리, 손 크기 |
| `motion.ts` | `MotionWindow`: 최근 `motion.windowMs` 동안 점의 흩어짐(표준편차), 방향 전환 횟수(작은 반복 움직임 판별). 표본이 `motion.minSamples`보다 적으면 null |
| `mouthActivity.ts` | (task-04) 최근 1초 `jawOpen` 표준편차 → 말하는 중 여부 |
| `index.ts` | `createFeatureHistory(th)`, `computeFeatures(frame, history) → Features \| null` |

- `computeFeatures`는 얼굴이 없으면(또는 얼굴 좌표계를 못 만들면) **null**을 돌려주고 움직임 기록을 비운다. 손이 없으면 `hands`가 빈 배열이다.
- `FeatureHistory`: 보정기 상태, 머리 움직임 창, 손(handedness별) 움직임 창. 호출 사이에 유지한다.
- `Features.headMotion`: 얼굴 중심(234·454 중점)의 흩어짐 / 얼굴 너비. `HandFeatures.relMotion`(머리-손 상대 이동): 얼굴 좌표계에서 손바닥 중심의 흩어짐. `HandFeatures.side`: 손바닥이 얼굴 중심선의 +x 쪽이면 +1, 아니면 −1. 둘 다 표본 부족이면 null.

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
```
- 얼굴 없음(`f = null`)과 필요한 손 없음은 `NO_INPUT`(match=false, ambiguous=true, confidence 0) → **uncertain**(FR-07).
- 통합기(`detectors/index.ts`의 `createHabitDetectors`)와 감지 루프의 판정 단계(`habitPipeline.ts`: Frame → `computeFeatures` → `step`)는 `timing(fast)`의 기준값을 쓴다(`?fast=1`이면 머무름 1/10).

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

**턱 괴기 (`chinRest.ts`)** — 손별 점수 합산. **받침(baseInZone)은 필수 조건**이고(DEC-037), 나머지 신호는 점수에 더한다:
| 신호 | 정의 (얼굴 좌표계) | 가중치 키 |
|---|---|---|
| baseInZone (받침, 필수) | 손목(0) 또는 MCP 4개(5, 9, 13, 17) 중 하나가 **받침 구역**(chinZone 또는 얼굴 옆선 띠, 4.2) 안. 손끝은 보지 않는다 | `chinRest.w.baseInZone` (+) |
| wristBelowChin | 손목이 턱 끝(원점)보다 아래 | `chinRest.w.wristBelowChin` (+) |
| fingersUp | 손목→중지 MCP 방향이 얼굴 위쪽에서 `chinRest.fingersUpMaxDeg` 이내 | `chinRest.w.fingersUp` (+) |
| headTilt | roll × 손 쪽(`side`) ≥ `chinRest.minTiltDeg` (머리가 손 쪽으로 기울어짐) | `chinRest.w.headTilt` (+) |
| moveTogether | 머리-손 상대 이동(`relMotion`) ≤ `chinRest.maxRelMotion` (표본 부족이면 거짓) | `chinRest.w.moveTogether` (+) |
| tipOnly | 손끝 하나 이상이 innerMouth 안이거나 바깥 입술 윤곽에서 `chinRest.tipMouthBand` 이내, **그리고** 손목·MCP는 모두 그 띠(윤곽에서 `tipMouthBand`) 밖 | `chinRest.w.tipOnly` (−) |
- tipOnly의 띠는 `zones.lipBand`가 아니라 `chinRest.tipMouthBand`(0.13)다. 손끝만 턱·입에 대고 생각하는 자세의 손끝-입술 거리(녹화 0.075~0.098)를 덮도록 정했다.
- headTilt는 **절대 roll** 기준이다(사용자의 평소 기울기를 빼지 않음). lesson 001에서 평소 기울기는 오탐 원인이 아니었다(기준선을 빼도 neg-phone-tilt-02는 그대로 확정). 개인 캘리브레이션은 여유 시 기능으로 둔다(DEC-037).
- **받침 필수**: 받침이 없는 손은 점수를 `min(점수, scoreMatch − 1)`로 제한한다. 그래서 받침 없는 손은 판단 보류(ambiguous)까지만 가고 match가 되지 않는다. 보조 신호(wristBelowChin, fingersUp, headTilt, moveTogether)만으로 확정되면 안 된다(DEC-006의 핵심 조건은 가산점이 아니라 필수 조건).
- 손 고르기: 손마다 받침 제한을 적용한 점수(받침 없으면 `min(점수, scoreMatch − 1)`)를 구하고, **그 점수가 가장 높은 손**을 쓴다. 동점이면 받침 있는 손을 쓴다(`chinRest.ts`). 받침 없는 손은 확정될 수 없으므로 정밀도는 같고, 받침 손이 2점 이하이고 받침 없는 손이 3점이면 판단 보류로 표시된다.
- match: 받침 있음 **그리고** 점수 ≥ `chinRest.scoreMatch` **그리고** 머리 이동(`headMotion`) ≤ `chinRest.maxHeadMotion`(정지, 표본 부족이면 match 아님).
- ambiguous: `scoreUncertain` ≤ 점수 < `scoreMatch`(제한된 점수 포함). 점수가 `scoreMatch` 이상이어도 머리가 움직이면 match도 ambiguous도 아니다.
- confidence: (점수 − scoreUncertain) / (양의 가중치 합 − scoreUncertain), 0~1로 자름.
- 판정기는 마지막 판단 근거(`last`: 이유 noFace/noHand/score, 점수, 신호)와 누적 머무름(`dwellMs`)을 개발 표시·테스트용으로 내놓는다.

> **알려진 문제**
> - 해결됨(lesson 001, DEC-036/037): 머리를 기울인 채 휴대폰을 10초 넘게 보면 턱 괴기로 확정되던 오탐(task-03 검수 3번). 받침 필수 조건으로 해결.
> - 해결됨(lesson 001, DEC-036/037): 광대·볼 위쪽을 받치는 자세(chinrest-04, chinrest-03 각도 B)가 확정되지 않던 문제. 받침 구역에 얼굴 옆선 띠를 더해 해결.
> - **남은 위험**: 휴대폰을 턱 바로 아래(손목이 chinZone 안)에 대고 보는 자세는 녹화가 없다. 이 자세는 받침으로 읽힐 수 있다.

**손톱 물어뜯기 (`nailBiting.ts`)**
- 손끝 하나(5개 중)가 innerMouth 안, 다른 손끝은 밖 또는 입에서 먼 곳.
- 그 손끝의 작은 반복 움직임: 이동 표준편차가 `nail.motionMin`~`nail.motionMax` 사이, 또는 방향 전환 ≥ `nail.minReversals`/초.
- confidence: 손끝이 innerMouth 중심에 가까운 정도와 반복 움직임 충족 정도의 평균.

**입술 깨물기/뜯기 (`lipBiting.ts`)**
- (a) 손 없음: 입 근처(`lip.handNearMouth`) 손이 없고, max(mouthRollLower, mouthRollUpper, 평균 mouthPress) ≥ `lip.blendshapeMin`.
- (b) 집기: 엄지-검지 끝 거리 ≤ `lip.pinchMax`, 두 끝의 중점이 lipOutline 띠 안, 작은 반복 움직임.
- 말하는 중(`mouthActivity.talking`)이면 match=false, verdict=uncertain.
- confidence: (a)는 blendshape 값의 초과 정도, (b)는 집기 거리·위치·움직임 충족 정도.

**통합기 (`combine.ts`)** — task-03에는 뼈대만 있다(`detectors/index.ts`: 대상 습관의 판정기만 실행, 나머지 none, 출력 3개). 손톱·입술 판정기와 아래 `ambiguous_mouth` 처리는 task-04.
- 손톱 signal과 입술(b) signal이 같은 프레임에 둘 다 match이거나, 손끝이 innerMouth 경계에서 `zones.boundaryMargin` 이내면 → 둘 다 uncertain, 개발 모드 로그 `ambiguous_mouth`.
- 감지 대상이 아닌 습관(선택 감지 모드)은 detector를 실행하지 않고 none으로 고정.
- 출력: `HabitState[]` 3개.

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
- 감지 창은 `detector:event`(시작·종료)와 `detector:alert`를 메인으로 보낸다. 메인은 세션에 기록하고 펫 창에 `pet:alert`를 보낸다.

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
  zones: { lipBand: 0.06, chinBelow: 0.25, sideBand: 0.15 /* 통과 범위 0.05~0.25 */, boundaryMargin: 0.02 },
  motion: { windowMs: 1_000, minSamples: 3 },
  smoothing: { kind: 'oneEuro', oneEuro: { minCutoffHz: 1, beta: 20, dCutoffHz: 1 }, ema: { alpha: 0.5 } },
  chinRest: { w: { baseInZone: 2, wristBelowChin: 1, fingersUp: 1, headTilt: 1, moveTogether: 1, tipOnly: -3 },
              scoreMatch: 4, scoreUncertain: 3, minTiltDeg: 5, maxHeadMotion: 0.05,
              fingersUpMaxDeg: 75, maxRelMotion: 0.02, tipMouthBand: 0.13 },
  nail: { motionMin: 0.003, motionMax: 0.03, minReversals: 2 },
  lip: { handNearMouth: 0.35, blendshapeMin: 0.5, pinchMax: 0.08 },
  faceNotice: { afterMs: 10_000, blockedBrightness: 0.03, darkBrightness: 0.15, edgeMargin: 0.05, minFaceWidth: 0.12 },
  pet: { windowDip: { width: 160, height: 320 }, clickMaxMoveDip: 5 },
  report: { minDetectMinutes: 10, minCount: 3, prevSessionMinMinutes: 5, secondHabitMinRatio: 0.3, topN: 2, retentionDays: 30 },
  dev: { snapshotMs: 3_000 },
  fastFactor: 0.1,
} as const;
export function timing(fast: boolean) { /* FAST_SCALED_PATHS(dwellMs.*, alert.cooldownMs, alert.balloonMs, faceNotice.afterMs)에만 fastFactor 적용한 사본 반환 (DEC-033) */ }
```
초기값이다. 숫자는 이 파일에만 둔다. 조정은 가벼운 수정 절차(WORKFLOW 16).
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
- `motion.windowMs`, `talking.windowMs`, `gapMs`, `dev.snapshotMs`는 판정 결과를 바꾸므로 `?fast=1`로 줄이지 않는다.

---

## 6. IPC (`src/shared/ipc.ts`)

| 채널 | 방향 | payload | 용도 |
|---|---|---|---|
| `settings:get` / `settings:set` | dashboard·pet → main (invoke) | `Settings` / `Partial<Settings>` | 설정 읽기·쓰기 |
| `settings:changed` | main → 모든 창 | `Settings` | 변경 알림 |
| `session:start` / `session:stop` | dashboard → main (invoke) | – | 세션 시작·정지 |
| `session:state` | main → 모든 창 | `{ state: 'idle'|'loading'|'running'|'error', providerStatus, fps }` | 상태 표시 |
| `detector:control` | main → detector | `{ cmd: 'start'|'stop', habits: Habit[] }` | 감지 제어 |
| `detector:status` | detector → main (send) | `{ providerStatus, fps }` | 로딩·성능. 메인이 감지 창에서 온 마지막 값만 보관(task-02). `session:state`로 전달은 task-05 |
| `detector:event` | detector → main | `HabitEvent` | 발생 시작·갱신·종료 |
| `detector:alert` | detector → main | `{ eventId, habit, confidence }` | 알림 |
| `detector:faceNotice` | detector → main → dashboard | `reason | null` | 얼굴 미인식 안내 |
| `pet:alert` | main → pet | `{ eventId, habit, confidence }` | 말풍선 |
| `pet:drag` | pet → main (send) | `{ phase: 'start'|'move'|'end', screenX, screenY }` | 창 이동(메인이 setPosition, workArea로 제한) |
| `pet:click` | pet → main | – | 대시보드 열기/포커스 |
| `pet:mouseRegion` | pet → main | `{ interactive: boolean }` | 클릭 통과 전환 |
| `dev:falsePositive` | pet → main (invoke) | `{ eventId, habit }` | 오탐 처리 + 스냅샷 요청 |
| `dev:snapshot` | main ↔ detector (invoke) | – → `Frame[]` | 링 버퍼 3초 |
| `dev:openRecorder` | dashboard → main (send) | – | 좌표 녹화 도구 창 열기 (개발 모드 전용) |
| `dev:saveFixture` | recorder → main (invoke) | `Fixture` → `SaveFixtureResult` | 녹화 픽스처 저장 (개발 모드 전용, 9장). 결과 `{ ok: true, path, frames }` 또는 `{ ok: false, error: 'invalid'|'invalidName'|'exists'|'io'|'notDev', detail? }` |
| `report:get` | dashboard → main (invoke) | `{ range: 'today'|'7d' }` → `Session[]` | 리포트 원본 |
| `records:clear` | dashboard → main (invoke) | – | 전체 삭제 |

preload는 채널마다 타입이 있는 함수만 노출한다(`api.settings.get()` 등). 임의 채널 send 함수를 노출하지 않는다.
- 메인은 보낸 창(`event.sender`)을 확인해 정해진 창에서 온 요청만 처리한다(pet:click은 펫, detector:status는 감지 창, dev:openRecorder는 대시보드, dev:saveFixture는 녹화 창).
- 개발 모드가 아니면 `dev:openRecorder`, `dev:saveFixture` 핸들러를 등록하지 않는다.

---

## 7. 저장 (`electron/main/store.ts`)
- 위치: `app.getPath('userData')/settings.json`, `.../sessions/YYYY-MM-DD.json`(그날 시작한 세션 배열, 날짜는 로컬 시각).
- 쓰기: `*.tmp`에 쓴 뒤 rename. 세션은 이벤트 종료·구간 변경·정지 때 저장, 진행 중에는 `30초`마다 저장.
- 앱 시작 시: `retentionDays`보다 오래된 파일 삭제, `endedAt=null`인 세션은 마지막 이벤트 시각으로 닫음.
- 앱 종료(`before-quit`) 시 진행 중 세션을 정지 처리 후 저장.
- 오탐 스냅샷(개발 모드): `<프로젝트 루트>/tests/fixtures/false-positives/<YYYYMMDD-HHmmss>-<habit>.json`, 픽스처 형식(9장) + `label: { habit, expected: 'negative' }`.

---

## 8. 창별 동작

### 8.1 감지 창
- `show: false`, `backgroundThrottling: false`. 세션 시작 명령을 받으면 웹캠·모델을 연다. 정지 시 카메라 트랙을 끄고 공급자 close.
- DOM 속성: `<body data-session-state="idle|loading|running|error">`, 습관별 `data-habit-state="<habit>:<verdict>"`(항목마다 `data-habit`, `data-confidence`도, `HabitStateView.tsx`).
- 개발 모드 판정 표시(task-03): 녹화 도구와 브라우저 하네스가 `habitPipeline`으로 판정을 돌려 **"판정 상태 (개발)"**와 습관별 `data-habit-state`를 보여 준다. 녹화 도구는 턱 괴기 점수·누적 머무름도 보여 준다. 알림·기록은 하지 않는다.
- 감지 창은 task-03에서 `data-habit-state` 자리(모두 none)만 있다. 세션 시작 명령으로 감지 루프 + 판정을 돌리는 실제 연결은 task-05.

### 8.2 펫 창
- 160×320 DIP, transparent, frame 없음, alwaysOnTop, skipTaskbar, resizable false, focusable false.
- 레이아웃: 아래쪽 펫 SVG(약 120×120 DIP), 그 위 말풍선 영역.
- 클릭 통과: 기본 `setIgnoreMouseEvents(true, { forward: true })`. 펫·말풍선 위로 포인터가 들어오면 `interactive: true`로 전환.
- 드래그/클릭: pointerdown 위치 기록 → 이동 거리 < `clickMaxMoveDip`로 pointerup이면 클릭, 아니면 드래그. 드래그 중 메인이 창을 옮기고, 창 전체가 현재 디스플레이 workArea 안에 있도록 제한. end에 위치 저장.
- 위치 복원: 저장 위치의 창 사각형이 어떤 디스플레이 workArea와도 겹치지 않으면 기본 위치(주 디스플레이 workArea 오른쪽 아래, 여백 16 DIP).
- 말풍선 (순수 로직 `src/windows/pet/balloonModel.ts`):
  - 일반 실행(DEC-016): 말풍선 1개. 표시 중 새 알림 → 줄 추가, 표시 시간 재시작. 줄 순서는 도착 순.
  - 개발 모드(DEC-030): 습관마다 1개, 최대 3개. 펫 바로 위부터 위로 쌓고 간격 8 DIP. 위에서 아래로 confidence 내림차순. 같은 습관이 다시 오면 그 말풍선 갱신. 말풍선마다 타이머·hover 유지. "아니에요" 버튼 → `dev:falsePositive`.
  - DOM: `data-balloon-count`, 말풍선마다 `data-habit`, `data-confidence`.
- SVG 캐릭터: 직접 그린 단순한 둥근 캐릭터, 미소 표정 1개(`src/windows/pet/PetSvg.tsx`).

### 8.3 대시보드 창
일반 창(약 960×720 DIP). 펫 클릭 시 열기, 이미 열려 있으면 `show()` + `focus()`. 첫 실행이면 자동으로 열고 `firstRunDone=true`.

위에서 아래 순서:
1. **상태 바**: 모델 상태(로딩 중/준비됨/감지 중/정지/오류/CPU 사용 중), fps, 시작·정지 버튼, 얼굴 미인식 안내 1줄.
2. **감지 모드**: 전체/선택 라디오, 선택 시 습관 체크박스 3개. 선택 0개면 시작 버튼 비활성 + 안내. 세션 중 변경 즉시 반영(새 구간).
3. **오늘 현황**: 습관별 오늘 횟수 카드 3개(감지하지 않은 습관은 "감지 안 함" 표시).
4. **리포트**: 기간 탭(오늘/최근 7일). 습관별 횟수·총 지속 시간·1회 평균 막대 차트, 시간대 타임라인(오늘: 0~23시 1시간 막대, 습관별 색). 오늘 세션 목록 → 선택하면 5분 단위 타임라인.
5. **해결 방법 제안**: 10장 규칙. 아래에 면책 문구.
6. **기록 전체 삭제** 버튼(확인 단계는 앱 안 인라인 확인, 브라우저 confirm 사용 안 함).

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
| nail-01~03 (검지/엄지/다른 손가락) | nailBiting positive |
| lip-01 (손 없이 입술 말아 넣기), lip-02 (윗니로 아랫입술 물기), lip-03 (엄지·검지로 뜯기) | lipBiting positive |
| neg-fingertip (손끝만 턱·입에 대고 생각하기) | negative |
| neg-phone (휴대폰 보기) | negative |
| neg-phone-tilt, neg-phone-tilt-02 (머리를 기울인 채 휴대폰 보기, lesson 001) | negative |
| neg-talking (말하기) | negative |
| neg-drinking (물 마시기) | negative |
| neg-scratching (얼굴 긁기) | negative |

### 9.2 혼동 행렬
`tests/unit/detectors.fixtures.test.ts`가 모든 픽스처(합성 + 녹화 + 오탐 스냅샷)를 재생해 행(기대: chinRest/nailBiting/lipBiting/negative) × 열(예측: 같은 4개 + `uncertainOnly`)의 표를 콘솔에 출력하고, 습관별 정밀도·재현율(픽스처 단위)과 부정 픽스처를 습관으로 판정한 횟수를 계산한다. 결과는 task 보고서(`docs/reports/task-0N.md`)에 붙인다.
- 예측: 픽스처에서 confirmed가 1번이라도 나온 습관(여러 개면 각각 셈). 없으면 `uncertainOnly` 또는 negative.
- `uncertainOnly`: **점수가 애매해서(ambiguous) 판단 보류한 프레임**이 있었던 픽스처. 얼굴·손이 없어서 보류한 프레임만 있으면 `uncertainOnly`가 아니라 negative로 센다.
- 검증 규칙(lesson 001에서 추가, 녹화 픽스처 대상):
  - 부정 픽스처를 습관으로 판정한 횟수 0(부정 → chinRest confirmed 0 포함).
  - **margin 단언**: 부정 녹화마다 턱 괴기 최대 머무름 < `dwellMs.chinRest`의 절반(현재 5s). 확정만 안 되면 통과가 아니라, 확정까지 여유가 있어야 한다.
  - **신호 margin**: 양성 턱 괴기 녹화(chinrest-01~04)의 받침 거리(손목·MCP 5점과 얼굴 옆선 띠의 기준선 = `FACE_OVAL` 454→152→234 구간 사이의 최소 거리, 프레임별) p90 < `zones.sideBand`, 휴대폰 부정 녹화(neg-phone, neg-phone-tilt, neg-phone-tilt-02)의 받침 거리 최소 > 2 × `zones.sideBand`.
- 실행: vitest 5는 통과한 테스트의 콘솔 출력을 숨기므로 표를 보려면 `--silent=false`가 필요하다.
  `npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false`

---

## 10. 리포트와 해결 방법 제안 (`src/report`)

순수 함수, 입력은 `Session[]`과 `now`. `falsePositive` 이벤트는 모두 제외.

| 함수 | 내용 |
|---|---|
| `detectTimeByHabit(sessions)` | 구간별로 습관이 감지 대상이었던 시간(ms) 합 |
| `summary(sessions, range)` | 습관별 횟수, 총 지속, 1회 평균, 시간당 횟수(분모 = detectTimeByHabit) |
| `hourlyTimeline(sessions, day)` | 0~23시 습관별 횟수 (이벤트 시작 시각 기준) |
| `sessionTimeline(session)` | 5분 단위 습관별 횟수 |
| `peakHour(sessions, habit)` | 가장 많은 1시간 구간 |
| `trend(prev, cur, habit)` | 시간당 횟수 증감률. prev 감지 시간 < 5분이면 null |
| `topHabits(summary)` | 상위 2개, 2위 < 1위×0.3이면 1개, 0회 습관 제외 |
| `buildAdvice(...)` | 아래 규칙으로 `AdviceItem[]` |

제안 규칙(습관별):
- 전체 감지 시간 ≥ 10분 그리고 그 습관 ≥ 3회 → **맞춤 제안** 문장 최대 3개: 가장 많은 시간대 문장, 1회 평균 지속 시간 문장, 직전 세션 대비 문장(비교 가능할 때) + 일반 해결 방법 2개.
- 그 밖 → 일반 해결 방법 2개 + "기록이 더 쌓이면 맞춤 제안을 보여드려요".
- 모든 습관 0회 → "아직 감지된 습관이 없어요" 문구만.
- 문장은 `advice.ts`의 템플릿 함수로 만든다(예: `peakHour: (habit, h) => \`${hourLabel(h)}에 ${name(habit)}가 가장 많아요. ...\``).
- 면책 문구는 제안 영역 아래에 항상 표시.

---

## 11. 테스트 전략 (WORKFLOW 1장 요약)

| 종류 | 도구 | 범위 | 언제 |
|---|---|---|---|
| static | tsc, ESLint(순수 영역 import 제한 포함) | 전체 | reviewer |
| unit | Vitest | features, detectors(합성+녹화 픽스처), session, report, balloonModel, store(임시 폴더) | generator는 파일 하나, reviewer는 전체 |
| e2e Mock | Playwright(브라우저, `src/dev/harness`, `?mock=&fast=1`) | 화면 흐름 | task 끝에 1회 |
| e2e 실제 모델 smoke | Playwright(브라우저, Chromium 가짜 카메라 기본 패턴) | 모델 로딩 → running → 얼굴 미인식 안내 | task 끝에 1회 |
| e2e Electron smoke | Playwright `_electron` | 펫 창 표시 → 클릭 → 대시보드 열림 | task 끝에 1회 |

- Playwright `workers: 1` 고정, 고정 대기 금지, `data-*` 속성을 기다린다.
- 실제 모델 smoke는 얼굴이 없는 가짜 카메라로 돈다(영상 파일 불필요). 판정 정확도는 unit에서만 본다.
- 브라우저 하네스는 감지·펫·대시보드 컴포넌트를 한 페이지에 띄우고 `src/shared/api.ts`의 메모리 구현으로 연결한다.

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
