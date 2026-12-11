// 습관별 판정 상태 표시 (SPEC 8.1): 항목마다 data-habit, data-habit-state="<habit>:<verdict>", data-confidence.
// 하네스·녹화 도구(개발 표시)와 감지 창이 같이 쓴다. 테스트는 data-habit-state를 기다린다.
import { devText, habitName, verdictText } from '../../content/advice';
import type { HabitState } from '../../shared/types';
import { habitStateAttr } from './habitPipeline';

/** 확신도 표시 자릿수 */
const CONFIDENCE_DIGITS = 2;

export function HabitStateView({ states, visible = true }: { states: readonly HabitState[]; visible?: boolean }) {
  return (
    <ul data-testid="habit-states" hidden={!visible}>
      {states.map((s) => (
        <li key={s.habit} data-habit={s.habit} data-habit-state={habitStateAttr(s)} data-confidence={s.confidence.toFixed(CONFIDENCE_DIGITS)}>
          {devText.habitState(habitName[s.habit], verdictText[s.verdict], s.confidence)}
        </li>
      ))}
    </ul>
  );
}

/** 상태가 바뀌었을 때만 다시 그리기 위한 비교 키 */
export function habitStatesKey(states: readonly HabitState[]): string {
  return states.map((s) => `${habitStateAttr(s)}@${s.confidence.toFixed(CONFIDENCE_DIGITS)}`).join('|');
}
