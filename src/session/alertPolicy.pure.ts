// 알림 쿨다운 (SPEC 4.4, NFR-02). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// confirmed 진입 때 같은 습관의 마지막 알림 뒤 cooldownMs가 지났으면 알림, 아니면 alerted=false로 기록만 한다.
// 쿨다운은 습관마다 따로 센다. 알리지 않은 확정은 쿨다운 기준 시각을 바꾸지 않는다(마지막 "알림" 기준).
// cooldownMs는 호출하는 쪽이 timing(fast).alert.cooldownMs로 넘긴다(?fast=1이면 1/10, DEC-033).
import type { Habit } from '../shared/types';

export interface AlertPolicy {
  /** now(epoch ms)에 habit이 확정됐을 때 알릴지. 알리면 그 시각을 마지막 알림으로 기억한다 */
  decide(habit: Habit, now: number): boolean;
  /** 마지막 알림 시각 (없으면 null) */
  lastAlertAt(habit: Habit): number | null;
}

export function createAlertPolicy(cooldownMs: number): AlertPolicy {
  const last = new Map<Habit, number>();
  return {
    decide(habit, now) {
      const prev = last.get(habit);
      if (prev !== undefined && now - prev < cooldownMs) return false;
      last.set(habit, now);
      return true;
    },
    lastAlertAt(habit) {
      return last.get(habit) ?? null;
    },
  };
}
