// 감지 모드 구간 (SPEC 3장 Segment, DEC-023, FR-14). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// 세션 중 모드나 선택이 바뀌면 열린 구간을 닫고 새 구간을 연다. 같은 세션 안에 구간이 쌓인다.
// 구간의 habits는 실제로 감지하는 습관(전체 모드면 3개 모두)이다. 리포트의 습관별 감지 시간 분모에 쓴다(DEC-023).
import { HABITS } from '../detectors/index';
import type { Habit, Segment, Settings } from '../shared/types';

export type DetectionMode = Settings['detectionMode'];

/** 실제 감지 대상 습관 (HABITS 순서, 중복·모르는 값 제거) */
export function effectiveHabits(mode: DetectionMode, selected: readonly Habit[]): Habit[] {
  if (mode === 'all') return [...HABITS];
  return HABITS.filter((h) => selected.includes(h));
}

export function openSegment(now: number, mode: DetectionMode, selected: readonly Habit[]): Segment {
  return { startedAt: now, endedAt: null, mode, habits: effectiveHabits(mode, selected) };
}

function sameHabits(a: readonly Habit[], b: readonly Habit[]): boolean {
  return a.length === b.length && a.every((h, i) => h === b[i]);
}

/**
 * 모드·선택 변경. 열린 마지막 구간과 모드·감지 습관이 같으면 그대로 돌려준다.
 * 다르면 열린 구간을 now에 닫고 새 구간을 붙인 새 배열을 돌려준다.
 */
export function changeSegment(segments: readonly Segment[], now: number, mode: DetectionMode, selected: readonly Habit[]): Segment[] {
  const next = openSegment(now, mode, selected);
  const last = segments.at(-1);
  if (last && last.endedAt === null && last.mode === next.mode && sameHabits(last.habits, next.habits)) return [...segments];
  return [...closeSegments(segments, now), next];
}

/** 열린 구간을 모두 now에 닫는다 (시작보다 앞이면 시작 시각으로) */
export function closeSegments(segments: readonly Segment[], now: number): Segment[] {
  return segments.map((s) => (s.endedAt === null ? { ...s, endedAt: Math.max(s.startedAt, now) } : s));
}
