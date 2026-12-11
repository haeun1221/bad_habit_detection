# task-04 손톱 물어뜯기 + 입술 깨물기/뜯기 판정, 말하는 중·보류 처리

- **예상**: 3h · **의존**: task-03, 녹화 픽스처(nail 3개, lip 3개)
- **관련**: FR-05, FR-06, FR-07, NFR-01, NFR-03, NFR-04, NFR-06~08, DEC-006, DEC-010, DEC-017, DEC-030(확신도)
- **SPEC**: 4.2(mouthActivity), 4.3(손톱, 입술, 통합기), 9장

## 목표
입 주변 두 습관을 판정하고, 서로 헷갈리거나 말하는 중이면 판단 보류로 처리한다. 3가지 습관 모두 확신도(0~1)를 낸다.

## 만들 것
1. `src/features/mouthActivity.ts`: 최근 1초 jawOpen 표준편차 → talking.
2. `src/detectors/nailBiting.ts`: 손끝 하나 innerMouth + 작은 반복 움직임.
3. `src/detectors/lipBiting.ts`: (a) 손 없음 + blendshape, (b) 엄지·검지 집기 + lipOutline + 반복 움직임. talking이면 uncertain.
4. `src/detectors/combine.ts`: 손톱·입술(b) 동시 match 또는 경계 근처 → 둘 다 uncertain, 개발 모드 로그 `ambiguous_mouth`(감지 창 console + 메모리 카운터).
5. 선택 감지 모드 대비: 활성 습관만 실행, 나머지 none 고정.
6. 합성 픽스처: 손끝 입 안쪽 반복, 손끝 입 안쪽 정지(반복 없음), 집기 윤곽선 반복, 손 없이 말아 넣기, 말하면서 말아 넣기 비슷한 값, 손톱·집기 동시.
7. 혼동 행렬 테스트에 nail·lip 픽스처 추가(습관 3종 + negative 전체).

## 범위 밖
이벤트·알림·저장·UI.

## 완료 조건
- [ ] 합성: 각 양성 3초 이상 → confirmed, 반복 없는 손끝 → 손톱 아님, 말하는 중 → lip confirmed 없음, 손톱·집기 동시 → 둘 다 uncertain
- [ ] 녹화: nailBiting·lipBiting 각각 정밀도 ≥ 90%, 재현율 ≥ 70%, chinRest 결과가 task-03보다 나빠지지 않음
- [ ] **부정 픽스처를 어떤 습관으로든 판정한 횟수 0**, 습관 사이 교차 오판(예: nail 픽스처 → lip) 0
- [ ] 세 판정기 모두 confidence 0~1을 낸다. 확신도 비교는 **확정된 순간끼리** 한다(DEC-039): 양성 픽스처의 확정 시점 confidence > 0, 부정 픽스처는 확정 0. 손톱·입술은 참고로 "양성 확정 시점 최소 > 부정 프레임 최대"도 단언한다(턱 괴기는 프레임 순간값이 점수 비율이라 제외)
- [ ] 혼동 행렬, 조정 기준값을 `docs/reports/task-04.md`에 기록, main 커밋

## 테스트 실행 예산
generator: `nailBiting.test.ts`, `lipBiting.test.ts`, `combine.test.ts` 하나씩, 혼동 행렬은 조정 시에만. e2e 끝에 1회. reviewer: static + unit 전체.

## 사용자 검수 포인트
- 실제로 손톱을 물 때 / 입술을 말아 넣을 때 / 말할 때 상태 표시
- 물 마실 때, 휴대폰을 볼 때 아무것도 세지 않는지
