# PROGRESS

> 시각은 Asia/Seoul 기준. 예상 시간은 이 표의 실제 소요 시간을 근거로 말한다 (WORKFLOW 22).

## 현재 상태

- **단계**: MVP task 01~07 검수 통과. 2026-12-14 노트북: lesson 007(저fps, DEC-055~057) 실기 확인 통과, 안내 문구 수정, **lesson 008(유령 손·잘게 물어뜯기, DEC-058·059, DEC-057 대체) 완료 → 사용자 확인 대기**
- **완료**: PRD.md(FR-01~22, NFR-01~22), DECISION.md(DEC-001~062, 061·062 Proposed), README.md, CLAUDE.md, PROGRESS.md, docs/SPEC.md, docs/tasks/task-01~08.md 작성
- **미결정**: 렌더러 CSP (DEC-034, task-06에서 결정)
- **코드**: 골격 + 카메라·공급자·녹화 도구·네트워크 차단 + 특징 계산·습관 3종 판정(입술은 집어 뜯기만, DEC-038). 세션 기록·저장·감지 모드(task-05) + 펫 말풍선·드래그, "아니에요", 대시보드 현황·리포트(recharts), 얼굴 미인식 안내, 빌드본 CSP(task-06). 검수 반영: 클릭 통과 도형 기준, 말풍선 뒤집기, 개발 모드 스위치. 방향 전환 숨김 handshake(lesson 004). 해결 방법 제안·면책(task-07). 녹화 도구·감지 동시 실행 금지(DEC-055), 재사용 손은 새 관측 아님(DEC-056). 같은 쪽 손 중복 제거(DEC-058), 집는 검지 끝 근처 보류(DEC-059). 테스트 unit 355 / e2e 20. 녹화 픽스처 32개(chinrest 9, nail 5, lip 8(범위 밖 2), neg 10), 알려진 오탐 0, 알려진 미검출 1(lip-05, DEC-059)

## 다음 작업

1. 사용자 실기 확인(lesson 007): 감지를 끈 채 녹화 도구만 켰을 때 fps가 다시 20 이상인지, 녹화 중 대시보드 감지 시작이 막히는지. (권장) 손톱 잘게 물어뜯기·화면 젖힘 입술 집기 녹화 추가(DEC-057 재판단)
2. 기존 노트북에서 이어서 작업(guide.md). 순서(DEC-060, 2026-12-14 사용자 동의): **task-08 대시보드 디자인·다크 모드**(구현·reviewer PASS, 사용자 검수 대기) → task-09 펫 배경 효과(DEC-067) → task-10 Windows 설치 파일(.exe) → task-11 펫 설정(DEC-069, 2026-12-23 사용자 요청) → task-12 시스템 트레이. 그 뒤 후보: 개인 캘리브레이션, AI 습관 코치(Claude API, 통계만 전송)

## task 계획 (DEC-028)

| task | 내용 | 예상 | 실제 | 상태 |
|---|---|---|---|---|
| 01 | 골격, 템플릿 확정, 창 3개, IPC, e2e 시간 측정 | 2h | 약 18분 (generator 13분, reviewer 1.5분) | 완료 (검수 통과 4/4) |
| 02 | 카메라, MediaPipe·Mock 공급자, 좌표 녹화 도구 | 2.5h | 약 30분 (generator 21분, planner 2분, reviewer 2분) | 완료 (검수 통과 4/4, 녹화 안내 문구 가벼운 수정) |
| 03 | 특징 계산 + 턱 괴기 판정 | 2.5h | 약 22분 (generator 17.5분, reviewer 2.5분) | 완료 (검수 통과, lesson 001 포함 약 40분) |
| 04 | 손톱 + 입술 판정, 말하는 중·보류 처리 | 3h | 약 46분 (generator 26분 + 수정 3분·1분, planner 2.5분, reviewer 2분·1분, 사용자 결정 대기 포함) | 완료 (검수 통과, lesson 002 약 19분 포함) |
| 05 | 세션 기록·저장, 감지 모드 | 2h | 약 37분 (12-11 generator 9분 + 12-13 28분: generator 6분·1.5분, reviewer 2분·1분, planner 3분, 사용자 설정 대기 약 10분) | 완료 (검수 통과, DEC-041~048 확정, DEC-049 경합 그대로 둠) |
| 06 | 펫 말풍선(일반·개발 모드 배치), 개발 모드 "아니에요", 대시보드 리포트, 얼굴 미인식 안내 | 2.5h | 약 32분 + 검수 반영 약 25분 (lesson 003, DEC-050·051) + 약 11분 (lesson 004) | 완료 (검수 통과, lesson 003·004, DEC-050·051) |
| 07 | 해결 방법 제안, 면책 안내, 마무리 | 1.5h | 약 9분 (generator 4분, reviewer·planner 병렬 2분) | 완료 (검수 통과, 문구 말투 가벼운 수정, lesson 005·006) |
| 버퍼 | | 1h | - | |
| **합계** | | **17h** | - | |
| 08 | 대시보드 디자인·다크 모드 (여유 시, DEC-060~062) | A+B1~B3 약 2h (A만 1.5h, 검수 포함) | 약 26분 (planner 12:11~12:19, generator 12:23~12:35, reviewer 12:35~12:36, 기록 ~12:38) | PASS, 검수 대기 |
| 09 | 펫 배경 효과: 외곽 빛·바닥 그림자, 대시보드 선택 자동/밝은/어두운 (FR-23, DEC-067) | 약 1h (검수 포함) | 약 8분 | 검수 대기 |
| 10 | Windows 설치 파일 .exe (DEC-068, electron-builder 26.18.0 승인) | 1.5~2h (검수 포함) | 약 15분 | 검수 대기 |
| 11 | 펫 설정 패널: 배경 효과·크기 슬라이더·알림 간격·움직임, 그림자 축소 (FR-24, DEC-069) | 1.5~2h (검수 포함) | 약 45분 + 검수 반영 약 20분(DEC-070, lesson 009) + 걷기 모션 재작업 약 12분 + 약 7분 | 완료 (검수 통과, DEC-070, lesson 009) |
| 12 | 시스템 트레이: 아이콘·감지 상태·메뉴·종료 (FR-25, DEC-071) | 약 1h (검수 포함, docs/tasks/task-12.md) | 약 10분 + 검수 수정 약 3분 | 완료 (검수 통과, DEC-071) |

## 측정한 소요 시간

| 날짜 | 작업 | 종류 | 시작 | 끝 | 소요 | 비고 |
|---|---|---|---|---|---|---|
| 2026-12-11 | 기획: 질문 목록 → 답변 → 문서 5개 작성 | planning(문서) | 11:02 | 11:36 | 34분 | 사용자 답변 대기 포함. 문서 작성 자체는 약 5분 |
| 2026-12-11 | Mock(하네스) e2e 1회 | e2e | - | - | 약 7s | 테스트 1.2s + 하네스 서버 시작 5.6s. 전체 `test:e2e`(2개) 웜 14s(build 5s 포함), 콜드 48s |
| 2026-12-11 | Electron smoke e2e 1회 | e2e | - | - | 약 2s | 테스트 본문 0.38s, 앱 실행~종료 포함 |
| 2026-12-11 | 실제 모델 smoke e2e 1회 | e2e | - | - | 약 5.9s | 클릭 → running 3.1s, 모델 로드 2.3s, headless GPU ready. 전체 `test:e2e`(5개) 18.4s |
| 2026-12-11 | 기획 수정: 개발 모드 말풍선 분리·쌓기(DEC-030), main 직접 커밋(DEC-031) | 가벼운 수정(문서) | 11:43 | 11:44 | 약 1분 | PRD, DECISION, CLAUDE, README, PROGRESS 수정 |
| 2026-12-11 | SPEC.md + task 문서 7개 작성 | planning(문서) | 11:47 | 11:50 | 3분 | 예상 15~30분 |
| 2026-12-11 | DEC-032 확정 + 에이전트 3개·명령 3개 정의 | planning(문서) | 12:12 | 12:13 | 1분 | 예상 5~15분 |
| 2026-12-11 | task-01 전체 (승인 → generator → reviewer → 기록·커밋) | 코드 task | 12:16 | 12:34 | 약 18분 | generator 12:18~12:31, reviewer 12:31~12:33, e2e 2회(1회 실패 후 재실행) |
| 2026-12-11 | task-02 전체 (승인 → generator → 차단 보완·SPEC 반영 → reviewer → 기록·커밋) | 코드 task | 12:43 | 13:12 | 약 29분 | 전체 e2e 2회(버그 수정 후 재확인), electron e2e 1회 |
| 2026-12-11 | task-02 검수 반영: DEC-035 문구 확정, README 개인정보 항목, 녹화 도구 메모 예시·녹화 시간 안내 | 가벼운 수정 | 14:27 | 14:28 | 약 1분 | typecheck·lint만 실행 (e2e 없음) |
| 2026-12-11 | task-03 전체 (generator → reviewer → 기록·커밋) | 코드 task (판정) | 14:53 | 15:16 | 약 23분 | 전체 e2e 1회, 혼동 행렬 테스트 2회, 분석 스크립트 약 10회 |
| 2026-12-11 | task-03 검수 반영: SPEC 복구·반영(planner), DEC-036 | planning(문서) | 15:33 | 15:35 | 약 2분 | SPEC은 작업 트리에서 삭제돼 있던 것을 HEAD로 복구 |
| 2026-12-11 | lesson 001 (분석 → 오답 노트 → 수정·SPEC → reviewer → 기록·커밋) | 기능 오류 수정 | 15:39 | 15:52 | 약 13분 | 분석 4분, 수정 4분, reviewer 1.5분, 전체 e2e 1회 |
| 2026-12-11 | task-04 전체 (generator → DEC-038 결정 → 수정·SPEC → reviewer FAIL → DEC-039 결정 → 수정 → reviewer PASS → 기록·커밋) | 코드 task (판정) | 16:18 | 17:05 | 약 47분 | 전체 e2e 1회(78.5s), 하네스 e2e 2회(각 약 13s), model 1회(8.7s), 혼동 행렬 테스트 46s → 2.7s |
| 2026-12-11 | 실제 모델 smoke e2e 단독 1회 | e2e | 17:00 | 17:00 | 8.7s | 로드 2.2s, running 4.4s, 8.8fps, CPU(XNNPACK). 전체 e2e 때 53.8s는 다른 작업과 겹친 탓으로 추정 |
| 2026-12-11 | 혼동 행렬 테스트 (녹화 20개 + 합성 16개) | unit | - | - | 약 2.7s | 녹화 한 번만 로드. 이전 약 46s |
| 2026-12-11 | lesson 002 (분석 → 오답 노트·DEC-040 → 수정·SPEC → reviewer → 전체 e2e → 기록·커밋) | 기능 오류 수정 | 17:15 | 17:34 | 약 19분 | 분석 9분, 수정 5분, reviewer 1분, 전체 e2e 1회 20.1s |
| 2026-12-11 | task-05 generator (중단) | 코드 task | 17:33 | 17:43 | 약 9분 | 사용자 요청으로 중단. unit 4개 파일만, e2e 0회 |
| 2026-12-13 | task-05 마무리 (generator → reviewer 조건부 PASS → planner DEC-041~048 → Smart App Control 해제 대기 → electron 실패 수정 → reviewer PASS → 기록·커밋) | 코드 task | 18:29 | 18:57 | 약 28분 | 사용자 대기 약 10분 포함. 전체 e2e 3회(Edge 2회는 Electron 차단, 마지막 기본 설정 11/11 21.9s), electron 3회 |
| 2026-12-13 | 전체 e2e 11개 (harness 6, electron 4, model 1) | e2e | 18:54 | 18:54 | 21.9s | Electron smoke 4개 합 약 5.3s |
| 2026-12-13 | task-06 전체 (승인 → generator → reviewer FAIL(CSP) → CSP 수정·SPEC 반영(병렬) → reviewer PASS → 기록·커밋) | 코드 task | 19:34 | 20:06 | 약 32분 | 전체 e2e 3회(10/14 → 14/14 → 14/14), electron 2회, model 1회 |
| 2026-12-13 | 전체 e2e 14개 (harness 8, electron 5, model 1) | e2e | 19:59 | 19:59 | 30.4s | 빌드본 CSP 포함 |
| 2026-12-13 | task-06 검수 반영 1회차 (lesson 003 + DEC-050·051: 분석 → planner → generator → reviewer → SPEC 동기화 → 기록) | 기능 오류 + 기능 변경 | 22:44 | 23:09 | 약 25분 | generator 11분, 전체 e2e 1회 18/18 44.3s, reviewer FAIL은 사용자 확인용 오탐 파일 때문(삭제) |
| 2026-12-13 | lesson 004 (오답 노트 → generator → reviewer·planner 병렬 → 기록) | 기능 오류 수정 | 23:44 | 23:55 | 약 11분 | generator 6분, 전체 e2e 1회 18/18 44.4s, reviewer 2분 |
| 2026-12-13~14 | task-07 전체 (generator → reviewer·planner 병렬 → 기록·커밋) | 코드 task | 23:57 | 00:06 | 약 9분 | 전체 e2e 1회 19/19 45.6s, reviewer PASS 1회 |
| 2026-12-14 | task-07 검수 반영: 제안 문구 말투 재작성(말투 기준 주석), DEC-052 확정, 과장 증감 문장 방지(지금 세션도 5분 이상) | 가벼운 수정 | 01:02 | 01:07 | 약 5분 | generator 1.5분, advice unit 25/25·typecheck·lint만 (e2e 없음). 사용자가 직접 고친 말풍선·얼굴 안내 문구도 함께 커밋 |
| 2026-12-14 | lesson 005 (lip-06 입술 집기 손이 턱 괴기 받침으로 잡힘, DEC-053: 분석 → 오답 노트 → generator·planner 병렬 → reviewer → 기록) + 기록 부족 문구 원래대로 | 기능 오류 수정 | 01:05 | 01:12 | 약 7분 | generator 2.5분, 혼동 행렬 1회, 전체 e2e 1회 19/19 47.9s, reviewer PASS |
| 2026-12-14 | lesson 006 (옆 각도 턱 괴기 놓침, chinrest-05/06, DEC-054: 분석 → 오답 노트 → generator(후보 12개 시험) → reviewer·planner 병렬 → 기록) | 기능 오류 수정 | 01:26 | 01:33 | 약 8분 | generator 3.5분, 혼동 행렬 1회, 전체 e2e 1회 19/19 48s, reviewer PASS, unit 312/313 |
| 2026-12-14 | lesson 007 (노트북 화면 젖힘·저fps: 분석 → 사용자 결정 DEC-055~057 → generator·planner 병렬 → 흔들기 결정(× 1.25) → reviewer → 기록·커밋) | 기능 오류 수정 | 09:35 | 10:20 | 약 45분 | 분석 11.5분, 수정 12분, reviewer 1.7분, 사용자 결정 대기 포함. 전체 e2e 1회 20/20 124s, 혼동 행렬 약 25s(노트북). 흔들기 테스트 timeout 5s 초과 → 30s |
| 2026-12-14 | 안내 문구: 감지와 녹화 도구는 하나만 (가벼운 수정) | 가벼운 수정 | 10:47 | 10:49 | 약 2분 | advice unit·typecheck·lint |
| 2026-12-14 | lesson 008 (nail-05: 유령 손·잘게 물어뜯기. 분석 → 사용자 결정 B → generator·planner 병렬 → reviewer FAIL → 보완 → reviewer(e2e 오래됨) → 전체 e2e → 기록·커밋) | 기능 오류 수정 | 10:49 | 11:50 | 약 60분 | 분석 16분, 구현 9분, 보완 3분, reviewer 2.5분·2.3분, 사용자 결정 대기 포함. 전체 e2e 1회 20/20 198.7s, 하네스 1회 13/13. 노트북에서 unit 전체 약 67~86s |
| 2026-12-14 | task-08 검수 반영: Figma 실측 토큰·라이트 재구성·시스템 칸 삭제·토스트 값 이동 (가벼운 수정) | 가벼운 수정 | 12:40 | 12:56 | 약 16분 | Figma 실측(Chrome) 약 8분, generator 4분. theme unit 50, typecheck·lint, 전체 e2e 23/23 |
| 2026-12-14 | task-08 검수: Pretendard 글꼴 번들(DEC-063, 사용자 승인 의존성) | 가벼운 수정 | 14:09 | 14:17 | 약 8분 | harness 글꼴 e2e 추가, typecheck·lint, 전체 e2e 24/24 |
| 2026-12-14 | task-08 검수: 간격 단위·안쪽 테두리 제거·◼ 기호·오늘 현황 이름 색·버튼 굵기(+ 버튼 굵기 선택자 버그, 시간대 차트 넘침) | 가벼운 수정 | 14:19 | 14:30 | 약 11분 | theme unit 51, typecheck·lint, 하네스 e2e 17/17 (수정 후 재실행) |
| 2026-12-14 | task-08 검수: 기본/리포트 두 화면, Cover 레이아웃, 습관 색 연두 조화 (DEC-064) | 검수 반영 | 14:36 | 15:35 | 약 60분 | Figma Cover 실측 약 6분, generator 13분(사용자 대기 포함). theme unit 64, typecheck·lint, 전체 e2e 25/25 |
| 2026-12-14 | task-08 검수: 앱 이름 Mo’ Steady, 설명 문구, 상태 줄 재배치, 개발 모드 토글 스위치 | 가벼운 수정 | 15:42 | 15:52 | 약 10분 | advice·theme unit 89, typecheck·lint, 전체 e2e 25/25 |
| 2026-12-14 | task-08 검수: "모델 상태 : " 라벨과 값을 한 알약으로 | 가벼운 수정 | 15:55 | 15:59 | 약 4분 | typecheck·lint, 하네스 e2e 18/18 |
| 2026-12-14 | task-08 검수: fps 숨김(data-fps만 유지), 모델 상태 틀 없는 보조 글자 | 가벼운 수정 | 16:01 | 16:04 | 약 3분 | typecheck·lint, 하네스 e2e 18/18 |
| 2026-12-14 | 마리모 PNG 펫(3포즈·모션·hit 타원, DEC-065) + 기본 화면 버튼 양쪽 배치 | 검수 반영 | 16:09 | 16:27 | 약 18분 | PNG 자르기 5분, generator 10분. petPose unit 6, typecheck·lint, 전체 e2e 26/26 |
| 2026-12-14 | 검수: 마리모 포즈 크기·위치 보정, 버튼 같은 줄, 본문 창 정가운데, 개발 모드 알약 토글, 한국어 keep-all. 사용자 확인: 마리모 투명 여백 OS 클릭 통과 OK | 가벼운 수정 | 16:30 | 16:47 | 약 17분 | petPose unit 11, typecheck·lint, 전체 e2e 2회(1회차 1 실패 → 수정 → 26/26), 하네스 19/19 |
| 2026-12-14 | 대시보드 마리모 톤 목업 적용(다크/라이트 제거, 1400×960 맞춤, 리포트 같은 디자인, 어제 비교, Noto Sans KR 번들, DEC-066) | 검수 반영 | 16:52 | 17:22 | 약 30분 | generator 21분. report·theme unit 61, typecheck·lint, 전체 e2e 2회(1차 2 실패 → 하네스 배치 수정 → 26/26) |
| 2026-12-14 | 대시보드 기본 창 크기: 사용자 스크린샷 기준 workAreaRatio 0.85 → 0.625 (1707×1019 작업 영역에서 내용 약 930×640) | 가벼운 수정 | 17:18 | 17:22 | 약 4분 | theme unit 46, typecheck·lint, electron e2e 6/6 |
| 2026-12-14 | 좌표 녹화 도구 버튼: [리포트 보기]와 같은 알약, 같은 가로선 왼쪽 끝(감지 시작 안내 아래) | 가벼운 수정 | 17:24 | 17:31 | 약 7분 | typecheck·lint, electron e2e 6/6(정렬 단언 추가), harness e2e |
| 2026-12-14 | 해결 방법 글자 15·14 → 17·16, 차트 막대 흑백 계열(chartBar), 하네스 펫 줄 sticky(말풍선 hit 테스트 안정) | 가벼운 수정 | 17:33 | 17:45 | 약 12분 | theme unit 47, typecheck·lint, 전체 e2e(하네스 2개 불안정 → sticky 수정 후 하네스 재실행) |
| 2026-12-14 | task-09 펫 배경 효과 (planner → generator → reviewer PASS) | task | 17:31 | 17:39 | 약 8분 | planner 1.5분, generator 4분, reviewer 1분. unit 423(+1 skip), petEffect 5, typecheck·lint, 전체 e2e 1회 26/26 |
| 2026-12-14 | task-09 검수: 펫 배경 효과 라디오 → 드롭다운(개발 모드 알약 모양) | 가벼운 수정 | 17:40 | 17:44 | 약 4분 | typecheck·lint, electron+harness e2e 25/25 |
| 2026-12-14 | task-10 Windows 설치 파일 (planner → generator → reviewer FAIL(e2e 근거·보고서 없음) → 메인이 전체+packaged e2e 1회·보고서 → reviewer 재검증) | task | 17:43 | 17:58 | 약 15분 | generator 7.5분(dist 2회: 1회차 스마트 앱 컨트롤 차단, 2회차 142초), packaged e2e 2회, 전체+packaged e2e 1회 27/27, unit 423 |
| 2026-12-14 | README·guide.md 정리 (Mo’ Steady, task-08~10 반영, guide는 어느 컴퓨터에서든 clone/pull로 이어서 작업) | 문서 | 17:59 | 18:06 | 약 7분 | 테스트 없음(문서만) |
| 2026-12-23 | task-11 펫 설정 (planner → generator → reviewer PASS) | task | 14:05 | 14:50 | 약 45분 | planner 3분, generator 17분, reviewer 3분. unit 446(+1 skip), typecheck·lint, 전체 e2e 1회 26/26 |
