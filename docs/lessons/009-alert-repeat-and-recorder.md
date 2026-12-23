# 009 – 습관을 계속 유지하면 재알림이 없고, 녹화 도구로 감지할 때는 펫 알림이 없음

- **날짜**: 2026-12-23 (Asia/Seoul)
- **발견**: task-11(펫 설정, ee7245d) 사용자 검수 3번
- **관련**: NFR-02, FR-24, DEC-048(쿨다운 범위), DEC-055(녹화 도구 사용 중 세션 정지), DEC-069, DEC-070, SPEC 4.4, 8.2.2

## Problem
1. 습관을 했다가 떼고 다시 하면 알림 간격 뒤 다시 알림이 온다. 그런데 처음 확정된 뒤 **계속** 습관을 유지하면 알림 간격이 지나도 알림이 오지 않는다.
2. 개발 모드에서 좌표 녹화 도구의 "카메라·모델 시작"으로 감지하면(판정 표시는 confirmed가 됨) 펫 말풍선이 뜨지 않는다.

## Root Cause
1. 알림 여부는 **확정 진입 때 한 번만** 물었다.
   - `src/session/eventAssembler.pure.ts` `onConfirmed`(HEAD 73행 부근): 이미 열린 발생(`open.get(habit)`)이면 지속 시간·확신도만 갱신하고 `null`을 돌려줬다. `decideAlert`(alertPolicy)는 새 발생(`start`) 때만 호출됐다.
   - `src/windows/detector/detectorSession.ts` `send`: `o.kind === 'start' && o.event.alerted`일 때만 `detector:alert`를 보냈다.
   - 판정기는 gap 이하 끊김에도 confirmed를 유지하므로, 계속 하는 동안에는 발생이 닫히지 않아 다시 묻는 시점이 없었다.
2. 녹화 도구는 판정만 표시하고 알림 경로가 없었다.
   - `src/dev/recorder/RecorderApp.tsx` `onFrame`(HEAD 84행 부근): `pipeline.step(frame)` 결과를 화면 표시에만 썼다(알림 정책·IPC 없음).
   - `electron/main/ipc.ts` `detector:alert`(191행): 감지 창에서 온 것만 받았고, `sessionController.onDetectorAlert`(`src/session/sessionController.pure.ts` 139행)는 세션이 있을 때만 펫으로 넘긴다. 녹화 도구가 카메라를 켜면 DEC-055로 세션이 멈추므로 어느 경로로도 알림이 갈 수 없었다.

## Solution
1. `eventAssembler`: 열린 발생의 confirmed 프레임마다 `decideAlert(habit, now)`를 물어 true면 `{ kind: 'repeat' }`를 낸다(decideAlert가 없으면 내지 않음). alertPolicy는 마지막 "알림" 기준 쿨다운이라 간격마다 한 번씩만 true. `detectorSession.send`는 `repeat`이면 `detector:alert`만 보내고 `detector:event`는 보내지 않는다 → 통계 횟수·`alerted`는 확정 진입 1회 그대로.
2. 녹화 도구: `alertPolicy.pure.ts`에 `confirmedAlerts(policy, states, now)`(confirmed인 습관마다 decide) 추가. `RecorderApp`이 settings의 `alertIntervalMs`로 쿨다운(`alertCooldownMs`, fast 없음)을 정하고 프레임마다 `confirmedAlerts` → `api.detector.alert`(기존 경로). 메인 `detector:alert`는 감지 창이면 기존대로, **녹화 창**이면서 개발 모드 켜짐 + 녹화 도구 카메라 사용 중(`recorderGate.inUse`)일 때만 `pet:alert`로 바로 넘긴다(세션 기록 없음). 노출: 녹화 창 body `data-alert-cooldown-ms`, `data-recorder-alert-count`.

## Prevention
- 알림 정책 테스트는 "진입" 경우뿐 아니라 "유지" 경우(쿨다운 경과 전·후)를 같이 둔다.
- 판정을 하는 화면(감지 창·녹화 도구)이 둘이면 알림 정책도 같은 순수 함수를 쓰게 한다.

## Verification
- `tests/unit/alertPolicy.test.ts` "유지 중 재알림": 유지 중 cooldown 경과 → repeat(1·2배 시점), 경과 전 → 없음, start는 1회. decideAlert 없으면 repeat 없음. fast(1/10) 6초마다. `confirmedAlerts` 진입·경과 전·경과 후.
- 기존 `eventAssembler.test.ts` 그대로 통과(기록 규칙 변화 없음).
- 전체 e2e 1회(보고서 task-11 "검수 반영").
- 수동(사용자 검수): 습관 계속 유지 → 1분마다 말풍선. 개발 모드 녹화 도구에서 감지 → 말풍선.
