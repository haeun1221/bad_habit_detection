// 리포트 계산 (SPEC 10장, DEC-023, DEC-025, task-06). 순수 함수: Electron·DOM·MediaPipe를 쓰지 않는다.
// 입력은 Session[]과 now(epoch ms). 개발 모드 "아니에요"로 표시한 이벤트(falsePositive)는 모두 뺀다.
// 날짜·시각은 로컬 시각(사용자 PC 시간대) 기준이다.
// peakHour, trend, topHabits, buildAdvice(해결 방법 제안, task-07): 문장은 src/content/advice.ts 템플릿.
import { thresholds } from '../config/thresholds';
import { adviceText } from '../content/advice';
import { HABITS } from '../detectors/index';
import type { Habit, HabitEvent, Session } from '../shared/types';

export type ReportRange = 'today' | '7d';

export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 60 * MS_PER_MINUTE;
export const HOURS_PER_DAY = 24;

export type HabitCounts = Record<Habit, number>;

function zeroCounts(): HabitCounts {
  return { chinRest: 0, nailBiting: 0, lipBiting: 0 };
}

/** 리포트에 넣는 이벤트인지 (오탐 표시 제외) */
export function isCounted(e: HabitEvent): boolean {
  return e.falsePositive !== true;
}

/** 이벤트 지속 시간. 진행 중(endedAt null)이면 now까지 */
export function eventDurationMs(e: HabitEvent, now: number): number {
  if (e.endedAt !== null) return Math.max(0, e.durationMs);
  return Math.max(0, e.durationMs, now - e.startedAt);
}

/** epoch ms가 속한 로컬 날짜의 자정 */
export function startOfLocalDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** 로컬 날짜 기준 n일 뒤 자정 (n < 0이면 앞) */
export function addLocalDays(dayStart: number, n: number): number {
  const d = new Date(dayStart);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/** 기간의 [시작, 끝): 오늘 = 오늘 자정~now, 최근 7일 = (오늘 − 6일) 자정~now */
export function rangeBounds(range: ReportRange, now: number): { from: number; to: number } {
  const today = startOfLocalDay(now);
  const from = range === 'today' ? today : addLocalDays(today, -(thresholds.report.weekDays - 1));
  return { from, to: now };
}

/**
 * 습관별 감지 시간(ms): 구간마다 그 구간이 감지한 습관에 (끝 − 시작)을 더한다 (DEC-023 분모).
 * 열린 구간은 now까지. [from, to)로 잘라서 센다.
 */
export function detectTimeByHabit(sessions: readonly Session[], now: number, from = -Infinity, to = now): HabitCounts {
  const out = zeroCounts();
  for (const s of sessions) {
    for (const seg of s.segments) {
      const start = Math.max(seg.startedAt, from);
      const end = Math.min(seg.endedAt ?? now, to);
      if (end <= start) continue;
      for (const h of seg.habits) out[h] += end - start;
    }
  }
  return out;
}

export interface HabitSummary {
  count: number;
  /** 총 지속 시간 (ms) */
  totalMs: number;
  /** 1회 평균 지속 (ms). 0회면 0 */
  avgMs: number;
  /** 이 습관을 감지한 시간 (ms) */
  detectMs: number;
  /** 시간당 횟수 (분모 = detectMs). 감지 시간이 0이면 null */
  perHour: number | null;
}

export interface ReportSummary {
  range: ReportRange;
  from: number;
  to: number;
  habits: Record<Habit, HabitSummary>;
}

/** 기간 안에 시작한(오탐 제외) 이벤트 */
function eventsIn(sessions: readonly Session[], from: number, to: number): HabitEvent[] {
  return sessions.flatMap((s) => s.events).filter((e) => isCounted(e) && e.startedAt >= from && e.startedAt < to);
}

/** 습관별 횟수, 총 지속, 1회 평균, 시간당 횟수 (SPEC 10장). 이벤트는 시작 시각이 기간 안이면 센다 */
export function summary(sessions: readonly Session[], range: ReportRange, now: number): ReportSummary {
  const { from, to } = rangeBounds(range, now);
  // 기록은 now보다 늦게 시작할 수 없으므로 끝은 열어 둔다 (now에 막 시작한 이벤트도 센다)
  const events = eventsIn(sessions, from, Infinity);
  const detect = detectTimeByHabit(sessions, now, from, to);
  const habits = Object.fromEntries(
    HABITS.map((h) => {
      const mine = events.filter((e) => e.habit === h);
      const totalMs = mine.reduce((sum, e) => sum + eventDurationMs(e, now), 0);
      const count = mine.length;
      const detectMs = detect[h];
      const item: HabitSummary = {
        count,
        totalMs,
        avgMs: count > 0 ? totalMs / count : 0,
        detectMs,
        perHour: detectMs > 0 ? (count * MS_PER_HOUR) / detectMs : null,
      };
      return [h, item];
    }),
  ) as Record<Habit, HabitSummary>;
  return { range, from, to, habits };
}

export interface HourBucket extends HabitCounts {
  /** 0~23 */
  hour: number;
}

/** 하루(day가 속한 로컬 날짜) 0~23시 습관별 횟수. 이벤트 시작 시각 기준 */
export function hourlyTimeline(sessions: readonly Session[], day: number): HourBucket[] {
  const from = startOfLocalDay(day);
  const to = addLocalDays(from, 1);
  const buckets: HourBucket[] = Array.from({ length: HOURS_PER_DAY }, (_, hour) => ({ hour, ...zeroCounts() }));
  for (const e of eventsIn(sessions, from, to)) {
    const bucket = buckets[new Date(e.startedAt).getHours()];
    if (bucket) bucket[e.habit] += 1;
  }
  return buckets;
}

export interface TimeBucket extends HabitCounts {
  /** 0부터 */
  index: number;
  /** 칸 시작 (epoch ms) */
  startAt: number;
}

/** 세션 상세: 세션 시작부터 sessionBucketMinutes 단위 습관별 횟수 (이벤트 시작 시각 기준). 진행 중이면 now까지 */
export function sessionTimeline(session: Session, now: number): TimeBucket[] {
  const size = thresholds.report.sessionBucketMinutes * MS_PER_MINUTE;
  const end = Math.max(session.startedAt, session.endedAt ?? now);
  const count = Math.max(1, Math.ceil((end - session.startedAt) / size));
  const buckets: TimeBucket[] = Array.from({ length: count }, (_, index) => ({ index, startAt: session.startedAt + index * size, ...zeroCounts() }));
  for (const e of session.events) {
    if (!isCounted(e)) continue;
    const i = Math.min(count - 1, Math.max(0, Math.floor((e.startedAt - session.startedAt) / size)));
    buckets[i]![e.habit] += 1;
  }
  return buckets;
}

/** 오늘 시작한 세션 (최근 것 먼저) */
export function sessionsOnDay(sessions: readonly Session[], day: number): Session[] {
  const from = startOfLocalDay(day);
  const to = addLocalDays(from, 1);
  return sessions.filter((s) => s.startedAt >= from && s.startedAt < to).sort((a, b) => b.startedAt - a.startedAt);
}

// ---------------------------------------------------------------------------
// 해결 방법 제안 (SPEC 10장, FR-17, DEC-013, DEC-025, NFR-15~17, task-07)
// 문장은 모두 src/content/advice.ts의 템플릿으로 만든다.

/** 가장 많은 1시간 구간(0~23시, 로컬, 이벤트 시작 시각 기준). 여러 날이면 시각별로 합친다. 0회면 null, 같으면 이른 시각 */
export function peakHour(sessions: readonly Session[], habit: Habit): number | null {
  const counts = new Array<number>(HOURS_PER_DAY).fill(0);
  for (const e of sessions.flatMap((s) => s.events)) {
    if (!isCounted(e) || e.habit !== habit) continue;
    counts[new Date(e.startedAt).getHours()]! += 1;
  }
  let best: number | null = null;
  counts.forEach((n, hour) => {
    if (n > 0 && (best === null || n > counts[best]!)) best = hour;
  });
  return best;
}

/** 세션 하나의 습관 시간당 횟수와 감지 시간 */
function sessionRate(session: Session, habit: Habit, now: number): { detectMs: number; perHour: number | null } {
  const detectMs = detectTimeByHabit([session], now)[habit];
  const count = session.events.filter((e) => isCounted(e) && e.habit === habit).length;
  return { detectMs, perHour: detectMs > 0 ? (count * MS_PER_HOUR) / detectMs : null };
}

/**
 * 직전 세션 대비 시간당 횟수 증감률 ((cur − prev) / prev, 예: −0.3 = 30% 줄어듦, NFR-16).
 * prev의 그 습관 감지 시간 < report.prevSessionMinMinutes이면 null. cur도 같은 조건(DEC-052): 지금 세션 감지 시간이 짧으면 과장된 증감률이 나오므로 null.
 * 비교할 수 없으면(prev 0회) null.
 * now: 진행 중 구간의 끝(SPEC 시그니처에 더함).
 */
export function trend(prev: Session, cur: Session, habit: Habit, now: number): number | null {
  const p = sessionRate(prev, habit, now);
  const minMs = thresholds.report.prevSessionMinMinutes * MS_PER_MINUTE;
  if (p.detectMs < minMs) return null;
  const c = sessionRate(cur, habit, now);
  if (c.detectMs < minMs) return null;
  if (p.perHour === null || p.perHour === 0 || c.perHour === null) return null;
  return (c.perHour - p.perHour) / p.perHour;
}

/** 제안할 습관: 횟수 많은 순 상위 report.topN개, 0회 제외. 2위 이하가 1위 × secondHabitMinRatio 미만이면 뺀다 (NFR-17) */
export function topHabits(report: ReportSummary): Habit[] {
  const ranked = HABITS.filter((h) => report.habits[h].count > 0).sort((a, b) => report.habits[b].count - report.habits[a].count);
  const first = ranked[0];
  if (first === undefined) return [];
  const firstCount = report.habits[first].count;
  // 비율로 비교한다 (10 × 0.3 = 3.0000000000000004 같은 부동소수 오차로 정확히 30%가 빠지지 않게)
  return ranked.slice(0, thresholds.report.topN).filter((h) => report.habits[h].count / firstCount >= thresholds.report.secondHabitMinRatio);
}

/** 맞춤 제안 최소 조건 (NFR-15): 그 습관 감지 시간 ≥ minDetectMinutes 그리고 횟수 ≥ minCount */
export function meetsCustomMinimum(s: HabitSummary): boolean {
  return s.detectMs >= thresholds.report.minDetectMinutes * MS_PER_MINUTE && s.count >= thresholds.report.minCount;
}

export interface AdviceItem {
  habit: Habit;
  /** 맞춤 제안이면 true (최소 조건 충족) */
  personalized: boolean;
  /** 맞춤 근거 (맞춤 제안일 때만) */
  facts: { peakHour: number | null; avgMs: number; trend: number | null } | null;
  /** 맞춤 문장 (최대 3개, 맞춤 제안일 때만) */
  custom: string[];
  /** 일반 해결 방법 2개 */
  general: readonly string[];
  /** "기록이 더 쌓이면…" (맞춤 제안이 아닐 때만) */
  moreData: string | null;
}

/** 기간의 마지막 두 세션 (시작 시각 순) */
function lastTwoSessions(sessions: readonly Session[]): { prev: Session; cur: Session } | null {
  const sorted = [...sessions].sort((a, b) => a.startedAt - b.startedAt);
  const cur = sorted[sorted.length - 1];
  const prev = sorted[sorted.length - 2];
  return cur && prev ? { prev, cur } : null;
}

/**
 * 해결 방법 제안 (SPEC 10장). 기간(range)의 세션으로 상위 습관마다 하나씩 만든다.
 * 빈 배열 = 모든 습관 0회 → 화면은 adviceText.noHabits만 보인다.
 */
export function buildAdvice(sessions: readonly Session[], range: ReportRange, now: number): AdviceItem[] {
  const report = summary(sessions, range, now);
  const { from } = rangeBounds(range, now);
  const inRange = sessions.filter((s) => s.startedAt >= from);
  const pair = lastTwoSessions(inRange);
  return topHabits(report).map((habit) => {
    const s = report.habits[habit];
    const general = adviceText.generalTips[habit];
    if (!meetsCustomMinimum(s)) return { habit, personalized: false, facts: null, custom: [], general, moreData: adviceText.moreData };
    const facts = { peakHour: peakHour(inRange, habit), avgMs: s.avgMs, trend: pair ? trend(pair.prev, pair.cur, habit, now) : null };
    const custom: string[] = [];
    if (facts.peakHour !== null) custom.push(adviceText.peakHour(habit, facts.peakHour));
    custom.push(adviceText.avgDuration(habit, facts.avgMs));
    if (facts.trend !== null) custom.push(adviceText.trend(facts.trend));
    return { habit, personalized: true, facts, custom, general, moreData: null };
  });
}

// ---------------------------------------------------------------------------
// 오늘 현황 "어제보다" (task-08 검수 반영, 마리모 톤 목업)

export interface DayCompare {
  /** 오늘(오늘 자정~) 횟수 합계 (오탐 제외, 이벤트 시작 시각 기준) */
  today: number;
  /** 어제(어제 자정~오늘 자정) 횟수 합계 */
  yesterday: number;
  /** today − yesterday (음수 = 줄었음) */
  diff: number;
}

/**
 * 오늘 합계와 어제 합계 비교 (로컬 날짜). 어제 기록이 없으면 null:
 * 어제 감지 구간이 하나도 없고 어제 시작한 이벤트도 없을 때.
 */
export function compareWithYesterday(sessions: readonly Session[], now: number): DayCompare | null {
  const todayStart = startOfLocalDay(now);
  const yesterdayStart = addLocalDays(todayStart, -1);
  const yesterdayEvents = eventsIn(sessions, yesterdayStart, todayStart).length;
  const detected = detectTimeByHabit(sessions, now, yesterdayStart, todayStart);
  const hadDetection = HABITS.some((h) => detected[h] > 0);
  if (!hadDetection && yesterdayEvents === 0) return null;
  const today = eventsIn(sessions, todayStart, Infinity).length;
  return { today, yesterday: yesterdayEvents, diff: today - yesterdayEvents };
}
