# 003 – 펫 주변 투명 영역을 클릭하면 뒤 창 대신 대시보드가 열림

- **날짜**: 2026-12-13 (Asia/Seoul)
- **발견**: task-06 사용자 검수 1번 (클릭 통과)
- **관련**: FR-08, NFR-12, SPEC 8.2(클릭 통과), DEC-022, task-06 완료 조건 "펫 바깥 투명 영역 클릭이 뒤 창으로 통과"

## Problem
- `npm run dev`로 실행한 뒤 펫 그림 **주변의 투명한 곳**을 클릭하면, 뒤에 있는 창이 눌리지 않고 **대시보드가 열린다**.
- 펫 그림 위가 아닌데도 펫을 클릭한 것으로 처리된다.
- e2e는 이 문제를 잡지 못했다. Playwright는 OS를 거치지 않고 입력을 넣기 때문에 클릭 통과를 확인할 수 없다(task-06 보고서 남은 위험).

## Root Cause
1. **판정 영역이 그림이 아니라 버튼 사각형이다.**
   - `src/windows/pet/PetView.tsx:52-56`의 클릭 통과 판정은 `e.target.closest('[data-interactive]')`다.
   - 펫 버튼 `.pet`(`PetView.tsx:147-158`)은 `src/windows/pet/petView.css`의 `.pet { width: 120px; height: 120px }`인 **사각형 박스**다.
   - 그림(`PetSvg.tsx`, viewBox 100×100)은 몸통 타원(rx 40, ry 37), 귀 두 개, 아래쪽 그림자뿐이다. 사각형의 네 모서리, 귀 사이, 몸통 양옆은 **투명한데도 버튼의 영역**이다.
   - 그래서 포인터가 그 위에 오면 `pet:mouseRegion interactive=true`가 되어 창이 마우스를 잡는다. 이때 클릭하면 버튼의 `onClick`이 실행되고 대시보드가 열린다.
2. 바깥 `<svg>` 요소도 HTML 안에서는 박스 전체가 hit 대상이다. 도형만 hit 대상으로 만들려면 CSS `pointer-events`를 나눠 지정해야 한다.
3. task-06 SPEC 8.2는 "펫·말풍선 위"라고만 적었다. 그 위치를 **칠해진 도형**으로 볼지 **요소의 박스**로 볼지 정하지 않았다.

## Solution
- 펫의 hit 영역을 **칠해진 도형**으로 바꾼다.
  - `.pet`(버튼)과 `.pet-svg`(바깥 svg)에는 `pointer-events: none`을 준다.
  - 몸통·귀·배·눈 등 캐릭터 도형에는 `pointer-events: visiblePainted`를 준다(SVG 기본값을 명시).
  - 그림자(`.pet-shadow`)는 `none`으로 둔다. 그림자는 캐릭터가 아니다.
- 이벤트는 도형에서 시작해 버튼으로 버블링된다. 그래서 `onPointerDown`/`onClick`/`setPointerCapture`(버튼 `currentTarget`)와 `closest('[data-interactive]')` 판정은 그대로 동작한다.
- 말풍선(`.balloon`, 둥근 사각형)은 박스와 보이는 모양이 거의 같으므로 그대로 둔다. 다만 말풍선 사이 간격과 바깥은 통과해야 한다.
- 드래그 중(포인터 캡처)에는 지금처럼 interactive를 유지한다.

## Prevention
- 하네스 e2e를 추가한다. 펫 버튼 박스의 **네 모서리 근처 점**에서 `document.elementFromPoint`를 호출해 `closest('[data-interactive]')`가 `null`인지 확인한다.
- 같은 테스트에서 **몸통 중심**은 `[data-interactive]` 안이어야 한다.
- 말풍선이 떠 있을 때 말풍선 위쪽 빈 영역은 `null`이어야 한다.
- 이 판정은 브라우저의 hit test라 하네스에서 확인할 수 있다. OS 수준 통과는 계속 사용자 확인 항목으로 둔다.
- SPEC 8.2에 "클릭 통과 판정은 칠해진 도형 기준(요소 박스가 아님)"을 적는다.

## Verification
- 수정 (2026-12-13, generator): `src/windows/pet/petView.css`에서 `.pet`(버튼)·`.pet-svg`(바깥 svg)·`.pet-shadow`·`.balloons`(컨테이너)·`.dev-badge`는 `pointer-events: none`, 캐릭터 도형(`.pet-body`·`.pet-belly`·`.pet-eye`·`.pet-eye-light`·`.pet-cheek`·`.pet-mouth`)은 `visiblePainted`, `.balloon`은 `auto`. `PetView.tsx`의 판정(`closest('[data-interactive]')`)과 드래그·클릭 핸들러는 그대로다. 버튼 크기 120 DIP는 CSS 숫자 대신 `thresholds.pet.petAreaDip`를 style로 넘긴다.
- 하네스 e2e `tests/e2e/harness.spec.ts` "클릭 통과 hit 영역 (lesson 003)" (PASS, 전체 e2e 1회 안에서 실행): `document.elementFromPoint(x, y)?.closest('[data-interactive]')`로 확인했다.
  - 펫 버튼 박스의 네 모서리(안쪽 3 DIP) → 모두 `null`(통과).
  - 몸통 중심(viewBox 50,55)과 귀(27,22) → `[data-interactive]` 안(펫).
  - 귀 사이(50,10), 몸통 옆(5,55), 그림자만 있는 곳(25,93) → `null`(통과).
  - 말풍선이 떠 있을 때: 말풍선 가운데 → 안, 말풍선 위쪽 빈 곳(맨 위 말풍선 top − 8 DIP) → `null`.
  - 같은 방식으로 DEC-050 테스트에서 `below`의 말풍선 아래 빈 곳 → `null`, 개발 모드 말풍선 2개 사이 간격 → `null`을 확인했다.
- 도형에서 시작한 포인터 이벤트가 버튼으로 버블링되고 `setPointerCapture`(버튼, `pointer-events: none`)가 동작하는지는 임시 하네스 테스트 1회로 확인했다(gotpointercapture 1회, 펫 밖으로 끌어도 pointermove를 버튼이 받음, 클릭 1회). 임시 파일은 지웠다.
- Electron smoke(펫 클릭 → 대시보드 열림)도 PASS다(펫 몸통 중심 클릭).
- **남은 사용자 확인 항목**: OS 수준 통과(펫 주변 투명 영역을 클릭하면 뒤 창이 실제로 눌리는지, `setIgnoreMouseEvents(true, { forward: true })` 전환)는 Playwright가 OS를 거치지 않아 자동으로 확인할 수 없다. `npm run dev`로 실행해 펫 박스 모서리·귀 사이·몸통 옆, 말풍선 위 빈 곳을 클릭해 뒤 창이 눌리고 대시보드가 열리지 않는지 사용자가 확인한다.
