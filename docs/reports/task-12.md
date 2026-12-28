# task-12 보고서: 시스템 트레이 (FR-25, DEC-071)

- 결과: **PASS** (reviewer 1회)
- 시간: 2026-12-28 14:51~15:01 (약 10분). planner 14:51~14:53, generator 14:53~14:58, reviewer 14:59~15:00
- 새 의존성 없음 (Electron Tray/Menu/nativeImage)

## 단계별 결과
| 단계 | 결과 | 근거 |
|---|---|---|
| planner | 완료 | SPEC 14장, docs/tasks/task-12.md, DEC-071, FR-25 |
| generator | 완료 | trayMenu.ts(순수), electron/main/tray.ts, 시작·정지 단일 경로(startSessionFromUi/stopSessionFromUi) |
| reviewer | PASS | typecheck·lint 통과, unit 482 통과 1 skip, e2e 결과 파일 27/27 |

## 실행한 테스트와 횟수
- generator: trayMenu unit 1회(20개), typecheck 2회, lint 1회, 전체 e2e 1회(27/27: harness 19, electron 7, model 1)
- reviewer: typecheck 1회, lint 1회, unit 전체 1회(482 통과, 1 skip)
- 판정 로직 diff 0 → 혼동 행렬 이전과 같음(부정 픽스처 오판 0 유지)

## 결정(기본값)
- 아이콘: 감지 중 원래 색, 그 밖 회색조(런타임 변환). 툴팁 `Mo’ Steady - <상태>`
- 좌·우클릭 메뉴, 더블클릭 대시보드. 메뉴: 감지 시작/정지(녹화 도구 사용 중 시작 비활성), 대시보드 열기, 펫 보이기(체크), 종료
- 대시보드 X는 지금처럼 창 닫기. 종료는 트레이 [종료]
- 펫 숨김은 메모리에만, 숨긴 동안 알림 말풍선 안 보임·걷기 멈춤

## 사용자 검수 포인트
1. 알림 영역에 마리모 아이콘, 정지 회색·감지 중 컬러, 툴팁 상태
2. 메뉴 감지 시작/정지가 대시보드 상태와 같이 바뀜, 녹화 도구 사용 중 시작 비활성
3. 더블클릭 대시보드 열림(닫은 뒤에도)
4. 펫 숨기기/보이기(돌아다니기 모드면 보인 뒤 다시 걸음)
5. [종료]로 앱 완전히 종료
6. (선택) `npm run dist` 설치본에서도 아이콘 표시

## 한계
- 트레이 메뉴 클릭·아이콘 색 전환은 Playwright로 조작할 수 없어 e2e 미검증(사용자 검수)
- 설치본 아이콘은 빌드 결과 경로 근거만 있음(out/main/chunks, app.asar 안)
- 숨긴 동안 온 말풍선이 다시 보일 때 남아 있을 수 있음

## 검수 수정 (2026-12-28)
- 3번 실패: 좌클릭 팝업 메뉴가 더블클릭을 가로채 대시보드가 열리지 않음 → 좌클릭·더블클릭 = 대시보드 열기, 우클릭 = 메뉴. typecheck·lint 통과.
