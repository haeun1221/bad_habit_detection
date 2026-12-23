// 이벤트 조립 (SPEC 4.4, NFR-03, DEC-039). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// HabitState 흐름(프레임마다 습관 3개) → HabitEvent 시작/종료.
//
// - 발생 = confirmed 구간. candidate·uncertain만 있고 확정되지 않은 구간은 기록하지 않는다(정밀도 우선, WORKFLOW 13).
// - startedAt = candidate 시작(HabitState.since, 머무름 포함). 판정기(stateMachine)는 gap 이하의 끊김 동안 confirmed를 유지하고,
//   마지막 match 뒤 gapMs가 넘으면 none으로 내린다. 그래서 confirmed가 아닌 첫 프레임에서 발생을 닫고,
//   끝 시각은 "그 프레임 − gapMs"(≈ 마지막 match)로 잡는다. 마지막 confirmed 프레임보다 늦지 않게 자른다.
// - 병합: 같은 습관의 새 확정이 직전 발생 끝에서 gapMs 이하 뒤에 시작하면(candidate 시작 기준) 같은 발생으로 다시 연다.
// - confidence(발생 단위 확신도, DEC-039) = 그 발생의 confirmed 프레임 확신도 최대값. 확정 안 된 순간은 넣지 않는다.
// - alerted: 확정 진입 때 decideAlert(알림 쿨다운, alertPolicy)로 정한다. 병합으로 다시 열면 새로 알리지 않는다.
// - repeat(lesson 009, DEC-070): 발생이 열린 채 confirmed가 이어지는 프레임마다 decideAlert를 물어, 마지막 알림 뒤 쿨다운이
//   지났으면 repeat를 낸다(알림만, 기록은 확정 진입 1회 그대로: 이벤트를 새로 만들거나 alerted를 바꾸지 않는다).
//   decideAlert가 없으면 repeat를 내지 않는다.
// - 시간: 입력 t는 performance.now 기반 프레임 시각, 출력은 toEpoch(t)로 바꾼 epoch ms.
import type { Habit, HabitEvent, HabitState } from '../shared/types';

export interface EventAssemblerOptions {
  /** 발생 종료로 보는 끊김 (thresholds.gapMs, fast로 줄이지 않는다) */
  gapMs: number;
  /** 프레임 시각 → epoch ms */
  toEpoch(t: number): number;
  /** 새 발생 id */
  newId(habit: Habit, startedAt: number): string;
  /** 확정 진입 때 알릴지 (alertPolicy.decide). 없으면 모두 알림 */
  decideAlert?(habit: Habit, now: number): boolean;
}

/** start: 새 발생(확정 진입), resume: 병합으로 다시 열림, end: 발생 종료, repeat: 유지 중 쿨다운이 지나 다시 알림(기록 안 함) */
export interface AssemblerOutput {
  kind: 'start' | 'resume' | 'end' | 'repeat';
  event: HabitEvent;
}

interface Open {
  event: HabitEvent;
  /** 프레임 시각 기준 시작·마지막 confirmed 프레임 */
  startT: number;
  lastConfirmedT: number;
}

interface Closed {
  event: HabitEvent;
  startT: number;
  endT: number;
}

export interface EventAssembler {
  step(states: readonly HabitState[], t: number): AssemblerOutput[];
  /** 정지·감지 대상 변경 때: 열린 발생을 마지막 confirmed 프레임에서 닫는다 */
  flush(): AssemblerOutput[];
  /** 지금 열린 발생 (복사본) */
  openEvents(): HabitEvent[];
}

export function createEventAssembler(options: EventAssemblerOptions): EventAssembler {
  const { gapMs, toEpoch } = options;
  const open = new Map<Habit, Open>();
  const lastClosed = new Map<Habit, Closed>();

  const snapshot = (e: HabitEvent): HabitEvent => ({ ...e });

  function close(habit: Habit, o: Open, endT: number): AssemblerOutput {
    const end = Math.max(o.startT, endT);
    o.event.endedAt = toEpoch(end);
    o.event.durationMs = end - o.startT;
    open.delete(habit);
    lastClosed.set(habit, { event: o.event, startT: o.startT, endT: end });
    return { kind: 'end', event: snapshot(o.event) };
  }

  function onConfirmed(s: HabitState, t: number): AssemblerOutput | null {
    const o = open.get(s.habit);
    if (o) {
      o.lastConfirmedT = t;
      o.event.confidence = Math.max(o.event.confidence, s.confidence);
      o.event.durationMs = t - o.startT;
      if (options.decideAlert?.(s.habit, toEpoch(t))) return { kind: 'repeat', event: snapshot(o.event) };
      return null;
    }
    const prev = lastClosed.get(s.habit);
    if (prev && s.since - prev.endT <= gapMs) {
      // 병합: 직전 발생을 다시 연다
      const event = prev.event;
      event.endedAt = null;
      event.confidence = Math.max(event.confidence, s.confidence);
      event.durationMs = t - prev.startT;
      open.set(s.habit, { event, startT: prev.startT, lastConfirmedT: t });
      lastClosed.delete(s.habit);
      return { kind: 'resume', event: snapshot(event) };
    }
    const startedAt = toEpoch(s.since);
    const alerted = options.decideAlert ? options.decideAlert(s.habit, toEpoch(t)) : true;
    const event: HabitEvent = {
      id: options.newId(s.habit, startedAt),
      habit: s.habit,
      startedAt,
      endedAt: null,
      durationMs: t - s.since,
      confidence: s.confidence,
      alerted,
    };
    open.set(s.habit, { event, startT: s.since, lastConfirmedT: t });
    return { kind: 'start', event: snapshot(event) };
  }

  return {
    step(states, t) {
      const out: AssemblerOutput[] = [];
      for (const s of states) {
        if (s.verdict === 'confirmed') {
          const r = onConfirmed(s, t);
          if (r) out.push(r);
          continue;
        }
        const o = open.get(s.habit);
        if (o) out.push(close(s.habit, o, Math.min(o.lastConfirmedT, t - gapMs)));
      }
      return out;
    },
    flush() {
      return [...open.entries()].map(([habit, o]) => close(habit, o, o.lastConfirmedT));
    },
    openEvents() {
      return [...open.values()].map((o) => snapshot(o.event));
    },
  };
}
