# DECISION – 결정 기록

> 번호는 다시 매기지 않는다. 결정을 바꿀 때는 기존 기록의 Status를 `Superseded by DEC-0NN`으로 바꾸고 새 기록을 추가한다.
> Status: Proposed(제안) / Accepted(확정) / Superseded(대체됨)
> 작성일: 2026-12-11

---

## DEC-001 데스크톱 앱 기술 스택: Electron + Vite + React + TypeScript

- **Context**: 펫이 다른 앱 위에 항상 떠 있어야 하고, 브라우저 탭을 닫거나 최소화해도 감지가 계속되어야 한다.
- **Decision**: Electron + Vite + React + TypeScript(strict)로 Windows 데스크톱 앱을 만든다. 차트는 Recharts, 테스트는 Vitest(unit), Playwright(e2e, Electron 실행 포함), ESLint + tsc(static)를 쓴다.
- **Reason**:
  - 웹 앱은 투명·테두리 없는·항상 맨 위 창을 만들 수 없고, 펫을 화면 아무 곳에 띄울 수 없다.
  - 브라우저는 백그라운드 탭의 타이머와 requestAnimationFrame을 늦춰 감지가 끊긴다. Electron은 `backgroundThrottling: false`로 막을 수 있다.
  - 웹 기술(React, MediaPipe Web)을 그대로 쓸 수 있어 학습 비용이 적다.
- **Alternatives**: 웹 앱(PWA), Tauri(Rust 필요, WebView2의 카메라·WebGL 동작 검증 부담), Python + PyQt(UI와 테스트 생태계가 다름).
- **Consequences**: 앱 용량이 크다(약 100MB 이상). 창 3개 사이 IPC 설계가 필요하다.
- **Status**: Accepted

## DEC-002 Electron 창 구성과 IPC

- **Context**: 감지, 펫 표시, 리포트의 역할과 생명 주기가 다르다.
- **Decision**:
  - 감지 창: 화면에 보이지 않는 창. 웹캠과 MediaPipe를 실행한다. `backgroundThrottling: false`.
  - 펫 창: transparent, frame 없음, alwaysOnTop, skipTaskbar, 크기 고정.
  - 대시보드 창: 일반 창. 펫을 클릭하면 열린다.
  - 창 사이 통신은 preload + contextBridge를 통한 IPC로만 한다. `contextIsolation: true`, `nodeIntegration: false`.
- **Reason**: 감지를 별도 창에 두면 대시보드를 닫아도 감지가 이어진다. contextBridge는 렌더러가 Node API에 직접 접근하지 못하게 막는다.
- **Alternatives**: 한 창에서 모두 처리(펫 창이 투명이라 UI 배치가 어렵다), Worker에서 MediaPipe 실행(GPU delegate 제약 확인 필요).
- **Consequences**: IPC 채널 타입을 공유 정의로 관리해야 한다.
- **Status**: Accepted

## DEC-003 MediaPipe Tasks Vision (Face + Hand Landmarker)

- **Context**: 손과 얼굴의 위치 관계, 입술 상태, 머리 기울기가 필요하다.
- **Decision**: `@mediapipe/tasks-vision`의 Face Landmarker(랜드마크, blendshape, 얼굴 변환 행렬)와 Hand Landmarker(21점, 최대 2손)를 runningMode VIDEO로 쓴다. GPU delegate를 먼저 시도하고, 실패하면 CPU로 전환한다. Object Detector는 쓰지 않는다. 모델과 WASM은 `assets/models`에 포함하고 버전을 고정한다(CDN 사용 안 함). 랜드마크 떨림은 **One Euro 필터(minCutoff 1Hz, beta 20, dCutoff 1Hz)**로 보정한다(task-03에서 확정, 아래 근거).
- **Reason**: 학습 없이 기기 안에서 실시간으로 돌고, blendshape로 입술 말아 넣기·누르기를 바로 얻을 수 있다. 앱 내 포함은 오프라인 동작과 재현성을 보장한다.
- **Alternatives**: Object Detector로 휴대폰·컵 감지(DEC-009로 불필요), 직접 학습한 모델(범위 밖).
- **Consequences**: 모델 로딩이 느리므로 로딩 상태 UI(FR-02)가 필요하다. e2e에서 실제 모델은 smoke 1개만 쓴다.
  - smoothing 확정 근거(task-03, 녹화 8개의 턱 끝·손목 점, 단위 ×1e-3 얼굴 너비). 떨림은 2차 차분 평균, 지연 오차는 5프레임 중심 평균과의 RMS(전체/빠른 상위 10%)다. raw 6.83, 7.01/19.6 · EMA α=0.3 2.62, 32.5/71.5 · EMA α=0.7 5.61, 18.1/38.4 · **One Euro 1Hz β=20 1.86, 6.72/18.3**. One Euro는 떨림을 73% 줄이면서 지연 오차가 raw보다 크지 않다. EMA는 떨림을 줄이면 지연이 2.6~4.6배로 커진다. 턱 괴기 판정 결과는 모든 설정에서 같았다(느린 행동이라). 분석 스크립트는 커밋하지 않았다(task-03 보고서에 수치 기록).
- **Status**: Accepted

## DEC-004 파이프라인 구조와 순수 함수

- **Context**: 판정 로직을 웹캠 없이 테스트해야 한다. headless 환경에는 웹캠이 없다.
- **Decision**: 카메라 → 랜드마크 공급자(MediaPipe / Mock 교체 가능) → 특징 계산 → 습관 판정기(순수 상태 머신) → 이벤트 기록 → 펫 말풍선 / 대시보드 리포트 → 해결 방법 제안. `src/features`, `src/detectors`, `src/report`는 Electron, 브라우저 API, MediaPipe를 import하지 않는다.
- **Reason**: 판정 정확도를 unit 테스트와 픽스처로 빠르게 검증할 수 있고, e2e 횟수를 줄일 수 있다.
- **Alternatives**: 판정 로직을 React 컴포넌트 안에 두기(테스트가 느리고 어렵다).
- **Consequences**: 공급자 인터페이스와 프레임 데이터 타입을 먼저 정의해야 한다.
- **Status**: Accepted

## DEC-005 판정 기준값은 thresholds.ts 한 곳에

- **Context**: 기준값 조정이 자주 생긴다.
- **Decision**: 모든 판정 기준값은 `src/config/thresholds.ts`에만 둔다. 코드에 숫자를 직접 쓰지 않는다. 값 조정은 가벼운 수정 절차(WORKFLOW 16)로 처리한다.
- **Reason**: 조정 위치가 하나면 실수가 줄고 리뷰가 쉽다.
- **Alternatives**: 판정기별 상수, 사용자 설정 파일.
- **Consequences**: `?fast=1`의 1/10 축소도 이 파일의 값을 기준으로 적용한다.
- **Status**: Accepted

## DEC-006 습관은 위치가 아니라 행동으로 정의

- **Context**: 손이 입 근처에 있다는 것만으로는 물 마시기, 생각하기, 얼굴 긁기와 구분되지 않는다.
- **Decision**:
  - 턱 괴기: 손바닥·손목·주먹·손가락 마디가 턱 아래나 볼 아래쪽을 받치고, 머리가 손 쪽으로 기운 상태가 거의 움직이지 않고 유지되는 것. 손끝만 대는 자세는 제외. 점수 합산: 손목·손가락 뿌리 관절이 턱 구역에 있음(+), 손목이 턱 끝보다 아래(+), 손가락이 위를 향함(+), 머리가 손 쪽으로 기울어짐(+), 머리와 손이 함께 움직임(+), 손끝만 입 구역에 있음(−).
  - 손톱 물어뜯기: 손끝 하나가 입 안쪽 구역에 들어가 있고, 작은 반복 움직임이 이어지는 것.
  - 입술 깨물기/뜯기: 손 없이 입술을 물거나 말아 넣은 blendshape 상태, 또는 엄지·검지 끝을 모은 채 입술 바깥 윤곽선 근처에서 작게 반복해 움직이는 것.
  - 구분: 손끝 하나가 입 안쪽 구역 → 손톱. 엄지·검지가 모인 채 입술 윤곽선 → 입술.
  - 말하는 중(입 모양이 빠르게 바뀜)에는 입술 깨물기/뜯기를 판정하지 않는다.
- **Reason**: 행동 신호를 여러 개 조합하면 비슷한 위치의 다른 동작과 구분된다.
- **Alternatives**: 손-입 거리만으로 판정(오탐이 많다).
- **Consequences**: 특징 계산이 늘어나지만 모두 순수 함수로 테스트할 수 있다.
- **Status**: Accepted

## DEC-007 판정 결과 3단계와 정밀도 우선

- **Context**: 잘못된 알림은 사용자가 앱을 신뢰하지 않게 만든다.
- **Decision**: 판정 결과는 확정 / 판단 보류 / 아님. 판단 보류는 알림과 기록을 하지 않는다. 애매하면 세지 않는다.
- **Reason**: 인식률보다 정밀도가 사용자 경험에 더 중요하다.
- **Alternatives**: 확률 점수를 그대로 기록.
- **Consequences**: 실제 습관 일부를 놓친다(인식률 목표를 70%로 낮게 잡는 이유, DEC-019).
- **Status**: Accepted

## DEC-008 고개 숙임으로 딴짓을 추측하지 않는다

- **Context**: 고개 숙임은 필기, 독서, 휴대폰 확인 등 이유가 다양하다.
- **Decision**: 화면에 직접 보이는 행동만 기록한다. 고개 숙임만으로 아무것도 판정하지 않는다.
- **Reason**: 추측 기반 기록은 오탐이고 사용자에게 불쾌하다.
- **Alternatives**: 고개 숙임 시간을 "집중 저하"로 기록.
- **Consequences**: 거북목·자세 관련 기능은 범위 밖이다.
- **Status**: Accepted

## DEC-009 휴대폰 사용은 감지하지 않는다

- **Context**: 휴대폰 사용은 업무나 중요한 연락일 수 있다.
- **Decision**: 휴대폰 사용을 나쁜 습관으로 보지 않고 감지하지 않는다. Object Detector도 쓰지 않는다. 대신 휴대폰을 보는 동작이 다른 습관으로 잘못 판정되지 않는지 부정 픽스처로 검증한다.
- **Reason**: 사용자의 정당한 행동을 나쁜 습관으로 세면 신뢰를 잃는다. 모델 하나를 줄여 성능도 좋아진다.
- **Alternatives**: 휴대폰 사용 시간 기록(선택 기능).
- **Consequences**: 휴대폰 관련 통계가 없다.
- **Status**: Accepted

## DEC-010 입술 깨물기와 입술 뜯기를 하나의 습관으로

- **Context**: 2D 웹캠으로 이로 무는 것과 손으로 뜯는 것을 따로 정확히 세기 어렵고, 해결 방법도 거의 같다.
- **Decision**: "입술 깨물기/뜯기" 하나로 판정하고 기록한다. 두 가지 신호 중 하나가 이어지면 인정한다(DEC-006).
- **Reason**: 분류를 줄이면 정밀도가 올라가고 리포트가 단순해진다.
- **Alternatives**: 두 습관으로 분리.
- **Consequences**: 리포트에서 깨물기와 뜯기를 따로 볼 수 없다.
- **Status**: Accepted (판정 신호 중 "손 없이 깨물기"는 DEC-038로 MVP에서 제외)

## DEC-011 펫은 걷지 않고 한 곳에 머문다

- **Context**: 펫이 돌아다니면 작업 화면을 가리고 주의를 빼앗는다.
- **Decision**: 펫은 처음에 주 모니터 작업 영역 오른쪽 아래에 가만히 있고, 사용자가 드래그로만 옮긴다. 위치는 저장된다. 표정은 미소 하나만 쓰고 다른 상태 변화는 없다. 그림은 직접 만든 간단한 SVG이며 기존 캐릭터를 따라 그리지 않는다.
- **Reason**: 집중을 방해하지 않는 것이 교정 도구의 전제다. 애니메이션을 줄이면 구현 시간과 CPU 사용도 줄어든다.
- **Alternatives**: 화면 하단을 걷는 펫, 습관에 따라 표정 변화.
- **Consequences**: 알림은 말풍선 하나로만 전달한다.
- **Status**: Accepted

## DEC-012 학습이 아니라 픽스처로 검증

- **Context**: 모델 학습은 범위 밖이고, 기준값의 효과를 반복해서 확인해야 한다.
- **Decision**: 합성 좌표 픽스처(코드로 생성)와 직접 녹화한 좌표·blendshape JSON(영상 아님)으로 판정기를 검증한다. 픽스처별 결과를 혼동 행렬로 출력한다.
- **Reason**: 빠르고 재현 가능하며 영상 저장 금지 원칙을 지킨다.
- **Alternatives**: 영상 녹화 후 재생(개인정보 부담), 수동 확인만.
- **Consequences**: 좌표 녹화 도구(FR-20)가 필요하다.
- **Status**: Accepted

## DEC-013 해결 방법 제안은 규칙 기반

- **Context**: 서버와 외부 API 없이 제안을 만들어야 한다.
- **Decision**: 리포트 아래에 상위 습관의 해결 방법을 규칙으로 만든다. 맞춤 제안은 가장 많은 시간대, 1회 평균 지속 시간, 직전 세션 대비 증감을 근거로 문장을 만든다. 일반 해결 방법은 손톱·입술은 습관 반전 훈련(알아차리기 → 경쟁 반응: 주먹 쥐기, 손을 무릎 위에 두기), 손을 바쁘게 하는 도구, 손톱·입술 관리이고, 턱 괴기는 모니터·의자 높이 조정, 정기 휴식이다. 문구는 `src/content/advice.ts` 한 곳에 둔다. 의학 면책 안내를 함께 표시한다.
- **Reason**: 결과가 예측 가능하고 테스트할 수 있다. 문구 수정은 가벼운 절차로 처리한다.
- **Alternatives**: LLM 생성(여유 시 AI 습관 코치로 분리).
- **Consequences**: 문장 종류가 제한적이다.
- **Status**: Accepted

## DEC-014 Vite 기반 Electron 템플릿

- **Context**: Vite와 Electron을 묶는 템플릿 선택이 프로젝트 구조와 빌드 명령을 정한다.
- **Decision**: **electron-vite 6.0.0**을 쓴다 (electron 45.7.0, vite 8.4.2). 진입점은 기본 폴더 대신 직접 지정한다: main `electron/main/index.ts`, preload `electron/preload/index.ts`, renderer root `src`(입력 `src/windows/{detector,pet,dashboard}/index.html`). 출력은 `out/`이다. package.json은 `"type": "commonjs"`로 두어 main·preload가 CJS로 나오게 한다(sandbox preload 동작 조건). 브라우저 하네스는 별도 `vite.harness.config.mts`로 띄운다. TypeScript는 7.x가 아닌 **6.0.3**으로 고정한다. typescript-eslint 8.75.0의 peer 범위가 `<6.1.0`이기 때문이다. 모든 의존성은 정확한 버전으로 고정한다.
- **Reason**: electron-vite 6.0.0의 peer 범위(vite ^6~^8)와 engines(node >=22.12)가 Node v26.14.0과 맞고, Electron 45에서 build·dev가 바로 동작했다(task-01). main/preload/renderer 빌드를 설정 파일 하나로 관리하고, dev에서 렌더러 URL을 넣어 준다. 라이브러리 API를 추측하지 않고 설치해서 확인했다(WORKFLOW 27).
- **Alternatives**: vite-plugin-electron(대체안으로 승인받았으나 필요 없었음), Electron Forge + Vite 플러그인.
- **Consequences**: 명령어는 CLAUDE.md에 확정했다. TypeScript 7로 올리려면 typescript-eslint가 지원한 뒤에 올린다.
- **Status**: Accepted (2026-12-11, task-01)

---

## 사용자 답변 기록 (2026-12-11 planning)

## DEC-015 판정 타이밍

- **Context**: 머무름 시간, 쿨다운, 발생 경계, 말하는 중 판단, 처리 속도를 숫자로 정해야 한다. (질문 A1, A2, A3, A6, A8)
- **Decision**: 머무름 시간은 턱 괴기 10초, 손톱 3초, 입술 3초. 같은 습관 알림 쿨다운은 60초(습관마다 따로 센다)이고, 이어지는 동안은 기록 1건으로 합친다. 신호가 2초 이상 끊기면 발생 종료. 최근 1초 동안 입 벌림 blendshape가 크게 변하면 말하는 중으로 보고 입술 판정을 멈춘다. 처리 속도는 15fps 이상이고, 미달이면 Hand 추론을 격프레임으로 한다. 모든 값은 thresholds.ts에 둔다.
- **Reason**: 턱 괴기는 잠깐 손을 대는 동작과 구분하려면 길게, 손톱·입술은 짧은 반복 행동이라 3초. 반복 알림은 무시하게 만든다. 잠깐 가려지는 것은 같은 발생으로 본다.
- **Alternatives**: 모든 습관에 같은 머무름 시간 적용, 쿨다운 없음.
- **Consequences**: 실제 녹화 픽스처로 값을 조정할 수 있다(가벼운 수정).
- **Status**: Accepted

## DEC-016 여러 습관이 겹치면 한 말풍선에 줄바꿈으로

- **Context**: 서로 다른 습관이 동시에 확정될 수 있다. (질문 A4)
- **Decision**: 하나의 말풍선에 습관 하나당 한 줄씩 줄바꿈해서 모두 적는다. 말풍선이 떠 있는 동안 다른 습관이 확정되면 그 줄을 추가하고 표시 시간(5초)을 다시 센다.
- **Reason**: 말풍선이 겹치지 않으면서 나타난 습관을 모두 알린다.
- **Alternatives**: 먼저 확정된 하나만 표시, 말풍선 여러 개.
- **Consequences**: 펫 창 안에 최대 3줄이 들어가도록 말풍선 글자 크기를 정해야 한다.
- **Status**: Accepted (일반 실행에만 적용. 개발 모드는 DEC-030이 대체)

## DEC-017 손톱과 입술을 구분하지 못하면 판단 보류

- **Context**: 손이 입 근처에 있으나 손끝 하나인지 집는 모양인지 애매할 수 있다. (질문 A5)
- **Decision**: 판단 보류로 처리하고 세지도 알리지도 않는다. 개발 로그에만 `ambiguous_mouth`로 남긴다.
- **Reason**: 정밀도 우선(DEC-007). 로그는 기준값 조정 근거가 된다.
- **Alternatives**: 둘 중 점수가 높은 쪽으로 기록, "입 주변 습관"이라는 별도 분류.
- **Consequences**: 애매한 구간은 통계에서 빠진다.
- **Status**: Accepted
- **Note (task-04, 2026-12-11, 아래 경계 조건은 DEC-040으로 대체됨: 지금은 "집기 match ∧ (손톱 match ∨ 선 안쪽으로 `zones.innerLineBand` 이상 들어간 손끝)")**: "애매함"은 입술 (b) 집기가 match일 때만 따진다. 이때 손톱도 match이거나 손끝이 입 안쪽 구역 안 또는 경계 `zones.boundaryMargin` 이내면 둘 다 판단 보류(ambiguous_mouth)로 둔다. 집기 match 없이 손끝이 경계 근처라는 이유만으로 보류하면, 손톱 손끝이 늘 경계 근처에 있어(nail-01 p50 −0.006) 손톱 재현율이 67%로 떨어졌다(SPEC 4.3 통합기).

## DEC-018 얼굴 미인식 시 이유를 추측해 짧게 안내

- **Context**: 얼굴이나 손이 안 보이면 판정할 수 없다. 사용자는 이유를 모른다. (질문 A7)
- **Decision**: 해당 프레임은 판단 보류로 처리한다. 얼굴이 **10초 이상** 보이지 않으면 대시보드에 추측한 이유와 해결 방법을 한 문장으로 표시한다(카메라 사용 불가 / 가려짐 / 조명 부족 / 화면 밖 / 너무 멂 / 그 밖). 판단 신호와 문구는 PRD 4장에 있고, 문구는 advice.ts, 기준값은 thresholds.ts에 둔다. 펫은 조용히 있는다.
- **Reason**: 사용자가 스스로 원인을 고칠 수 있게 한다. 10초는 잠깐 고개를 돌릴 때마다 안내가 뜨는 것을 막는다.
- **Alternatives**: 3초 기준(사용자가 거절), 고정 문구 하나만 표시.
- **Consequences**: 감지 창에서 프레임 평균 밝기 계산이 필요하다(축소 이미지로 가볍게).
- **Status**: Accepted

## DEC-019 정확도 목표와 녹화 픽스처

- **Context**: 판정 task의 완료 조건을 숫자로 정해야 한다. (질문 B1~B3)
- **Decision**: 녹화 픽스처 기준 습관별 정밀도 90% 이상, 인식률 70% 이상, 부정 픽스처 오탐 0건. 녹화 픽스처는 습관별 양성 3개와 부정 5개(손끝 대기, 휴대폰 보기, 말하기, 물 마시기, 얼굴 긁기), 각 10~20초.
- **Reason**: 부정 픽스처는 나쁜 습관이 아니라 **습관과 비슷해 보여 착각하기 쉬운 정상 동작**이다. 이 동작들에서 판정기가 아무것도 세지 않는지 확인해야 정밀도를 보장할 수 있다. 17시간 안에 녹화할 수 있는 양이다.
- **Alternatives**: 인식률 목표를 높게(보류 원칙과 충돌), 공개 데이터셋 사용(좌표·blendshape 형식이 다름).
- **Consequences**: 녹화 도구(FR-20)를 판정 task 전에 만들어야 한다(task-02).
- **Status**: Accepted

## DEC-020 말풍선 표시와 문구

- **Context**: 알림의 길이, 문구, 모드별 차이를 정해야 한다. (질문 C1 표시 시간, C2, C3)
- **Decision**: 말풍선은 5초 뒤 사라지고, 마우스를 올리면 유지된다. 문구는 "턱을 괴고 있어요 🙂", "손톱을 물고 있어요", "입술을 깨물고 있어요"이고 advice.ts에 둔다. 전체 감지 모드와 선택 감지 모드의 알림 방식은 같다. 모드는 무엇을 감지하는지만 바꾼다.
- **Reason**: 비난하지 않는 짧은 알림. 모드별 차이를 없애 테스트 경우의 수를 줄인다.
- **Alternatives**: 모드별 다른 알림, 소리 알림.
- **Consequences**: 문구 수정은 가벼운 절차로 처리한다.
- **Status**: Accepted

## DEC-021 "아니에요" 버튼은 개발 모드 전용, 내보내기 버튼 없음

- **Context**: 처음 설계 원칙 8은 말풍선에 "아니에요" 버튼을 두고 좌표를 내보낼 수 있게 했다. 사용자 검토 결과 이 버튼은 정확도를 확인하는 개발자용이지 일반 사용자에게는 필요 없다. (질문 C1, C4, C5)
- **Decision**: "아니에요" 버튼은 개발 모드(개발 서버 실행 또는 `--dev` 옵션)에서만 말풍선에 표시한다. 누르면 그 기록을 통계에서 제외(오탐 표시)하고, 직전 3초의 랜드마크 좌표와 blendshape를 픽스처 형식 JSON으로 `tests/fixtures/false-positives/`에 바로 저장한다. 별도의 "개발용 내보내기" 버튼은 만들지 않는다.
- **Reason**: 사용자 화면을 단순하게 유지하면서 개발 중에는 오탐 자료를 바로 픽스처로 모을 수 있다. 내보내기 단계를 없애 구현과 절차가 줄어든다.
- **Alternatives**: 완전 삭제(오탐 자료를 녹화 도구로만 모아야 함), 사용자용으로 유지(화면이 복잡해짐), 내보내기 버튼 유지.
- **Consequences**: 설계 원칙 8을 이 기록으로 대체한다. 감지 창은 개발 모드에서만 최근 3초 프레임 링 버퍼를 유지한다. 일반 실행에서는 좌표를 메모리 밖에 저장하지 않는다.
- **Status**: Accepted

## DEC-022 펫 창 크기·드래그 단위와 동작

- **Context**: 펫 창 크기, 드래그와 클릭 구분, 화면 변경, 중복 창 처리를 정해야 한다. 사용자는 화면 크기에 따라 달라지지 않는 단위를 원했다. (질문 C6~C10)
- **Decision**:
  - 모든 크기와 거리는 **DIP(논리 픽셀)**로 명시한다. Electron 좌표는 DIP이며 Windows 배율(125%, 150% 등)에 맞춰 자동 조정된다.
  - 드래그/클릭 구분: 이동 거리 5 DIP 미만이면 클릭.
  - 펫 창 크기: 160×200 DIP(말풍선 영역 포함). → DEC-030에서 160×320 DIP로 변경.
  - 저장된 위치가 현재 화면들 밖이면 주 모니터 작업 영역 오른쪽 아래로 되돌린다.
  - 대시보드가 열려 있을 때 펫을 클릭하면 대시보드를 앞으로 가져온다.
  - 감지가 정지 중이어도 펫은 보이고, 말풍선만 뜨지 않는다.
- **Reason**: DIP는 배율이 다른 노트북에서도 손으로 느끼는 거리가 비슷하다. 화면 비율 단위는 큰 모니터에서 클릭이 드래그로 잘못 인식되기 쉽다.
- **Alternatives**: 물리 픽셀, 화면 너비 비율, 펫 크기 대비 비율.
- **Consequences**: 위치 저장 시 DIP 좌표와 화면 정보를 함께 저장한다.
- **Status**: Accepted

## DEC-023 감지 모드 동작

- **Context**: 선택 감지 모드의 예외 상황과 세션 중 변경 처리를 정해야 한다. (질문 D1, D2)
- **Decision**: 선택 감지 모드에서 습관을 하나도 고르지 않으면 감지 시작 버튼을 비활성화하고 "습관을 1개 이상 골라 주세요"를 표시한다. 세션 중간에 모드나 선택을 바꾸면 세션은 이어 가고, 바뀐 시점을 세션 안의 구간으로 기록한다. 리포트의 시간당 횟수는 습관별로 실제 감지한 시간만 분모로 쓴다.
- **Reason**: 아무것도 세지 않으면서 카메라를 켜 두는 상황을 막는다. 감지하지 않은 시간을 "0회"로 잘못 보이게 하지 않는다.
- **Alternatives**: 모드 변경 시 새 세션 시작, 선택 0개면 전체 감지로 되돌리기.
- **Consequences**: 세션 데이터에 구간 목록(시작 시각, 모드, 선택 습관)이 들어간다.
- **Status**: Accepted

## DEC-024 감지는 수동 시작, 세션 정의

- **Context**: 앱을 켜자마자 카메라를 켤지 정해야 한다. (질문 D3, D4)
- **Decision**: 앱을 켜면 펫이 바로 뜨고, 처음 실행이면 대시보드도 자동으로 열린다. 감지는 사용자가 시작 버튼을 눌러야 시작한다. 시작부터 정지(또는 앱 종료)까지가 세션 1개다.
- **Reason**: 카메라가 켜지는 것을 사용자가 명확히 알아야 한다(프라이버시).
- **Alternatives**: 실행 즉시 감지, 지난번 상태 복원.
- **Consequences**: 앱 종료 시 진행 중인 세션을 저장하고 닫아야 한다.
- **Status**: Accepted

## DEC-025 리포트와 해결 방법 제안 기준

- **Context**: 맞춤 제안의 최소 조건, 비교 기준, 타임라인 단위를 정해야 한다. (질문 E1~E5)
- **Decision**:
  - 맞춤 제안 최소 조건: 누적 감지 시간 10분 이상 그리고 해당 습관 3회 이상. 못 채우면 일반 해결 방법(누구에게나 같은 습관별 기본 방법)과 "기록이 더 쌓이면 맞춤 제안을 보여드려요"만 표시한다.
  - 직전 세션 대비: 시간당 횟수로 비교하고, 직전 세션이 5분 미만이면 비교하지 않는다.
  - 타임라인: 오늘 1시간 단위 막대, 세션 상세 5분 단위.
  - 리포트 기간: 오늘, 최근 7일.
  - 제안 습관 수: 상위 2개. 2위가 1위의 30% 미만이면 1개.
- **Reason**: 기록이 적을 때 1~2번의 우연을 패턴처럼 말하지 않게 한다. 세션 길이가 달라도 공정하게 비교한다.
- **Alternatives**: 조건 없이 항상 맞춤 제안, 총 횟수로 비교.
- **Consequences**: 리포트 계산 함수(src/report)가 감지 시간 분모를 받아야 한다.
- **Status**: Accepted

## DEC-026 세션 기록과 설정은 메인 프로세스가 파일로 저장

- **Context**: 창 3개가 같은 설정과 기록을 공유한다. (질문 F1)
- **Decision**: 메인 프로세스가 `app.getPath('userData')` 아래 JSON 파일로 저장한다(`settings.json`, `sessions/YYYY-MM-DD.json`). 렌더러는 IPC로만 읽고 쓴다.
- **Reason**: localStorage는 창마다 상태가 엇갈릴 수 있다. 새 의존성이 필요 없다.
- **Alternatives**: 렌더러 localStorage/IndexedDB, electron-store, SQLite.
- **Consequences**: 쓰기 중 종료에 대비해 임시 파일에 쓴 뒤 이름을 바꾸는 방식으로 저장한다.
- **Status**: Accepted

## DEC-027 기록 보관 기간과 저장 내용

- **Context**: 필요한 만큼만 보관해야 한다. (질문 F2, F3)
- **Decision**: 세션은 30일 뒤 자동 삭제하고, 대시보드에 "기록 전체 삭제" 버튼을 둔다. 저장하는 것은 이벤트(습관, 시작·끝 시각, 지속 시간)와 감지 모드 구간뿐이다. 좌표는 개발 모드의 "아니에요" 스냅샷과 녹화 도구에서만 저장한다.
- **Reason**: 영상 저장 금지 원칙의 연장이다.
- **Alternatives**: 무기한 보관, 사용자가 기간 설정.
- **Consequences**: 앱 시작 시 오래된 세션 파일을 정리한다.
- **Status**: Accepted

## DEC-028 task 구성과 시간 배분

- **Context**: task는 최대 7개(WORKFLOW 19), 전체 17시간(버퍼 1시간). (질문 G1, G2, G4)
- **Decision**:
  | task | 내용 | 예상 |
  |---|---|---|
  | 01 | 골격, 템플릿 확정(DEC-014), 창 3개, IPC, Mock/실제 smoke e2e 시간 측정 | 2h |
  | 02 | 카메라, MediaPipe 공급자, Mock 공급자, 좌표 녹화 도구 | 2.5h |
  | 03 | 특징 계산 + 턱 괴기 판정 | 2.5h |
  | 04 | 손톱 물어뜯기 + 입술 깨물기/뜯기 판정, 말하는 중·보류 처리 | 3h |
  | 05 | 세션 기록·저장, 감지 모드 | 2h |
  | 06 | 펫 말풍선, 개발 모드 "아니에요", 대시보드 리포트, 얼굴 미인식 안내 | 2.5h |
  | 07 | 해결 방법 제안, 면책 안내, 마무리 | 1.5h |
  | 버퍼 | | 1h |
- **Reason**: 의존 순서대로 묶고, 판정을 두 task로 나눠 혼동 행렬 검토 시점을 두 번 만든다.
- **Alternatives**: 판정 3종을 한 task로.
- **Consequences**: 실제 소요 시간은 PROGRESS.md에 기록하고 이후 예상의 근거로 쓴다.
- **Status**: Accepted

## DEC-029 여유 시 기능 우선순위

- **Context**: MVP 이후 남는 시간의 사용 순서. (질문 G3)
- **Decision**: 시스템 트레이 → 개인 캘리브레이션 → Windows 설치 파일(.exe) → AI 습관 코치.
- **Reason**: 작고 위험이 적은 순서다.
- **Alternatives**: AI 습관 코치 우선.
- **Consequences**: AI 습관 코치는 통계만 전송하고 API 키는 코드에 넣지 않는다.
- **Status**: Accepted

## DEC-030 개발 모드에서는 습관마다 말풍선을 따로, 세로로 쌓기

- **Context**: 개발 모드에서 여러 습관이 함께 확정되면, 개발자가 그중 **어떤 습관이 오탐인지** 골라서 "아니에요"를 눌러야 한다. 한 말풍선에 여러 줄로 적으면(DEC-016) 습관별로 오탐을 표시할 수 없다.
- **Decision**:
  - 개발 모드에서는 습관마다 말풍선을 따로 띄우고, 말풍선마다 "아니에요" 버튼을 하나씩 둔다. 누르면 그 습관 기록만 오탐으로 처리하고 스냅샷에 습관 이름을 함께 저장한다.
  - 말풍선은 펫 위 같은 세로선에 겹치지 않게 놓고, 펫 바로 위부터 위로 쌓는다. 간격은 8 DIP, 최대 3개(습관 수).
  - 확신도(0~1)가 가장 높은 습관을 맨 위에 두고, 아래로 갈수록 낮다. 새 말풍선이 오면 다시 정렬한다.
  - 말풍선마다 표시 시간(5초)과 마우스 올림 유지를 따로 적용한다.
  - 일반 실행은 DEC-016(한 말풍선, 줄바꿈)을 그대로 따른다.
  - 펫 창 크기를 160×320 DIP로 늘려 말풍선 3개가 들어갈 자리를 둔다. 투명 영역의 클릭은 뒤 창으로 통과하므로 사용자 작업을 가리지 않는다.
- **Reason**: 습관별로 오탐을 분리해야 기준값 조정에 쓸 픽스처가 정확해진다. 크기가 고정된 창 안에서 위로 쌓으면 펫 위치가 바뀌지 않는다. 확신도가 높은 것을 위에 두면 개발자가 가장 의심스러운(확신도 낮은) 말풍선을 펫 가까이에서 바로 확인할 수 있다.
- **Alternatives**: 한 말풍선 안에 습관별 버튼(좁은 창에서 버튼이 작아짐), 가로로 나란히(창 너비가 커짐), 겹쳐서 표시.
- **Consequences**:
  - 판정기는 확정 결과와 함께 확신도(0~1)를 내야 한다. 턱 괴기는 점수 합산을 정규화하고, 손톱·입술은 신호 충족 정도로 계산한다. 계산식의 기준값은 thresholds.ts에 둔다.
  - 펫을 화면 위쪽으로 옮겨도 펫 창 전체가 작업 영역 안에 있도록 드래그 위치를 제한한다.
  - 일반 실행과 개발 모드의 말풍선 배치가 다르므로 펫 창 unit 테스트에서 두 경우를 모두 확인한다.
- **Status**: Accepted

## DEC-031 브랜치 없이 main에 바로 커밋

- **Context**: 혼자 진행하는 프로젝트다.
- **Decision**: 작업 브랜치를 만들지 않고 main에 바로 커밋한다. task가 끝날 때 결과와 함께 커밋한다(WORKFLOW 25-1).
- **Reason**: 리뷰어가 따로 없어 브랜치와 병합 절차가 시간만 쓴다.
- **Alternatives**: task마다 브랜치를 만들고 병합.
- **Consequences**: 커밋 전에 static과 unit 테스트 통과를 확인한다. 되돌릴 때는 `git revert`를 쓴다.
- **Status**: Accepted

## DEC-032 실제 모델 smoke e2e 시간 측정을 task-02로 옮김

- **Context**: WORKFLOW 10은 task-01에서 Mock e2e와 실제 모델 smoke e2e의 소요 시간을 측정하라고 한다. 그런데 MediaPipe 모델과 공급자는 task-02에서 들어온다.
- **Decision**: task-01에서는 Mock(브라우저 하네스) e2e와 Electron smoke e2e 시간을 측정하고, 실제 모델 smoke e2e 시간은 task-02 끝에 측정해 PROGRESS.md에 기록한다.
- **Reason**: 모델 없이 실제 모델 smoke를 만들 수 없다. task-01에 모델 작업을 당겨 오면 task-01이 커진다.
- **Alternatives**: task-01에 모델 다운로드·로딩만 당겨 와서 측정.
- **Consequences**: task-02 예상 시간은 task-01의 Mock 측정값만 근거로 말한다.
- **Status**: Accepted (2026-12-11 사용자 확정)

## DEC-033 `?fast=1`이 줄이는 시간 값의 범위

- **Context**: task-01 문서에는 "…Ms 값만 1/10"이라고 적었지만, SPEC 1.2는 머무름·쿨다운·말풍선 표시·얼굴 미인식 안내 네 가지만 적었다. 분석 창(`talking.windowMs`, `motion.windowMs`)을 1/10로 줄이면 100ms가 되어, 15fps 픽스처에서는 움직임·말하기 판정이 깨진다.
- **Decision**: `timing(fast)`는 `dwellMs.*`, `alert.cooldownMs`, `alert.balloonMs`, `faceNotice.afterMs`만 줄인다. `gapMs`, `talking.windowMs`, `motion.windowMs`, `dev.snapshotMs`는 그대로 둔다. 줄이는 경로 목록은 thresholds.ts의 `FAST_SCALED_PATHS`에 둔다.
- **Reason**: e2e를 빠르게 돌리면서도 판정 결과가 fast 여부와 상관없이 같게 유지된다.
- **Alternatives**: 모든 …Ms 값을 줄임, gapMs도 함께 줄임.
- **Consequences**: fast 모드에서도 발생 종료 판단에 2초가 걸린다. e2e는 이 시간을 `data-*` 속성으로 기다린다.
- **Status**: Accepted (2026-12-11, task-01 리뷰에서 정리)

## DEC-034 렌더러 CSP는 task-06에서 정한다

- **Context**: task-01에는 Content-Security-Policy 메타 태그가 없다. dev 모드에서 React refresh 인라인 스크립트와 충돌할 수 있고, dev 실행 때 Electron 보안 경고가 뜰 수 있다.
- **Decision**: 지금은 sandbox, contextIsolation, nodeIntegration false로 위험을 낮춘 상태로 둔다. 빌드본에만 적용할 CSP는 화면이 완성되는 task-06에서 추가할지 정한다.
- **Reason**: 외부 리소스를 쓰지 않는 로컬 앱이라 당장 위험이 낮다. 화면 구성이 정해진 뒤에 정책을 정해야 다시 고칠 일이 적다.
- **Alternatives**: task-01에서 바로 추가.
- **Consequences**: dev 실행 시 보안 경고가 콘솔에 보일 수 있다.
- **Resolution (2026-12-13, 사용자 결정)**: 빌드본에만 CSP를 적용한다. 앱 자체 파일만 허용(`'self'`), MediaPipe wasm 실행용 `'wasm-unsafe-eval'`과 차트 인라인 스타일용 `style-src 'unsafe-inline'`만 예외. 외부 네트워크 출처는 허용하지 않는다. dev 모드에는 넣지 않는다. task-06에서 구현.
- **Implementation (task-06)**: `electron/main/csp.ts` `RENDERER_CSP` = `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`. 빌드 때만 각 index.html에 메타 태그로 주입(`electron.vite.config.ts`, `apply: 'build'`). data:/blob: 예외 없이 실제 모델 로드·차트 표시·CSP 위반 0을 electron e2e로 확인.
- **Status**: Accepted

## DEC-035 앱의 외부 네트워크 요청을 모두 차단

- **Context**: `@mediapipe/tasks-vision`(1.3.0)은 사용 지표(텔레메트리)를 Google 서버(`odml.pa.googleapis.com`)로 보낸다. MediaPipe 관리자 답변에 따르면 입력 데이터(영상, 랜드마크)는 보내지 않고, 공식적으로 끄는 옵션은 없으며, 대안으로 소스 빌드 또는 해당 주소 차단을 제시했다. (출처: github.com/google-ai-edge/mediapipe/issues/6291)
- **Decision**: 앱의 외부 네트워크 요청을 허용 목록 방식으로 모두 막는다. 텔레메트리도 막힌다. 메인 프로세스가 모든 세션의 http/https/ws/wss 요청 중 허용 목록(`file:`, `devtools:`, `data:`, `blob:`, 개발 모드의 Vite 개발 서버 localhost) 밖의 요청을 취소한다. 판단은 순수 함수 `isAllowedUrl`(electron/main/netGuard.ts)이 한다.
- **Reason**: 영상 유출 때문이 아니라 "이 앱은 외부로 아무것도 보내지 않는다"는 PRD 원칙을 예외 없이 지키기 위해서다. 모델은 앱 안에 포함되어 있어 기능 영향이 없다.
- **Alternatives**: 텔레메트리를 허용하고 README에 공개 / MediaPipe 소스 빌드(시간 부족으로 제외).
- **Consequences**: AI 습관 코치를 만들면 Claude API 주소만 허용 목록에 추가하는 별도 DEC를 남긴다. 개발 모드에서 필요한 localhost 연결(Vite 개발 서버, HMR websocket 등)이 막히지 않는지 확인한다(`tests/unit/netGuard.test.ts`에서 확인했고, 사용자 검수 때 `npm run dev`로도 정상 동작함).
- **Status**: Accepted (2026-12-11, 사용자 확정)

## DEC-036 광대·볼 위쪽을 받치는 자세도 턱 괴기로 센다

- **Context**: task-03 검수에서 주먹으로 입꼬리보다 위쪽 볼(광대 쪽)을 받치는 자세가 "판단 보류"로 처리되었다(chinrest-03 각도 B). 엄밀히는 턱이 아니라 광대를 괴는 자세다.
- **Decision**: 이 자세도 턱 괴기로 센다. 턱 괴기의 "받침 구역"을 턱 아래·볼 아래쪽에서 광대 아래까지의 얼굴 옆선으로 넓힌다. 손끝만 대는 자세 제외, 머리가 손 쪽으로 기울어짐, 거의 움직이지 않음 등 나머지 조건은 그대로 둔다.
- **Reason**: 손으로 머리 무게를 받친다는 행동(DEC-006)은 같고, 사용자가 고치고 싶은 습관에 포함된다(사용자 결정, 2026-12-11).
- **Alternatives**: 광대 받치기를 별도 습관으로 분리, 계속 제외.
- **Consequences**: 받침 구역이 넓어져 오탐 위험이 커진다. 부정 픽스처 오탐 0을 다시 확인해야 한다. 기능 변경이라 오답 노트 절차(/lesson)로 반영한다.
- **Status**: Accepted (2026-12-11, 사용자 결정)

## DEC-037 턱 괴기는 "받침"을 필수 조건으로 판정하고, 평소 자세 보정은 앞당기지 않는다

- **Context**: 머리를 기울인 채 휴대폰을 보면 턱 괴기로 확정되었다(lesson 001). 손이 얼굴에 닿지 않아도 보조 신호 4개(손목 아래, 손가락 위, 머리 기울기, 함께 정지)만으로 확정 점수 4가 채워졌다.
- **Decision**: 손목이나 손가락 뿌리 관절(MCP)이 받침 구역(턱 구역 또는 광대선 아래 얼굴 옆선 띠 `zones.sideBand`, DEC-036)에 있어야만 턱 괴기 match가 된다. 받침이 없으면 판단 보류까지만 간다. 평소 머리 기울기 보정(개인 캘리브레이션)은 원인이 아니어서 앞당기지 않고 여유 시 기능으로 둔다.
- **Reason**: DEC-006의 핵심 정의(손이 머리를 받침)를 코드 구조로 옮긴다. 받침 거리로 양성과 휴대폰 부정을 가르는 여유가 약 0.44 얼굴 너비로 가장 크다. 기준값을 0.05~0.25 어디로 잡아도 결과가 같아서, 녹화 하나에 맞춘 값이 아니다.
- **Alternatives**: scoreMatch를 5로 올림(양성 여유가 1점으로 줄어듦), 쥐는 손 모양 가드(과적합), 머리 기울기 기준선 보정(해결 안 됨).
- **Consequences**: 휴대폰을 턱 바로 아래에 대는 자세는 아직 녹화가 없어 위험이 남는다. SPEC 4.3의 match 정의를 바꾼다.
- **Status**: Accepted (2026-12-11, lesson 001 분석 결과. 사용자 검수 때 확인)

## DEC-038 입술 깨물기/뜯기는 MVP에서 "손으로 집어 뜯기"만 판정한다

- **Context**: task-04에서 "손 없이 입술을 말아 넣거나 무는" 녹화(lip-01, lip-02)를 MediaPipe blendshape로 판정할 수 없었다. 입술 말아 넣기 값(mouthRollLower)은 최대 0.01이었다. 아랫입술을 물었을 때 입술 누르기 값(mouthPress)은 최대 0.41이었는데, 물 마시기(neg-drinking)는 0.83으로 더 컸다. 기준값 스윕에서 lip-02를 확정하면서 물 마시기를 막는 값은 없었다. 입술 두께(절대값)도 다른 동작과 겹쳤다. 이 때문에 입술 재현율이 33%(1/3)였다.
- **Decision**: MVP에서는 입술 깨물기/뜯기를 (b) 엄지·검지로 집어 입술 바깥 윤곽에서 작게 반복하는 동작으로만 판정한다. (a) 손 없이 깨물기 판정은 끈다(코드와 기준값은 남겨 두고 thresholds의 스위치로 비활성화한다). lip-01, lip-02 녹화는 "범위 밖 양성"으로 분류해 정확도 집계에서 빼되, 다른 습관으로 오판하지 않는지는 계속 확인한다. (a)는 개인 캘리브레이션(평소 무표정의 입술 모양 등록 후 상대 변화로 판단)과 함께 여유 시 다시 시도한다.
- **Reason**: 정밀도 우선(DEC-007). 잡을 수 없는 동작을 잡는 것처럼 보이게 하지 않는다. 추가 시간이 들지 않는다(사용자 결정, 2026-12-11).
- **Alternatives**: 개인 기준 보정을 지금 앞당김(30~60분 이상, 성공 불확실, 녹화 추가 필요), 목표를 낮추고 지금 방식 유지(사실상 동작하지 않는 기능).
- **Consequences**: 손 없이 입술을 깨무는 습관은 당분간 세지 않는다. 입술 양성 녹화가 lip-03 하나뿐이라 입술 재현율 근거가 약하다(녹화 추가 권장). 사용자에게 이 제한을 알리는 문구를 어디에 둘지는 task-06(대시보드)·task-07(해결 방법)에서 정한다. README와 PRD FR-06에 반영한다.
- **Status**: Accepted (2026-12-11, 사용자 결정)

## DEC-039 확신도 비교는 확정된 순간끼리 한다

- **Context**: task-04 완료 조건 "양성 확정 시점 확신도 > 부정 픽스처 최대 확신도"를 턱 괴기가 못 채웠다(0.67 < 1.00). 턱 괴기 확신도는 프레임마다 점수 비율((점수−3)/3)이라, neg-scratching에서 한 프레임 순간값이 만점(1.00)으로 튀었다. 그 녹화는 확정되지 않았다(최대 머무름 2.0s).
- **Decision**: 확신도는 확정된 습관끼리 순서를 정할 때만 쓴다(DEC-030 말풍선 정렬). 따라서 완료 조건의 비교도 확정된 순간끼리 한다. 양성 픽스처의 확정 시점 확신도는 0보다 커야 하고, 부정 픽스처는 확정이 0이어야 한다. 프레임 순간값 비교("양성 확정 시점 최소 > 부정 프레임 최대")는 손톱·입술에 참고 단언으로만 남기고, 턱 괴기는 제외한다. 턱 괴기 확신도 식은 바꾸지 않는다. 발생 단위 확신도는 task-05(세션·이벤트 기록)에서 정한다.
- **Reason**: 확정되지 않은 순간의 확신도는 알림·기록·정렬 어디에도 쓰이지 않는다. 조건 문구가 확신도의 쓰임과 맞지 않았다(사용자 결정, 2026-12-11).
- **Alternatives**: 턱 괴기 확신도에 머무름 시간을 반영해 식을 바꿈(15~20분, 턱 괴기 재검증 필요).
- **Consequences**: 확신도를 사용자에게 보여 주거나 기록에 쓰려면 발생 단위로 다시 정의해야 한다. 프레임 순간값은 개발 표시용이다.
- **Status**: Accepted (2026-12-11, 사용자 결정)

## DEC-040 안쪽 입술선 위의 손끝은 손톱의 핵심 조건으로 세지 않는다

- **Context**: lesson 002. 입술을 엄지·검지로 집으면 두 손끝이 안쪽 입술선 바로 위에 놓이고, 랜드마크 흔들림으로 선 안쪽 0.00~0.03에 들어간 것처럼 읽힌다. 이 손끝을 손톱의 "입 안 손끝"과 ambiguous_mouth 근거로 세어서, lip-05가 판단 보류(163프레임)로 끝나고 손톱 머무름이 2.24s 쌓였다. 손톱 녹화는 손끝이 선 안쪽으로 깊이 p50 0.026~0.032 들어가지만, 입술 녹화는 0.004~0.012다.
- **Decision**: 안쪽 입술선 ± `zones.innerLineBand`(0.01)를 "선 위"로 본다. 손톱의 입 안 손끝은 선 안쪽으로 띠 이상 들어간 손끝만 센다. "손끝 하나"는 나머지 손끝이 모두 선 바깥으로 띠 넘게 떨어져 있어야 하고, 아니면 판단 보류(multiTip)다. ambiguous_mouth는 집기 match이면서 손톱 match이거나 어떤 손끝이 띠 이상 들어갔을 때만 둔다(DEC-017 Note 갱신). 일반 규칙: 두 습관이 같은 경계선을 쓰면, 선 위(± 띠)는 어느 쪽의 핵심 조건으로도 세지 않는다.
- **Reason**: 행동 정의(DEC-006) "손끝이 입 안쪽에 들어감"을 깊이로 구현한다. 시뮬레이션에서 녹화 22개 모두 맞고(손톱 3/3, 입술 3/3, 부정 확정 0, 교차 0), 통과 범위 0.005~0.0175의 가운데 값이다.
- **Alternatives**: 깊이만 0.02로 보기(범위 0.019~0.0275로 좁고 lip-05에 맞춘 값), 통합기만 고치기(lip-05 여전히 미확정), pinchMax 올리기(nail-01이 입술로 확정).
- **Consequences**: 손톱을 물면서 엄지를 입술선에 붙인 자세는 보류된다(nail-03 손톱 프레임 약 10%). nail-01 첫 확정이 약 2s 늦어진다. 입술을 넓게 쥔 자세(집기 거리 0.15~0.21)는 입술로도 세지 않는다. 띠 아래 경계는 lip-05 하나로 정해졌다.
- **Status**: Accepted (2026-12-11, 사용자가 lesson 002를 추천 방식대로 처리하도록 위임. 검수 때 확인)

## DEC-041 진행 중 세션은 30초마다, 바뀐 것이 있을 때만 저장

- **Decision**: 새 기준값 `thresholds.session.autosaveMs` 30000. 메인(`electron/main/sessionHost.ts`)이 이 간격으로 `autosave()`를 부르고, 마지막 저장 뒤 이벤트 변경이 있을 때만 저장한다. 이벤트 종료·구간 변경·시작·정지 때는 바로 저장한다. `?fast=1`로 줄이지 않는다.
- **Reason**: SPEC 7장 "30초마다 저장"의 숫자를 숫자 규칙(CLAUDE.md 2)에 따라 thresholds에 둔다. 변경 없는 쓰기를 줄인다.
- **Status**: Accepted (task-05 검수 2026-12-13)

## DEC-042 감지 창 상태는 `detector:status`의 `sessionState?`로 메인에 전한다

- **Decision**: `DetectorStatusPayload`에 선택 필드 `sessionState?: SessionStateName`을 둔다. 메인은 세션이 진행 중일 때만 이 값으로 `session:state`의 state(loading/running/error)를 갱신하고, 값이 없으면 이전 state를 유지한다. 세션이 없을 때 온 status는 무시한다.
- **Reason**: 모델 로딩·실패를 대시보드와 펫이 같은 `session:state`로 보게 한다. 감지 루프 상태를 아는 곳은 감지 창뿐이다.
- **Status**: Accepted (task-05 검수 2026-12-13)

## DEC-043 `session:get` invoke 채널 추가, `session:start`는 boolean 반환

- **Decision**: `session:get`(→ `SessionStatePayload`)으로 창을 연 직후 지금 상태를 한 번 읽는다. 보낸 창 제한은 없다. `session:start`는 시작했으면 true, 이미 진행 중이거나 감지 습관이 0개이거나 대시보드가 아닌 창에서 왔으면 false를 돌려준다.
- **Reason**: `session:state`는 변경 때만 오므로, 나중에 열린 대시보드는 현재 상태를 알 방법이 없다. 시작 거절을 UI가 바로 알 수 있다.
- **Status**: Accepted (task-05 검수 2026-12-13)

## DEC-044 세션 중에는 감지 습관을 0개로 만드는 변경을 받지 않는다

- **Decision**: 세션 중 `settings:set`의 결과가 감지 습관 0개(선택 모드 + 선택 0개)이면, `sessionController.setSettings`가 모드·선택만 이전 값으로 되돌리고 나머지 필드는 반영한다(오류는 내지 않는다). 대시보드는 세션 중 남은 마지막 체크박스와, 선택이 0개일 때 "선택" 라디오를 비활성화한다.
- **Reason**: DEC-023 취지(아무것도 세지 않으면서 카메라를 켜 두지 않는다)를 세션 중에도 지킨다. DEC-023은 시작 전만 정했다.
- **Status**: Accepted (task-05 검수 2026-12-13)

## DEC-045 발생 끝 시각과 정지 시 열린 발생 처리

- **Decision**: 발생 끝 시각 = min(마지막 confirmed 프레임, confirmed가 아니게 된 첫 프레임 − `gapMs`), 시작보다 앞서지 않게 자른다. 정지·감지 습관 변경 때 감지 창은 열린 발생을 마지막 confirmed 프레임으로 닫아 `detector:event`로 보낸다. 메인 `stop`은 그보다 먼저 열린 이벤트를 정지 시각으로 닫아 저장하고, 뒤이어 감지 창의 종료 이벤트가 오면 방금 끝난 세션(lastSession)에서 같은 id 이벤트를 교정해 다시 저장한다.
- **Reason**: 판정기는 gap 동안 confirmed를 유지하므로 첫 비확정 프레임 시각을 그대로 쓰면 발생이 gapMs만큼 길어진다. 메인은 감지 창 응답을 기다리지 않고 정지를 끝내야 한다(앱 종료 포함).
- **Consequences**: 감지 창의 종료 이벤트가 오지 않으면(창 종료 등) 정지 시각으로 닫힌 값이 남는다. 즉시 재시작 경합은 SPEC 4.4 알려진 한계.
- **Status**: Accepted (task-05 검수 2026-12-13)

## DEC-046 테스트용 userData 격리 환경변수 `BHD_USER_DATA_DIR`

- **Decision**: `BHD_USER_DATA_DIR`가 있으면 메인이 ready 전에 `app.setPath('userData', …)`로 바꾼다. `app.isPackaged`(설치본)이면 무시한다.
- **Reason**: e2e가 사용자의 실제 설정·기록을 건드리지 않게 한다. 설치본에서는 외부에서 기록 위치를 바꾸지 못하게 한다.
- **Status**: Accepted (task-05 검수 2026-12-13)

## DEC-047 `records:clear`의 범위

- **Decision**: 대시보드에서 온 요청만 처리한다. 세션 파일(`sessions/*.json`)을 모두 지우고(설정은 남김), 진행 중 세션은 이어 가되 이벤트를 비우고(구간은 유지) 다시 저장한다. 방금 끝난 세션(lastSession)도 비워서, 늦게 온 종료 이벤트가 지운 기록을 되살리지 않게 한다.
- **Reason**: "전체 삭제" 뒤 진행 중 세션이 저장되면서 지운 이벤트가 다시 생기지 않게 한다. 구간은 감지 시간(리포트 분모, DEC-023)이라 남긴다.
- **Status**: Accepted (task-05 검수 2026-12-13)

## DEC-048 알림 쿨다운은 감지 창이 살아 있는 동안 세션을 넘어 이어진다

- **Decision**: 알림 정책(`createAlertPolicy`)은 감지 창 세션 객체를 만들 때 한 번 만든다. 정지 후 다시 시작하거나 감지 습관을 바꿔도 습관별 마지막 알림 시각은 초기화하지 않는다. 앱을 다시 켜면 초기화된다.
- **Reason**: 정지·재시작으로 60초 쿨다운(NFR-02)을 우회해 같은 알림이 연달아 뜨지 않게 한다.
- **Status**: Accepted (task-05 검수 2026-12-13)

## DEC-049 정지 직후 즉시 재시작 경합은 고치지 않는다

- **Decision**: 정지 직후 바로 다시 시작하면 이전 세션의 마지막 발생 기록이 새 세션에 붙을 수 있는 경합(SPEC 4.4 알려진 한계)을 task-06에서 고치지 않고 그대로 둔다.
- **Reason**: 사용자 검수 결정(2026-12-13). 사람의 클릭 속도로는 드물고 영향이 작다.
- **Status**: Accepted
