---
description: task 하나를 generator → reviewer 순서로 진행하고 보고서·PROGRESS를 기록한 뒤 커밋한다
argument-hint: <task 번호, 예: 01>
---

task-$ARGUMENTS 를 진행한다. `docs/WORKFLOW.md`를 따른다.

1. `date`로 현재 시각(Asia/Seoul)을 확인한다. `PROGRESS.md`의 측정값을 근거로 이 task의 예상 시간을 사용자에게 말한다.
2. `docs/tasks/task-$ARGUMENTS.md`를 읽는다. "승인 필요" 의존성이 있으면 목록을 보여 주고 사용자 승인을 받은 뒤 진행한다.
3. 이전 task가 사용자 검수를 통과했는지 `PROGRESS.md`에서 확인한다. 통과하지 않았으면 멈추고 묻는다.
4. generator 에이전트에 task 번호와 승인된 의존성을 넘겨 구현시킨다.
5. generator가 끝나면 reviewer 에이전트 **1개**를 실행한다. 병렬 reviewer를 쓰지 않는다.
6. 어느 에이전트든 예상 시간의 2배를 넘기면 사용자에게 알리고, 계속할지 / 끊고 메인 세션이 핵심 테스트만 돌릴지 묻는다.
7. reviewer가 FAIL이면 실패 근거를 generator에 넘겨 고치게 하고(실패한 테스트만 재실행), reviewer를 다시 1회 실행한다.
8. `docs/reports/task-$ARGUMENTS.md`에 단계별 PASS/FAIL, 실행한 테스트와 횟수, 소요 시간, 혼동 행렬(판정 task)을 저장한다. 테스트를 다시 돌리지 않고 reviewer 결과를 재사용한다.
9. `PROGRESS.md`의 task 표(실제 시간, 상태 "검수 대기")와 측정 표를 갱신한다.
10. main에 커밋한다(`test-results/`, `playwright-report/`는 커밋하지 않는다).
11. 사용자에게 PASS/FAIL, 테스트 횟수, 실제 소요 시간, 검수 포인트를 보고하고 **멈춘다.** 검수 전에는 다음 task로 넘어가지 않는다.
