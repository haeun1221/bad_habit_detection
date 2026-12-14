// 랜드마크 떨림 보정 (SPEC 4.2, DEC-003). 좌표별로 상태를 가진다.
// - One Euro 필터: 느릴 때는 강하게, 빠를 때는 약하게 거른다(지연이 적다).
// - EMA: 고정 비율 지수 이동 평균(비교용).
// 어떤 필터를 쓸지와 파라미터는 thresholds.smoothing에 둔다. 얼굴·손이 사라지면 그 상태를 버리고 다시 시작한다.
import type { Thresholds } from '../config/thresholds';
import type { FaceResult, Frame, HandResult, Vec3 } from '../shared/types';

const MS_PER_SECOND = 1000;
const TWO_PI = 2 * Math.PI;

export type SmoothingKind = 'oneEuro' | 'ema' | 'none';

interface ScalarFilter {
  filter(value: number, tMs: number): number;
}

function lowPassAlpha(cutoffHz: number, dtSec: number): number {
  const tau = 1 / (TWO_PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
}

/** One Euro 필터 (Casiez et al. 2012). 단위: cutoff Hz, beta는 (값 단위/초)당 cutoff 증가 */
export class OneEuroFilter implements ScalarFilter {
  private x: number | null = null;
  private dx = 0;
  private lastT = 0;
  constructor(private readonly p: Thresholds['smoothing']['oneEuro']) {}

  filter(value: number, tMs: number): number {
    if (this.x === null) {
      this.x = value;
      this.lastT = tMs;
      return value;
    }
    const dt = (tMs - this.lastT) / MS_PER_SECOND;
    this.lastT = tMs;
    if (dt <= 0) return this.x;
    const rawDx = (value - this.x) / dt;
    this.dx += lowPassAlpha(this.p.dCutoffHz, dt) * (rawDx - this.dx);
    const cutoff = this.p.minCutoffHz + this.p.beta * Math.abs(this.dx);
    this.x += lowPassAlpha(cutoff, dt) * (value - this.x);
    return this.x;
  }
}

/** 지수 이동 평균. alpha = 새 값의 비율(프레임당) */
export class EmaFilter implements ScalarFilter {
  private x: number | null = null;
  constructor(private readonly alpha: number) {}

  filter(value: number): number {
    this.x = this.x === null ? value : this.x + this.alpha * (value - this.x);
    return this.x;
  }
}

class PointsFilter {
  private filters: ScalarFilter[][] = [];
  constructor(private readonly make: () => ScalarFilter) {}

  apply(points: readonly Vec3[], tMs: number): Vec3[] {
    return points.map((p, i) => {
      const fs = (this.filters[i] ??= [this.make(), this.make(), this.make()]);
      return [fs[0]!.filter(p[0], tMs), fs[1]!.filter(p[1], tMs), fs[2]!.filter(p[2], tMs)];
    });
  }
}

/** 프레임 단위 보정기. 얼굴 랜드마크와 손(handedness별) 랜드마크를 거른다. blendshape·행렬은 그대로 둔다 */
export class FrameSmoother {
  private face: PointsFilter | null = null;
  private hands = new Map<string, PointsFilter>();
  private readonly make: (() => ScalarFilter) | null;

  constructor(kind: SmoothingKind, params: Thresholds['smoothing']) {
    if (kind === 'oneEuro') this.make = () => new OneEuroFilter(params.oneEuro);
    else if (kind === 'ema') this.make = () => new EmaFilter(params.ema.alpha);
    else this.make = null;
  }

  /** 마지막으로 거른 손 (handedness별). 손을 재사용한 프레임(DEC-056)에서 손 필터를 진행하지 않고 이 값을 돌려준다 */
  private lastHands = new Map<string, HandResult>();

  /**
   * handsReused(DEC-056): 손은 새 관측이 아니므로 손 필터 상태를 바꾸지 않고, 직전에 거른 손을 돌려준다
   * (그 handedness를 거른 적이 없으면 들어온 값 그대로). 얼굴은 평소처럼 거른다.
   */
  smooth(frame: Frame, options: { handsReused?: boolean } = {}): Frame {
    const make = this.make;
    if (!make) return frame;
    let face: FaceResult | null = null;
    if (frame.face) {
      this.face ??= new PointsFilter(make);
      face = { ...frame.face, landmarks: this.face.apply(frame.face.landmarks, frame.t) };
    } else {
      this.face = null;
    }
    if (options.handsReused) {
      return { ...frame, face, hands: frame.hands.map((h) => this.lastHands.get(h.handedness) ?? h) };
    }
    const seen = new Set<string>();
    const hands: HandResult[] = frame.hands.map((h) => {
      seen.add(h.handedness);
      let f = this.hands.get(h.handedness);
      if (!f) {
        f = new PointsFilter(make);
        this.hands.set(h.handedness, f);
      }
      const out = { ...h, landmarks: f.apply(h.landmarks, frame.t) };
      this.lastHands.set(h.handedness, out);
      return out;
    });
    for (const key of [...this.hands.keys()]) {
      if (!seen.has(key)) {
        this.hands.delete(key);
        this.lastHands.delete(key);
      }
    }
    return { ...frame, face, hands };
  }
}
