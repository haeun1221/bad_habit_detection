// 손톱·입술 통합기 (SPEC 4.3, DEC-017, task-04): 동시 match·경계 근처 → 둘 다 판단 보류 + ambiguous_mouth, 선택 감지 모드.
import { describe, expect, it } from 'vitest';
import { thresholds, type Thresholds } from '../../src/config/thresholds';
import { combineMouth } from '../../src/detectors/combine';
import { createHabitDetectors } from '../../src/detectors/index';
import type { LipDetail } from '../../src/detectors/lipBiting';
import type { NailDetail } from '../../src/detectors/nailBiting';
import { computeFeatures, createFeatureHistory } from '../../src/features/index';
import type { Habit } from '../../src/shared/types';
import { replayFixture } from '../fixtures/replay';
import { nailAndPinchScene, nailScene, SYNTHETIC } from '../fixtures/synthetic/build';

const th = thresholds as unknown as Thresholds;

const NAIL_NONE: NailDetail = {
  match: false, ambiguous: false, confidence: 0, reason: 'noTip', tipsInMouth: 0, tipNearInnerMouth: false, motionStd: null, handIndex: null, tipIndex: null,
};
const NAIL_MATCH: NailDetail = { ...NAIL_NONE, match: true, confidence: 0.8, reason: 'match', tipsInMouth: 1, tipNearInnerMouth: true, handIndex: 0, tipIndex: 1 };
const LIP_NONE: LipDetail = {
  match: false, ambiguous: false, confidence: 0, reason: 'none', mode: null, talking: false, jawOpenStd: 0, handNearMouth: true, blendshape: 0, noHandEnabled: true, pinch: null, pinchMotionStd: null, handIndex: null,
};
const LIP_PINCH: LipDetail = { ...LIP_NONE, match: true, confidence: 0.9, reason: 'pinch', mode: 'pinch', pinch: 0.05, handIndex: 1 };
const LIP_BLEND: LipDetail = { ...LIP_NONE, match: true, confidence: 0.7, reason: 'blendshape', mode: 'blendshape', handNearMouth: false, blendshape: 0.7 };

describe('combineMouth', () => {
  it('손톱과 입술(b)이 같은 프레임에 둘 다 match → 둘 다 판단 보류, 확신도는 유지', () => {
    const c = combineMouth(NAIL_MATCH, LIP_PINCH);
    expect(c.ambiguousMouth).toBe(true);
    expect(c.nail).toEqual({ match: false, ambiguous: true, confidence: 0.8 });
    expect(c.lip).toEqual({ match: false, ambiguous: true, confidence: 0.9 });
  });

  it('입술(b) match인데 손끝이 innerMouth 경계 근처 → 둘 다 판단 보류', () => {
    const c = combineMouth({ ...NAIL_NONE, tipNearInnerMouth: true }, LIP_PINCH);
    expect(c.ambiguousMouth).toBe(true);
    expect(c.lip.match).toBe(false);
  });

  it('한쪽만 match면 그대로 둔다. 입술(a)(손 없음)는 손톱과 겹치지 않는다', () => {
    expect(combineMouth(NAIL_MATCH, LIP_NONE)).toEqual({ nail: { match: true, ambiguous: false, confidence: 0.8 }, lip: { match: false, ambiguous: false, confidence: 0 }, ambiguousMouth: false });
    expect(combineMouth(NAIL_NONE, LIP_PINCH).ambiguousMouth).toBe(false);
    expect(combineMouth({ ...NAIL_NONE, tipNearInnerMouth: true }, LIP_BLEND).ambiguousMouth).toBe(false);
  });
});

describe('통합기 (createHabitDetectors)', () => {
  it('synthetic/nail-and-pinch: 손톱·집기 동시 → 둘 다 확정 없음, 판단 보류, ambiguous_mouth 기록', () => {
    const r = replayFixture(SYNTHETIC['synthetic/nail-and-pinch']!());
    expect(r.byHabit.nailBiting.occurrences).toHaveLength(0);
    expect(r.byHabit.lipBiting.occurrences).toHaveLength(0);
    expect(r.byHabit.nailBiting.ambiguousFrames).toBeGreaterThan(0);
    expect(r.byHabit.lipBiting.ambiguousFrames).toBeGreaterThan(0);
    expect(r.ambiguousMouth.frames).toBeGreaterThan(0);
    expect(r.ambiguousMouth.episodes).toBeGreaterThanOrEqual(1);
  });

  it('ambiguous_mouth 구간이 시작될 때 콜백(개발 로그)을 부르고 카운터를 올린다', () => {
    const calls: number[] = [];
    const d = createHabitDetectors({ thresholds: th, onAmbiguousMouth: (t) => calls.push(t) });
    const h = createFeatureHistory(th);
    for (let t = 0; t < 2_000; t += 50) d.step(computeFeatures({ t, ...nailAndPinchScene(t) }, h), t);
    expect(calls.length).toBeGreaterThanOrEqual(1);
    expect(calls.length).toBe(d.ambiguousMouth.episodes);
    expect(d.ambiguousMouth.frames).toBeGreaterThanOrEqual(calls.length);
  });

  it('선택 감지 모드: 대상이 아닌 습관은 실행하지 않고 none 고정, 출력은 항상 3개', () => {
    const habits: Habit[] = ['chinRest', 'lipBiting'];
    const d = createHabitDetectors({ thresholds: th, habits });
    expect([...d.detectors.keys()]).toEqual(habits);
    const h = createFeatureHistory(th);
    const scene = nailScene(true);
    let out = d.step(null, 0);
    for (let t = 0; t < 5_000; t += 50) out = d.step(computeFeatures({ t, ...scene(t) }, h), t);
    expect(out.map((s) => s.habit)).toEqual(['chinRest', 'nailBiting', 'lipBiting']);
    expect(out[1]).toEqual({ habit: 'nailBiting', verdict: 'none', confidence: 0, since: 0 });
    expect(d.ambiguousMouth.frames).toBe(0);
  });

  it('손톱만 대상이어도 손톱 판정은 같다 (통합기 없이 단독 실행)', () => {
    const d = createHabitDetectors({ thresholds: th, habits: ['nailBiting'] });
    const h = createFeatureHistory(th);
    const scene = nailScene(true);
    let verdict = 'none';
    for (let t = 0; t < 5_000; t += 50) verdict = d.step(computeFeatures({ t, ...scene(t) }, h), t)[1]!.verdict;
    expect(verdict).toBe('confirmed');
  });
});
