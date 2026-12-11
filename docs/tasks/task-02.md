# task-02 카메라, MediaPipe·Mock 공급자, 좌표 녹화 도구

- **예상**: 2.5h · **의존**: task-01
- **관련**: FR-02, FR-20, FR-21, NFR-05, NFR-09, NFR-20, DEC-003, DEC-012
- **SPEC**: 3장, 4.1, 9장, 11장

## 목표
감지 창에서 웹캠 프레임을 MediaPipe로 처리해 `Frame`을 만들고, 같은 인터페이스로 픽스처를 재생할 수 있게 한다.
판정 task에 필요한 녹화 픽스처를 만들 도구를 준비한다.

## 만들 것
1. `src/shared/types.ts`: Frame, Vec3, ProviderStatus 등(SPEC 3장).
2. `assets/models/`: face_landmarker.task, hand_landmarker.task, tasks-vision wasm 파일. 버전·출처·내려받은 날짜를 `assets/models/VERSION.md`에 기록. 런타임 CDN 사용 금지(로컬 경로로 로드).
3. `src/camera/webcam.ts`: getUserMedia(640×480 목표), 정지 시 트랙 종료, 1초마다 밝기 샘플(64×36), 카메라 오류를 `meta.cameraError`로.
4. `src/camera/provider.ts` 인터페이스, `mediapipeProvider.ts`(GPU → 실패 시 CPU, 상태 보고), `mockProvider.ts`(`?mock=<이름>` 픽스처를 fps대로 재생, 끝나면 마지막 프레임 이후 얼굴 없음).
5. 감지 루프(`src/windows/detector/loop.ts`): fps 측정, `minFps` 미만이면 Hand 격프레임. 상태를 `detector:status`로 메인에 전송, `data-session-state` 갱신.
6. 랜드마크 번호·blendshape 이름 확인: 실제 출력과 SPEC 4.2 초안을 대조해 다르면 SPEC을 고친다.
7. 좌표 녹화 도구(`src/dev/recorder/`, 개발 모드 전용 창 또는 대시보드 개발 탭): 이름·라벨 입력 → 3초 카운트다운 → 녹화(최대 30초) → 픽스처 JSON 저장(`tests/fixtures/recorded/`). 미리보기에 랜드마크 점 오버레이(영상은 저장하지 않음).
8. 픽스처 로더·검증(`tests/fixtures/load.ts`): version, 필수 필드, 21점/478점 검사.
9. 합성 픽스처 생성기 뼈대(`tests/fixtures/synthetic/build.ts`): 기본 정면 얼굴, 손 배치 함수.
10. 실제 모델 smoke e2e(`tests/e2e/model.smoke.spec.ts`): Chromium 가짜 카메라로 하네스 실행 → `data-session-state="running"` 도달 → 소요 시간 측정.

## 범위 밖
특징 계산, 판정, 알림, 저장.

## 완료 조건
- [ ] 실제 웹캠에서 개발용 오버레이로 얼굴·손 랜드마크가 보이고 fps가 표시됨(사용자 확인)
- [ ] GPU 실패 시 CPU 전환 경로가 unit(가짜 생성 함수)으로 검증됨
- [ ] 모델·wasm을 네트워크 없이 로드(로컬 경로)
- [ ] Mock 공급자가 픽스처를 재생하고 `?fast=1`이 적용됨
- [ ] 녹화 도구로 저장한 JSON이 로더 검증을 통과
- [ ] 실제 모델 smoke e2e 1회 소요 시간을 PROGRESS.md에 기록
- [ ] `docs/reports/task-02.md`, main 커밋

## 테스트 실행 예산
generator: `tests/unit/fixtures-loader.test.ts`, `tests/unit/provider.test.ts` 하나씩. 끝에 전체 e2e 1회. reviewer: static + unit 전체.

## 승인 필요
@mediapipe/tasks-vision(버전 고정), 모델 파일 2개 1회 다운로드(Google 공개 저장소).

## 사용자 작업 (task-03 전에)
녹화 도구로 SPEC 9.1의 픽스처 14개를 녹화한다(각 10~20초, 예상 30~40분). 녹화 시 조명·자세를 평소처럼 한다.
턱 괴기 3개와 부정 5개가 있으면 task-03을 시작할 수 있고, 손톱·입술 6개는 task-04 전까지 준비한다.

## 사용자 검수 포인트
- 오버레이 점이 얼굴·손에 맞는지, fps 값
- 녹화 도구 사용 흐름이 불편하지 않은지
