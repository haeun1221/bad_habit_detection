// 감지 창 (숨김). task-01: 빈 페이지, 세션 상태 idle만 노출 (SPEC 8.1).
// task-03: 습관별 data-habit-state 자리(모두 none). 세션 시작 명령으로 감지 루프 + 판정(habitPipeline)을 돌리는 연결은 task-05.
import { useEffect, useState } from 'react';
import type { HabitState, SessionStateName } from '../../shared/types';
import { initialHabitStates } from './habitPipeline';
import { HabitStateView } from './HabitStateView';

export function DetectorApp() {
  const [sessionState] = useState<SessionStateName>('idle');
  const [habitStates] = useState<HabitState[]>(initialHabitStates);

  useEffect(() => {
    document.body.dataset.sessionState = sessionState;
  }, [sessionState]);

  return <HabitStateView states={habitStates} />;
}
