// 픽스처 재생 (task-03): 프레임 → 특징 → 판정을 픽스처 시각 그대로 돌리고 습관별 발생을 모은다.
// detectors.fixtures.test.ts(혼동 행렬)와 chinRest.test.ts, nailBiting/lipBiting/combine.test.ts가 같이 쓴다.
// task-04: 손톱·입술 판정기도 같은 방식으로 센다(판단 근거 reason이 noFace/noHand면 입력 없음).
import { timing, type Thresholds } from '../../src/config/thresholds';
import { createHabitDetectors } from '../../src/detectors/index';
import { NO_INPUT_REASONS } from '../../src/detectors/signalDetector';
import { computeFeatures, createFeatureHistory } from '../../src/features/index';
import type { Fixture, Habit, HabitState } from '../../src/shared/types';

export interface Occurrence {
  /** candidate 시작 (since) */
  startedAt: number;
  /** confirmed가 된 시각 */
  confirmedAt: number;
  /** confirmed가 끝난 시각 (끝까지 이어지면 null) */
  endedAt: number | null;
  maxConfidence: number;
  /** confirmed가 된 프레임의 확신도 */
  confidenceAtConfirm: number;
}

export interface HabitReplay {
  occurrences: Occurrence[];
  /** 점수가 애매해서(signal.ambiguous, 입력 없음 제외) 판단 보류한 프레임 수 */
  ambiguousFrames: number;
  /** 입력 없음(얼굴·손 없음)으로 보류한 프레임 수 */
  noInputFrames: number;
  /** 가장 길게 쌓인 머무름 (ms) */
  maxDwellMs: number;
  /** 모든 프레임 중 최대 확신도 */
  maxConfidence: number;
}

/** 판정기가 개발·테스트용으로 내놓는 값 (chinRest, nailBiting, lipBiting 공통) */
interface Inspectable {
  readonly last: { reason: string } | null;
  readonly dwellMs: number;
}

export interface ReplayResult {
  fixture: Fixture;
  byHabit: Record<Habit, HabitReplay>;
  states: HabitState[][];
  /** ambiguous_mouth 프레임 수 / 구간 수 */
  ambiguousMouth: { frames: number; episodes: number };
}

export function replayFixture(fixture: Fixture, options: { fast?: boolean; thresholds?: Thresholds } = {}): ReplayResult {
  const th = options.thresholds ?? timing(options.fast ?? false);
  const history = createFeatureHistory(th);
  const detectors = createHabitDetectors({ thresholds: th });
  const empty = (): HabitReplay => ({ occurrences: [], ambiguousFrames: 0, noInputFrames: 0, maxDwellMs: 0, maxConfidence: 0 });
  const byHabit: Record<Habit, HabitReplay> = { chinRest: empty(), nailBiting: empty(), lipBiting: empty() };
  const prev = new Map<Habit, HabitState>();
  const states: HabitState[][] = [];

  for (const frame of fixture.frames) {
    const out = detectors.step(computeFeatures(frame, history), frame.t);
    states.push(out);
    for (const s of out) {
      const r = byHabit[s.habit];
      const d = detectors.detectors.get(s.habit) as unknown as Inspectable | undefined;
      r.maxConfidence = Math.max(r.maxConfidence, s.confidence);
      if (d) {
        r.maxDwellMs = Math.max(r.maxDwellMs, d.dwellMs);
        const last = d.last;
        if (last && s.verdict === 'uncertain') {
          if (NO_INPUT_REASONS.includes(last.reason)) r.noInputFrames += 1;
          else r.ambiguousFrames += 1;
        }
      }
      const p = prev.get(s.habit);
      const current = r.occurrences.at(-1);
      if (s.verdict === 'confirmed') {
        if (p?.verdict !== 'confirmed' || !current || current.endedAt !== null) {
          r.occurrences.push({ startedAt: s.since, confirmedAt: frame.t, endedAt: null, maxConfidence: s.confidence, confidenceAtConfirm: s.confidence });
        } else {
          current.maxConfidence = Math.max(current.maxConfidence, s.confidence);
        }
      } else if (p?.verdict === 'confirmed' && current && current.endedAt === null) {
        current.endedAt = frame.t;
      }
      prev.set(s.habit, s);
    }
  }
  return { fixture, byHabit, states, ambiguousMouth: { ...detectors.ambiguousMouth } };
}
