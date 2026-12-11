// 움직임 (SPEC 4.2): 최근 motion.windowMs 동안 점의 이동 표준편차, 방향 전환 횟수, 머리-손 상대 이동.
import { spread, type Vec2 } from './geometry';

const MS_PER_SECOND = 1000;

interface Sample {
  t: number;
  p: Vec2;
}

/** 시간 창 안의 점 기록. 창 밖으로 나간 표본은 버린다 */
export class MotionWindow {
  private samples: Sample[] = [];
  constructor(private readonly windowMs: number) {}

  push(t: number, p: Vec2): void {
    this.samples.push({ t, p });
    const from = t - this.windowMs;
    while (this.samples.length > 0 && this.samples[0]!.t < from) this.samples.shift();
  }

  clear(): void {
    this.samples = [];
  }

  get count(): number {
    return this.samples.length;
  }

  /** 창 안 첫 표본부터 마지막 표본까지 시간 (ms) */
  get spanMs(): number {
    return this.samples.length < 2 ? 0 : this.samples[this.samples.length - 1]!.t - this.samples[0]!.t;
  }

  /** 초당 방향 전환 횟수 (reversals / 창 안 시간). 표본 부족이면 null, 시간이 0이면 0 */
  reversalsPerSecond(minSamples: number, minStep: number): number | null {
    const count = this.reversals(minSamples, minStep);
    if (count === null) return null;
    const span = this.spanMs;
    return span > 0 ? (count * MS_PER_SECOND) / span : 0;
  }

  /** 창 안 점들의 흩어짐 (x, y 분산 합의 제곱근). 표본이 minSamples보다 적으면 null */
  std(minSamples: number): number | null {
    if (this.samples.length < minSamples) return null;
    return spread(this.samples.map((s) => s.p));
  }

  /**
   * 방향 전환 횟수: 이동이 가장 큰 축으로 투영한 위치가 minStep 넘게 오르다 내리거나(또는 반대) 한 횟수.
   * minStep보다 작은 떨림은 무시한다. 표본이 minSamples보다 적으면 null.
   */
  reversals(minSamples: number, minStep: number): number | null {
    const s = this.samples;
    if (s.length < minSamples) return null;
    // 주 축: x, y 중 범위가 큰 쪽
    const xs = s.map((v) => v.p[0]);
    const ys = s.map((v) => v.p[1]);
    const range = (a: number[]) => Math.max(...a) - Math.min(...a);
    const axis = range(xs) >= range(ys) ? xs : ys;
    let count = 0;
    let dir = 0;
    let anchor = axis[0]!;
    for (const v of axis) {
      const d = v - anchor;
      if (Math.abs(d) < minStep) continue;
      const nd = Math.sign(d);
      if (dir !== 0 && nd !== dir) count += 1;
      dir = nd;
      anchor = v;
    }
    return count;
  }
}
