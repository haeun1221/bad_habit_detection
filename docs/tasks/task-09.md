# task-09 펫 배경 효과 (외곽 빛·바닥 그림자)

- **예상**: 약 1h (에이전트 30~40분 + 검수·가벼운 수정 20분)
  - 근거(PROGRESS.md): task-07(작은 기능) 약 9분, task-08 디자인 26분 + 검수 회차 여러 번. 이번은 설정 1개 + 펫 CSS + 창 여백 확인이라 작지만, 시각 검수가 있어 넉넉히 잡는다. 전체 e2e 1회 약 200s.
- **의존**: task-08 (대시보드 마리모 톤, DEC-066). task-10 트레이, task-11 설치 파일과 겹치는 파일 거의 없음
- **관련**: FR-23(신규), DEC-050(클릭 통과 도형), DEC-065(마리모 PNG), DEC-066, DEC-067
- **SPEC**: 8.2.1, 12장

## 목표
펫 이미지 주변 외곽 빛과 바닥 그림자를 바탕화면 종류(밝은 / 어두운)에 맞춘다. 대시보드에서 자동 / 밝은 / 어두운을 고르고 저장한다.

## 만들 것
1. `src/config/petEffects.ts`: 효과 2종(light·dark)의 `filter` 문자열과 바닥 그림자 값(SPEC 8.2.1 표 그대로).
2. `src/shared/types.ts`: `PetEffectPreference`, `PetEffect`, `Settings.petEffect?`(없으면 `'auto'`).
3. `src/shared/petEffect.ts`: 순수 함수 `resolvePetEffect(pref, osDark)`. Electron·브라우저 API import 금지.
4. 메인: 시작 시·설정 변경 시·`nativeTheme.on('updated')` 시 효과를 계산해 펫 창에 IPC로 보낸다(preload 채널 추가, `src/shared/ipc.ts`).
5. 펫 창: 루트 `data-pet-effect`, 이미지에 `filter`, 바닥 그림자 요소(light만). 포즈 crossfade·드래그·말풍선은 그대로.
6. 대시보드: "펫 배경 효과" 드롭다운(`pet-effect-select`, 옵션 `pet-effect-option-*`, 검수 후 라디오 → 드롭다운), 문구는 `src/content/advice.ts`. 바꾸면 settings에 저장 → 펫에 바로 반영.
7. 하네스 api: 같은 흐름(메모리 settings, osDark는 `prefers-color-scheme`로 대신).
8. 펫 창 크기 확인: 효과가 잘리면 창 여백만 늘리고 펫 화면 위치·클릭 통과 도형·말풍선 기준점은 유지.

## 범위 밖
- 기포·숨쉬기·마우스 반응 등 움직임 효과
- 판정·감지·펫 위치 로직·드래그 동작 변경
- 초록 배경(green) — 보류(시간 부족, 사용자 결정 2026-12-14, DEC-067)
- 바탕화면 색을 직접 읽어 자동 판단
- 새 e2e 테스트 파일

## 완료 조건
- [ ] unit `tests/unit/petEffect.test.ts`: 자동+라이트 → light, 자동+다크 → dark, 밝은 → light, 어두운 → dark (4개, 밝은·어두운은 osDark와 무관)
- [ ] `petEffects.ts` 값이 SPEC 표와 같다 (unit에서 문자열 비교)
- [ ] 기존 Electron smoke e2e에 단언 1개: 펫 창 루트에 `data-pet-effect` 속성이 있고 값이 light|dark 중 하나
- [ ] 설정이 저장되어 다시 실행해도 유지된다 (settings JSON에 `petEffect`)
- [ ] 효과가 창 가장자리에서 잘리지 않는다 (사용자 검수)
- [ ] 펫 화면 위치·드래그·클릭 통과가 이전과 같다, 기존 e2e 전부 통과
- [ ] typecheck · lint 통과, 숫자·문구 하드코딩 없음

## 테스트 실행 예산
- 구현 중: `npx vitest run tests/unit/petEffect.test.ts`만
- 끝날 때: 전체 e2e 1회 (`npm run test:e2e`)
- reviewer: static + unit 전체, e2e 결과는 읽기만

## 승인 필요
- 없음. 새 의존성 없음 (Electron `nativeTheme`, CSS만)

## 사용자 검수 포인트
- 밝은·어두운 바탕화면에서 외곽 빛과 바닥 그림자가 자연스러운지, 잘리지 않는지
- 자동일 때 Windows 다크/라이트 전환이 바로 반영되는지
- 앱을 다시 켜도 선택이 유지되는지
- 펫 위치·드래그·말풍선이 이전과 같은지
