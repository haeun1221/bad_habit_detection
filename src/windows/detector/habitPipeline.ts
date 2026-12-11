// 감지 루프의 판정 단계 (SPEC 4.2~4.3, task-03): 프레임 → 특징 → 판정 → HabitState[].
// 시간 값은 timing(fast)로 받는다(?fast=1이면 머무름 1/10, DEC-033). 알림·기록은 task-05/06.
import { timing } from '../../config/thresholds';
import { createHabitDetectors, HABITS, type HabitDetectors } from '../../detectors/index';
import type { ChinRestDetector } from '../../detectors/chinRest';
import { computeFeatures, createFeatureHistory, type FeatureHistory } from '../../features/index';
import type { Frame, Habit, HabitState } from '../../shared/types';

export interface HabitPipeline {
  readonly detectors: HabitDetectors;
  step(frame: Frame): HabitState[];
}

export function createHabitPipeline(options: { fast: boolean; habits?: readonly Habit[] }): HabitPipeline {
  const th = timing(options.fast);
  const history: FeatureHistory = createFeatureHistory(th);
  const detectors = createHabitDetectors({ habits: options.habits, thresholds: th });
  return {
    detectors,
    step(frame) {
      return detectors.step(computeFeatures(frame, history), frame.t);
    },
  };
}

/** 처음 상태 (모두 none) */
export function initialHabitStates(): HabitState[] {
  return HABITS.map((habit) => ({ habit, verdict: 'none', confidence: 0, since: 0 }));
}

/** data-habit-state 값: "<habit>:<verdict>" (SPEC 8.1) */
export function habitStateAttr(s: HabitState): string {
  return `${s.habit}:${s.verdict}`;
}

/** 개발 표시용: 턱 괴기 판단 근거 (점수, 받침 여부(입력 없음이면 null), 누적 머무름) */
export function chinRestDebug(p: HabitPipeline): { score: number; supported: boolean | null; dwellMs: number } | null {
  const d = p.detectors.detectors.get('chinRest') as ChinRestDetector | undefined;
  if (!d) return null;
  return { score: d.last?.score ?? 0, supported: d.last?.supported ?? null, dwellMs: d.dwellMs };
}
