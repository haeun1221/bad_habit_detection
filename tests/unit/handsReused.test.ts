// DEC-056 (lesson 007): 손 결과를 재사용한 프레임(meta.handsReused)은 새 관측이 아니다.
// - 특징 계산: 손 움직임 창(손바닥·손끝·집기 중점)에 표본을 넣지 않는다. 얼굴(머리 움직임)은 평소처럼.
// - 판정기: 손 판정 근거를 새로 만들지 않고 직전 신호를 이 프레임 시각으로 이어 간다(머무름은 흐름).
// - 표시는 공급자만 단다. 좌표가 같아도 표시가 없으면 새 관측이다.
// - 픽스처 형식과 녹화 도구가 표시를 저장한다.
import { describe, expect, it } from 'vitest';
import { timing } from '../../src/config/thresholds';
import { createHabitDetectors } from '../../src/detectors/index';
import type { ChinRestDetector } from '../../src/detectors/chinRest';
import { toFixtureFrame } from '../../src/dev/recorder/fixture';
import { computeFeatures, createFeatureHistory } from '../../src/features/index';
import { validateFixture } from '../../src/shared/fixtureFormat';
import { FIXTURE_VERSION, type Frame } from '../../src/shared/types';
import { chinRestScene, DEFAULT_FPS, frontalFace } from '../fixtures/synthetic/build';

const MS_PER_SECOND = 1000;
const STEP_MS = Math.round(MS_PER_SECOND / DEFAULT_FPS);
/** 재사용 프레임에서 얼굴만 옮기는 거리 (정규화 좌표). 손이 받침 구역에서 벗어날 만큼 크게 */
const FACE_JUMP = 0.2;

function chinFrame(i: number): Frame {
  const t = i * STEP_MS;
  const { face, hands } = chinRestScene(t);
  return { t, face, hands };
}

/** 같은 손 좌표로, 얼굴만 옮긴 프레임 (손 추론을 건너뛴 동안 머리가 움직인 경우) */
function movedFaceFrame(prev: Frame, t: number, reused: boolean): Frame {
  const face = frontalFace({ center: [0.5 + FACE_JUMP, 0.45] });
  return { t, face, hands: prev.hands, ...(reused ? { meta: { handsReused: true } } : {}) };
}

describe('DEC-056 특징 계산: 재사용 손은 움직임 창에 넣지 않는다', () => {
  it('재사용 프레임에서는 손 움직임 창 표본 수가 늘지 않고, 머리 창은 는다', () => {
    const th = timing(false);
    const history = createFeatureHistory(th);
    const frames = [0, 1, 2, 3].map(chinFrame);
    for (const f of frames) computeFeatures(f, history);
    const handBefore = history.hands.get('Left')!.count;
    const tipBefore = history.tips.get('Left')![1]!.count;
    const pinchBefore = history.pinch.get('Left')!.count;
    const headBefore = history.head.count;

    const reused = movedFaceFrame(frames[3]!, 4 * STEP_MS, true);
    const f = computeFeatures(reused, history)!;
    expect(f.handsReused).toBe(true);
    expect(history.hands.get('Left')!.count).toBe(handBefore);
    expect(history.tips.get('Left')![1]!.count).toBe(tipBefore);
    expect(history.pinch.get('Left')!.count).toBe(pinchBefore);
    expect(history.head.count).toBe(headBefore + 1);
  });

  it('얼굴만 움직이고 손 좌표가 같은 재사용 프레임이 이어져도 손끝 흩어짐·방향 전환이 생기지 않는다', () => {
    const th = timing(false);
    const fresh = createFeatureHistory(th);
    const marked = createFeatureHistory(th);
    const base = [0, 1, 2, 3].map(chinFrame);
    for (const f of base) {
      computeFeatures(f, fresh);
      computeFeatures(f, marked);
    }
    const before = computeFeatures(base[3]!, createFeatureHistory(th)); // 모양 확인용
    expect(before).not.toBeNull();
    let lastMarked = null as ReturnType<typeof computeFeatures>;
    let lastUnmarked = null as ReturnType<typeof computeFeatures>;
    // 얼굴이 좌우로 오가고 손은 그대로(재사용)
    for (let k = 0; k < 6; k++) {
      const t = (4 + k) * STEP_MS;
      const face = frontalFace({ center: [0.5 + (k % 2 === 0 ? FACE_JUMP / 4 : -FACE_JUMP / 4), 0.45] });
      lastUnmarked = computeFeatures({ t, face, hands: base[3]!.hands }, fresh);
      lastMarked = computeFeatures({ t, face, hands: base[3]!.hands, meta: { handsReused: true } }, marked);
    }
    const tipStd = (f: typeof lastMarked) => f!.hands[0]!.tipMotion[1]!.std ?? 0;
    // 표시가 없으면(새 관측으로 보면) 얼굴 기준 손끝이 크게 흔들린 것으로 보인다
    expect(tipStd(lastUnmarked)).toBeGreaterThan(th.nail.motionMax);
    // 표시가 있으면 창은 마지막 새 관측까지만 담는다
    expect(tipStd(lastMarked)).toBeLessThan(th.nail.motionMin);
  });

  it('표시가 없으면 좌표가 직전과 같아도 새 관측이다 (좌표로 추측하지 않는다)', () => {
    const th = timing(false);
    const history = createFeatureHistory(th);
    const f0 = chinFrame(0);
    computeFeatures(f0, history);
    const f = computeFeatures({ ...f0, t: STEP_MS }, history)!;
    expect(f.handsReused).toBe(false);
    expect(history.hands.get('Left')!.count).toBe(2);
  });
});

describe('DEC-056 판정기: 재사용 프레임은 직전 판정을 이어 간다', () => {
  function warmUp(fast: boolean) {
    const th = timing(fast);
    const history = createFeatureHistory(th);
    const detectors = createHabitDetectors({ thresholds: th });
    const frames: Frame[] = [];
    for (let i = 0; i < DEFAULT_FPS * 2; i++) {
      const f = chinFrame(i);
      frames.push(f);
      detectors.step(computeFeatures(f, history), f.t);
    }
    return { th, history, detectors, last: frames.at(-1)! };
  }

  it('직전이 턱 괴기 match면, 손이 받침 구역을 벗어난 것처럼 보이는 재사용 프레임에서도 match를 이어 가고 머무름이 는다', () => {
    const { history, detectors, last } = warmUp(false);
    const chin = detectors.detectors.get('chinRest') as ChinRestDetector;
    expect(chin.last?.match).toBe(true);
    const dwellBefore = chin.dwellMs;
    const t = last.t + STEP_MS;
    const out = detectors.step(computeFeatures(movedFaceFrame(last, t, true), history), t);
    expect(out[0]!.verdict).toBe('candidate');
    expect(chin.dwellMs).toBe(dwellBefore + STEP_MS);
  });

  it('같은 프레임에 표시가 없으면(새 관측) 받침이 없어 match가 아니다 (위 테스트의 대조군)', () => {
    const { history, detectors, last } = warmUp(false);
    const chin = detectors.detectors.get('chinRest') as ChinRestDetector;
    const t = last.t + STEP_MS;
    detectors.step(computeFeatures(movedFaceFrame(last, t, false), history), t);
    expect(chin.last?.match).toBe(false);
  });

  it('재사용 프레임이 이어지는 동안 머무름이 쌓여 확정까지 간다 (fast)', () => {
    const { th, history, detectors, last } = warmUp(true);
    let t = last.t;
    let verdict = '';
    for (let k = 0; t - last.t <= th.dwellMs.chinRest + STEP_MS; k++) {
      t += STEP_MS;
      // 격프레임: 재사용 프레임은 마지막 새 프레임의 손을 그대로 쓴다
      const fresh = chinFrame(Math.round(t / STEP_MS));
      const frame: Frame = k % 2 === 0 ? { ...fresh, t, meta: { handsReused: true }, hands: last.hands } : { ...fresh, t };
      verdict = detectors.step(computeFeatures(frame, history), t)[0]!.verdict;
    }
    expect(verdict).toBe('confirmed');
  });

  it('직전 프레임에 얼굴이 없었으면 재사용 프레임이라도 평소처럼 계산한다 (이어 갈 판정이 없음)', () => {
    const th = timing(false);
    const history = createFeatureHistory(th);
    const detectors = createHabitDetectors({ thresholds: th });
    detectors.step(computeFeatures({ t: 0, face: null, hands: [] }, history), 0);
    const f = chinFrame(1);
    const out = detectors.step(computeFeatures({ ...f, meta: { handsReused: true } }, history), f.t);
    const chin = detectors.detectors.get('chinRest') as ChinRestDetector;
    // 새로 계산됨: 판단 근거가 갱신되고(얼굴 없음이 아님), 움직임 표본이 없어 match는 아님
    expect(chin.last?.reason).toBe('score');
    expect(out[0]!.verdict).not.toBe('confirmed');
  });
});

describe('DEC-056 픽스처 형식과 녹화 도구', () => {
  const frame = (meta: unknown) => ({ t: 0, face: null, hands: [], meta });
  const fixture = (meta: unknown) => ({
    version: FIXTURE_VERSION,
    name: 'recorded/x',
    kind: 'recorded',
    label: { habit: null, expected: 'negative' },
    note: '',
    fps: DEFAULT_FPS,
    frames: [frame(meta)],
  });

  it('meta.handsReused는 참/거짓만 받는다', () => {
    expect(validateFixture(fixture({ handsReused: true })).ok).toBe(true);
    expect(validateFixture(fixture({ handsReused: false })).ok).toBe(true);
    const bad = validateFixture(fixture({ handsReused: 'yes' }));
    expect(bad.ok).toBe(false);
  });

  it('녹화 도구는 표시를 저장한다', () => {
    const f = chinFrame(1);
    const out = toFixtureFrame({ ...f, meta: { handsReused: true, brightness: 0.5 } }, 0);
    expect(out.meta?.handsReused).toBe(true);
    expect(toFixtureFrame(f, 0).meta).toBeUndefined();
  });
});
