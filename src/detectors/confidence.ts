// 손톱·입술 확신도의 조건별 충족 정도 (SPEC 4.3, DEC-030, task-04). 모두 0~1.
// 기준값과 딱 같은 값의 충족 정도는 thresholds.confidence.atThreshold(h)다.
import { clamp } from '../features/geometry';
import type { PointMotion } from '../features/index';

/** "x ≤ limit" 조건: x = 0이면 1, x = limit이면 h, limit을 넘으면 h·limit/x로 줄어든다 (x ≥ 0) */
export function atMostScore(x: number, limit: number, h: number): number {
  if (!(limit > 0)) return 0;
  if (x <= limit) return clamp(h + (1 - h) * (1 - Math.max(0, x) / limit), 0, 1);
  return clamp((h * limit) / x, 0, 1);
}

/** "x ≥ min" 조건 (x의 최대값 full): x = min이면 h, x = full이면 1, min보다 작으면 h·x/min */
export function atLeastScore(x: number, min: number, full: number, h: number): number {
  if (!(min > 0)) return 0;
  if (x < min) return clamp((h * Math.max(0, x)) / min, 0, 1);
  return full > min ? clamp(h + ((1 - h) * (x - min)) / (full - min), 0, 1) : 1;
}

/** "min ≤ x ≤ max" 조건: 범위 안이면 1, 밖이면 기준값까지의 비율 × h */
export function inRangeScore(x: number, min: number, max: number, h: number): number {
  if (x < min) return atLeastScore(x, min, min, h);
  if (x > max) return atMostScore(x, max, h);
  return 1;
}

export function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length;
}

export interface RepeatMotionCfg {
  motionMin: number;
  motionMax: number;
  minReversals: number;
}

/**
 * 작은 반복 움직임 (DEC-006 손톱·입술(b)의 필수 조건): 흩어짐 ≤ motionMax(작음) 그리고
 * (흩어짐 ≥ motionMin 또는 방향 전환 ≥ minReversals/초)(반복). 표본 부족이면 아님.
 * score: 충족이면 1, 아니면 흩어짐이 범위에서 벗어난 정도(inRangeScore).
 */
export function repeatMotion(m: PointMotion, cfg: RepeatMotionCfg, h: number): { ok: boolean; score: number } {
  if (m.std === null) return { ok: false, score: 0 };
  const small = m.std <= cfg.motionMax;
  const repeated = m.std >= cfg.motionMin || (m.reversalsPerSec ?? 0) >= cfg.minReversals;
  const ok = small && repeated;
  return { ok, score: ok ? 1 : inRangeScore(m.std, cfg.motionMin, cfg.motionMax, h) };
}
