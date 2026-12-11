# 나쁜 습관 교정기

노트북 웹캠으로 **턱 괴기, 손톱 물어뜯기, 입술 깨물기/뜯기**를 감지해서,
화면 맨 위에 떠 있는 작은 데스크톱 펫이 말풍선으로 알려 주는 Windows 데스크톱 앱입니다.
통계 리포트와 습관별 해결 방법도 보여 줍니다.

> 🔒 영상은 저장하지 않고 기기 안에서만 분석합니다. 서버, 로그인, DB가 없습니다.
> 🔒 앱은 외부 네트워크 요청을 차단하며, MediaPipe 사용 지표(텔레메트리) 전송도 막혀 있습니다. 모델은 앱 안에 포함되어 있어 인터넷 없이 동작합니다.
> ⚠️ 의학적 조언이 아니며, 증상이 심하면 전문가와 상담하세요.

현재 상태: **task-02까지 완료 (골격, 카메라·모델, 녹화 도구)** (진행 상황은 [PROGRESS.md](PROGRESS.md))

## 주요 기능

| 기능 | 상태 |
|---|---|
| 감지 시작/정지, 모델 로딩 상태 표시 | 예정 |
| 감지 모드: 전체 감지(기본) / 선택 감지, 설정 저장 | 예정 |
| 습관 3종 판정: 턱 괴기, 손톱 물어뜯기, 입술 깨물기/뜯기 (입술은 현재 손으로 집어 뜯는 동작만, 손 없이 깨물기는 예정) | 구현 중 (task-03·04) |
| 데스크톱 펫: 항상 맨 위, 드래그 이동과 위치 저장, 클릭 시 대시보드 | 예정 |
| 말풍선 알림 (여러 습관은 줄바꿈으로 한 번에, 개발 모드는 습관마다 따로 쌓기) | 예정 |
| 얼굴이 안 보일 때 이유와 해결 방법 안내 | 예정 |
| 대시보드: 오늘 현황, 습관별 횟수·총 지속 시간, 시간대별 타임라인 | 예정 |
| 해결 방법 제안 (내 기록 기반 맞춤 제안 + 일반 해결 방법) | 예정 |
| 세션 기록 저장 (30일 보관, 전체 삭제) | 예정 |
| 시스템 트레이, 개인 캘리브레이션, .exe 설치 파일, AI 습관 코치 | 여유 시 |

휴대폰 사용은 업무나 중요한 연락일 수 있어 감지하지 않습니다.

## 기술 스택

- Electron + Vite + React + TypeScript(strict) — 템플릿은 task-01에서 확정 (후보: electron-vite)
- MediaPipe Tasks Vision (`@mediapipe/tasks-vision`): Face Landmarker, Hand Landmarker
  - 모델·WASM은 앱에 포함, 버전 고정 (CDN 미사용)
- Recharts (차트)
- Vitest (unit), Playwright (e2e, Electron 포함), ESLint + tsc (static)

## 설치 및 실행 (예정)

> 아래 명령은 task-01에서 프로젝트 골격을 만든 뒤 확정됩니다.

```bash
# 요구 사항: Windows 10/11, Node.js LTS, 웹캠
npm install
npm run dev        # 개발 모드 실행 (개발 모드에서만 "아니에요" 버튼 표시)
npm run build      # 빌드
npm run test:unit  # unit 테스트
npm run test:e2e   # e2e 테스트
```

## 문서

- [PRD.md](PRD.md) – 요구사항
- [DECISION.md](DECISION.md) – 결정 기록
- [docs/WORKFLOW.md](docs/WORKFLOW.md) – 작업 규칙
- [PROGRESS.md](PROGRESS.md) – 진행 상황
