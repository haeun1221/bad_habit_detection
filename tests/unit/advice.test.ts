// 해결 방법 제안 (SPEC 10장, FR-17, DEC-013, DEC-025, NFR-15~17, task-07).
// 최소 조건 경계(9분/10분, 2회/3회), 상위 습관 30% 규칙, 직전 세션 4분/5분, 0회, 시간대 문장.
// 날짜는 로컬 시각 생성자로 만들어 시간대와 상관없이 같은 결과가 나오게 한다. 기준값은 thresholds에서 읽는다.
import { describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import { adviceText, hourRangeLabel } from '../../src/content/advice';
import { buildAdvice, MS_PER_MINUTE, peakHour, summary, topHabits, trend } from '../../src/report/index';
import type { Habit, HabitEvent, Session } from '../../src/shared/types';

const R = thresholds.report;
const at = (h: number, m = 0, s = 0, day = 13) => new Date(2026, 11, day, h, m, s).getTime();
const NOW = at(23);
const ALL: Habit[] = ['chinRest', 'nailBiting', 'lipBiting'];

let seq = 0;
function ev(habit: Habit, startedAt: number, durationMs = 5_000, extra: Partial<HabitEvent> = {}): HabitEvent {
  seq += 1;
  return { id: `e${seq}`, habit, startedAt, endedAt: startedAt + durationMs, durationMs, confidence: 0.9, alerted: true, ...extra };
}

/** start부터 minutes분 동안 ALL을 감지한 끝난 세션 */
function session(start: number, minutes: number, events: HabitEvent[], habits: Habit[] = ALL): Session {
  seq += 1;
  const end = start + minutes * MS_PER_MINUTE;
  return { id: `s${seq}`, startedAt: start, endedAt: end, segments: [{ startedAt: start, endedAt: end, mode: 'all', habits }], events };
}

/** start부터 1분 간격으로 n개 */
function many(habit: Habit, start: number, n: number, durationMs = 5_000): HabitEvent[] {
  return Array.from({ length: n }, (_, i) => ev(habit, start + i * MS_PER_MINUTE, durationMs));
}

describe('맞춤 제안 최소 조건 (NFR-15: 감지 10분 그리고 3회)', () => {
  const min = R.minDetectMinutes;
  const cnt = R.minCount;

  it(`감지 ${min - 1}분 · ${cnt}회 → 일반 제안 + "기록이 조금 더 쌓이면"`, () => {
    const [item] = buildAdvice([session(at(9), min - 1, many('nailBiting', at(9), cnt))], 'today', NOW);
    expect(item).toMatchObject({ habit: 'nailBiting', personalized: false, custom: [], moreData: adviceText.moreData, facts: null });
    expect(item!.general).toEqual(adviceText.generalTips.nailBiting);
  });

  it(`감지 ${min}분 · ${cnt}회 → 맞춤 제안`, () => {
    const [item] = buildAdvice([session(at(9), min, many('nailBiting', at(9), cnt))], 'today', NOW);
    expect(item).toMatchObject({ habit: 'nailBiting', personalized: true, moreData: null });
    expect(item!.general).toEqual(adviceText.generalTips.nailBiting);
    expect(item!.custom.length).toBeGreaterThan(0);
  });

  it(`감지 ${min}분 · ${cnt - 1}회 → 일반 제안`, () => {
    const [item] = buildAdvice([session(at(9), min, many('nailBiting', at(9), cnt - 1))], 'today', NOW);
    expect(item).toMatchObject({ personalized: false, moreData: adviceText.moreData });
  });

  it('감지 시간은 그 습관을 감지한 시간이다 (선택 감지에서 빠진 습관 시간은 세지 않음)', () => {
    const s: Session = {
      id: 'mix',
      startedAt: at(9),
      endedAt: at(9, min),
      segments: [
        { startedAt: at(9), endedAt: at(9, 1), mode: 'selected', habits: ['chinRest'] },
        { startedAt: at(9, 1), endedAt: at(9, min), mode: 'all', habits: ALL },
      ],
      events: many('nailBiting', at(9, 2), cnt),
    };
    expect(buildAdvice([s], 'today', NOW)[0]!.personalized).toBe(false);
  });

  it('일반 해결 방법은 습관마다 2개 (손톱·입술: 알아차리고 주먹 쥐기 / 턱 괴기: 모니터·휴식)', () => {
    for (const h of ALL) expect(adviceText.generalTips[h]).toHaveLength(2);
    expect(adviceText.generalTips.nailBiting[0]).toContain('주먹');
    expect(adviceText.generalTips.lipBiting[0]).toContain('무릎');
    expect(adviceText.generalTips.chinRest[0]).toContain('모니터');
    expect(adviceText.generalTips.chinRest[1]).toContain('30~50분');
  });
});

describe('맞춤 문장 (최대 3개: 시간대, 1회 평균, 직전 세션 대비)', () => {
  it('세션 하나면 시간대·평균 문장 2개 (직전 세션 비교 없음)', () => {
    const [item] = buildAdvice([session(at(15), 30, many('chinRest', at(15, 5), 3, 20_000))], 'today', NOW);
    expect(item!.facts).toEqual({ peakHour: 15, avgMs: 20_000, trend: null });
    expect(item!.custom).toEqual([adviceText.peakHour('chinRest', 15), adviceText.avgDuration('chinRest', 20_000)]);
    expect(item!.custom[0]).toContain('오후 3~4시');
    expect(item!.custom[1]).toContain('20초');
  });

  it('직전 세션과 비교할 수 있으면 증감 문장이 셋째', () => {
    // 직전 60분 4회(시간당 4) → 지금 60분 2회(시간당 2) = −50%
    const prev = session(at(9), 60, many('lipBiting', at(9, 1), 4));
    const cur = session(at(14), 60, many('lipBiting', at(14, 1), 2));
    const [item] = buildAdvice([cur, prev], 'today', NOW);
    expect(item!.personalized).toBe(true);
    expect(item!.facts!.trend).toBeCloseTo(-0.5);
    expect(item!.custom).toHaveLength(3);
    expect(item!.custom[2]).toBe(adviceText.trend(-0.5));
    expect(item!.custom[2]).toContain('50% 줄었어요');
  });

  it('증감 문장: 늘었어요 / 비슷한 편이에요', () => {
    expect(adviceText.trend(0.25)).toContain('25% 늘었어요');
    expect(adviceText.trend(0.001)).toContain('비슷한 편이에요');
  });

  it('falsePositive 이벤트는 횟수·시간대에서 빠진다', () => {
    const events = [...many('nailBiting', at(10), 3), ev('nailBiting', at(20), 5_000, { falsePositive: true })];
    const [item] = buildAdvice([session(at(10), 30, events)], 'today', NOW);
    expect(item!.facts!.peakHour).toBe(10);
  });
});

describe('시간대 문장 (hourRangeLabel)', () => {
  it('"오후 3~4시" 형식', () => {
    expect(hourRangeLabel(15)).toBe('오후 3~4시');
    expect(hourRangeLabel(9)).toBe('오전 9~10시');
    expect(hourRangeLabel(0)).toBe('오전 12~1시');
    expect(hourRangeLabel(12)).toBe('오후 12~1시');
    expect(hourRangeLabel(23)).toBe('오후 11~12시');
  });
  it('peakHour 문장에 시간대와 습관 이름이 들어간다', () => {
    expect(adviceText.peakHour('nailBiting', 15)).toBe('오후 3~4시에 손톱 물어뜯기가 가장 자주 나타나요. 이 시간대를 알고 있으면 말풍선이 떴을 때 알아차리기 쉬워요.');
  });
});

describe('peakHour', () => {
  it('가장 많은 1시간 구간, 같으면 이른 시각, 0회면 null', () => {
    const s = session(at(8), 600, [ev('chinRest', at(9, 10)), ev('chinRest', at(14, 0)), ev('chinRest', at(14, 59, 59)), ev('chinRest', at(9, 50)), ev('nailBiting', at(16))]);
    expect(peakHour([s], 'chinRest')).toBe(9);
    expect(peakHour([s], 'nailBiting')).toBe(16);
    expect(peakHour([s], 'lipBiting')).toBeNull();
  });
});

describe('trend (직전 세션 대비, NFR-16)', () => {
  const p = R.prevSessionMinMinutes;
  it(`직전 세션 감지 ${p - 1}분이면 null`, () => {
    const prev = session(at(9), p - 1, many('nailBiting', at(9), 2));
    const cur = session(at(10), 60, many('nailBiting', at(10), 2));
    expect(trend(prev, cur, 'nailBiting', NOW)).toBeNull();
  });
  it(`직전 세션 감지 ${p}분이면 시간당 횟수 증감률`, () => {
    // 직전: p분 1회 → 시간당 60/p. 지금: 60분 6회 → 시간당 6
    const prev = session(at(9), p, [ev('nailBiting', at(9))]);
    const cur = session(at(10), 60, many('nailBiting', at(10), 6));
    const prevRate = 60 / p;
    expect(trend(prev, cur, 'nailBiting', NOW)).toBeCloseTo((6 - prevRate) / prevRate);
  });
  it('직전 세션 0회면 증감률을 낼 수 없어 null', () => {
    const prev = session(at(9), 60, []);
    const cur = session(at(10), 60, many('nailBiting', at(10), 3));
    expect(trend(prev, cur, 'nailBiting', NOW)).toBeNull();
  });
  it('지금 세션 감지 2분 · 1회면 null (cur도 같은 조건, DEC-052)', () => {
    const prev = session(at(9), 10, [ev('nailBiting', at(9))]);
    const cur = session(at(10), 2, [ev('nailBiting', at(10))]);
    expect(trend(prev, cur, 'nailBiting', NOW)).toBeNull();
  });
  it(`지금 세션 감지 ${p - 1}분이면 null, ${p}분이면 증감률 (DEC-052 경계)`, () => {
    // 직전: 10분 1회 → 시간당 6. 지금: p분 1회 → 시간당 60/p
    const prev = session(at(9), 10, [ev('nailBiting', at(9))]);
    expect(trend(prev, session(at(10), p - 1, [ev('nailBiting', at(10))]), 'nailBiting', NOW)).toBeNull();
    const curRate = 60 / p;
    expect(trend(prev, session(at(11), p, [ev('nailBiting', at(11))]), 'nailBiting', NOW)).toBeCloseTo((curRate - 6) / 6);
  });
  it('진행 중 세션은 now까지 감지 시간을 센다', () => {
    const prev = session(at(9), 60, many('nailBiting', at(9), 2));
    const cur: Session = { id: 'open', startedAt: at(10), endedAt: null, segments: [{ startedAt: at(10), endedAt: null, mode: 'all', habits: ALL }], events: many('nailBiting', at(10), 1) };
    expect(trend(prev, cur, 'nailBiting', at(11))).toBeCloseTo(-0.5);
  });
  it(`buildAdvice: 직전 세션 ${p - 1}분이면 증감 문장 없음`, () => {
    const prev = session(at(9), p - 1, many('lipBiting', at(9), 1));
    const cur = session(at(14), 60, many('lipBiting', at(14, 1), 3));
    const [item] = buildAdvice([prev, cur], 'today', NOW);
    expect(item!.personalized).toBe(true);
    expect(item!.facts!.trend).toBeNull();
    expect(item!.custom).toHaveLength(2);
  });
});

describe('topHabits (상위 2개, 30% 규칙, NFR-17)', () => {
  const ratio = R.secondHabitMinRatio;
  // 1위 10회 기준: 2위가 10 × ratio 이상이면 남고, 미만이면 빠진다
  const first = 10;
  const atRatio = Math.round(first * ratio);

  const top = (counts: Partial<Record<Habit, number>>) => {
    const events = ALL.flatMap((h) => many(h, at(9), counts[h] ?? 0));
    return topHabits(summary([session(at(9), 60, events)], 'today', NOW));
  };

  it(`2위 = 1위 × ${ratio} → 2개`, () => {
    expect(top({ nailBiting: first, chinRest: atRatio })).toEqual(['nailBiting', 'chinRest']);
  });
  it(`2위 < 1위 × ${ratio} → 1개`, () => {
    expect(top({ nailBiting: first, chinRest: atRatio - 1 })).toEqual(['nailBiting']);
  });
  it(`최대 ${R.topN}개, 횟수 많은 순`, () => {
    expect(top({ chinRest: 5, nailBiting: 10, lipBiting: 8 })).toEqual(['nailBiting', 'lipBiting']);
  });
  it('0회 습관은 빠진다', () => {
    expect(top({ lipBiting: 1 })).toEqual(['lipBiting']);
    expect(top({})).toEqual([]);
  });
});

describe('0회', () => {
  it('모든 습관 0회 → 빈 배열 (화면은 "아직 감지된 습관이 없어요"만)', () => {
    expect(buildAdvice([session(at(9), 60, [])], 'today', NOW)).toEqual([]);
    expect(buildAdvice([], '7d', NOW)).toEqual([]);
    expect(adviceText.noHabits).toBe('아직 감지된 습관이 없어요');
  });
  it('어제 세션은 "오늘" 제안에 들어가지 않고 "최근 7일"에는 들어간다', () => {
    const y = session(at(9, 0, 0, 12), 60, many('chinRest', at(9, 0, 0, 12), 3));
    expect(buildAdvice([y], 'today', NOW)).toEqual([]);
    expect(buildAdvice([y], '7d', NOW).map((i) => i.habit)).toEqual(['chinRest']);
  });
});
