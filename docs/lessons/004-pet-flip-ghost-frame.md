# 004 – 말풍선 방향이 바뀔 때 펫이 200 DIP 어긋난 자리에 잠깐 보임

- **날짜**: 2026-12-13 (Asia/Seoul)
- **발견**: task-06 재검수 (DEC-050 화면 맨 위 배치)
- **관련**: DEC-050, SPEC 8.2(위치·방향), 6장 `pet:layout`, lesson 003

## Problem
- 펫을 위로 끌어 말풍선 구역 경계(펫 위 말풍선 자리 200 DIP가 workArea를 벗어나는 지점)를 넘으면, **펫이 경계선 근처에 잠깐 보였다가** 맨 위 위치로 간다(above → below).
- 반대로 경계 밖으로 끌어 내리면 **화면 맨 위에 펫이 잠깐 나타났다가 사라진다**(below → above).
- 펫을 화면 맨 위(below)에 둔 채 앱을 켜도, 시작할 때 같은 깜박임이 한 번 생길 수 있다(코드로 추정. 사용자 미확인).
- 재현: `npm run dev`로 실행한 뒤 펫을 잡고 화면 위쪽 경계를 천천히 오르내린다.

## Root Cause
1. **창 이동과 배치 변경이 따로 일어난다.** `electron/main/windows.ts:115-118` `movePet`의 순서는 다음과 같다.
   - `win.setContentBounds(placed.window)`로 창을 먼저 새 위치로 옮긴다.
   - 그다음 `sendPetLayout(win)`으로 `pet:layout`을 보낸다.
   - 렌더러(`src/windows/pet/PetView.tsx:47`)는 IPC를 받고 React 렌더를 거쳐 **한두 프레임 뒤에** 새 배치를 그린다.
2. 그 사이에는 **새 창 위치 + 옛 배치**가 화면에 나온다.
   - above → below: 창이 위로 200 이동한다. 옛 배치에서는 펫이 창 맨 아래에 있으므로, 펫이 원래 자리보다 200 아래(경계선 근처)에 보인다.
   - below → above: 창이 아래로 200 이동한다. 옛 배치에서는 펫이 창 맨 위에 있으므로, 펫이 원래 자리보다 200 위(화면 맨 위)에 보인다.
3. 시작할 때: `PetView`의 첫 상태가 `'above'`로 고정돼 있다(`PetView.tsx:37`). 복원된 방향이 below여도 `did-finish-load` 뒤 `pet:layout`이 올 때까지 above로 그린다.
4. 어디서 놓쳤나: SPEC 8.2와 generator 보고 모두 "한 프레임 깜박일 수 있다"를 남은 위험으로만 적었다. 창 위치와 창 안 배치를 **한 번에 바꿔야 하는 쌍**으로 다루지 않았다.

## Solution
방향이 바뀔 때는 **창을 숨긴 채** 위치와 배치를 함께 바꾸고, 새 배치가 실제로 그려진 뒤에 다시 보인다.
1. 메인: `movePet`에서 placement가 바뀌면 다음 순서로 처리한다.
   - `win.setOpacity(0)`
   - `setContentBounds`
   - `pet:layout { placement, seq }` 보내기
2. 렌더러: 새 placement를 적용한다. 그 배치가 그려진 뒤(커밋 후 `requestAnimationFrame` 2번) `pet:layoutApplied { seq }`를 보낸다.
3. 메인: **최신 seq**의 applied를 받으면 `win.setOpacity(1)`로 되돌린다. 오래된 seq는 무시한다.
   - 숨긴 동안 드래그 이동은 계속 반영한다(창만 움직이고, 보이지는 않는다).
   - 안전장치: 펫 창이 응답하지 않으면 `thresholds.pet.layoutRevealTimeoutMs`(예: 300) 뒤에 강제로 다시 보인다. 숫자는 thresholds에 둔다.
4. 시작할 때: 복원된 placement를 **첫 렌더 전에** 렌더러가 알도록 한다(예: `additionalArguments`나 preload가 동기로 읽을 수 있는 값). 첫 상태가 저장된 방향과 같아야 한다. 가능하면 펫 창을 `show: false`로 만들고, 첫 applied 뒤(또는 ready-to-show 뒤)에 보인다.
5. 하네스(메모리 api)에도 같은 handshake를 둔다. 숨김은 하네스에서 의미가 없으니 seq 응답만 맞춘다.

## Prevention
- **순서 테스트(e2e electron)**: 드래그로 경계를 넘을 때 아래를 확인한다.
  - placement가 바뀌는 시점에 창 `getOpacity()`가 0이다.
  - 펫 DOM의 `data-placement`가 새 값이 된 뒤에만 1로 돌아온다.
  - 메인이 기록한 이벤트 순서 로그로 검증한다. 방법은 generator가 테스트 가능한 형태로 정한다.
  - sleep은 쓰지 않는다.
- **unit**: seq 처리를 순수 함수로 분리하면 unit으로 확인한다. 확인할 것은 오래된 applied 무시, 타임아웃 시 다시 보이기다.
- **시작 테스트(e2e electron)**: below로 저장한 뒤 재실행한다. 펫 창의 첫 렌더 `data-placement`가 처음부터 below여야 한다. 첫 DOM 상태로 확인한다.
- SPEC 8.2와 6장에 "창 위치와 배치는 숨김 상태에서 함께 바꾼다", `pet:layoutApplied` 채널, 시작 시 첫 placement 전달을 적는다.
- **사용자 확인**: 실제 화면에서 경계를 오르내릴 때 어긋난 펫이 보이지 않아야 한다. 잠깐 사라지는 것은 허용한다.

## Verification
2026-12-13 (Asia/Seoul) generator 수정 후 기록.

### 구현 요약 (Solution과 같음)
- 메인 `movePet`: 방향이 바뀌면 `setOpacity(0)` → `setContentBounds` → `pet:layout { placement, seq }`. 방향이 같으면 `setContentBounds`만.
- 펫 창(`PetView`): 받은 배치를 커밋한 뒤 `requestAnimationFrame` 2번 → `pet:layoutApplied { seq, placement }`.
  - `placement`는 그 순간 루트의 `data-placement`(검증·로그용). Solution의 `{ seq }`에 이 값만 더했다.
- 메인: seq 처리는 순수 모듈 `electron/main/petLayoutGate.ts`가 한다.
  - 최신 seq의 applied면 `setOpacity(1)`. 오래된 seq와 중복 applied는 무시한다.
  - 안전장치 타이머: `thresholds.pet.layoutRevealTimeoutMs`(300). 숨김 중 다시 바뀌면 새 seq·새 타이머가 된다.
  - `pet:layoutApplied`는 펫 창 webContents에서 온 것만 받는다.
- 시작:
  - 펫 창을 `opacity: 0`으로 만든다. 복원 방향은 `additionalArguments`의 `--bhd-placement=<above|below>`(`PLACEMENT_ARG`)로 넘긴다.
  - preload가 동기로 읽어 `api.pet.initialPlacement`로 노출하고, `PetView`의 첫 상태가 이 값이다.
  - `did-finish-load`마다 같은 handshake(숨김 → `pet:layout` → applied → 보임)를 거친다. 개발 중 새로고침도 포함한다.
  - `show: false`는 쓰지 않았다. 숨긴 창에서는 rAF가 멈춰 applied를 보낼 수 없기 때문이다. 대신 `opacity: 0`으로 만든다.
- 하네스(메모리 api): 구독마다 seq를 붙여 보내고, 최신 seq의 applied만 `records.layoutAppliedSeq()`에 남긴다. 숨김은 없다.
- 순서 로그: 개발 실행(`isDevBuild()`)에서만 메인이 `globalThis.__bhdPetLayoutLog`에 남긴다. 드래그 start마다 새로 시작한다.
  - 항목: hide / bounds / send / applied / ignored / show. hide·show에는 직후 `getOpacity()`를 기록한다.

### 테스트 결과
- unit `tests/unit/petLayoutGate.test.ts` 7개 통과.
  - 오래된 seq의 applied 무시, 중복 applied 무시, 그 seq의 타임아웃이면 다시 보임, 오래된 타이머 무시, applied 뒤 타임아웃 무시.
- e2e electron `펫 드래그` 테스트에 추가한 내용(통과):
  - above → below, below → above, 다시 above → below 세 번 모두 다음 순서를 로그로 확인했다.
    - hide(opacity 0) → bounds → send → applied(data-placement = 새 값) → show(by applied, opacity 1)
    - hide와 applied 사이에는 show가 없다.
  - 재실행: `data-initial-placement="below"`(첫 렌더부터 below), 로드 handshake도 같은 순서.
- e2e harness `?placement=below`: `data-initial-placement="below"` (통과).
- 전체 `npm run test:e2e` 1회: harness 12, electron 5, model 1, 모두 통과. typecheck·lint 통과.

### 사용자 확인 (미확인)
- `npm run dev`로 실행하고 펫을 잡아 화면 위쪽 경계를 천천히 오르내린다.
  - 경계선 근처나 화면 맨 위에 어긋난 펫이 잠깐 보이면 안 된다.
  - 펫이 잠깐(한두 프레임, 최대 300 ms) 사라지는 것은 허용한다.
- 펫을 화면 맨 위(below)에 두고 앱을 끈 뒤 다시 켠다. 시작할 때 펫이 다른 자리에 잠깐 보이면 안 된다.
- 숨김 중에도 드래그가 끊기지 않는지 확인한다. opacity 0인 동안에도 포인터 캡처가 유지되어야 한다. 실제 마우스로만 확인할 수 있다.
