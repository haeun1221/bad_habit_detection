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
/** 합성 얼굴 너비 (정규화 x, tests/fixtures/synthetic/build.ts DEFAULT_FACE.width) */
const FACE_WIDTH_NORM = 0.3;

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

// DEC-058 (lesson 008): 같은 손을 MediaPipe가 한 번 더 잡으면(유령 손, handedness 같음) 첫 번째 손만 쓴다.
// 보정기·움직임 창이 handedness로 손을 찾아, 중복 손은 같은 검지 끝을 두 번 세게 만들었다(nail-05 multiTip).
describe('같은 쪽 손 중복 (DEC-058, lesson 008)', () => {
  /** 장면의 손을 조금 옮긴 복사본(유령 손)을 뒤에 붙인다. 손끝은 여전히 입 안 */
  function withGhost(scene: (t: number) => Scene, handedness?: 'Left' | 'Right') {
    return (t: number): Scene => {
      const s = scene(t);
      const real = s.hands[0]!;
      const ghost = { handedness: handedness ?? real.handedness, landmarks: real.landmarks.map(([x, y, z]) => [x + 0.002, y + 0.002, z] as [number, number, number]) };
      return { ...s, hands: [real, ghost] };
    };
  }

  it('handedness가 같은 손 둘 → 특징의 손은 하나, 손톱은 multiTip이 아니라 match', () => {
    const scene = withGhost(nailScene(true));
    const h = createFeatureHistory(th);
    let f = computeFeatures({ t: 0, ...scene(0) }, h);
    for (let t = STEP_MS; t < 2_000; t += STEP_MS) f = computeFeatures({ t, ...scene(t) }, h);
    expect(f!.hands).toHaveLength(1);
    const s = nailSignal(f, th);
    expect(s.reason).toBe('match');
    expect(s.tipsInMouth).toBe(1);
  });

  it('유령 손이 있어도 손끝 움직임 값은 손 하나일 때와 같다 (같은 표본을 두 번 넣지 않음)', () => {
    const one = createFeatureHistory(th);
    const two = createFeatureHistory(th);
    const base = nailScene(true);
    const ghost = withGhost(base);
    let a = null;
    let b = null;
    for (let t = 0; t < 2_000; t += STEP_MS) {
      a = computeFeatures({ t, ...base(t) }, one);
      b = computeFeatures({ t, ...ghost(t) }, two);
    }
    expect(b!.hands[0]!.tipMotion).toEqual(a!.hands[0]!.tipMotion);
    expect(b!.hands[0]!.tips).toEqual(a!.hands[0]!.tips);
  });

  it('실측과 비슷한 유령 손(손목 약 0.4, 검지 끝 약 0.05 떨어짐, 손이 더 작음)도 첫 번째 손만 쓴다 (nail-05 7.1~13.8s)', () => {
    const base = nailScene(true);
    // 첫 손을 검지 끝을 중심으로 돌리고(GHOST_TURN_RAD) 줄인(GHOST_SHRINK) 복사본을 검지 끝 0.05 옆에 둔다.
    // 손목이 검지 끝 둘레로 돌아가 약 0.4 떨어지고 손이 더 작아진다(nail-05 실측: 손목 0.43, 검지 끝 0.055, 크기 0.35 vs 0.47)
    const GHOST_SHRINK = 0.75;
    const GHOST_TURN_RAD = Math.PI / 4;
    const IMAGE_ASPECT = th.camera.width / th.camera.height;
    const scene = (t: number): Scene => {
      const s = base(t);
      const real = s.hands[0]!;
      const tip = real.landmarks[8]!;
      const cos = Math.cos(GHOST_TURN_RAD) * GHOST_SHRINK;
      const sin = Math.sin(GHOST_TURN_RAD) * GHOST_SHRINK;
      const shift = 0.05 * FACE_WIDTH_NORM;
      const ghost = {
        handedness: real.handedness,
        landmarks: real.landmarks.map(([x, y, z]) => {
          const dx = (x - tip[0]) * IMAGE_ASPECT;
          const dy = y - tip[1];
          return [tip[0] + (dx * cos - dy * sin) / IMAGE_ASPECT + shift, tip[1] + dx * sin + dy * cos, z] as [number, number, number];
        }),
      };
      return { ...s, hands: [real, ghost] };
    };
    // 장면 확인: 보정 없이 두 손을 따로 재면 실측과 비슷하다
    const raw = scene(0);
    const one = (hi: number) => computeFeatures({ t: 0, face: raw.face, hands: [raw.hands[hi]!] }, createFeatureHistory(th, 'none'))!.hands[0]!;
    const [a, b] = [one(0), one(1)];
    const dist = (p: [number, number], q: [number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    expect(dist(a.tips[1]! as [number, number], b.tips[1]! as [number, number])).toBeGreaterThan(0.03);
    expect(dist(a.tips[1]! as [number, number], b.tips[1]! as [number, number])).toBeLessThan(0.08);
    expect(dist(a.wrist as [number, number], b.wrist as [number, number])).toBeGreaterThan(0.3);
    expect(dist(a.wrist as [number, number], b.wrist as [number, number])).toBeLessThan(0.5);
    expect(b.size).toBeLessThan(a.size);
    const s = lastSignal(scene, 2_000);
    expect(s.reason).toBe('match');
    expect(s.tipsInMouth).toBe(1);
  });

  it('handedness가 다른 두 손은 그대로 둘이다 (손끝 둘이 입 안이면 multiTip 보류)', () => {
    const real = nailScene(true)(0).hands[0]!;
    const other = real.handedness === 'Right' ? 'Left' : 'Right';
    const s = lastSignal(withGhost(nailScene(true), other), 2_000);
    expect(s.reason).toBe('multiTip');
    expect(s.tipsInMouth).toBe(2);
  });
});
