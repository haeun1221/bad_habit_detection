# task-02 보고서 – 카메라, MediaPipe·Mock 공급자, 좌표 녹화 도구

- **날짜**: 2026-12-11 (Asia/Seoul)
- **결과**: PASS (reviewer 1회, 코드·테스트 기준). 실제 웹캠 확인은 사용자 검수 항목
- **소요**: 12:43 시작(승인 대기 포함) → generator 12:45~13:05(20분) → 네트워크 차단 보완 13:07~13:08(1분), 같은 시간에 planner가 SPEC 반영(약 2분) → reviewer 13:09~13:11(2분) → 기록·커밋. 전체 약 30분 (예상 30~90분)

## 단계별 결과
| 단계 | 결과 | 근거 |
|---|---|---|
| generator 구현 | 완료 | 아래 완료 조건 |
| 보완: 외부 네트워크 차단 (DEC-035) | 완료 | MediaPipe 1.3.0이 사용 지표를 odml.pa.googleapis.com으로 보내려 하는 것을 발견하고 추가함 |
| planner: SPEC 반영 | 완료 | 1.3(새 절), 2, 3, 4.1, 4.2, 5, 6, 9장. CLAUDE.md 명령어 |
| typecheck / lint | PASS | reviewer 각 1회 (1.5s / 1.3s) |
| unit | PASS 43/43 | reviewer 1회, 4개 파일 |
| e2e 전체 | PASS 5/5 | generator 최종 실행 13:05, 17.3s |
| e2e electron (차단 추가 후) | PASS 2/2 | 13:07, 2.7s. 차단 테스트 `ERR_BLOCKED_BY_CLIENT` 확인 |
| reviewer | PASS | 차단 0건, 주의 7건 |

## 완료 조건
| 조건 | 상태 |
|---|---|
| 실제 웹캠에서 오버레이와 fps가 보임 | **사용자 검수** (가짜 카메라로는 빌드본에서 running, fps 약 20, 저장까지 확인) |
| GPU 실패 시 CPU 전환을 unit으로 검증 | PASS (`provider.test.ts`: GPU 실패 → CPU, CPU도 실패 → error, 로딩 중 close) |
| 모델·wasm을 네트워크 없이 로컬 경로로 로드 | PASS (`/models/...`, 외부 요청은 지표 전송뿐이고 차단됨) |
| Mock 공급자가 픽스처를 재생하고 `?fast=1` 적용 | PASS (재생). fast는 DEC-033대로 `timing()`에만 적용되며, 이 값을 쓰는 판정기가 생기는 task-03/05에서 실제로 확인 |
| 녹화 JSON이 로더 검증 통과 | PASS (저장 → 로드 unit, 같은 이름이면 덮어쓰지 않음, 경로 조작 이름 거부) |
| 실제 모델 smoke 시간 기록 | PASS (PROGRESS.md) |
| 보고서·커밋 | PASS |

## 실행한 테스트와 횟수
| 누가 | 테스트 | 횟수 |
|---|---|---|
| generator | `provider.test.ts` / `fixtures-loader.test.ts` / `netGuard.test.ts` | 4 / 1 / 1 |
| generator | typecheck / lint | 4 / 4 (lint 1회차 실패: 복사한 wasm js를 검사함 → `assets/` 무시, set-state-in-effect 1건 수정) |
| generator | 전체 e2e | **2회** (12:59 5/5 → 감지 루프 버그 2개 수정 → 13:05 5/5) |
| generator | `--project=model` 진단 | 1회 (지표 전송 원인 확인) |
| generator | `--project=electron` | 1회 (네트워크 차단 추가 후) |
| generator | 빌드본 Electron 진단 스크립트 (테스트 아님, 커밋 안 함) | 6회 |
| reviewer | typecheck / lint / unit | 각 1회 |

전체 e2e 예산(task당 1회)을 넘겨 2회 돌았다. 1회차는 통과했지만 그 뒤 감지 루프 버그 2개를 고쳐서 최종 확인으로 1회 더 돌렸다. 고친 버그: GPU 첫 추론이 끝나기 전에 running이 되어 0프레임이 녹화됨 / 창이 가려지거나 카메라 실패 시 rVFC가 멈춰 루프가 정지함.

## e2e 소요 시간 (최종 전체 실행)
| e2e | 소요 |
|---|---|
| 하네스 idle | 0.21s |
| 하네스 Mock 재생 (5초 픽스처) | 6.5s |
| 하네스 없는 픽스처 → error | 0.20s |
| Electron smoke | 0.84s |
| **실제 모델 smoke** | **5.9s** (클릭 → running 3.1s, 모델 로드 2.3s, GPU `ready`, headless fps 8.3 → Hand 격프레임 동작) |
| 전체 `test:e2e` | 18.4s (build 약 1s + Playwright 17.3s) |

## 설치와 모델
- `@mediapipe/tasks-vision` 1.3.0 (정확한 버전 고정)
- `face_landmarker.task` 3,758,596 B, `hand_landmarker.task` 7,819,105 B (float16/latest, 1회 다운로드), wasm 2개(`npm run models:wasm`으로 복사). sha256은 `assets/models/VERSION.md`에 있고, reviewer가 실제 파일과 일치하는지 확인함
- `.gitattributes`: `*.task`, `*.wasm` binary

## 랜드마크·blendshape 확인
- 얼굴 234/454/152, 입꼬리 61/291, 손 번호는 SPEC 초안과 일치함
- **SPEC 정정**: 13/14는 *안쪽* 입술 윤곽의 윗·아랫 중앙이고, 바깥 윤곽의 윗·아랫 중앙은 0/17임
- blendshape 5개 이름이 모델에 있음. 공급자는 순서가 아니라 categoryName으로 읽음
- 실제 얼굴 출력과 변환 행렬 column-major 여부는 task-03에서 확인

## 결정과 SPEC 변경
- **DEC-035**: 앱의 외부 네트워크 요청 전부 차단 (허용: file, devtools, data, blob, 개발 서버 localhost). MediaPipe 지표 전송을 막기 위함
- SPEC: running은 첫 프레임을 처리한 뒤, 루프는 rVFC + 30ms 타이머, 공급자 인터페이스 확장, thresholds에 perf/camera/model/recorder 키 추가, IPC `dev:openRecorder`·`dev:saveFixture`, 픽스처 직렬화 규칙

## reviewer 주의 사항 (다음 task로 넘김)
1. `?fast=1`은 판정기가 생기면 연결을 확인해야 함 (task-03/05)
2. 감지 창이 루프를 실제로 돌리는 연결과 `detector:status` IPC 경로는 task-05에서 만듦. 지금은 하네스만 씀
3. "GPU ready"는 GPU delegate 생성에 성공했다는 뜻일 뿐임. 실제 웹캠 fps는 사용자 확인 필요
4. 상태 문구 `준비됨 (GPU)`가 실제 delegate와 관계없이 표시됨 → task-06 대시보드 상태 표시 때 정리
5. 패키지 앱을 `--dev`로 실행하면 녹화 저장 경로가 asar 안이 되어 실패함. 개발 전용이라 낮은 위험
6. 개발 모드 오류 상세 문구가 advice.ts 밖에 있음. 사용자 문구가 아니라 규칙 대상에서 제외함
7. DEC-035는 사용자 검수 때 확인받기로 함. 오래된 "DEC-035 예정" 주석은 메인 세션이 정리함

## 사용자 검수 포인트
1. **DEC-035 확인**: MediaPipe가 보내려던 사용 지표(영상 아님)를 포함해 앱의 모든 외부 요청을 막았음. 이대로 확정할지
2. `npm run dev` → 펫 클릭 → 대시보드의 **"좌표 녹화 도구 열기 (개발)"** → **"카메라·모델 시작"** 순서로 열었을 때 얼굴(하늘색)·손(초록/분홍) 점이 맞게 찍히고, 기준점(노랑)이 턱 끝·입술·얼굴 양끝에 있는지
3. 녹화 도구에 표시되는 fps 값 (15 이상이면 좋음)
4. 이름(예: `chinrest-01`)·습관·기대값을 넣고 **"녹화 시작"** → 3초 카운트다운 → 녹화 → `tests/fixtures/recorded/<이름>.json`이 저장되는지
