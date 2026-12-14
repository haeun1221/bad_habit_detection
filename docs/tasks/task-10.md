# task-10 Windows 설치 파일 (.exe)

- **예상**: 약 1.5~2h (에이전트 40~60분 + 첫 electron-builder 다운로드·빌드 대기 + 설치 검수 20~30분)
  - 근거(PROGRESS.md): task-06(창·경로·CSP) 약 32분 + 검수 반영, task-09 약 8분. 이번은 코드보다 패키징 경로 문제 찾기가 주이고, 첫 빌드에서 Electron·NSIS 바이너리 다운로드가 있어 넉넉히 잡는다. 빌드 1회 약 1~3분 예상(측정해서 PROGRESS에 적는다).
- **의존**: task-09. task-11 트레이와 겹치는 파일은 `electron/main/index.ts` 정도
- **관련**: DEC-068(신규), DEC-034(CSP), DEC-035(외부 요청 금지), DEC-051(개발 실행·개발 모드), DEC-065·066(펫 PNG·글꼴 번들)
- **SPEC**: 13장, 12장

## 목표
`npm run dist`로 `release/`에 설치 파일(.exe)을 만들고, 설치한 앱이 개발 실행과 같게 동작하되 개발 전용 기능은 꺼져 있게 한다.

## 만들 것
1. `electron-builder.yml`: SPEC 13.1 표 그대로. `package.json`에 `"dist"` 스크립트(`electron-vite build && electron-builder --win nsis --x64`). 의존성 추가 없음(electron-builder 26.18.0 설치됨).
2. `build/icon.png`: `assets/pet/기본.png`에서 정사각형 256×256 이상으로 만든다(이미 잘린 번들 PNG가 있으면 그것). 변환에 새 도구가 필요하면 멈추고 묻는다.
3. 경로 점검·수정: 모델·WASM·글꼴·펫 PNG가 `win-unpacked`에서 로드되는지. 안 되면 `app.isPackaged`일 때 `process.resourcesPath` 기준 경로로(SPEC 13.2). 숫자·문구 하드코딩 금지 규칙 유지.
4. CSP·netGuard·contextIsolation 확인(변경 없음이 목표). 설치본 기본 실행에서 녹화 도구·개발 모드 스위치·"아니에요"가 꺼져 있는지 확인.
5. `tests/e2e/packaged.spec.ts` + `playwright.config`에 `packaged` 프로젝트(SPEC 13.3). `release/win-unpacked`가 없으면 skip, `npm run test:e2e` 기본 실행에는 넣지 않는다.
6. README: 설치 방법, SmartScreen 경고("추가 정보 → 실행", 코드 서명 없음), 제거 후 기록(userData) 위치와 직접 지우는 방법.

## 범위 밖
- 시스템 트레이(task-11), 자동 시작, 자동 업데이트
- 코드 서명, GitHub Release 업로드, portable·msi·32비트
- 판정·감지·UI 변경

## 완료 조건
- [ ] `npm run dist` 성공, `release/MoSteady-Setup-<version>.exe`와 `release/win-unpacked/` 생성. `release/`는 git에 안 들어감
- [ ] `npx playwright test --project=packaged` 통과: win-unpacked 실행 → 펫·대시보드 창 로드, 개발 모드 스위치·녹화 도구 버튼 없음, 감지 창 `data-habit-state` 존재
- [ ] 설치본에서 외부 네트워크 요청 0(netGuard 차단 로그·CSP 위반 없음), 모델·WASM은 로컬에서 로드
- [ ] 기존 e2e 전부 통과(`npm run test:e2e` 1회), typecheck · lint 통과
- [ ] 보고서에 userData 폴더 경로, 설치 파일 크기, dist 소요 시간 기록

## 테스트 실행 예산
- 구현 중: `npm run dist` 최대 3회, `npx playwright test --project=packaged`만(최대 3회)
- 끝날 때: 전체 e2e 1회 (`npm run test:e2e`)
- reviewer: static + unit 전체, e2e·packaged 결과는 읽기만

## 승인 필요
- 없음(electron-builder 26.18.0 승인됨, DEC-068). 아이콘 변환에 다른 패키지가 필요하면 승인 요청

## 사용자 검수 포인트
- 설치 파일 실행 → SmartScreen "추가 정보 → 실행" → 설치 위치 선택 → 바탕화면·시작 메뉴 바로가기 생김
- 바로가기로 실행: 펫이 뜨고, 대시보드에서 감지 시작 → 실제 카메라로 습관 감지·말풍선 동작
- 개발 모드 스위치·녹화 도구·"아니에요"가 안 보임, 글꼴·마리모 이미지·아이콘이 정상
- 제거(설정 > 앱) 후 다시 설치해도 이전 기록이 남아 있음
