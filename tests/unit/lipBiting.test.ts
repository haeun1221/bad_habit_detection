// 입술 깨물기/뜯기 판정 (SPEC 4.3, DEC-006, DEC-010, task-04): (a) 손 없음 + blendshape, (b) 집기 + lipOutline + 반복, 말하는 중이면 보류.
import { describe, expect, it } from 'vitest';
import { thresholds, type Thresholds } from '../../src/config/thresholds';
import { lipBlendshape, lipSignal, type LipDetail } from '../../src/detectors/lipBiting';
import { innerMouthDepth } from '../../src/features/faceZones';
import { computeFeatures, createFeatureHistory, type Features } from '../../src/features/index';
import { MouthActivityWindow, mouthActivity } from '../../src/features/mouthActivity';
import { replayFixture } from '../fixtures/replay';
import { faceOnlyScene as faceOnly, fingertipScene, frontalFace, lipPinchScene, lipPinchTalkingScene, lipRollScene, pinchWithOtherHandScene, SYNTHETIC, type Scene } from '../fixtures/synthetic/build';

const th = thresholds as unknown as Thresholds;
const STEP_MS = 50;

/** (a) 손 없이 깨물기를 켠 기준값 (DEC-038: MVP는 꺼져 있다. 코드가 남아 있으므로 켜서도 확인한다) */
const thNoHandOn: Thresholds = { ...th, lip: { ...th.lip, noHandEnabled: true } };

function lastSignal(scene: (t: number) => Scene, endMs: number, use: Thresholds = th): LipDetail {
  const h = createFeatureHistory(use);
  let last = lipSignal(null, use);
  for (let t = 0; t < endMs; t += STEP_MS) last = lipSignal(computeFeatures({ t, ...scene(t) }, h), use);
  return last;
}

describe('말하는 중 (mouthActivity)', () => {
  it('최근 1초 jawOpen 표준편차 ≥ jawOpenStdMin이면 talking, 표본 부족이면 아님', () => {
    const w = new MouthActivityWindow(th.talking.windowMs);
    expect(mouthActivity(w, 0, { jawOpen: 0 }, th)).toEqual({ jawOpenStd: null, talking: false });
    let a = mouthActivity(w, 100, { jawOpen: 0 }, th);
    for (let t = 200; t <= 1_000; t += 100) a = mouthActivity(w, t, { jawOpen: t % 200 === 0 ? 0.5 : 0 }, th);
    expect(a.talking).toBe(true);
    const still = new MouthActivityWindow(th.talking.windowMs);
    for (let t = 0; t <= 1_000; t += 100) a = mouthActivity(still, t, { jawOpen: 0.3 }, th);
    expect(a.jawOpenStd).toBeCloseTo(0);
    expect(a.talking).toBe(false);
  });

  it('얼굴이 사라지면 기록을 비운다', () => {
    const h = createFeatureHistory(th);
    computeFeatures({ t: 0, face: frontalFace({ blendshapes: { jawOpen: 0.5 } }), hands: [] }, h);
    computeFeatures({ t: 50, face: null, hands: [] }, h);
    const f = computeFeatures({ t: 100, face: frontalFace(), hands: [] }, h)!;
    expect(f.mouth.jawOpenStd).toBeNull();
  });
});

describe('입술 신호', () => {
  it('blendshape 값 = max(mouthRollLower, mouthRollUpper, 평균 mouthPress)', () => {
    expect(lipBlendshape({ mouthRollLower: 0.2, mouthRollUpper: 0.1, mouthPressLeft: 0.6, mouthPressRight: 0.4 })).toBeCloseTo(0.5);
    expect(lipBlendshape({})).toBe(0);
  });

  it('(a) MVP 기본값(DEC-038): 손 없이 말아 넣기는 꺼져 있어 match·확신도 없음, blendshape 값은 개발 표시용으로 낸다', () => {
    expect(th.lip.noHandEnabled).toBe(false);
    const s = lastSignal(lipRollScene(false), 1_000);
    expect(s).toMatchObject({ match: false, mode: null, noHandEnabled: false, confidence: 0 });
    expect(s.blendshape).toBeGreaterThanOrEqual(th.lip.blendshapeMin);
  });

  it('(a) 스위치를 켜면: 손 없이 말아 넣기 → match (blendshape), confidence 0~1', () => {
    const s = lastSignal(lipRollScene(false), 1_000, thNoHandOn);
    expect(s).toMatchObject({ match: true, mode: 'blendshape', handNearMouth: false, talking: false });
    expect(s.confidence).toBeGreaterThan(0);
    expect(s.confidence).toBeLessThanOrEqual(1);
  });

  it('(a) 입 근처에 손이 있으면 blendshape만으로는 match 아님', () => {
    const roll = lipRollScene(false);
    const touch = fingertipScene;
    const s = lastSignal((t) => ({ face: roll(t).face, hands: touch(t).hands }), 1_000, thNoHandOn);
    expect(s.handNearMouth).toBe(true);
    expect(s.mode).toBeNull();
    expect(s.match).toBe(false);
  });

  it('(b) 엄지·검지 집기가 입술 윤곽 근처에서 작게 반복 → match (pinch)', () => {
    const s = lastSignal(lipPinchScene, 2_000);
    expect(s.pinch).toBeLessThanOrEqual(th.lip.pinchMax);
    expect(s).toMatchObject({ match: true, mode: 'pinch' });
    expect(s.confidence).toBeGreaterThan(0);
    expect(s.confidence).toBeLessThanOrEqual(1);
  });

  it('(b) 손끝만 입술에 대기(집기 아님) → match 아님', () => {
    const s = lastSignal(fingertipScene, 2_000);
    expect(s.pinch).toBeGreaterThan(th.lip.pinchMax);
    expect(s.match).toBe(false);
  });

  it('말하는 중이면 (b) 집기도 match 아님, 판단 보류, confidence 0', () => {
    const s = lastSignal(lipPinchTalkingScene, 2_000);
    expect(s.pinch).toBeLessThanOrEqual(th.lip.pinchMax);
    expect(s).toMatchObject({ reason: 'talking', match: false, ambiguous: true, confidence: 0, talking: true });
  });

  it('말하는 중이면 (a)를 켜도 match 아님', () => {
    const s = lastSignal(lipRollScene(true), 2_000, thNoHandOn);
    expect(s).toMatchObject({ reason: 'talking', match: false, ambiguous: true, confidence: 0, talking: true });
  });

  it('(a) 꺼짐(MVP 기본값) + 얼굴만 있고 손 없음 → 입력 없음(noHand), 판정기는 판단 보류 (FR-07)', () => {
    const s = lastSignal(lipRollScene(false), 1_000);
    expect(s).toMatchObject({ reason: 'noHand', match: false, ambiguous: true, confidence: 0, noHandEnabled: false });
    const r = replayFixture(SYNTHETIC['synthetic/neutral']!());
    expect(r.states.at(-1)![2]!.verdict).toBe('uncertain');
    expect(r.byHabit.lipBiting.noInputFrames).toBe(r.fixture.frames.length);
    expect(r.byHabit.lipBiting.ambiguousFrames).toBe(0);
    expect(r.byHabit.lipBiting.occurrences).toHaveLength(0);
  });

  it('(a) 켜짐 + 손 없음 → 입력 없음이 아니라 (a)로 판정한다 (기존 동작)', () => {
    const s = lastSignal(faceOnly, 1_000, thNoHandOn);
    expect(s).toMatchObject({ reason: 'none', match: false, ambiguous: false });
  });

  it('얼굴 없음 → 입력 없음(판단 보류)', () => {
    expect(lipSignal(null, th)).toMatchObject({ reason: 'noFace', match: false, ambiguous: true, confidence: 0 });
  });
});

describe('입술 판정기 (합성 픽스처)', () => {
  it.each([
    ['synthetic/lip-pinch', th],
    ['synthetic/lip-roll', thNoHandOn],
  ] as const)('%s: 3초 머무름 뒤 확정, 다른 습관은 확정 없음 (lip-roll은 (a)를 켰을 때)', (name, use) => {
    const r = replayFixture(SYNTHETIC[name]!(), { thresholds: use });
    const occ = r.byHabit.lipBiting.occurrences;
    expect(occ).toHaveLength(1);
    expect(occ[0]!.confirmedAt - occ[0]!.startedAt).toBeGreaterThanOrEqual(th.dwellMs.lipBiting);
    expect(r.byHabit.nailBiting.occurrences).toHaveLength(0);
    expect(r.byHabit.chinRest.occurrences).toHaveLength(0);
  });

  it('synthetic/lip-roll: MVP 기본값이면 어떤 습관으로도 확정 없음 (범위 밖 양성, DEC-038)', () => {
    const r = replayFixture(SYNTHETIC['synthetic/lip-roll']!());
    for (const h of ['chinRest', 'nailBiting', 'lipBiting'] as const) expect(r.byHabit[h].occurrences, h).toHaveLength(0);
  });

  it('synthetic/lip-pinch-talking: 집기 반복 + 말하는 중 → 입술 확정 없음, 판단 보류 프레임 있음', () => {
    const r = replayFixture(SYNTHETIC['synthetic/lip-pinch-talking']!());
    expect(r.byHabit.lipBiting.occurrences).toHaveLength(0);
    expect(r.byHabit.lipBiting.ambiguousFrames).toBeGreaterThan(0);
    expect(r.states.some((s) => s[2]!.verdict === 'uncertain')).toBe(true);
  });

  it('synthetic/lip-roll-talking: (a)를 켜도 말하는 중이라 입술 확정 없음', () => {
    const r = replayFixture(SYNTHETIC['synthetic/lip-roll-talking']!(), { thresholds: thNoHandOn });
    expect(r.byHabit.lipBiting.occurrences).toHaveLength(0);
    expect(r.byHabit.lipBiting.ambiguousFrames).toBeGreaterThan(0);
  });
});

// DEC-059 (lesson 008): 집기 보류 조건은 집는 손(match인 손)의 검지 끝 깊이만 본다.
describe('집는 검지 끝 깊이 (DEC-059)', () => {
  const margin = th.zones.boundaryMargin;

  /** 장면을 돌리고 마지막 특징과 신호를 돌려준다 */
  function lastOf(scene: (t: number) => Scene, endMs: number): { f: Features; s: LipDetail } {
    const h = createFeatureHistory(th);
    let f: Features | null = null;
    for (let t = 0; t < endMs; t += STEP_MS) f = computeFeatures({ t, ...scene(t) }, h);
    return { f: f!, s: lipSignal(f, th) };
  }

  it('pinchIndexDepth는 집는 손(best)의 검지 끝 깊이다. 검지가 선 근처면 pinchIndexNearInnerLine', () => {
    const { f, s } = lastOf(pinchWithOtherHandScene({ indexDepth: -margin / 2, thumbDepth: -5 * margin, otherTipDepth: -6 * margin, moving: true }), 2_000);
    expect(f.hands).toHaveLength(2);
    expect(s.match).toBe(true);
    expect(s.handIndex).toBe(0);
    expect(s.pinchIndexDepth).toBe(innerMouthDepth(f.hands[0]!.tips[1]!, f.zones));
    expect(s.pinchIndexNearInnerLine).toBe(true);
  });

  it('다른 손의 손끝이 안쪽 입술선 근처여도(−0.75 × boundaryMargin) 집는 검지가 멀면 근처 아님', () => {
    const { f, s } = lastOf(pinchWithOtherHandScene({ indexDepth: -2 * margin, thumbDepth: -5 * margin, otherTipDepth: -0.75 * margin, moving: true }), 2_000);
    // 장면 확인: 다른 손(왼손) 중지 끝은 선 근처, 집는 손 검지 끝은 선 바깥 멀리
    expect(innerMouthDepth(f.hands[1]!.tips[2]!, f.zones)).toBeGreaterThanOrEqual(-margin);
    expect(s.match).toBe(true);
    expect(s.handIndex).toBe(0);
    expect(s.pinchIndexDepth!).toBeLessThan(-margin);
    expect(s.pinchIndexNearInnerLine).toBe(false);
  });
});
