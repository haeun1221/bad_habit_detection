# task-06 펫 말풍선·드래그, 개발 모드 "아니에요", 대시보드 현황·리포트, 얼굴 미인식 안내

- **예상**: 2.5h · **의존**: task-05
- **관련**: FR-08~13, FR-15, FR-16, NFR-10~14, NFR-18, NFR-21, DEC-011, DEC-016, DEC-018, DEC-021, DEC-022, DEC-025(리포트 부분), DEC-030
- **SPEC**: 4.3(faceVisibility), 6장, 7장(스냅샷), 8.2, 8.3(3~4번 영역, 6번), 10장(리포트 함수)

## 목표
사용자가 실제로 보는 화면을 완성한다: 펫 알림, 펫 이동, 대시보드 현황과 리포트, 얼굴 미인식 안내.

## 만들 것
1. 펫 SVG(`PetSvg.tsx`): 직접 그린 둥근 캐릭터, 미소 1개.
2. 클릭 통과(`pet:mouseRegion`), 드래그/클릭 구분(5 DIP), 드래그 중 workArea 제한, 위치 저장·복원(화면 밖이면 기본 위치).
3. `src/windows/pet/balloonModel.ts`(순수): 일반 실행 한 말풍선 줄 추가(DEC-016), 개발 모드 습관별 말풍선·위로 쌓기·확신도 내림차순·개별 타이머(DEC-030), hover 유지. 렌더링 컴포넌트.
4. 개발 모드 "아니에요": `dev:falsePositive` → 메인이 이벤트에 `falsePositive` 표시, 감지 창 링 버퍼(`src/dev/ringBuffer.ts`) 3초를 받아 `tests/fixtures/false-positives/`에 저장.
5. `src/detectors/faceVisibility.ts` + 대시보드 상태 바 안내 1줄(advice.ts 문구).
6. `src/report/`: detectTimeByHabit, summary, hourlyTimeline, sessionTimeline (SPEC 10장).
7. 대시보드: 오늘 현황 카드, 리포트(오늘/7일 탭, Recharts 막대, 시간대 타임라인, 세션 5분 상세), 기록 전체 삭제(인라인 확인).

## 범위 밖
해결 방법 제안(task-07), 트레이, 캘리브레이션.

## 완료 조건
- [ ] unit: balloonModel(일반: 줄 추가·타이머 재시작 / 개발: 쌓기 순서·최대 3개·같은 습관 갱신·개별 만료), faceVisibility(우선순위 6개, 10초 미만이면 null), report 함수(감지 시간 분모, falsePositive 제외, 시간대 경계)
- [ ] 펫 바깥 투명 영역 클릭이 뒤 창으로 통과(사용자 확인)
- [ ] 드래그 후 재실행 시 같은 위치, 펫 창이 화면 밖으로 나가지 않음
- [ ] 개발 모드 "아니에요" → 해당 이벤트가 리포트에서 빠지고 스냅샷 JSON이 로더 검증 통과
- [ ] e2e(하네스, mock, fast): 시작 → 확정 → `data-balloon-count="1"` → 말풍선 사라짐 → 리포트에 1회 표시. `?dev=1` 두 습관 픽스처 → `data-balloon-count="2"`, 위쪽 말풍선 `data-confidence`가 더 큼
- [ ] `docs/reports/task-06.md`, main 커밋

## 테스트 실행 예산
generator: 해당 unit 파일 하나씩. e2e 끝에 1회. reviewer: static + unit 전체.

## 승인 필요
recharts

## 사용자 검수 포인트 (가벼운 수정이 많을 task — 한 번에 모아서)
- 펫 모양, 말풍선 크기·글자, 3개 쌓였을 때 모양
- 대시보드 배치, 차트 색, 문구
