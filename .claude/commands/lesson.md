---
description: 기능 오류를 오답 노트로 남기고 generator → reviewer 순서로 고친다
argument-hint: <오류 설명>
---

다음 기능 오류를 처리한다: $ARGUMENTS

1. `date`로 시각을 확인한다.
2. 원인을 조사해 `docs/lessons/NNN-<짧은-이름>.md`(번호는 마지막 다음)에 오답 노트를 쓴다.
   - Problem: 무엇이 어떻게 잘못 동작했나 (재현 방법)
   - Root Cause: 왜 그랬나 (파일·줄)
   - Solution: 어떻게 고칠 것인가
   - Prevention: 다시 생기지 않게 할 테스트·규칙
   - Verification: 어떤 테스트로 확인하나
   SPEC이나 task 문서를 고쳐야 하면 planner 에이전트에 맡긴다.
3. generator 에이전트에 오답 노트를 넘겨 고치게 한다(Prevention의 테스트 추가 포함).
4. reviewer 에이전트 1개로 검증한다.
5. 오답 노트의 Verification에 결과를 적고, `PROGRESS.md`에 소요 시간을 기록하고, main에 커밋한다.
