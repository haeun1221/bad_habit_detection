// 손톱·입술 통합기 (SPEC 4.3, DEC-017, task-04): 동시 match·입 안 손끝 → 둘 다 판단 보류 + ambiguous_mouth, 선택 감지 모드.
// DEC-040 (lesson 002): 안쪽 입술선 위(± zones.innerLineBand)의 손끝은 보류 근거가 아니다.
// DEC-059 (lesson 008): 단, 집는 손의 검지 끝이 안쪽 입술선 근처(깊이 ≥ −zones.boundaryMargin)면 손톱·입술 둘 다 보류한다.
import { describe, expect, it } from 'vitest';
import { thresholds, type Thresholds } from '../../src/config/thresholds';
import { combineMouth } from '../../src/detectors/combine';
import { createHabitDetectors } from '../../src/detectors/index';
import type { LipDetail } from '../../src/detectors/lipBiting';
import type { NailDetail } from '../../src/detectors/nailBiting';
import { computeFeatures, createFeatureHistory } from '../../src/features/index';
import type { Habit } from '../../src/shared/types';
import { replayFixture } from '../fixtures/replay';
import { innerLineScene, nailAndPinchScene, nailScene, pinchWithOtherHandScene, SYNTHETIC } from '../fixtures/synthetic/build';

const th = thresholds as unknown as Thresholds;

const NAIL_NONE: NailDetail = {
  match: false, ambiguous: false, confidence: 0, reason: 'noTip', tipsInMouth: 0, maxTipDepth: null, tipNearInnerMouth: false, motionStd: null, handIndex: null, tipIndex: null,
};
const NAIL_MATCH: NailDetail = { ...NAIL_NONE, match: true, confidence: 0.8, reason: 'match', tipsInMouth: 1, tipNearInnerMouth: true, handIndex: 0, tipIndex: 1 };
const LIP_NONE: LipDetail = {
  match: false, ambiguous: false, confidence: 0, reason: 'none', mode: null, talking: false, jawOpenStd: 0, handNearMouth: true, blendshape: 0, noHandEnabled: true, pinch: null, pinchMotionStd: null,
  pinchIndexDepth: null, pinchIndexNearInnerLine: false, handIndex: null,
};
/** 집기 match, 집는 검지 끝은 안쪽 입술선 바깥으로 멀리 (DEC-059 보류 아님) */
const LIP_PINCH: LipDetail = {
  ...LIP_NONE, match: true, confidence: 0.9, reason: 'pinch', mode: 'pinch', pinch: 0.05, pinchIndexDepth: -3 * th.zones.boundaryMargin, handIndex: 1,
};
const LIP_BLEND: LipDetail = { ...LIP_NONE, match: true, confidence: 0.7, reason: 'blendshape', mode: 'blendshape', handNearMouth: false, blendshape: 0.7 };

describe('combineMouth', () => {
  it('손톱과 입술(b)이 같은 프레임에 둘 다 match → 둘 다 판단 보류, 확신도는 유지', () => {
    const c = combineMouth(NAIL_MATCH, LIP_PINCH);
    expect(c.ambiguousMouth).toBe(true);
    expect(c.nail).toEqual({ match: false, ambiguous: true, confidence: 0.8 });
    expect(c.lip).toEqual({ match: false, ambiguous: true, confidence: 0.9 });
  });

  it('입술(b) match + 손끝이 입 안(선 안쪽으로 띠 이상, 손톱은 정지라 아님) → 둘 다 판단 보류 (DEC-040)', () => {
    const c = combineMouth({ ...NAIL_NONE, reason: 'still', tipsInMouth: 1, maxTipDepth: 3 * th.zones.innerLineBand, tipNearInnerMouth: true }, LIP_PINCH);
    expect(c.ambiguousMouth).toBe(true);
    expect(c.lip.match).toBe(false);
  });

  it('입술(b) match + 손끝이 안쪽 입술선 위(띠 안, 입 안 아님) → 보류하지 않고 입술 그대로 (DEC-040)', () => {
    const onLine = { ...NAIL_NONE, maxTipDepth: th.zones.innerLineBand / 2, tipNearInnerMouth: true };
    const c = combineMouth(onLine, LIP_PINCH);
    expect(c.ambiguousMouth).toBe(false);
    expect(c.lip).toEqual({ match: true, ambiguous: false, confidence: 0.9 });
  });

  it('입술(b) match + 집는 검지 끝이 안쪽 입술선 근처(선 바깥 boundaryMargin 안) → 둘 다 판단 보류, 이유 pinchIndexNearLine (DEC-059)', () => {
    const near: LipDetail = { ...LIP_PINCH, pinchIndexDepth: -th.zones.boundaryMargin / 2, pinchIndexNearInnerLine: true };
    const c = combineMouth(NAIL_NONE, near);
    expect(c.ambiguousMouth).toBe(true);
    expect(c.cause).toBe('pinchIndexNearLine');
    expect(c.nail).toEqual({ match: false, ambiguous: true, confidence: 0 });
    expect(c.lip).toEqual({ match: false, ambiguous: true, confidence: 0.9 });
  });

  it('입술(b) match + 집는 검지 끝이 선 바깥으로 멀리 → 입술 그대로 (DEC-059)', () => {
    const c = combineMouth(NAIL_NONE, LIP_PINCH);
    expect(c.ambiguousMouth).toBe(false);
    expect(c.cause).toBeNull();
    expect(c.lip).toEqual({ match: true, ambiguous: false, confidence: 0.9 });
  });

  it('집기가 아니면(match 아님) 검지 끝이 선 근처여도 보류하지 않는다 (DEC-059)', () => {
    const c = combineMouth(NAIL_NONE, { ...LIP_NONE, pinchIndexDepth: 0, pinchIndexNearInnerLine: true });
    expect(c.ambiguousMouth).toBe(false);
  });

  it('한쪽만 match면 그대로 둔다. 입술(a)(손 없음)는 손톱과 겹치지 않는다', () => {
    expect(combineMouth(NAIL_MATCH, LIP_NONE)).toEqual({
      nail: { match: true, ambiguous: false, confidence: 0.8 },
      lip: { match: false, ambiguous: false, confidence: 0 },
      ambiguousMouth: false,
      cause: null,
    });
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

  // lesson 002(DEC-040)에서는 이 자세(검지 끝이 선 위 띠 안)가 입술로 확정됐다. DEC-059(lesson 008)부터는 손톱을 잘게 물며
  // 엄지를 입술에 댄 자세와 구분되지 않아 둘 다 보류한다(lip-05 자세를 세지 않는 것이 결정).
  it('집기 중 검지 끝이 안쪽 입술선 위(띠 안)에 있음 → 손톱·입술 둘 다 확정 없음, ambiguous_mouth 기록 (DEC-059)', () => {
    const band = th.zones.innerLineBand;
    // 검지 끝은 선 안쪽 띠의 절반, 엄지 끝은 같은 세로선에서 아랫입술 쪽으로 (집기 거리 ≤ lip.pinchMax)
    const scene = innerLineScene({ indexDepth: band / 2, thumbDepth: -6 * band, moving: true });
    const d = createHabitDetectors({ thresholds: th });
    const h = createFeatureHistory(th);
    let out = d.step(null, 0);
    for (let t = 0; t < 5_000; t += 50) out = d.step(computeFeatures({ t, ...scene(t) }, h), t);
    expect(out[2]!.verdict).not.toBe('confirmed');
    expect(out[1]!.verdict).not.toBe('confirmed');
    expect(d.ambiguousMouth.frames).toBeGreaterThan(0);
  });

  it('집기 중 검지 끝이 안쪽 입술선 바깥으로 boundaryMargin보다 멀리 → 입술 확정, ambiguous_mouth 0 (DEC-059)', () => {
    const margin = th.zones.boundaryMargin;
    const scene = innerLineScene({ indexDepth: -2 * margin, thumbDepth: -5 * margin, moving: true });
    const d = createHabitDetectors({ thresholds: th });
    const h = createFeatureHistory(th);
    let out = d.step(null, 0);
    for (let t = 0; t < 5_000; t += 50) out = d.step(computeFeatures({ t, ...scene(t) }, h), t);
    expect(out[2]!.verdict).toBe('confirmed');
    expect(out[1]!.verdict).not.toBe('confirmed');
    expect(d.ambiguousMouth.frames).toBe(0);
  });

  it('다른 손의 손끝이 안쪽 입술선 근처(−0.75 × boundaryMargin)여도 집는 검지가 멀면 보류 없이 입술 확정 (DEC-059는 집는 손의 검지만 봄)', () => {
    const margin = th.zones.boundaryMargin;
    const scene = pinchWithOtherHandScene({ indexDepth: -2 * margin, thumbDepth: -5 * margin, otherTipDepth: -0.75 * margin, moving: true });
    const d = createHabitDetectors({ thresholds: th });
    const h = createFeatureHistory(th);
    let out = d.step(null, 0);
    for (let t = 0; t < 5_000; t += 50) out = d.step(computeFeatures({ t, ...scene(t) }, h), t);
    expect(out[2]!.verdict).toBe('confirmed');
    expect(out[1]!.verdict).not.toBe('confirmed');
    expect(d.ambiguousMouth.frames).toBe(0);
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
