// 픽스처 재생 (task-03): 프레임 → 특징 → 판정을 픽스처 시각 그대로 돌리고 습관별 발생을 모은다.
// detectors.fixtures.test.ts(혼동 행렬)와 chinRest.test.ts가 같이 쓴다.
import { timing, type Thresholds } from '../../src/config/thresholds';
import type { ChinRestDetector } from '../../src/detectors/chinRest';
import { createHabitDetectors } from '../../src/detectors/index';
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
}

export interface HabitReplay {
  occurrences: Occurrence[];
  /** 점수가 애매해서(signal.ambiguous, 입력 없음 제외) 판단 보류한 프레임 수 */
  ambiguousFrames: number;
  /** 입력 없음(얼굴·손 없음)으로 보류한 프레임 수 */
  noInputFrames: number;
  /** 가장 길게 쌓인 머무름 (ms) */
  maxDwellMs: number;
}

export interface ReplayResult {
  fixture: Fixture;
  byHabit: Record<Habit, HabitReplay>;
  states: HabitState[][];
}

export function replayFixture(fixture: Fixture, options: { fast?: boolean; thresholds?: Thresholds } = {}): ReplayResult {
  const th = options.thresholds ?? timing(options.fast ?? false);
  const history = createFeatureHistory(th);
  const detectors = createHabitDetectors({ thresholds: th });
  const empty = (): HabitReplay => ({ occurrences: [], ambiguousFrames: 0, noInputFrames: 0, maxDwellMs: 0 });
  const byHabit: Record<Habit, HabitReplay> = { chinRest: empty(), nailBiting: empty(), lipBiting: empty() };
  const prev = new Map<Habit, HabitState>();
  const states: HabitState[][] = [];

  for (const frame of fixture.frames) {
    const out = detectors.step(computeFeatures(frame, history), frame.t);
    states.push(out);
    for (const s of out) {
      const r = byHabit[s.habit];
      const chin = s.habit === 'chinRest' ? (detectors.detectors.get('chinRest') as ChinRestDetector | undefined) : undefined;
      if (chin) {
        r.maxDwellMs = Math.max(r.maxDwellMs, chin.dwellMs);
        const last = chin.last;
        if (last && s.verdict === 'uncertain') {
          if (last.reason === 'score') r.ambiguousFrames += 1;
          else r.noInputFrames += 1;
        }
      }
      const p = prev.get(s.habit);
      const current = r.occurrences.at(-1);
      if (s.verdict === 'confirmed') {
        if (p?.verdict !== 'confirmed' || !current || current.endedAt !== null) {
          r.occurrences.push({ startedAt: s.since, confirmedAt: frame.t, endedAt: null, maxConfidence: s.confidence });
        } else {
          current.maxConfidence = Math.max(current.maxConfidence, s.confidence);
        }
      } else if (p?.verdict === 'confirmed' && current && current.endedAt === null) {
        current.endedAt = frame.t;
      }
      prev.set(s.habit, s);
    }
  }
  return { fixture, byHabit, states };
}
