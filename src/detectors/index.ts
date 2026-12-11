// 습관 판정 통합기 (SPEC 4.3).
// 감지 대상 습관 목록을 받아 해당 detector만 실행하고, 나머지는 none으로 고정한다(선택 감지 모드). 출력은 항상 습관 3개.
// task-04: 손톱·입술 판정기를 더하고, 둘 다 대상이면 combine.ts로 애매함(ambiguous_mouth)을 처리한다.
import { timing, type Thresholds } from '../config/thresholds';
import type { Features } from '../features/index';
import type { Habit, HabitState } from '../shared/types';
import { createChinRestDetector, type Detector } from './chinRest';
import { combineMouth, type AmbiguousMouthCounter } from './combine';
import { createLipBitingDetector, type LipBitingDetector } from './lipBiting';
import { createNailBitingDetector, type NailBitingDetector } from './nailBiting';

export const HABITS: readonly Habit[] = ['chinRest', 'nailBiting', 'lipBiting'];

export interface HabitDetectorsOptions {
  /** 감지 대상 습관 (선택 감지 모드). 없으면 전체 */
  habits?: readonly Habit[];
  /** ?fast=1 → timing(true) */
  fast?: boolean;
  /** 직접 넘기면 fast 대신 이 값을 쓴다 (테스트용) */
  thresholds?: Thresholds;
  /** ambiguous_mouth 구간이 시작될 때 (개발 모드 로그: 감지 창 console) */
  onAmbiguousMouth?: (t: number, counter: Readonly<AmbiguousMouthCounter>) => void;
}

export interface HabitDetectors {
  /** 사용 중인 기준값 (fast면 시간 값이 1/10) */
  readonly th: Thresholds;
  readonly detectors: ReadonlyMap<Habit, Detector>;
  /** ambiguous_mouth 메모리 카운터 (손톱·입술 둘 다 대상일 때만 센다) */
  readonly ambiguousMouth: Readonly<AmbiguousMouthCounter>;
  step(f: Features | null, t: number): HabitState[];
}

function makeDetector(habit: Habit, th: Thresholds): Detector {
  switch (habit) {
    case 'chinRest':
      return createChinRestDetector(th);
    case 'nailBiting':
      return createNailBitingDetector(th);
    case 'lipBiting':
      return createLipBitingDetector(th);
  }
}

export function createHabitDetectors(options: HabitDetectorsOptions = {}): HabitDetectors {
  const th = options.thresholds ?? timing(options.fast ?? false);
  const active = new Set(options.habits ?? HABITS);
  const detectors = new Map<Habit, Detector>();
  for (const habit of HABITS) if (active.has(habit)) detectors.set(habit, makeDetector(habit, th));
  const nail = detectors.get('nailBiting') as NailBitingDetector | undefined;
  const lip = detectors.get('lipBiting') as LipBitingDetector | undefined;
  const counter: AmbiguousMouthCounter = { frames: 0, episodes: 0 };
  let wasAmbiguous = false;

  /** 손톱·입술이 둘 다 대상이면 신호를 함께 보고 상태 머신을 진행한다 */
  function stepMouth(f: Features | null, t: number, n: NailBitingDetector, l: LipBitingDetector): [HabitState, HabitState] {
    const c = combineMouth(n.evaluate(f), l.evaluate(f));
    if (c.ambiguousMouth) {
      counter.frames += 1;
      if (!wasAmbiguous) {
        counter.episodes += 1;
        options.onAmbiguousMouth?.(t, counter);
      }
    }
    wasAmbiguous = c.ambiguousMouth;
    return [n.commit(c.nail, t), l.commit(c.lip, t)];
  }

  return {
    th,
    detectors,
    ambiguousMouth: counter,
    step(f, t) {
      const mouth = nail && lip ? stepMouth(f, t, nail, lip) : null;
      return HABITS.map((habit) => {
        if (mouth && habit === 'nailBiting') return mouth[0];
        if (mouth && habit === 'lipBiting') return mouth[1];
        return detectors.get(habit)?.step(f, t) ?? { habit, verdict: 'none', confidence: 0, since: 0 };
      });
    },
  };
}

export type { Detector } from './chinRest';
