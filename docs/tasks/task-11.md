# task-11 펫 설정 패널 (배경 효과·크기·알림 간격·움직임) + 그림자 축소

- **예상**: 약 1.5~2h (에이전트 40~60분 + 검수 20~30분)
  - 근거(PROGRESS.md): task-09(펫 효과·설정 IPC) 약 8분, task-06(펫 배치·handshake, lesson 003·004 포함) 약 70분. 이번은 `petPlacement` 크기 인자화 + 걷기 타이머 + 팝오버 UI라 task-06 쪽에 가깝게 잡는다.
- **의존**: task-10 (설치본 경로 그대로 유지)
- **관련**: FR-24(신규), FR-23, DEC-069(신규), DEC-067(그림자 값 변경), DEC-050·lesson 004(배치 handshake), DEC-066(마리모 톤)
- **SPEC**: 8.2.2(신규), 8.2.1(그림자 표), 8.2, 12장

## 목표
대시보드 "펫 설정" 버튼 하나로 배경 효과·크기·알림 간격·움직임을 바꾸고, 펫에 바로 반영되며 다음 실행에도 유지된다. 기본 위치에서 그림자가 잘리지 않는다.

## 만들 것
1. `src/config/petEffects.ts`: SPEC 8.2.1 새 값(drop-shadow `0 2px 4px`, 바닥 그림자 blur 2·높이 6). 그림자 px는 배율을 곱해 그린다.
2. `src/config/thresholds.ts`: `pet.scale`, `pet.wander`, `alert.intervalOptionsMs` (SPEC 8.2.2). 판정 기준값은 건드리지 않는다.
3. 순수 함수 + unit: `normalizePetScale`, `petGeometry`, `rescalePet`, `alertCooldownMs`, `nextWander`(`src/shared/petWander.ts`). `electron/main/petPlacement.ts`·`windowOptions.ts`(`petDefaultPosition`)가 geometry를 인자로 받게 바꾼다.
4. `Settings`에 `petScale?`, `alertIntervalMs?`, `petMotion?` + store 기본값. IPC: `pet:previewScale`(대시보드 → 메인), `pet:geometry`(메인 → 펫), `pet:busy`(펫 → 메인). preload·`src/shared/ipc.ts`·브라우저 하네스 api에 같이 추가.
5. 메인(`windows.ts`): 배율 변경 시 `rescalePet` → `setContentBounds`(방향 바뀌면 handshake), 돌아다니기 타이머(드래그·말풍선 중 멈춤, 걷는 중 저장 안 함, wander → still 때 한 번 저장).
6. 펫 창: `pet:geometry`로 펫 영역·이미지 크기, 루트 `data-pet-scale`·`data-pet-motion`, 말풍선 0 ↔ 1+ 바뀔 때 `pet:busy`.
7. 감지 창: `alertIntervalMs`로 쿨다운(`alertCooldownMs`). 판정기는 그대로.
8. 대시보드: 드롭다운을 "펫 설정" 버튼 + 팝오버로 교체(SPEC 8.2.2 테스트 id). 문구는 `advice.ts`.

## 범위 밖
- 말풍선 크기 배율, 걷기 포즈 애니메이션, 여러 모니터 넘나들며 걷기
- 시스템 트레이(task-12), 판정·감지 로직, 새 의존성

## 완료 조건
- [ ] unit: `petGeometry`(0.8·1·1.6, 배율 1이면 기존 160×320/120), `normalizePetScale`(범위 밖·비숫자·반올림), `rescalePet`(발 위치 고정, workArea 제한), `alertCooldownMs`(4개 선택지·잘못된 값 → 60_000·fast 1/10), `nextWander`(걷기·끝에서 방향 전환·pause↔walk 전환·x가 bounds 밖으로 안 나감)
- [ ] 기존 `petPlacement` unit이 배율 1에서 그대로 통과
- [ ] Electron smoke 단언 최소 추가: `pet-settings-button` 존재·눌러서 `pet-settings-panel` 열림, 펫 루트 `data-pet-scale="1.0"`·`data-pet-motion="still"` 기본값. (가능하면 움직임 옵션 클릭 → `data-pet-motion="wander"` 하나)
- [ ] 기존 e2e의 `pet-effect-select` 사용처를 패널 경로로 바꿔 전부 통과
- [ ] typecheck · lint 통과, 숫자·문구 하드코딩 없음, `src/shared/petWander.ts`는 Electron·브라우저 API import 없음
- [ ] 판정 관련 테스트 변화 없음: 부정 픽스처를 습관으로 판정한 횟수 0 유지, 혼동 행렬은 보고서에 이전과 같음을 기록

## 테스트 실행 예산
- 구현 중: 바꾼 파일의 unit 하나씩(`npx vitest run tests/unit/<file>`)
- 끝날 때: 전체 e2e 1회 (`npm run test:e2e`)
- reviewer: static + unit 전체, e2e 결과는 읽기만

## 승인 필요
- 없음 (새 의존성 없음)

## 사용자 검수 포인트
- 기본 위치(작업 표시줄 바로 위)에서 밝은·어두운 효과 모두 그림자 아래쪽이 잘리지 않음
- 슬라이더를 끄는 동안 펫이 바로 커지고 작아짐, 발 위치가 크게 튀지 않음, 160%에서 화면 밖으로 안 나감, 클릭·드래그·말풍선 위치 정상
- 알림 간격 30초로 바꾸면 같은 습관 알림이 30초 뒤 다시 옴
- 돌아다니기: 천천히 좌우로 걷다 멈춤, 말풍선 뜨면 멈춤, 드래그해서 놓은 자리에서 이어감, 화면 밖으로 안 나감. 가만히로 바꾸면 그 자리에 멈추고 다음 실행에도 그 자리
- 다시 실행해도 네 설정이 유지됨
