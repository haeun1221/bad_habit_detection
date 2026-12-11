# task-01 보고서 – 프로젝트 골격, 창 3개, IPC, e2e 시간 측정

- **날짜**: 2026-12-11 (Asia/Seoul)
- **결과**: PASS. 코드·테스트·보안 설정 통과. reviewer의 FAIL 항목(DEC-014 확정, 측정값 기록, 보고서, 커밋)은 리뷰 뒤 메인 세션 단계에서 채움
- **소요**: 12:16 시작(승인 대기 포함) → 12:18~12:31 generator(13분) → 12:31~12:33 reviewer(1분 30초) → 기록·커밋. 예상 2~3h 대비 약 18분 (12:16~12:34)

## 단계별 결과
| 단계 | 결과 | 근거 |
|---|---|---|
| generator 구현 | 완료 | 완료 조건 아래 표 |
| typecheck (tsc 6.0.3) | PASS | reviewer 1회, 8.1s |
| lint (ESLint 10.16.0) | PASS | reviewer 1회, 6.5s, 경고 0. 순수 영역 금지 규칙은 위반 예시에서 error가 나는 것을 확인함(generator: 임시 파일, reviewer: `eslint --stdin`) |
| unit (Vitest 5.1.2) | PASS 5/5 | reviewer 1회, 3.7s (`tests/unit/thresholds.test.ts`) |
| e2e (Playwright 1.66.0) | PASS 2/2 | generator 최종 1회, `test-results/e2e-results.json` 12:30:37, workers 1 |
| reviewer 1차 | FAIL → 문서 항목만 | 코드 수정 없음. 기록 단계에서 해결 |

## 완료 조건
| 조건 | 상태 | 비고 |
|---|---|---|
| `npm run dev`로 창 3개 동작 | 빌드본 e2e로 확인, **dev 실행은 사용자 검수** | 펫 표시 → 클릭 → 대시보드, 최소화 후 다시 클릭 → 같은 창 복원(창 1개) |
| contextIsolation/nodeIntegration/backgroundThrottling | PASS | sandbox: true 추가. e2e에서 렌더러 `require`·`process` 없음, 감지 창 throttling false 확인 |
| typecheck, lint, unit, 금지 규칙 | PASS | |
| e2e 2개 + 소요 시간 기록 | PASS | 아래 측정값, PROGRESS.md |
| DEC-014 확정, CLAUDE.md 명령어 | PASS | electron-vite 6.0.0 (DEC-014) |
| 보고서·커밋 | PASS | 이 파일, main 커밋 |

## 실행한 테스트와 횟수
| 누가 | 테스트 | 횟수 | 결과 |
|---|---|---|---|
| generator | `thresholds.test.ts` | 2 (구현 중) + 1 (`test:unit` 최종) | 통과 |
| generator | typecheck / lint | 중간 3 / 3(위반 확인 1 포함) + 최종 각 1 | 통과 |
| generator | 전체 e2e | **2회**: 1회차에 electron smoke 실패 → 실패한 테스트만 1회 재실행 → 전체 최종 1회 | 최종 2/2 |
| reviewer | typecheck / lint / unit | 각 1 | 통과 |
| reviewer | e2e | 0 (결과 파일 읽기) | – |

e2e 1회차 실패 원인: Windows 150% 배율에서 투명·테두리 없음·`resizable:false` 창이 160×320이 아니라 164×324 DIP로 만들어짐. 창을 만든 뒤 `setContentSize(160, 320)`로 보정함. 이제 내용 영역은 정확히 160×320이고, 바깥 사각형은 반올림 때문에 1 DIP 클 수 있음.

## e2e 소요 시간 측정 (WORKFLOW 10)
| 항목 | 웜 실행(최종) | 콜드 첫 실행 |
|---|---|---|
| `npm run test:e2e` 전체 (build 포함) | 14s (build 약 5s + Playwright 8.8s) | 47.9s (Playwright 42.5s) |
| Mock(하네스) e2e 1개 | 테스트 1.2s + 하네스 서버 시작 약 5.6s ≈ 7s | – |
| Electron smoke 1개 | 테스트 본문 0.38s, 앱 실행~종료 포함 약 2s | – |
| 실제 모델 smoke | task-02에서 측정 (DEC-032) | |

## 설치한 의존성 (정확한 버전 고정)
- dependencies: react 19.3.1, react-dom 19.3.1
- devDependencies: electron 45.7.0, electron-vite 6.0.0, vite 8.4.2, @vitejs/plugin-react 6.3.1, typescript 6.0.3, @types/react 19.3.3, @types/react-dom 19.3.0, @types/node 26.6.12, vitest 5.1.2, @playwright/test 1.66.0, eslint 10.16.0, typescript-eslint 8.75.0, eslint-plugin-react-hooks 7.1.1
- Playwright Chromium headless shell 160.0.8195.19 다운로드
- 승인 목록 밖의 직접 의존성 없음 (reviewer 확인)

## 리뷰에서 정리한 결정
- DEC-014 확정: electron-vite 6.0.0. TypeScript는 typescript-eslint peer 범위 때문에 6.0.3
- DEC-033: `?fast=1`은 머무름·쿨다운·말풍선·얼굴 미인식 안내만 1/10. 분석 창·gap은 그대로 (SPEC 5장, task-01 문구 수정)
- DEC-034 (Proposed): 렌더러 CSP는 task-06에서 정함

## 다음 task로 넘기는 것
- 첫 실행 시 대시보드 자동 열기(`firstRunDone`)는 설정 저장이 필요하므로 task-05에서 구현
- preload는 지금 `api.kind`, `api.isDev`, `api.pet.click()`만 노출함. 나머지 채널은 핸들러를 만드는 task에서 추가
- 창 배치 상수 `PET_EDGE_MARGIN_DIP=16`, `DASHBOARD_SIZE_DIP=960×720`은 `electron/main/windowOptions.ts`에 있음. 판정 기준값이 아니라서 thresholds.ts 밖에 둠
- renderer jsx-runtime 청크가 565kB(minify off). 기능 영향 없음

## 사용자 검수 포인트
1. `npm run dev`로 실행했을 때 펫(임시 그림)이 오른쪽 아래 작업표시줄 바로 위에 뜨는지
2. 작업표시줄에 펫 창 아이콘이 없는지
3. 펫을 클릭하면 대시보드가 열리고, 다시 클릭하면 새 창이 생기지 않고 기존 창이 앞으로 오는지
4. 펫 바깥 투명 영역 뒤의 창이 제대로 보이는지 (클릭 통과는 task-06 범위라 지금은 그 영역을 클릭할 수 없음)
5. dev 실행 시 콘솔의 Electron 보안 경고는 DEC-034로 미뤄 둔 사항임
