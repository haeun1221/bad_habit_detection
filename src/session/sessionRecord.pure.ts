// 세션 기록 조작 (SPEC 3장 Session, 7장, FR-14). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// 메인 프로세스(electron/main)와 브라우저 하네스 메모리 api가 같이 쓴다. 모두 새 객체를 돌려준다.
// 세션에는 이벤트 메타데이터와 모드 구간만 들어간다. 영상·좌표는 저장하지 않는다(DEC-027).
import type { Habit, HabitEvent, Session } from '../shared/types';
import { changeSegment, closeSegments, openSegment, type DetectionMode } from './segments.pure';

export function createSession(id: string, now: number, mode: DetectionMode, selected: readonly Habit[]): Session {
  return { id, startedAt: now, endedAt: null, segments: [openSegment(now, mode, selected)], events: [] };
}

/** 같은 id면 바꾸고, 없으면 붙인다 */
export function upsertEvent(session: Session, event: HabitEvent): Session {
  const i = session.events.findIndex((e) => e.id === event.id);
  const events = i < 0 ? [...session.events, { ...event }] : session.events.map((e, j) => (j === i ? { ...event } : e));
  return { ...session, events };
}

/** 세션 중 모드·선택 변경 → 구간 닫고 새 구간 */
export function changeSessionMode(session: Session, now: number, mode: DetectionMode, selected: readonly Habit[]): Session {
  return { ...session, segments: changeSegment(session.segments, now, mode, selected) };
}

/** 열린 이벤트·구간을 now에 닫고 endedAt을 정한다 */
export function endSession(session: Session, now: number): Session {
  const end = Math.max(session.startedAt, now);
  const events = session.events.map((e) =>
    e.endedAt === null ? { ...e, endedAt: Math.max(e.startedAt, end), durationMs: Math.max(0, end - e.startedAt) } : e,
  );
  return { ...session, endedAt: end, events, segments: closeSegments(session.segments, end) };
}

/** 마지막으로 기록된 시각: 이벤트 끝(없으면 시작 + 지속), 구간 시작·끝, 세션 시작 중 가장 늦은 값 */
export function lastActivity(session: Session): number {
  let last = session.startedAt;
  for (const e of session.events) last = Math.max(last, e.endedAt ?? e.startedAt + e.durationMs);
  for (const s of session.segments) last = Math.max(last, s.endedAt ?? s.startedAt);
  return last;
}

/** 앱 시작 시: endedAt=null인 세션을 마지막 기록 시각으로 닫는다(SPEC 7장). 닫혀 있으면 그대로 */
export function closeUnfinished(session: Session): Session {
  return session.endedAt === null ? endSession(session, lastActivity(session)) : session;
}

/**
 * 저장된 세션 목록에 진행 중 세션(메모리, 저장 안 된 열린 이벤트 포함)을 겹친다 (task-06 report:get).
 * 같은 id면 진행 중 값으로 바꾸고, 없으면 붙인다. 시작 시각 순
 */
export function withCurrentSession(stored: readonly Session[], current: Session | null): Session[] {
  if (!current) return [...stored];
  const rest = stored.filter((s) => s.id !== current.id);
  return [...rest, current].sort((a, b) => a.startedAt - b.startedAt);
}
