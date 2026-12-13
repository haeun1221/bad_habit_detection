// 리포트 함수 (SPEC 10장, task-06): 감지 시간 분모, falsePositive 제외, 시간대 경계, 세션 5분 타임라인.
// 날짜는 로컬 시각 생성자로 만들어 시간대와 상관없이 같은 결과가 나오게 한다.
import { describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import {
  detectTimeByHabit,
  hourlyTimeline,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  rangeBounds,
  sessionsOnDay,
  sessionTimeline,
  summary,
} from '../../src/report/index';
import type { Habit, HabitEvent, Segment, Session } from '../../src/shared/types';

const at = (h: number, m = 0, s = 0, ms = 0, day = 13) => new Date(2026, 11, day, h, m, s, ms).getTime();

let seq = 0;
function ev(habit: Habit, startedAt: number, durationMs: number, extra: Partial<HabitEvent> = {}): HabitEvent {
  seq += 1;
  return { id: `e${seq}`, habit, startedAt, endedAt: startedAt + durationMs, durationMs, confidence: 0.9, alerted: true, ...extra };
}

function seg(startedAt: number, endedAt: number | null, habits: Habit[]): Segment {
  return { startedAt, endedAt, mode: habits.length === 3 ? 'all' : 'selected', habits };
}

function session(startedAt: number, endedAt: number | null, segments: Segment[], events: HabitEvent[]): Session {
  seq += 1;
  return { id: `s${seq}`, startedAt, endedAt, segments, events };
}

const ALL: Habit[] = ['chinRest', 'nailBiting', 'lipBiting'];

describe('detectTimeByHabit (감지 시간 분모, DEC-023)', () => {
  it('구간마다 그 구간이 감지한 습관에만 시간을 더한다', () => {
    const s = session(at(9), at(10), [seg(at(9), at(9, 30), ALL), seg(at(9, 30), at(10), ['nailBiting'])], []);
    const d = detectTimeByHabit([s], at(12));
    expect(d.chinRest).toBe(30 * MS_PER_MINUTE);
    expect(d.lipBiting).toBe(30 * MS_PER_MINUTE);
    expect(d.nailBiting).toBe(60 * MS_PER_MINUTE);
  });

  it('열린 구간은 now까지 세고, [from, to)로 자른다', () => {
    const s = session(at(23, 0, 0, 0, 12), null, [seg(at(23, 0, 0, 0, 12), null, ALL)], []);
    expect(detectTimeByHabit([s], at(1)).chinRest).toBe(2 * MS_PER_HOUR);
    expect(detectTimeByHabit([s], at(1), at(0)).chinRest).toBe(MS_PER_HOUR);
  });
});

describe('summary', () => {
  it('횟수·총 지속·1회 평균·시간당 횟수 (분모 = 그 습관의 감지 시간)', () => {
    const s = session(at(9), at(11), [seg(at(9), at(10), ALL), seg(at(10), at(11), ['chinRest'])], [
      ev('chinRest', at(9, 10), 20_000),
      ev('chinRest', at(10, 10), 40_000),
      ev('nailBiting', at(9, 20), 6_000),
    ]);
    const r = summary([s], 'today', at(12));
    expect(r.habits.chinRest).toEqual({ count: 2, totalMs: 60_000, avgMs: 30_000, detectMs: 2 * MS_PER_HOUR, perHour: 1 });
    expect(r.habits.nailBiting).toMatchObject({ count: 1, totalMs: 6_000, avgMs: 6_000, detectMs: MS_PER_HOUR, perHour: 1 });
    expect(r.habits.lipBiting).toEqual({ count: 0, totalMs: 0, avgMs: 0, detectMs: MS_PER_HOUR, perHour: 0 });
  });

  it('감지하지 않은 습관은 시간당 횟수가 null', () => {
    const s = session(at(9), at(10), [seg(at(9), at(10), ['nailBiting'])], []);
    expect(summary([s], 'today', at(12)).habits.chinRest.perHour).toBeNull();
  });

  it('falsePositive 이벤트는 횟수·지속에서 빠진다', () => {
    const s = session(at(9), at(10), [seg(at(9), at(10), ALL)], [
      ev('lipBiting', at(9, 1), 5_000),
      ev('lipBiting', at(9, 2), 7_000, { falsePositive: true }),
    ]);
    const r = summary([s], 'today', at(12));
    expect(r.habits.lipBiting).toMatchObject({ count: 1, totalMs: 5_000, avgMs: 5_000 });
  });

  it('진행 중 이벤트는 now까지 지속으로 센다', () => {
    const s = session(at(9), null, [seg(at(9), null, ALL)], [ev('chinRest', at(9, 59), 10_000, { endedAt: null })]);
    expect(summary([s], 'today', at(10)).habits.chinRest).toMatchObject({ count: 1, totalMs: MS_PER_MINUTE });
  });

  it('오늘 / 최근 7일 기간: 7일은 오늘 포함 7개 날짜', () => {
    const now = at(12);
    expect(rangeBounds('today', now)).toEqual({ from: at(0), to: now });
    expect(rangeBounds('7d', now).from).toBe(at(0, 0, 0, 0, 13 - (thresholds.report.weekDays - 1)));
    const old = session(at(9, 0, 0, 0, 6), at(10, 0, 0, 0, 6), [seg(at(9, 0, 0, 0, 6), at(10, 0, 0, 0, 6), ALL)], [ev('nailBiting', at(9, 5, 0, 0, 6), 1_000)]);
    const inWeek = session(at(9, 0, 0, 0, 7), at(10, 0, 0, 0, 7), [seg(at(9, 0, 0, 0, 7), at(10, 0, 0, 0, 7), ALL)], [ev('nailBiting', at(9, 5, 0, 0, 7), 1_000)]);
    expect(summary([old, inWeek], '7d', now).habits.nailBiting.count).toBe(1);
    expect(summary([old, inWeek], '7d', now).habits.nailBiting.detectMs).toBe(MS_PER_HOUR);
    expect(summary([old, inWeek], 'today', now).habits.nailBiting.count).toBe(0);
  });
});

describe('hourlyTimeline (시간대 경계)', () => {
  it('0~23시 24칸, 이벤트 시작 시각의 시(hour)에 센다', () => {
    const s = session(at(0), at(23, 59), [seg(at(0), at(23, 59), ALL)], [
      ev('chinRest', at(9, 59, 59, 999), 1_000),
      ev('chinRest', at(10), 1_000),
      ev('nailBiting', at(0), 1_000),
      ev('lipBiting', at(23, 59, 59, 999), 1_000),
      ev('lipBiting', at(15), 1_000, { falsePositive: true }),
    ]);
    const h = hourlyTimeline([s], at(12));
    expect(h).toHaveLength(24);
    expect(h[9]).toMatchObject({ hour: 9, chinRest: 1 });
    expect(h[10]).toMatchObject({ hour: 10, chinRest: 1 });
    expect(h[0]!.nailBiting).toBe(1);
    expect(h[23]!.lipBiting).toBe(1);
    expect(h[15]!.lipBiting).toBe(0);
  });

  it('다른 날 이벤트는 넣지 않는다 (전날 23:59, 다음 날 00:00)', () => {
    const s = session(at(23, 0, 0, 0, 12), at(1, 0, 0, 0, 14), [], [
      ev('chinRest', at(23, 59, 59, 999, 12), 1_000),
      ev('chinRest', at(0, 0, 0, 0, 14), 1_000),
      ev('chinRest', at(0, 0, 0, 0, 13), 1_000),
    ]);
    const h = hourlyTimeline([s], at(12));
    expect(h.reduce((n, b) => n + b.chinRest, 0)).toBe(1);
    expect(h[0]!.chinRest).toBe(1);
  });
});

describe('sessionTimeline (세션 5분 단위)', () => {
  const size = thresholds.report.sessionBucketMinutes * MS_PER_MINUTE;

  it('세션 시작부터 5분 칸, 경계(정확히 5분)는 다음 칸', () => {
    const start = at(9);
    const s = session(start, start + 12 * MS_PER_MINUTE, [seg(start, start + 12 * MS_PER_MINUTE, ALL)], [
      ev('chinRest', start + size - 1, 1_000),
      ev('chinRest', start + size, 1_000),
      ev('nailBiting', start + 2 * size + 1, 1_000),
      ev('nailBiting', start + 2 * size + 2, 1_000, { falsePositive: true }),
    ]);
    const tl = sessionTimeline(s, at(12));
    expect(tl).toHaveLength(3);
    expect(tl.map((b) => b.chinRest)).toEqual([1, 1, 0]);
    expect(tl.map((b) => b.nailBiting)).toEqual([0, 0, 1]);
    expect(tl[1]!.startAt).toBe(start + size);
  });

  it('진행 중 세션은 now까지, 짧아도 1칸', () => {
    const start = at(9);
    expect(sessionTimeline(session(start, null, [], []), start + size + 1)).toHaveLength(2);
    expect(sessionTimeline(session(start, start, [], []), at(12))).toHaveLength(1);
  });

  it('sessionsOnDay: 그날 시작한 세션만, 최근 것 먼저', () => {
    const a = session(at(9), at(10), [], []);
    const b = session(at(11), at(12), [], []);
    const other = session(at(9, 0, 0, 0, 12), at(10, 0, 0, 0, 12), [], []);
    expect(sessionsOnDay([a, other, b], at(13)).map((s) => s.id)).toEqual([b.id, a.id]);
  });
});
