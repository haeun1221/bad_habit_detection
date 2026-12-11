// 습관 판정 통합기 뼈대 (SPEC 4.3, task-03).
// 감지 대상 습관 목록을 받아 해당 detector만 실행하고, 나머지는 none으로 고정한다. 출력은 항상 습관 3개.
// task-03: 턱 괴기만 있다. 손톱·입술 detector와 ambiguous_mouth 처리(combine)는 task-04에서 추가한다.
import { timing, type Thresholds } from '../config/thresholds';
import type { Features } from '../features/index';
import type { Habit, HabitState } from '../shared/types';
import { createChinRestDetector, type Detector } from './chinRest';

export const HABITS: readonly Habit[] = ['chinRest', 'nailBiting', 'lipBiting'];

export interface HabitDetectorsOptions {
  /** 감지 대상 습관 (선택 감지 모드). 없으면 전체 */
  habits?: readonly Habit[];
  /** ?fast=1 → timing(true) */
  fast?: boolean;
  /** 직접 넘기면 fast 대신 이 값을 쓴다 (테스트용) */
  thresholds?: Thresholds;
}

export interface HabitDetectors {
  /** 사용 중인 기준값 (fast면 시간 값이 1/10) */
  readonly th: Thresholds;
  readonly detectors: ReadonlyMap<Habit, Detector>;
  step(f: Features | null, t: number): HabitState[];
}

function makeDetector(habit: Habit, th: Thresholds): Detector | null {
  switch (habit) {
    case 'chinRest':
      return createChinRestDetector(th);
    case 'nailBiting':
    case 'lipBiting':
      return null; // task-04
  }
}

export function createHabitDetectors(options: HabitDetectorsOptions = {}): HabitDetectors {
  const th = options.thresholds ?? timing(options.fast ?? false);
  const active = new Set(options.habits ?? HABITS);
  const detectors = new Map<Habit, Detector>();
  for (const habit of HABITS) {
    if (!active.has(habit)) continue;
    const d = makeDetector(habit, th);
    if (d) detectors.set(habit, d);
  }
  return {
    th,
    detectors,
    step(f, t) {
      return HABITS.map((habit) => detectors.get(habit)?.step(f, t) ?? { habit, verdict: 'none', confidence: 0, since: 0 });
    },
  };
}

export type { Detector } from './chinRest';
