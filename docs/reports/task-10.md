# task-10 보고서: Windows 설치 파일 (DEC-068)

- 기간: 2026-12-14 17:43 ~ 17:58 (약 15분, 예상 1.5~2h)
- 결과물: `release/MoSteady-Setup-0.1.0.exe` (142,185,488 바이트, 약 136MB), `release/win-unpacked/Mo’ Steady.exe`. `release/`는 .gitignore.

| 단계 | 결과 | 시간 |
|---|---|---|
| planner (DEC-068, SPEC 13장, task-10.md) | 완료 | 1.5분 |
| generator | 완료 | 7.5분 |
| reviewer 1차 | FAIL: e2e 결과 파일이 skip 26개뿐(packaged 단독 실행이 덮어씀), 보고서 없음 | 1분 |
| 메인 세션: 전체+packaged e2e 1회, 보고서, SPEC 13.1 반영 | 27/27 통과 | 3분 |

## 테스트 (실행 횟수)
- `npm run dist` 2회: 1회차 31초 실패(NSIS `spawn UNKNOWN`, Windows 스마트 앱 컨트롤 차단 — CodeIntegrity 3118/3077/3033), 사용자가 끈 뒤 2회차 142초 성공
- packaged e2e: generator 2회(1회차 워커가 프로젝트를 못 찾음 → `BHD_PACKAGED_E2E` 전달로 수정, 2회차 통과)
- `BHD_PACKAGED_E2E=1 npm run test:e2e` 1회: 27/27 (harness 19, electron 6, model 1, packaged 1)
- typecheck·lint: generator 1회, reviewer 1회 / unit 전체(reviewer) 1회: 423 통과, 1 skip

## 결정
- extraResources·asarUnpack 미사용: 모델·WASM은 `out/renderer/models`로 `app.asar` 안, `file://` 로드, CSP 위반 0 (SPEC 13.1)
- `electronDist`로 설치된 Electron 45.7.0 사용. 내려받은 것은 빌드 도구(icons-bundle, 7zip, nsis, nsis-resources)뿐
- 아이콘 `build/icon.png` 512×512 (assets/pet/기본.png에서, 설치된 Electron nativeImage로 생성)
- userData: `%APPDATA%\bad-habit-detection` (productName 미지정 → name). 개발 실행과 같은 폴더
- appId `com.mosteady.app`, `--dev` 동작·userData 이름 그대로 (기본값)

## 주의
- 스마트 앱 컨트롤이 켜진 PC에서는 서명 없는 설치 파일·앱이 실행되지 않음(우회 불가, README에 안내). 근본 해결은 코드 서명
- packaged e2e는 `BHD_USER_DATA_DIR`를 쓰지 않아 실제 userData에 firstRunDone을 남겼을 수 있음(세션 기록은 건드리지 않음)
- "아니에요" 버튼 부재는 `data-dev-mode=off`·`devBuild:false`로 간접 확인
- `npx playwright test packaged`처럼 인자에 packaged가 있으면 packaged 프로젝트가 켜짐(의도)

## 검수 포인트
1. 설치 → 바탕화면·시작 메뉴 바로가기
2. 실제 카메라로 감지·말풍선 동작
3. 개발 기능 숨김, 글꼴·아이콘
4. 제거 후 `%APPDATA%\bad-habit-detection` 남음, 재설치 시 기록 유지
