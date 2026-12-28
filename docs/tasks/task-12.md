# task-12 시스템 트레이 (아이콘·감지 상태·메뉴·종료)

- **예상**: 약 1h (에이전트 25~40분 + 검수 15~20분)
  - 근거(PROGRESS.md): task-10(메인 프로세스·패키징) 약 15분, task-11 본 구현 약 45분. 트레이는 메인 프로세스 한 파일 + 순수 함수 하나라 그 사이로 잡는다. guide.md 5장 추정 1~1.5h.
- **의존**: task-11 (펫 창 타이머·배치 handshake 그대로)
- **관련**: FR-25(신규), DEC-071(신규), DEC-050·lesson 004(배치 handshake), DEC-055(녹화 도구 중 시작 금지), DEC-068(설치본 경로)
- **SPEC**: 14장(신규), 12장

## 목표
알림 영역의 마리모 아이콘으로 감지 상태를 보고, 메뉴에서 감지 시작/정지·대시보드 열기·펫 보이기/숨기기·종료를 할 수 있다.

## 만들 것
1. `src/shared/trayMenu.ts`(순수): `trayMenuModel({ session, canStart, petVisible })`, `trayTooltip(session)`, `toGrayscaleBgra(buf)` (SPEC 14.1~14.2).
2. `src/content/advice.ts`: `trayText`(감지 시작·감지 정지·대시보드 열기·펫 보이기·종료). 툴팁은 `appTitle` + `sessionStateText`.
3. `electron/main/tray.ts`: Tray 생성(`build/icon.png` 16×16, 설치본에서도 로드되는 방식은 electron-vite 문서 확인), 감지 중/그 밖 아이콘 2개, 좌클릭 `popUpContextMenu`, 더블클릭 대시보드, `refreshTray()`.
4. `electron/main/ipc.ts`: 시작·정지 핸들러 본문을 `startSessionFromUi()`/`stopSessionFromUi()`로 빼서 대시보드 IPC와 트레이가 같이 쓴다.
5. `electron/main/windows.ts`: `setPetVisible`/`isPetVisible`(메모리만). 숨김 중 돌아다니기 멈춤, handshake 끝에 다시 보이지 않게.
6. 갱신 연결: 세션 상태 push, 녹화 도구 카메라 상태 변화, 펫 보이기 변화 → `refreshTray()`. `before-quit`에 트레이 destroy.
7. 개발 빌드에서만 `globalThis.__bhdTrayState`(SPEC 14.6) 노출.

## 범위 밖
- 대시보드 X를 숨김으로 바꾸기, 첫 숨김 안내 풍선, 펫 보이기 저장, 트레이 알림 풍선(displayBalloon), 새 의존성, 새 IPC 채널
- 판정·감지 로직, 보안 설정(contextIsolation·sandbox·netGuard·CSP)

## 완료 조건
- [ ] unit `tests/unit/trayMenu.test.ts`: 상태 4종(idle·loading·running·error) × canStart(true/false) × petVisible → 토글 라벨·enabled·checked·항목 순서, 툴팁 문구, `toGrayscaleBgra`(R=G=B, 알파 유지, 길이 같음)
- [ ] 녹화 도구 사용 중이면 "감지 시작" 비활성 (unit, canStart=false)
- [ ] Electron smoke 단언 최소 추가: `__bhdTrayState`로 트레이 존재·툴팁에 "정지"·토글 라벨 "감지 시작". 노출이 막히면 unit으로 대신하고 보고서에 이유를 적는다
- [ ] 기존 e2e 수정 없이 전부 통과, packaged e2e 영향 없음(설치본에서 `__bhdTrayState` 없음)
- [ ] typecheck · lint 통과, 문구·숫자 하드코딩 없음, `src/shared/trayMenu.ts`는 Electron·브라우저 API import 없음
- [ ] 시작·정지 로직 중복 없음(트레이와 대시보드 IPC가 같은 함수 호출)
- [ ] 판정 관련 테스트 변화 없음: 부정 픽스처를 습관으로 판정한 횟수 0 유지, 혼동 행렬은 보고서에 이전과 같음을 기록

## 테스트 실행 예산
- 구현 중: `npx vitest run tests/unit/trayMenu.test.ts` 하나
- 끝날 때: 전체 e2e 1회 (`npm run test:e2e`)
- reviewer: static + unit 전체, e2e 결과는 읽기만

## 승인 필요
- 없음 (새 의존성 없음, Electron 기본 Tray/Menu/nativeImage)

## 사용자 검수 포인트
- 알림 영역(숨겨진 아이콘 ^ 안일 수 있음)에 마리모 아이콘이 보이고, 정지 땐 회색, 감지 중엔 원래 색
- 마우스를 올리면 "Mo’ Steady - 정지" / "Mo’ Steady - 감지 중"
- 좌클릭·우클릭 모두 메뉴. 감지 시작 → 대시보드 상태도 감지 중으로 바뀜, 감지 정지도 같음
- 녹화 도구(개발 모드)로 카메라 쓰는 중엔 "감지 시작"이 회색
- 더블클릭으로 대시보드 열림, 대시보드 X로 닫아도 펫과 트레이는 남음
- 펫 보이기 체크 해제 → 펫 사라짐, 다시 체크 → 원래 자리에 나타남(돌아다니기면 이어 걸음)
- "종료"로 앱이 완전히 끝남(작업 관리자에 남지 않음), 다시 실행하면 설정 유지
- 설치본(`npm run dist`)에서도 아이콘이 빈칸이 아님
