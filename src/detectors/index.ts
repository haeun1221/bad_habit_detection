// 습관 판정 통합기 (SPEC 4.3).
// 감지 대상 습관 목록을 받아 해당 detector만 실행하고, 나머지는 none으로 고정한다(선택 감지 모드). 출력은 항상 습관 3개.
// task-04: 손톱·입술 판정기를 더하고, 둘 다 대상이면 combine.ts로 애매함(ambiguous_mouth)을 처리한다.
// DEC-056(lesson 007): 손을 재사용한 프레임(f.handsReused)에서는 손 판정 근거를 새로 만들지 않고, 습관마다 직전 프레임에
// 상태 머신에 넣은 신호를 이 프레임 시각으로 다시 넣는다(머무름 시간은 흐름). 직전 프레임에 특징이 없었으면(얼굴 없음) 평소처럼 계산한다.
import { timing, type Thresholds } from '../config/thresholds';
import type { Features } from '../features/index';
import type { Habit, HabitState } from '../shared/types';
import { createChinRestDetector, type ChinRestDetector, type Detector } from './chinRest';
import { combineMouth, type AmbiguousMouthCounter } from './combine';
import { createLipBitingDetector, type LipBitingDetector } from './lipBiting';
import { createNailBitingDetector, type NailBitingDetector } from './nailBiting';
import type { Signal } from './stateMachine';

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
  /** 습관별로 직전 프레임에 상태 머신에 넣은 신호 (DEC-056 손 재사용 프레임에서 이어 간다) */
  const committed = new Map<Habit, Signal>();
  let prevHadFeatures = false;

  function commitOf(habit: Habit): (signal: Signal, t: number) => HabitState {
    const d = detectors.get(habit)!;
    if (habit === 'chinRest') return (signal, t) => (d as ChinRestDetector).commit(signal, t);
    return (signal, t) => (d as NailBitingDetector | LipBitingDetector).commit(signal, t);
  }

  function remember(habit: Habit, signal: Signal): Signal {
    committed.set(habit, { match: signal.match, ambiguous: signal.ambiguous, confidence: signal.confidence });
    return signal;
  }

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
    return [n.commit(remember('nailBiting', c.nail), t), l.commit(remember('lipBiting', c.lip), t)];
  }

  return {
    th,
    detectors,
    ambiguousMouth: counter,
    step(f, t) {
      const hold = f !== null && f.handsReused && prevHadFeatures;
      prevHadFeatures = f !== null;
      if (hold) {
        return HABITS.map((habit) => {
          const signal = committed.get(habit);
          if (!detectors.has(habit) || !signal) return detectors.get(habit)?.step(f, t) ?? { habit, verdict: 'none', confidence: 0, since: 0 };
          return commitOf(habit)(signal, t);
        });
      }
      const mouth = nail && lip ? stepMouth(f, t, nail, lip) : null;
      return HABITS.map((habit) => {
        if (mouth && habit === 'nailBiting') return mouth[0];
        if (mouth && habit === 'lipBiting') return mouth[1];
        const d = detectors.get(habit);
        if (!d) return { habit, verdict: 'none', confidence: 0, since: 0 };
        const state = d.step(f, t);
        const last = (d as ChinRestDetector | NailBitingDetector | LipBitingDetector).last;
        if (last) remember(habit, last);
        return state;
      });
    },
  };
}

export type { Detector } from './chinRest';
