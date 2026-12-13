// 세션 흐름 (SPEC 4.4, 6장, 7장, DEC-023, DEC-024). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// 메인 프로세스(electron/main/sessionHost.ts)와 브라우저 하네스 메모리 api(src/shared/api.ts)가 같은 흐름을 쓴다.
// 저장·창 전송은 deps로 받는다.
//
//   start: 선택 0개면 거절 → 세션 생성·저장 → state loading → detector:control start(감지 습관)
//   detector:status: state(loading/running/error)·모델 상태·fps 갱신 → session:state
//   detector:event: 세션에 upsert. 발생이 끝났으면 저장 (진행 중은 autosave)
//   detector:alert: 세션 중이면 pet:alert
//   settings:set: 저장·settings:changed. 세션 중 모드·선택이 바뀌면 같은 세션에 새 구간 + detector:control start(새 습관)
//   stop: detector:control stop → 열린 이벤트·구간 닫고 endedAt 저장 → idle
//   dev:falsePositive(task-06): 진행 중 세션 또는 방금 끝난 세션의 그 이벤트에 falsePositive 표시 후 저장.
//     표시한 이벤트는 감지 창이 나중에 보낸 갱신·종료에도 표시를 유지한다(리포트에서 계속 빠지게)
import type { AlertPayload, DetectorControlPayload, DetectorStatusPayload, SessionStatePayload } from '../shared/ipc';
import type { HabitEvent, Session, Settings } from '../shared/types';
import { effectiveHabits } from './segments.pure';
import { changeSessionMode, createSession, endSession, upsertEvent } from './sessionRecord.pure';
import { canStart, mergeSettings } from './settings.pure';

export interface SessionControllerDeps {
  now(): number;
  newId(): string;
  settings: Settings;
  saveSettings(settings: Settings): void;
  saveSession(session: Session): void;
  emitState(state: SessionStatePayload): void;
  emitSettings(settings: Settings): void;
  control(payload: DetectorControlPayload): void;
  petAlert(payload: AlertPayload): void;
}

export interface SessionController {
  getSettings(): Settings;
  setSettings(patch: Partial<Settings>): Settings;
  getState(): SessionStatePayload;
  /** 진행 중 세션 (없으면 null) */
  current(): Session | null;
  /** 마지막으로 끝난 세션 (정지 뒤 늦게 온 이벤트 갱신용) */
  last(): Session | null;
  /** 시작했으면 true. 이미 진행 중이거나 선택 0개면 false */
  start(): boolean;
  stop(): void;
  onDetectorStatus(payload: DetectorStatusPayload): void;
  onDetectorEvent(event: HabitEvent): void;
  onDetectorAlert(payload: AlertPayload): void;
  /** 진행 중 세션에 저장 안 된 변경이 있으면 저장 (메인이 session.autosaveMs마다 부른다) */
  autosave(): void;
  /** 기록 전체 삭제 뒤: 진행 중 세션의 이벤트를 비운다(구간은 유지) */
  clearEvents(): void;
  /** 개발 모드 "아니에요": 이벤트에 falsePositive 표시 (찾았으면 true) */
  markFalsePositive(eventId: string): boolean;
}

const IDLE: SessionStatePayload = { state: 'idle', providerStatus: null, fps: 0 };

export function createSessionController(deps: SessionControllerDeps): SessionController {
  let settings = deps.settings;
  let session: Session | null = null;
  let lastSession: Session | null = null;
  let dirty = false;
  let state: SessionStatePayload = { ...IDLE };

  const setState = (patch: Partial<SessionStatePayload>) => {
    state = { ...state, ...patch };
    deps.emitState({ ...state });
  };

  const save = (s: Session) => {
    deps.saveSession(s);
    dirty = false;
  };

  const habitsNow = () => effectiveHabits(settings.detectionMode, settings.selectedHabits);

  return {
    getSettings: () => ({ ...settings, selectedHabits: [...settings.selectedHabits] }),
    getState: () => ({ ...state }),
    current: () => session,
    last: () => lastSession,

    setSettings(patch) {
      let next = mergeSettings(settings, patch);
      // 세션 중에는 감지 습관이 0개가 되는 모드·선택 변경을 받지 않는다(카메라만 켜 두는 상황 방지, DEC-023). 다른 필드는 반영
      if (session && !canStart(next)) next = { ...next, detectionMode: settings.detectionMode, selectedHabits: [...settings.selectedHabits] };
      settings = next;
      deps.saveSettings(settings);
      deps.emitSettings({ ...settings });
      if (session) {
        const next = changeSessionMode(session, deps.now(), settings.detectionMode, settings.selectedHabits);
        // 모드나 감지 습관이 바뀌었을 때만 새 구간 (펫 위치 등 다른 설정은 구간과 상관없다)
        if (next.segments.length !== session.segments.length) {
          session = next;
          save(session);
          deps.control({ cmd: 'start', habits: habitsNow() });
        }
      }
      return { ...settings, selectedHabits: [...settings.selectedHabits] };
    },

    start() {
      if (session || !canStart(settings)) return false;
      session = createSession(deps.newId(), deps.now(), settings.detectionMode, settings.selectedHabits);
      save(session);
      setState({ state: 'loading', providerStatus: null, fps: 0 });
      deps.control({ cmd: 'start', habits: habitsNow() });
      return true;
    },

    stop() {
      if (!session) return;
      deps.control({ cmd: 'stop', habits: [] });
      session = endSession(session, deps.now());
      save(session);
      lastSession = session;
      session = null;
      setState({ ...IDLE });
    },

    onDetectorStatus(payload) {
      // 세션이 없으면(정지 뒤 감지 창이 보낸 idle 등) 상태를 바꾸지 않는다
      if (!session) return;
      setState({ state: payload.sessionState ?? state.state, providerStatus: payload.providerStatus, fps: payload.fps });
    },

    onDetectorEvent(incoming) {
      const event = keepFalsePositive(incoming, session, lastSession);
      if (session) {
        session = upsertEvent(session, event);
        if (event.endedAt !== null) save(session);
        else dirty = true;
        return;
      }
      // 정지 직후 감지 창이 보낸 종료(마지막 confirmed 프레임 기준 끝 시각)는 방금 끝난 세션에 반영한다
      if (lastSession && event.endedAt !== null && lastSession.events.some((e) => e.id === event.id)) {
        lastSession = upsertEvent(lastSession, event);
        deps.saveSession(lastSession);
      }
    },

    onDetectorAlert(payload) {
      if (session) deps.petAlert(payload);
    },

    autosave() {
      if (session && dirty) save(session);
    },

    clearEvents() {
      lastSession = null;
      if (!session) return;
      session = { ...session, events: [] };
      save(session);
    },

    markFalsePositive(eventId) {
      const mark = (s: Session | null): Session | null => {
        const e = s?.events.find((x) => x.id === eventId);
        return s && e ? upsertEvent(s, { ...e, falsePositive: true }) : null;
      };
      const cur = mark(session);
      if (cur) {
        session = cur;
        save(cur);
        return true;
      }
      const last = mark(lastSession);
      if (last) {
        lastSession = last;
        deps.saveSession(last);
        return true;
      }
      return false;
    },
  };
}

/** 이미 오탐으로 표시한 이벤트의 갱신이면 표시를 유지한다 */
function keepFalsePositive(event: HabitEvent, ...sessions: (Session | null)[]): HabitEvent {
  const marked = sessions.some((s) => s?.events.some((e) => e.id === event.id && e.falsePositive));
  return marked ? { ...event, falsePositive: true } : event;
}
