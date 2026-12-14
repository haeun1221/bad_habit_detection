# AI 습관 케어 펫

컴퓨터 작업에 집중할 때 나도 모르게 나오는 나쁜 습관(턱 괴기·손톱 물어뜯기·입술 뜯기)을 할 경우
화면 위 펫이 말풍선으로 알려 주고, 습관 통계와 해결 방법까지 보여 주는 Windows 앱 입니다.

> 🔒 영상은 저장하지 않고 기기 안에서만 분석합니다. 서버, 로그인, DB가 없습니다.
> 🔒 앱은 외부 네트워크 요청을 차단하며, MediaPipe 사용 지표(텔레메트리) 전송도 막혀 있습니다. 모델은 앱 안에 포함되어 있어 인터넷 없이 동작합니다.
> ⚠️ 의학적 조언이 아니며, 증상이 심하면 전문가와 상담하세요.

현재 상태: **MVP 기능 구현 완료 (task-01~07, task-07 사용자 검수 대기)** (진행 상황은 [PROGRESS.md](PROGRESS.md))

## 주요 기능

| 기능 | 상태 |
|---|---|
| 감지 시작/정지, 모델 로딩 상태 표시 | 완료 |
| 감지 모드: 전체 감지(기본) / 선택 감지, 설정 저장 | 완료 |
| 습관 3종 판정: 턱 괴기, 손톱 물어뜯기, 입술 깨물기/뜯기 (입술은 손으로 집어 뜯는 동작만, 손 없이 깨물기는 꺼 둠) | 완료 |
| 데스크톱 펫: 항상 맨 위, 드래그 이동과 위치 저장, 클릭 시 대시보드 | 완료 |
| 말풍선 알림 (여러 습관은 줄바꿈으로 한 번에, 개발 모드는 습관마다 따로 쌓기) | 완료 |
| 얼굴이 안 보일 때 이유와 해결 방법 안내 | 완료 |
| 대시보드: 오늘 현황, 습관별 횟수·총 지속 시간, 시간대별 타임라인 | 완료 |
| 해결 방법 제안 (내 기록 기반 맞춤 제안 + 일반 해결 방법, 의학 면책 안내) | 완료 |
| 세션 기록 저장 (30일 보관, 전체 삭제) | 완료 |
| 시스템 트레이, 개인 캘리브레이션, .exe 설치 파일, AI 습관 코치 | 여유 시 |

휴대폰 사용은 업무나 중요한 연락일 수 있어 감지하지 않습니다.

## 기술 스택

- Electron + Vite + React + TypeScript(strict) — electron-vite
- MediaPipe Tasks Vision (`@mediapipe/tasks-vision`): Face Landmarker, Hand Landmarker
  - 모델·WASM은 앱에 포함, 버전 고정 (CDN 미사용)
- Recharts (차트)
- Vitest (unit), Playwright (e2e, Electron 포함), ESLint + tsc (static)

## 설치 및 실행

```bash
# 요구 사항: Windows 10/11, Node.js LTS, 웹캠
npm install
npm run dev        # 개발 실행 (대시보드의 개발 모드 스위치를 켜면 "아니에요" 버튼 표시)
npm run build      # 빌드
npm run test:unit  # unit 테스트
npm run test:e2e   # e2e 테스트
npm run dist       # Windows 설치 파일 → release/MoSteady-Setup-<버전>.exe
```

### Windows 설치 파일로 설치하기
1. `release/MoSteady-Setup-<버전>.exe`를 실행한다.
2. 코드 서명이 없어서 "Windows의 PC 보호"(SmartScreen) 경고가 뜬다. **추가 정보 → 실행**을 누른다.
   Windows 11의 스마트 앱 컨트롤이 켜져 있으면 서명 없는 앱이 아예 실행되지 않는다.
3. 설치 마법사에서 설치 위치를 고르면 사용자 계정에 설치된다(관리자 권한 필요 없음). 바탕화면·시작 메뉴에 바로가기가 생긴다.
4. 설치본에서는 개발 전용 기능(녹화 도구, 개발 모드 스위치, "아니에요")이 보이지 않는다.

### 제거와 기록
- 제거: 설정 → 앱 → 설치된 앱 → Mo’ Steady → 제거.
- 제거해도 설정·세션 기록은 남는다(다시 설치하면 이어서 보인다). 위치: `%APPDATA%\bad-habit-detection`
  (`settings.json`, `sessions\`). 기록까지 지우려면 제거한 뒤 이 폴더를 직접 삭제한다.

## 문서

- [PRD.md](PRD.md) – 요구사항
- [DECISION.md](DECISION.md) – 결정 기록
- [docs/WORKFLOW.md](docs/WORKFLOW.md) – 작업 규칙
- [PROGRESS.md](PROGRESS.md) – 진행 상황
