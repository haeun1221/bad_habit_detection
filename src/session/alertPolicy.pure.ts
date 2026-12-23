// 알림 쿨다운 (SPEC 4.4, NFR-02). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// confirmed 진입 때 같은 습관의 마지막 알림 뒤 cooldownMs가 지났으면 알림, 아니면 alerted=false로 기록만 한다.
// 쿨다운은 습관마다 따로 센다. 알리지 않은 확정은 쿨다운 기준 시각을 바꾸지 않는다(마지막 "알림" 기준).
// cooldownMs는 호출하는 쪽이 timing(fast).alert.cooldownMs로 넘긴다(?fast=1이면 1/10, DEC-033).
// task-11(DEC-069): 쿨다운은 사용자가 고른 알림 간격(alertCooldownMs). 함수로 넘기면 확정 때마다 지금 값을 읽는다(설정 변경 바로 반영).
import { thresholds } from '../config/thresholds';
import type { Habit, HabitState } from '../shared/types';

/** 알림 간격 설정 → 쿨다운 ms. 선택지(alert.intervalOptionsMs)에 있으면 그 값, 아니면 alert.cooldownMs. fast면 fastFactor(1/10) */
export function alertCooldownMs(intervalMs: unknown, fast: boolean): number {
  const options: readonly number[] = thresholds.alert.intervalOptionsMs;
  const base = typeof intervalMs === 'number' && options.includes(intervalMs) ? intervalMs : thresholds.alert.cooldownMs;
  return fast ? Math.round(base * thresholds.fastFactor) : base;
}

export interface AlertPolicy {
  /** now(epoch ms)에 habit이 확정됐을 때 알릴지. 알리면 그 시각을 마지막 알림으로 기억한다 */
  decide(habit: Habit, now: number): boolean;
  /** 마지막 알림 시각 (없으면 null) */
  lastAlertAt(habit: Habit): number | null;
}

export function createAlertPolicy(cooldownMs: number | (() => number)): AlertPolicy {
  const last = new Map<Habit, number>();
  const cooldown = typeof cooldownMs === 'function' ? cooldownMs : () => cooldownMs;
  return {
    decide(habit, now) {
      const prev = last.get(habit);
      if (prev !== undefined && now - prev < cooldown()) return false;
      last.set(habit, now);
      return true;
    },
    lastAlertAt(habit) {
      return last.get(habit) ?? null;
    },
  };
}

/**
 * 녹화 도구용 (lesson 009, DEC-070): 세션 기록 없이 알림만 정한다. confirmed인 습관마다 decide를 물어
 * 확정 진입 때와, 유지 중 마지막 알림 뒤 쿨다운이 지날 때마다 알린다(감지 세션의 start + repeat와 같은 규칙).
 */
export function confirmedAlerts(policy: AlertPolicy, states: readonly HabitState[], now: number): HabitState[] {
  return states.filter((s) => s.verdict === 'confirmed' && policy.decide(s.habit, now));
}
