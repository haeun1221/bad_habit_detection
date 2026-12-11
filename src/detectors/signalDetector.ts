// 신호 계산과 상태 머신 진행을 나눈 판정기 (task-04).
// 손톱·입술은 통합기(combine.ts)가 두 신호를 함께 본 뒤에 상태 머신을 진행해야 해서 evaluate → commit 두 단계로 나눈다.
// 혼자 쓸 때는 step(f, t) = commit(evaluate(f), t).
import type { Features } from '../features/index';
import type { Habit, HabitState } from '../shared/types';
import { HabitStateMachine, type Signal } from './stateMachine';

/** 판단 근거. noFace·noHand는 입력 없음(얼굴·필요한 손 없음)이라 점수 보류와 구분한다 */
export interface DetailBase extends Signal {
  reason: string;
}

export const NO_INPUT_REASONS: readonly string[] = ['noFace', 'noHand'];

export interface SignalDetector<D extends DetailBase> {
  readonly habit: Habit;
  /** 마지막 프레임의 판단 근거 (개발 표시·테스트용) */
  readonly last: D | null;
  /** 현재 candidate의 누적 머무름 (ms) */
  readonly dwellMs: number;
  /** 신호만 계산한다 (last 갱신, 상태 머신은 그대로) */
  evaluate(f: Features | null): D;
  /** 상태 머신을 한 프레임 진행한다 (통합기가 바꾼 신호를 넣을 수 있음) */
  commit(signal: Signal, t: number): HabitState;
  step(f: Features | null, t: number): HabitState;
}

export function createSignalDetector<D extends DetailBase>(
  habit: Habit,
  timing: { dwellMs: number; gapMs: number },
  signalOf: (f: Features | null) => D,
): SignalDetector<D> {
  const sm = new HabitStateMachine(habit, timing);
  let last: D | null = null;
  const detector: SignalDetector<D> = {
    habit,
    get last() {
      return last;
    },
    get dwellMs() {
      return sm.dwellMs;
    },
    evaluate(f) {
      last = signalOf(f);
      return last;
    },
    commit(signal, t) {
      return sm.step(signal, t);
    },
    step(f, t) {
      return detector.commit(detector.evaluate(f), t);
    },
  };
  return detector;
}
