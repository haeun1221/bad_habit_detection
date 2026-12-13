// 리포트 계산 (SPEC 10장, DEC-023, DEC-025, task-06). 순수 함수: Electron·DOM·MediaPipe를 쓰지 않는다.
// 입력은 Session[]과 now(epoch ms). 개발 모드 "아니에요"로 표시한 이벤트(falsePositive)는 모두 뺀다.
// 날짜·시각은 로컬 시각(사용자 PC 시간대) 기준이다.
// peakHour, trend, topHabits, buildAdvice(해결 방법 제안)는 task-07.
import { thresholds } from '../config/thresholds';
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
