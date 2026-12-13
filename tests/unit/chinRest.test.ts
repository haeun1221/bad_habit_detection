// 공통 상태 머신 + 턱 괴기 판정 (SPEC 4.3, task-03). 합성 픽스처로 머무름·끊김·손끝만·지나감을 확인한다.
import { describe, expect, it } from 'vitest';
import { thresholds, timing, type Thresholds } from '../../src/config/thresholds';
import { chinRestSignal, handSignals, isHeadSteady, maxScore, scoreOf, supportedScore } from '../../src/detectors/chinRest';
import { isLipPinchPosture } from '../../src/detectors/lipPinch';
import { distanceToLips, inSupportZone } from '../../src/features/faceZones';
import { centroid } from '../../src/features/geometry';
import { createHabitDetectors } from '../../src/detectors/index';
import { HabitStateMachine, NO_INPUT, type Signal } from '../../src/detectors/stateMachine';
import { computeFeatures, createFeatureHistory, type Features, type HandFeatures } from '../../src/features/index';
import { createHabitPipeline } from '../../src/windows/detector/habitPipeline';
import { replayFixture } from '../fixtures/replay';
import { chinRestScene, chinRestWithPhoneScene, phoneTiltScene, SYNTHETIC, type Scene } from '../fixtures/synthetic/build';

const th = thresholds as unknown as Thresholds;
const DWELL = th.dwellMs.chinRest;
const GAP = th.gapMs;
const STEP = 100;

const MATCH: Signal = { match: true, ambiguous: false, confidence: 0.8 };
const NONE: Signal = { match: false, ambiguous: false, confidence: 0 };

/** 신호 함수로 [0, endMs) 동안 STEP 간격으로 돌린다 */
function run(sm: HabitStateMachine, endMs: number, signal: (t: number) => Signal, startMs = 0) {
  const out = [];
  for (let t = startMs; t < endMs; t += STEP) out.push({ t, ...sm.step(signal(t), t) });
  return out;
}

describe('HabitStateMachine', () => {
  it('none → candidate → dwell 뒤 confirmed. since는 candidate 시작 시각', () => {
    const sm = new HabitStateMachine('chinRest', { dwellMs: DWELL, gapMs: GAP });
    const r = run(sm, DWELL + 1_000, (t) => (t < 500 ? NONE : MATCH));
    expect(r[0]!.verdict).toBe('none');
    expect(r.find((x) => x.t === 500)!.verdict).toBe('candidate');
    const firstConfirmed = r.find((x) => x.verdict === 'confirmed')!;
    expect(firstConfirmed.t).toBe(500 + DWELL);
    expect(firstConfirmed.since).toBe(500);
  });

  it('gap 이하 끊김은 같은 발생(confirmed 유지, since 같음), gap 넘으면 none', () => {
    const sm = new HabitStateMachine('chinRest', { dwellMs: DWELL, gapMs: GAP });
    const breakStart = DWELL + 1_000;
    const r = run(sm, breakStart + GAP + 3_000, (t) => (t >= breakStart && t < breakStart + GAP - STEP ? NONE : MATCH));
    expect(r.filter((x) => x.t >= DWELL).every((x) => x.verdict === 'confirmed' && x.since === 0)).toBe(true);

    const sm2 = new HabitStateMachine('chinRest', { dwellMs: DWELL, gapMs: GAP });
    const r2 = run(sm2, breakStart + GAP + 1_000, (t) => (t >= breakStart ? NONE : MATCH));
    const lastMatch = breakStart - STEP;
    expect(r2.find((x) => x.t === lastMatch + GAP)!.verdict).toBe('confirmed');
    expect(r2.find((x) => x.t === lastMatch + GAP + STEP)!.verdict).toBe('none');
  });

  it('ambiguous/입력 없음 → uncertain, 머무름 누적 정지', () => {
    const sm = new HabitStateMachine('chinRest', { dwellMs: DWELL, gapMs: GAP });
    run(sm, 3_000, () => MATCH);
    const dwellBefore = sm.dwellMs;
    const r = run(sm, 4_500, () => NO_INPUT, 3_000);
    expect(r.every((x) => x.verdict === 'uncertain')).toBe(true);
    expect(sm.dwellMs).toBe(dwellBefore);
  });
});

describe('턱 괴기 신호', () => {
  it('점수·confidence: 모든 양의 신호면 confidence 1, 손끝만이면 감점', () => {
    const c = th.chinRest;
    const all = { baseInZone: true, wristBelowChin: true, fingersUp: true, headTilt: true, moveTogether: true, tipOnly: false, pinchPosture: false };
    expect(scoreOf(all, c)).toBe(maxScore(c));
    expect(scoreOf({ ...all, tipOnly: true }, c)).toBe(maxScore(c) + c.w.tipOnly);
  });

  it('합성 턱 괴기 장면: 모든 신호가 켜지고 confidence는 0~1', () => {
    const h = createFeatureHistory(th);
    let last = chinRestSignal(null, th);
    for (let t = 0; t < 1_000; t += 50) last = chinRestSignal(computeFeatures({ t, ...chinRestScene(t) }, h), th);
    expect(last.signals).toMatchObject({ baseInZone: true, wristBelowChin: true, fingersUp: true, headTilt: true, moveTogether: true, tipOnly: false });
    expect(last.match).toBe(true);
    expect(last.supported).toBe(true);
    expect(last.confidence).toBeGreaterThan(0);
    expect(last.confidence).toBeLessThanOrEqual(1);
  });

  it('얼굴 없음 / 손 없음 → 판단 보류(입력 없음)', () => {
    expect(chinRestSignal(null, th)).toMatchObject({ ambiguous: true, match: false, reason: 'noFace' });
  });
});

/** 장면을 STEP 간격으로 endMs까지 돌리며 프레임마다 신호를 모은다 */
function signals(scene: (t: number) => Scene, endMs: number) {
  const h = createFeatureHistory(th);
  const out = [];
  for (let t = 0; t < endMs; t += STEP) out.push(chinRestSignal(computeFeatures({ t, ...scene(t) }, h), th));
  return out;
}

describe('받침 필수 (lesson 001, DEC-037)', () => {
  const c = th.chinRest;
  const noSupport = { baseInZone: false, wristBelowChin: true, fingersUp: true, headTilt: true, moveTogether: true, tipOnly: false, pinchPosture: false };

  it('받침이 없으면 점수를 scoreMatch 아래로 깎는다 (보조 신호만으로는 확정 후보가 아님)', () => {
    expect(scoreOf(noSupport, c)).toBeGreaterThanOrEqual(c.scoreMatch); // 보조 신호 4개만으로 4점
    expect(supportedScore(noSupport, c)).toBe(c.scoreMatch - 1);
    expect(supportedScore({ ...noSupport, baseInZone: true }, c)).toBe(scoreOf({ ...noSupport, baseInZone: true }, c));
  });

  it('점수 4라도 받침 없으면 확정 금지: 머리 15° 기울인 채 휴대폰 보기 15초 → match 0, 판단 보류만', () => {
    const sig = signals(phoneTiltScene, 15_000).filter((s) => s.reason === 'score');
    expect(sig.length).toBeGreaterThan(0);
    // 장면이 의도대로: 받침 외 신호가 모두 켜지고 받침은 없음
    const last = sig.at(-1)!;
    expect(last.signals).toMatchObject({ baseInZone: false, wristBelowChin: true, fingersUp: true, headTilt: true, moveTogether: true, tipOnly: false });
    expect(scoreOf(last.signals!, c)).toBeGreaterThanOrEqual(c.scoreMatch);
    expect(sig.every((s) => !s.match && s.supported === false)).toBe(true);
    expect(sig.some((s) => s.ambiguous)).toBe(true);

    const r = replayFixture(SYNTHETIC['synthetic/phone-tilt']!());
    expect(r.byHabit.chinRest.occurrences).toHaveLength(0);
    expect(r.byHabit.chinRest.maxDwellMs).toBe(0);
    expect(r.states.every((s) => s[0]!.verdict === 'none' || s[0]!.verdict === 'uncertain')).toBe(true);
  });

  it('두 손: 받침 손 + 휴대폰 손 → 받침 손으로 판정해 확정', () => {
    const sig = signals(chinRestWithPhoneScene, 1_000).at(-1)!;
    expect(sig.match).toBe(true);
    expect(sig.supported).toBe(true);
    expect(sig.handIndex).toBe(0); // 장면의 첫 손 = 턱 괴기 손
    const r = replayFixture(SYNTHETIC['synthetic/chinrest-with-phone']!()).byHabit.chinRest;
    expect(r.occurrences).toHaveLength(1);
  });

  it('두 손: 휴대폰 손만 → 확정 없음', () => {
    const phoneOnly = (t: number): Scene => {
      const s = chinRestWithPhoneScene(t);
      return { face: s.face, hands: s.hands.slice(1) };
    };
    const sig = signals(phoneOnly, 12_000).filter((s) => s.reason === 'score');
    expect(sig.every((s) => !s.match && s.supported === false)).toBe(true);
  });
});

describe('입술 집기 손은 받침이 아님 (lesson 005, DEC-053)', () => {
  /** 합성 턱 괴기 장면의 마지막 프레임 특징 (받침 손 하나, 모든 양의 신호가 켜진 상태) */
  function chinRestFeatures(): Features {
    const h = createFeatureHistory(th);
    let f: Features | null = null;
    for (let t = 0; t < 1_000; t += 50) f = computeFeatures({ t, ...chinRestScene(t) }, h);
    return f!;
  }
  /** 손의 집기 거리·중점만 바꾼 특징 (손목·MCP는 그대로 받침 구역 안) */
  function withPinch(f: Features, pinch: number, pinchMid: HandFeatures['pinchMid']): Features {
    const hand = { ...f.hands[0]!, pinch, pinchMid };
    return { ...f, hands: [hand] };
  }
  const lipCenter = (f: Features) => centroid(f.zones.lipOuter);

  it('전제: 장면의 손은 받침 구역 안에 있고 집기 자세가 아니다 → match', () => {
    const f = chinRestFeatures();
    const hand = f.hands[0]!;
    expect([hand.wrist, ...hand.mcps].some((p) => inSupportZone(p, f.zones, th))).toBe(true);
    expect(isLipPinchPosture(f, hand, th)).toBe(false);
    expect(chinRestSignal(f, th)).toMatchObject({ match: true, supported: true });
  });

  it('받침 구역 안의 손이 입술 집기 자세이면 받침이 아니다 → match 아님, supported === false', () => {
    const base = chinRestFeatures();
    const f = withPinch(base, th.lip.pinchMax, lipCenter(base));
    const hand = f.hands[0]!;
    expect([hand.wrist, ...hand.mcps].some((p) => inSupportZone(p, f.zones, th))).toBe(true);
    expect(isLipPinchPosture(f, hand, th)).toBe(true);
    const s = handSignals(f, hand, th);
    expect(s).toMatchObject({ pinchPosture: true, baseInZone: false });
    const sig = chinRestSignal(f, th);
    expect(sig.match).toBe(false);
    expect(sig.supported).toBe(false);
    expect(sig.score).toBeLessThan(th.chinRest.scoreMatch);
    expect(sig.signals?.pinchPosture).toBe(true);
  });

  it('집기 거리가 pinchMax보다 크면 기존대로 받침 → match', () => {
    const base = chinRestFeatures();
    const f = withPinch(base, th.lip.pinchMax * 2, lipCenter(base));
    const s = handSignals(f, f.hands[0]!, th);
    expect(s).toMatchObject({ pinchPosture: false, baseInZone: true });
    expect(chinRestSignal(f, th)).toMatchObject({ match: true, supported: true });
  });

  it('집기 중점이 입술 띠 밖이면 기존대로 받침 → match', () => {
    const base = chinRestFeatures();
    const outside = base.hands[0]!.wrist;
    expect(distanceToLips(outside, base.zones)).toBeGreaterThan(th.zones.lipBand);
    const f = withPinch(base, 0, outside);
    const s = handSignals(f, f.hands[0]!, th);
    expect(s).toMatchObject({ pinchPosture: false, baseInZone: true });
    expect(chinRestSignal(f, th)).toMatchObject({ match: true, supported: true });
  });
});

describe('받침 손과 함께 움직이는 머리 (lesson 006)', () => {
  const c = th.chinRest;
  /** 합성 턱 괴기 장면의 마지막 프레임에서 머리 이동과 손의 머리-손 상대 이동만 바꾼 특징 */
  function moving(headMotion: number, relMotion: number): Features {
    const h = createFeatureHistory(th);
    let f: Features | null = null;
    for (let t = 0; t < 1_000; t += 50) f = computeFeatures({ t, ...chinRestScene(t) }, h);
    return { ...f!, headMotion, hands: [{ ...f!.hands[0]!, relMotion }] };
  }
  const between = (c.maxHeadMotion + c.maxHeadMotionTogether) / 2;
  const together = c.maxRelMotion / 2;
  const apart = c.maxRelMotion * 2;

  it('전제: 함께 움직일 때의 상한은 정지 상한보다 크다', () => {
    expect(c.maxHeadMotionTogether).toBeGreaterThan(c.maxHeadMotion);
  });

  it('isHeadSteady: 정지면 참, 움직이면 moveTogether이고 상한 이하일 때만 참, 머리 이동 없음(null)은 거짓', () => {
    expect(isHeadSteady(c.maxHeadMotion, false, c)).toBe(true);
    expect(isHeadSteady(between, true, c)).toBe(true);
    expect(isHeadSteady(c.maxHeadMotionTogether, true, c)).toBe(true);
    expect(isHeadSteady(between, false, c)).toBe(false);
    expect(isHeadSteady(c.maxHeadMotionTogether * 2, true, c)).toBe(false);
    expect(isHeadSteady(null, true, c)).toBe(false);
  });

  it('머리가 움직여도 받침 손이 함께 움직이고(moveTogether) 상한 이하면 match', () => {
    const sig = chinRestSignal(moving(between, together), th);
    expect(sig.signals?.moveTogether).toBe(true);
    expect(sig.supported).toBe(true);
    expect(sig.match).toBe(true);
  });

  it('머리가 움직이고 손이 따로 움직이면(moveTogether 아님) match 아님', () => {
    const sig = chinRestSignal(moving(between, apart), th);
    expect(sig.signals?.moveTogether).toBe(false);
    expect(sig.score).toBeGreaterThanOrEqual(c.scoreMatch); // 점수는 충분해도 머리 정지 조건에서 떨어진다
    expect(sig.match).toBe(false);
  });

  it('함께 움직여도 머리 이동이 상한을 넘으면 match 아님', () => {
    const sig = chinRestSignal(moving(c.maxHeadMotionTogether * 2, together), th);
    expect(sig.signals?.moveTogether).toBe(true);
    expect(sig.match).toBe(false);
  });
});

describe('합성 픽스처 (task-03 완료 조건)', () => {
  const play = (name: string) => replayFixture(SYNTHETIC[name]!()).byHabit.chinRest;

  it('10초 이상 턱 받침 → confirmed', () => {
    const r = play('synthetic/chinrest');
    expect(r.occurrences).toHaveLength(1);
    expect(r.occurrences[0]!.confirmedAt - r.occurrences[0]!.startedAt).toBeGreaterThanOrEqual(DWELL);
    expect(r.occurrences[0]!.maxConfidence).toBeGreaterThan(0);
  });

  it('9초 턱 받침 → confirmed 아님', () => {
    expect(play('synthetic/chinrest-short').occurrences).toHaveLength(0);
  });

  it('손끝만 → none/uncertain (confirmed·candidate 없음)', () => {
    const r = replayFixture(SYNTHETIC['synthetic/fingertip']!());
    const verdicts = new Set(r.states.map((s) => s[0]!.verdict));
    expect([...verdicts].every((v) => v === 'none' || v === 'uncertain')).toBe(true);
  });

  it('2초 이하 끊김 → 같은 발생으로 확정', () => {
    const r = play('synthetic/chinrest-gap');
    expect(r.occurrences).toHaveLength(1);
    expect(r.occurrences[0]!.startedAt).toBeLessThan(1_000); // 끊김 앞 candidate 시작 시각
  });

  it('2초 넘는 끊김 → 새 발생 (6초 + 6초는 확정 아님)', () => {
    expect(play('synthetic/chinrest-long-gap').occurrences).toHaveLength(0);
  });

  it('손이 얼굴 옆을 지나감 → confirmed 아님', () => {
    expect(play('synthetic/hand-pass').occurrences).toHaveLength(0);
  });
});

describe('통합기와 ?fast=1 연결 (task-02 reviewer 주의 1)', () => {
  it('fast=true면 timing(true)의 머무름(1/10)으로 확정한다', () => {
    const fastDwell = timing(true).dwellMs.chinRest;
    expect(fastDwell).toBe(DWELL * th.fastFactor);
    const fx = SYNTHETIC['synthetic/chinrest']!();
    const pipeline = createHabitPipeline({ fast: true });
    let confirmedAt: number | null = null;
    let startedAt = 0;
    for (const frame of fx.frames) {
      const s = pipeline.step(frame).find((x) => x.habit === 'chinRest')!;
      if (s.verdict === 'confirmed' && confirmedAt === null) {
        confirmedAt = frame.t;
        startedAt = s.since;
      }
    }
    expect(confirmedAt).not.toBeNull();
    expect(confirmedAt! - startedAt).toBeGreaterThanOrEqual(fastDwell);
    expect(confirmedAt! - startedAt).toBeLessThan(fastDwell + 500);
  });

  it('출력은 항상 습관 3개, 감지 대상이 아닌 습관은 none', () => {
    const d = createHabitDetectors({ habits: ['nailBiting'] });
    const out = d.step(null, 0);
    expect(out.map((s) => s.habit)).toEqual(['chinRest', 'nailBiting', 'lipBiting']);
    // task-04: 손톱 판정기가 생겨 얼굴 없음이면 판단 보류. 대상이 아닌 턱 괴기·입술은 none 고정
    expect(out.map((s) => s.verdict)).toEqual(['none', 'uncertain', 'none']);
    expect(d.detectors.has('chinRest')).toBe(false);
  });
});
