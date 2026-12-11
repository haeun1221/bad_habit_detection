// 손톱 물어뜯기 판정 (SPEC 4.3, DEC-006, task-04). 합성 장면으로 필수 조건(손끝 하나 innerMouth + 작은 반복 움직임)을 확인한다.
import { describe, expect, it } from 'vitest';
import { thresholds, type Thresholds } from '../../src/config/thresholds';
import { atLeastScore, atMostScore, inRangeScore, repeatMotion } from '../../src/detectors/confidence';
import { createNailBitingDetector, nailSignal, type NailDetail } from '../../src/detectors/nailBiting';
import { computeFeatures, createFeatureHistory } from '../../src/features/index';
import { replayFixture } from '../fixtures/replay';
import { fingertipScene, innerLineScene, nailScene, SYNTHETIC, type Scene } from '../fixtures/synthetic/build';

const th = thresholds as unknown as Thresholds;
const STEP_MS = 50;

/** 장면을 [0, endMs) 동안 돌리고 마지막 신호를 돌려준다 */
function lastSignal(scene: (t: number) => Scene, endMs: number): NailDetail {
  const h = createFeatureHistory(th);
  let last = nailSignal(null, th);
  for (let t = 0; t < endMs; t += STEP_MS) last = nailSignal(computeFeatures({ t, ...scene(t) }, h), th);
  return last;
}

describe('확신도 충족 정도 (confidence.ts)', () => {
  const h = th.confidence.atThreshold;
  it('기준값과 같으면 atThreshold, 멀리 충족하면 1, 멀리 벗어나면 0에 가깝다', () => {
    expect(atMostScore(0, 1, h)).toBe(1);
    expect(atMostScore(1, 1, h)).toBeCloseTo(h);
    expect(atMostScore(10, 1, h)).toBeLessThan(h);
    expect(atLeastScore(0.5, 0.5, 1, h)).toBeCloseTo(h);
    expect(atLeastScore(1, 0.5, 1, h)).toBe(1);
    expect(atLeastScore(0, 0.5, 1, h)).toBe(0);
    expect(inRangeScore(0.01, 0.003, 0.03, h)).toBe(1);
    expect(inRangeScore(0.3, 0.003, 0.03, h)).toBeLessThan(h);
  });

  it('작은 반복 움직임: 흩어짐이 범위 안이거나, 작으면서 방향 전환이 잦을 때만', () => {
    const cfg = th.nail;
    expect(repeatMotion({ std: null, reversalsPerSec: null }, cfg, h).ok).toBe(false);
    expect(repeatMotion({ std: 0.01, reversalsPerSec: 0 }, cfg, h).ok).toBe(true);
    expect(repeatMotion({ std: 0.001, reversalsPerSec: 0 }, cfg, h).ok).toBe(false);
    expect(repeatMotion({ std: 0.001, reversalsPerSec: cfg.minReversals }, cfg, h).ok).toBe(true);
    expect(repeatMotion({ std: 0.2, reversalsPerSec: cfg.minReversals * 2 }, cfg, h).ok).toBe(false); // 큰 움직임(음식 먹기)
  });
});

describe('손톱 신호', () => {
  it('검지 끝 하나가 입 안쪽에서 작게 반복 → match, confidence 0~1', () => {
    const s = lastSignal(nailScene(true), 2_000);
    expect(s.tipsInMouth).toBe(1);
    expect(s.tipIndex).toBe(1); // 검지
    expect(s.motionStd).toBeGreaterThanOrEqual(th.nail.motionMin);
    expect(s.motionStd).toBeLessThanOrEqual(th.nail.motionMax);
    expect(s.match).toBe(true);
    expect(s.confidence).toBeGreaterThan(0);
    expect(s.confidence).toBeLessThanOrEqual(1);
  });

  it('반복 움직임 없는 손끝(정지) → match 아님 (필수 조건)', () => {
    const s = lastSignal(nailScene(false), 2_000);
    expect(s.tipsInMouth).toBe(1);
    expect(s.reason).toBe('still');
    expect(s.match).toBe(false);
    expect(s.ambiguous).toBe(false);
  });

  it('입 안 손끝이 없으면 아님, 얼굴·손 없음은 입력 없음(판단 보류)', () => {
    const h = createFeatureHistory(th);
    const f = computeFeatures(SYNTHETIC['synthetic/neutral']!().frames[0]!, h);
    expect(nailSignal(f, th)).toMatchObject({ reason: 'noHand', match: false, ambiguous: true, confidence: 0 });
    expect(nailSignal(null, th)).toMatchObject({ reason: 'noFace', match: false, ambiguous: true });
    const tip = lastSignal(fingertipScene, 1_000); // 손끝이 아랫입술 바깥에 닿음 (입 안쪽 아님)
    expect(tip.reason).toBe('noTip');
    expect(tip.match).toBe(false);
  });
});

/** DEC-040 (lesson 002): 안쪽 입술선 ± zones.innerLineBand는 "선 위". 깊이는 띠의 배수로 둔다 */
const BAND = th.zones.innerLineBand;
const DEEP = 3 * BAND;
const ON_LINE = BAND / 2;
const THUMB_DU = 0.05;

describe('손톱 신호: 안쪽 입술선 띠 (DEC-040, lesson 002)', () => {
  it('검지 끝이 선 안쪽으로 띠 넘게 들어가고 다른 손끝은 멂, 작은 반복 → match', () => {
    const s = lastSignal(innerLineScene({ indexDepth: DEEP, moving: true }), 2_000);
    expect(s.maxTipDepth!).toBeGreaterThanOrEqual(BAND);
    expect(s.tipsInMouth).toBe(1);
    expect(s.reason).toBe('match');
    expect(s.match).toBe(true);
  });

  it('같은 자세에서 엄지 끝이 선 바깥 띠 안(선 위)에 붙음 → 손끝 하나 아님, multiTip 판단 보류', () => {
    const s = lastSignal(innerLineScene({ indexDepth: DEEP, thumbDepth: -ON_LINE, thumbDu: THUMB_DU, moving: true }), 2_000);
    expect(s.tipsInMouth).toBe(1);
    expect(s.reason).toBe('multiTip');
    expect(s.match).toBe(false);
    expect(s.ambiguous).toBe(true);
  });

  it('검지 끝이 선 안쪽이지만 띠보다 얕음(선 위) → 입 안 손끝 없음(noTip)', () => {
    const s = lastSignal(innerLineScene({ indexDepth: ON_LINE, moving: true }), 2_000);
    expect(s.maxTipDepth!).toBeGreaterThan(0);
    expect(s.maxTipDepth!).toBeLessThan(BAND);
    expect(s.tipsInMouth).toBe(0);
    expect(s.reason).toBe('noTip');
    expect(s.match).toBe(false);
  });
});

describe('손톱 판정기 (합성 픽스처)', () => {
  it('synthetic/nail: 3초 머무름 뒤 확정, 다른 습관은 확정 없음', () => {
    const r = replayFixture(SYNTHETIC['synthetic/nail']!());
    const occ = r.byHabit.nailBiting.occurrences;
    expect(occ).toHaveLength(1);
    expect(occ[0]!.confirmedAt - occ[0]!.startedAt).toBeGreaterThanOrEqual(th.dwellMs.nailBiting);
    expect(occ[0]!.confidenceAtConfirm).toBeGreaterThan(0);
    expect(r.byHabit.lipBiting.occurrences).toHaveLength(0);
    expect(r.byHabit.chinRest.occurrences).toHaveLength(0);
  });

  it('synthetic/nail-still: 반복 없는 손끝 → 손톱 확정 없음, 머무름 0', () => {
    const r = replayFixture(SYNTHETIC['synthetic/nail-still']!());
    expect(r.byHabit.nailBiting.occurrences).toHaveLength(0);
    expect(r.byHabit.nailBiting.maxDwellMs).toBe(0);
  });

  it('fast 기준값이면 머무름 1/10', () => {
    const fast = replayFixture(SYNTHETIC['synthetic/nail']!(), { fast: true });
    const occ = fast.byHabit.nailBiting.occurrences[0]!;
    expect(occ.confirmedAt - occ.startedAt).toBeLessThan(th.dwellMs.nailBiting);
  });

  it('단독 실행(step)도 같은 상태 머신을 쓴다', () => {
    const d = createNailBitingDetector(th);
    const h = createFeatureHistory(th);
    const scene = nailScene(true);
    let verdict = 'none';
    for (let t = 0; t < 5_000; t += STEP_MS) verdict = d.step(computeFeatures({ t, ...scene(t) }, h), t).verdict;
    expect(verdict).toBe('confirmed');
    expect(d.last?.reason).toBe('match');
  });
});
