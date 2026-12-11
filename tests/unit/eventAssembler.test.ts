// 이벤트 조립 (SPEC 4.4, NFR-03, DEC-039): 확정 구간만 발생, 시작 = candidate 시작, gap 뒤 종료, 병합, 발생 단위 최대 확신도.
import { describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import { HabitStateMachine, type Signal } from '../../src/detectors/stateMachine';
import { createAlertPolicy } from '../../src/session/alertPolicy.pure';
import { createEventAssembler, type AssemblerOutput } from '../../src/session/eventAssembler.pure';
import type { Habit, HabitState, Verdict } from '../../src/shared/types';

const GAP = thresholds.gapMs;
const EPOCH0 = 1_700_000_000_000;
const STEP = 100;

function makeAssembler(decideAlert?: (h: Habit, now: number) => boolean) {
  let n = 0;
  return createEventAssembler({
    gapMs: GAP,
    toEpoch: (t) => EPOCH0 + t,
    newId: (habit) => `${habit}-${++n}`,
    decideAlert,
  });
}

function st(habit: Habit, verdict: Verdict, since: number, confidence = 0.5): HabitState {
  return { habit, verdict, since, confidence };
}

const none = (habit: Habit, t: number) => st(habit, 'none', t, 0);

describe('eventAssembler', () => {
  it('candidate·uncertain만 있고 확정되지 않으면 발생을 만들지 않는다', () => {
    const a = makeAssembler();
    const out: AssemblerOutput[] = [];
    for (let t = 0; t <= 5_000; t += STEP) out.push(...a.step([st('chinRest', t < 3_000 ? 'candidate' : 'uncertain', 0)], t));
    out.push(...a.step([none('chinRest', 5_100)], 5_100));
    expect(out).toEqual([]);
    expect(a.flush()).toEqual([]);
  });

  it('확정 진입에서 start(시작 = candidate 시작), confirmed가 아니게 되면 end(끝 = 그 프레임 − gap, 마지막 confirmed 프레임 이하)', () => {
    const a = makeAssembler();
    const out: AssemblerOutput[] = [];
    out.push(...a.step([st('nailBiting', 'candidate', 1_000)], 1_000));
    out.push(...a.step([st('nailBiting', 'confirmed', 1_000, 0.6)], 4_000));
    expect(out).toHaveLength(1);
    expect(out[0]!.kind).toBe('start');
    expect(out[0]!.event).toMatchObject({ habit: 'nailBiting', startedAt: EPOCH0 + 1_000, endedAt: null, durationMs: 3_000, confidence: 0.6, alerted: true });
    // 확정 유지(판정기가 gap 동안 confirmed 유지) → 8_000에서 none
    for (let t = 4_100; t <= 7_900; t += STEP) expect(a.step([st('nailBiting', 'confirmed', 1_000, 0.4)], t)).toEqual([]);
    const end = a.step([none('nailBiting', 8_000)], 8_000);
    expect(end).toHaveLength(1);
    expect(end[0]!.kind).toBe('end');
    expect(end[0]!.event.id).toBe(out[0]!.event.id);
    expect(end[0]!.event.endedAt).toBe(EPOCH0 + 8_000 - GAP);
    expect(end[0]!.event.durationMs).toBe(8_000 - GAP - 1_000);
  });

  it('끝 시각은 마지막 confirmed 프레임보다 늦지 않다 (프레임이 끊겨 늦게 온 경우)', () => {
    const a = makeAssembler();
    a.step([st('chinRest', 'confirmed', 0)], 10_000);
    const end = a.step([none('chinRest', 30_000)], 30_000);
    expect(end[0]!.event.endedAt).toBe(EPOCH0 + 10_000);
    const b = makeAssembler();
    b.step([st('chinRest', 'confirmed', 0)], 10_000);
    const end2 = b.step([st('chinRest', 'uncertain', 10_500)], 10_500);
    expect(end2[0]!.event.endedAt).toBe(EPOCH0 + 10_500 - GAP);
    expect(end2[0]!.event.endedAt).toBeGreaterThanOrEqual(end2[0]!.event.startedAt);
  });

  it('발생 단위 확신도 = confirmed 프레임 확신도의 최대 (확정 전 candidate 순간값은 넣지 않는다, DEC-039)', () => {
    const a = makeAssembler();
    a.step([st('chinRest', 'candidate', 0, 1.0)], 0); // 확정 전 순간값 1.0은 무시
    a.step([st('chinRest', 'confirmed', 0, 0.3)], 10_000);
    a.step([st('chinRest', 'confirmed', 0, 0.7)], 10_100);
    a.step([st('chinRest', 'confirmed', 0, 0.5)], 10_200);
    const end = a.step([none('chinRest', 12_300)], 12_300);
    expect(end[0]!.event.confidence).toBe(0.7);
  });

  it('gap 이하로 다시 확정되면 같은 발생으로 병합(resume), gap 넘으면 새 발생', () => {
    const a = makeAssembler();
    a.step([st('lipBiting', 'confirmed', 0, 0.4)], 3_000);
    const end = a.step([none('lipBiting', 5_100)], 5_100); // 끝 = 3_100 - ... → min(3_000, 3_100) = 3_000
    expect(end[0]!.event.endedAt).toBe(EPOCH0 + 3_000);
    // candidate 시작이 끝 + gap 이하 → 병합
    const resumed = a.step([st('lipBiting', 'confirmed', 3_000 + GAP, 0.9)], 8_000);
    expect(resumed).toHaveLength(1);
    expect(resumed[0]!.kind).toBe('resume');
    expect(resumed[0]!.event.id).toBe(end[0]!.event.id);
    expect(resumed[0]!.event).toMatchObject({ startedAt: EPOCH0, endedAt: null, confidence: 0.9 });
    const end2 = a.step([none('lipBiting', 10_100)], 10_100);
    expect(end2[0]!.event).toMatchObject({ id: end[0]!.event.id, startedAt: EPOCH0, endedAt: EPOCH0 + 8_000, durationMs: 8_000 });
    // gap 넘게 떨어져 시작하면 새 발생
    const fresh = a.step([st('lipBiting', 'confirmed', 8_000 + GAP + 1, 0.5)], 13_000);
    expect(fresh[0]!.kind).toBe('start');
    expect(fresh[0]!.event.id).not.toBe(end[0]!.event.id);
  });

  it('습관마다 따로 조립한다', () => {
    const a = makeAssembler();
    const out = a.step([st('chinRest', 'confirmed', 0), st('nailBiting', 'confirmed', 500), none('lipBiting', 0)], 1_000);
    expect(out.map((o) => [o.kind, o.event.habit])).toEqual([
      ['start', 'chinRest'],
      ['start', 'nailBiting'],
    ]);
    const end = a.step([none('chinRest', 4_000), st('nailBiting', 'confirmed', 500), none('lipBiting', 0)], 4_000);
    expect(end.map((o) => [o.kind, o.event.habit])).toEqual([['end', 'chinRest']]);
    expect(a.openEvents().map((e) => e.habit)).toEqual(['nailBiting']);
  });

  it('flush는 열린 발생을 마지막 confirmed 프레임에서 닫는다 (정지)', () => {
    const a = makeAssembler();
    a.step([st('chinRest', 'confirmed', 0)], 10_000);
    a.step([st('chinRest', 'confirmed', 0)], 11_000);
    const out = a.flush();
    expect(out).toHaveLength(1);
    expect(out[0]!.event).toMatchObject({ endedAt: EPOCH0 + 11_000, durationMs: 11_000 });
    expect(a.openEvents()).toEqual([]);
  });

  it('alertPolicy와 같이: 쿨다운 안의 새 발생은 alerted=false로 기록된다', () => {
    const policy = createAlertPolicy(thresholds.alert.cooldownMs);
    const a = makeAssembler((h, now) => policy.decide(h, now));
    const first = a.step([st('nailBiting', 'confirmed', 0)], 3_000);
    a.step([none('nailBiting', 10_000)], 10_000);
    const second = a.step([st('nailBiting', 'confirmed', 20_000)], 23_000);
    a.step([none('nailBiting', 30_000)], 30_000);
    const third = a.step([st('nailBiting', 'confirmed', 60_000)], 63_000 + 1);
    expect([first[0]!.event.alerted, second[0]!.event.alerted, third[0]!.event.alerted]).toEqual([true, false, true]);
  });

  it('판정기(HabitStateMachine) 출력에 연결: gap 이하 끊김은 하나의 발생, gap 넘는 끊김 뒤 다시 확정되면 두 번째 발생', () => {
    const timing = { dwellMs: thresholds.dwellMs.nailBiting, gapMs: GAP };
    const sm = new HabitStateMachine('nailBiting', timing);
    const a = makeAssembler();
    const match: Signal = { match: true, ambiguous: false, confidence: 0.8 };
    const miss: Signal = { match: false, ambiguous: false, confidence: 0 };
    const out: AssemblerOutput[] = [];
    // 0~5s match, 5~6.5s 끊김(gap 이하), 6.5~8s match, 그 뒤 4s 끊김, 12~16s match, 그 뒤 끊김
    for (let t = 0; t <= 22_000; t += STEP) {
      const on = t <= 5_000 || (t >= 6_500 && t <= 8_000) || (t >= 12_000 && t <= 16_000);
      out.push(...a.step([sm.step(on ? match : miss, t)], t));
    }
    expect(out.map((o) => o.kind)).toEqual(['start', 'end', 'start', 'end']);
    const [s1, e1, s2, e2] = out.map((o) => o.event);
    expect(s1!.startedAt).toBe(EPOCH0);
    expect(e1!.endedAt).toBeGreaterThanOrEqual(EPOCH0 + 8_000);
    expect(e1!.endedAt).toBeLessThanOrEqual(EPOCH0 + 8_000 + STEP);
    expect(s2!.startedAt).toBe(EPOCH0 + 12_000);
    expect(e2!.endedAt).toBeGreaterThanOrEqual(EPOCH0 + 16_000);
    expect(e2!.endedAt).toBeLessThanOrEqual(EPOCH0 + 16_000 + STEP);
    expect(e1!.confidence).toBe(0.8);
  });
});
