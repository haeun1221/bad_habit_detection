# task-08 대시보드 디자인·다크 모드

- **예상**: A + B1~B3 약 2h (에이전트 1~1.5h + 검수·가벼운 수정 0.5~1h). A만 하면 약 1.5h. B4~B7까지 하면 +20~30분
  - 근거(PROGRESS.md): 가장 비슷한 task-06(대시보드 화면) 에이전트 32분 + 검수 반영 25분. 노트북 측정값: 전체 e2e 1회 약 200s, unit 전체 67~86s. 이번에는 `dashboard.css`(355줄)를 거의 새로 쓰고 컴포넌트 7개를 고치므로 task-06보다 길게 잡는다. 디자인 task라 검수 회차(색·간격)가 여러 번일 수 있다.
- **의존**: task-07 (MVP 완료). task-09 트레이, task-10 설치 파일과 겹치는 파일 없음
- **관련**: FR-22(신규), NFR-22(신규), FR-01~03·08·15~19(화면 재배치, 기능 그대로), DEC-026, DEC-034(CSP), DEC-047, DEC-060, DEC-061(Proposed), DEC-062(Proposed)
- **SPEC**: 3장(`Settings.theme`), 5장(화면 값 예외), 8.3.1(전부), 11.4, 12장
- **참고**: `docs/design/dashboard-reference.md` — 색 근사값·배치·모션 값만. 문구·아이콘 복제 금지

## 목표
대시보드를 참고 키트의 색감·카드 배치로 다시 꾸미고, 시스템 따름/다크/라이트 테마를 고를 수 있게 한다. 선택은 설정 파일에 저장되어 다음 실행에도 유지된다. 기존 기능·DOM·e2e는 그대로 둔다.

## 구분
- **A (필수)**: 테마 토큰 + 3가지 선택 + 저장 + 카드 배치 + 리포트 기간 세그먼트 모양 + 칩 모양 + reduced-motion 처리 + 대비 테스트
- **B (미룰 수 있음, 번호 = 우선순위)**: B1 세그먼트 이동 모션 · B2 기록 삭제 모달 · B3 삭제 완료 토스트 · B4 칩·버튼 전환 모션 · B5 오늘 현황 숫자 배지 팝 · B6 해결 방법 아코디언(추천 안 함) · B7 창 열 때 테마 깜박임 줄이기(메인 `backgroundColor`)
- **추천 범위**: A + B1~B3을 이번 generator 한 번에. B4~B7은 검수 뒤 시간이 남으면 가벼운 수정으로(B6은 사용자가 원할 때만)

## 만들 것
### A
1. `src/shared/types.ts`: `ThemePreference = 'system' | 'dark' | 'light'`, `Settings.theme`.
2. `src/session/settings.pure.ts`: 기본 `'system'`, `mergeSettings`가 세 값만 받음. version 1 그대로, theme 없는 파일 → `'system'`(SPEC 3장).
3. `src/windows/dashboard/theme.ts`(새, DOM import 없음): `themeTokens`(dark/light, SPEC 8.3.1 표), `dashboardMotion`(B에서 쓰는 값도 여기), `resolveTheme`, `contrastRatio`, `themeStyle(tokens, motion, reduced)` → CSS 변수 객체.
4. `src/windows/dashboard/useTheme.ts`(새): settings 구독 + `prefers-color-scheme`·`prefers-reduced-motion` 구독 → `{ pref, setPref, theme, tokens, reducedMotion }`. setPref는 SessionControls `update`와 같은 낙관 갱신 + 요청 번호 규칙. 하위에는 React context로 tokens 전달.
5. `src/windows/dashboard/ThemeControl.tsx`(새): 헤더 오른쪽 세그먼트(radiogroup, `theme-option-*`).
6. `DashboardContent.tsx`: 루트 `div.dash[data-testid=dashboard-root][data-theme][data-theme-pref][data-motion]` + 인라인 CSS 변수 + `color-scheme`, 헤더(선택 `title` → h1, ThemeControl), 카드 그리드, 선택 `footer`. `DashboardApp.tsx`: h1·녹화 도구 버튼을 `title`/`footer`로 넘김(대시보드 창 h1은 하나).
7. `dashboard.css`: 토큰 변수만 쓰도록 다시 작성(색 hex 직접 금지, `.harness-*` 제외). `color: var(--accent)` 금지. 상태 알약, 시작/정지 버튼, 카드, 표, 세션 칩, 세그먼트(정적 선택 표시: accent 면 + accentBorder 테두리), 칩, `:focus-visible`, `@media (prefers-reduced-motion: reduce)` 안전장치. 대시보드 창은 페이지 전체가 테마 배경.
8. `ReportPanel.tsx`·`TodayCards.tsx`·`AdvicePanel.tsx`: 습관 색·차트 색(격자, 축, 툴팁, 범례)을 tokens에서. Recharts prop 이름은 설치된 타입 정의로 확인. `isAnimationActive={false}` 유지. `habitColors.ts`는 토큰으로 옮김.
9. `SessionControls.tsx`: 칩·알약·버튼 클래스만(로직·DOM 속성 그대로).
10. `src/content/advice.ts`: `themeText`(label/system/dark/light).
11. 테스트: `tests/unit/theme.test.ts`(새), `tests/unit/segments.test.ts`(settings describe에 theme), `tests/unit/store.test.ts`(저장 왕복), `tests/e2e/harness.spec.ts`(테마 전환·reduced-motion 테스트 2개), `tests/e2e/electron.smoke.spec.ts`(기존 테스트 2곳에 몇 줄, SPEC 11.4).

### B (사용자가 고른 것만)
- B1 세그먼트 thumb 이동(리포트 기간 + 테마 선택), `report-range-thumb`.
- B2 `ClearRecords.tsx`: `<dialog showModal>` 확인(`records-clear-dialog`), 처음 포커스 취소, Esc 닫힘, 배경 클릭으로 안 닫힘.
- B3 `Toast.tsx`: 삭제 완료 토스트(`toast`, `pointer-events: none`), 인라인 `.clear-done` 대체.
- B4 칩 채움·체크, 버튼 hover 전환(`fastMs`).
- B5 오늘 현황 숫자 배지 팝(숫자가 실제로 바뀔 때만).
- B6 해결 방법 아코디언(기본 펼침). 추천 안 함.
- B7 메인이 대시보드 창 `backgroundColor`를 저장된 테마의 `bg`로(system이면 `nativeTheme.shouldUseDarkColors` 읽기만). `electron/main/windowOptions.ts`·`windows.ts`.

## 범위 밖
- 펫 창·말풍선·감지 창·녹화 도구 창의 테마(바뀌지 않음)
- `nativeTheme.themeSource` 변경, 창 제목 표시줄 색(알려진 한계)
- 새 의존성(framer-motion 등), 글꼴 파일 추가, 아이콘 세트
- 최상위 탭, 스낵바(실행취소), 툴팁, 스켈레톤, 차트 막대 애니메이션(DEC-062에서 쓰지 않기로 함)
- 판정 로직·thresholds 값, 리포트 계산, IPC 채널 추가
- 시스템 트레이(task-09), 설치 파일(task-10)

## 완료 조건
- [ ] unit `theme.test.ts`: `resolveTheme` 6가지, `contrastRatio` 기준값(21, 1), SPEC 8.3.1 대비 표의 모든 쌍이 두 테마에서 기준 이상, 라이트 `accentText ≠ accent`·`contrastRatio(accent, surface) < 3`, reduce면 `--motion-*` 모두 `0ms`
- [ ] unit settings: 기본 `'system'`, theme 없는 이전 파일 → `'system'`, 잘못된 값 무시, 저장 왕복 `'dark'`, 테마만 바꿔도 세션 구간이 늘지 않음
- [ ] e2e 하네스: 시스템 따름(emulateMedia dark/light) → 다크·라이트 고정 → 루트 배경색이 토큰 `bg`와 같음 / reduced-motion → `data-motion="reduce"`·`--motion-segment` `0ms`
- [ ] e2e Electron(기존 테스트에 추가): 1차 실행에서 다크 선택 → settings.json `theme: 'dark'`, 2차 실행 펫 클릭으로 연 대시보드가 `data-theme="dark"`
- [ ] 기존 e2e 전부 **수정 없이** 통과(SPEC 8.3.1 유지 목록)
- [ ] `dashboard.css`에 색 hex·rgb 직접 사용 0(`.harness-*` 제외), `color: var(--accent)` 0 — reviewer가 grep으로 확인
- [ ] 사용자 문구는 모두 `advice.ts`, 화면 값(색·모션 ms)은 모두 `theme.ts`(컴포넌트에 색·ms 숫자 직접 없음)
- [ ] 판정 로직 변경 없음: unit 전체의 혼동 행렬 결과가 이전과 같음(부정 픽스처를 습관으로 판정 0 그대로)
- [ ] 고른 B 항목: SPEC 8.3.1의 해당 줄대로 동작, reduce에서 움직임 없음, B2·B3을 했으면 SPEC 11.4의 모달·토스트 e2e
- [ ] SPEC 동기화(구현 중 바뀐 토큰 값·이름), `docs/reports/task-08.md`, PROGRESS 기록, main 커밋(메인 세션)

## 테스트 실행 예산
- generator: `npx vitest run tests/unit/theme.test.ts`, settings 쪽은 `tests/unit/segments.test.ts`·`tests/unit/store.test.ts` 하나씩. 화면 확인은 하네스 개발 서버를 눈으로(테스트 실행 아님). 끝날 때 전체 e2e(`npm run test:e2e`) **1회**(노트북 약 200s). 실패하면 실패한 project만(`--project=harness` 또는 `--project=electron`) 다시, 전체 재실행은 고친 뒤 마지막 1회.
- reviewer: static(typecheck, lint) + unit 전체(노트북 약 67~86s) 1회, e2e 결과 파일 읽기만.
- 검수 지적(색·간격·문구·모션 시간)은 가벼운 수정: generator가 `theme.ts`/`dashboard.css`만 고치고 `theme.test.ts`만 실행(대비 테스트가 색 조정의 안전망). e2e는 task 마무리 전에 다시 돌리지 않는다(DOM을 바꾸지 않았다면).

## 승인 필요
- 새 의존성 없음.
- DEC-061·DEC-062는 Proposed. 시작 전에 사용자 확인: 테마 기본값, 선택지 수, B 범위(아래 질문).

## 사용자 검수 포인트 (한 번에 모아서)
- 다크: 키트 느낌(배경·카드 층, 연두 포인트 위치)이 맞는지
- 라이트: 연두가 포인트로 보이면서 글자는 잘 읽히는지(연두 글자 없음)
- 배치: 상태 카드·감지 모드·오늘 현황 한 줄 배치가 960×720 창에서 스크롤 없이 한눈에 보이는지, 리포트·해결 방법 카드 순서
- 테마 선택: "시스템"에서 Windows 설정 > 개인 설정 > 색 > 앱 모드를 바꾸면 바로 따라오는지, 앱을 다시 켜도 선택이 남는지
- 모션 속도(세그먼트 350ms, 모달 300ms, 토스트 2초 유지), Windows 설정 > 접근성 > 시각 효과 > 애니메이션 효과를 끄면 모션이 멈추는지
- 알려진 한계: 창 제목 표시줄 색이 OS 설정을 따름, 창을 열 때 잠깐 반대 색(B7을 안 했을 때)
