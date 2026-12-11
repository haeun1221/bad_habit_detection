// 입 움직임 (SPEC 4.2, DEC-015, task-04): 최근 talking.windowMs 동안 jawOpen blendshape의 표준편차 → 말하는 중 여부.
// 말하는 중(입 모양이 빠르게 바뀜)에는 입술 깨물기/뜯기를 판정하지 않는다(DEC-006).
import type { Thresholds } from '../config/thresholds';
import { BLENDSHAPE } from '../shared/mediapipe';

export interface MouthActivity {
  /** 최근 talking.windowMs 동안 jawOpen 표준편차. 표본이 motion.minSamples보다 적으면 null */
  jawOpenStd: number | null;
  /** jawOpenStd ≥ talking.jawOpenStdMin (표본 부족이면 false) */
  talking: boolean;
}

interface Sample {
  t: number;
  v: number;
}

/** jawOpen 시간 창. 얼굴이 사라지면 clear()로 비운다 */
export class MouthActivityWindow {
  private samples: Sample[] = [];
  constructor(private readonly windowMs: number) {}

  push(t: number, jawOpen: number): void {
    this.samples.push({ t, v: jawOpen });
    const from = t - this.windowMs;
    while (this.samples.length > 0 && this.samples[0]!.t < from) this.samples.shift();
  }

  clear(): void {
    this.samples = [];
  }

  /** 창 안 값의 표준편차. 표본이 minSamples보다 적으면 null */
  std(minSamples: number): number | null {
    const n = this.samples.length;
    if (n < minSamples) return null;
    let mean = 0;
    for (const s of this.samples) mean += s.v;
    mean /= n;
    let v = 0;
    for (const s of this.samples) v += (s.v - mean) ** 2;
    return Math.sqrt(v / n);
  }
}

/** 이번 프레임의 jawOpen을 넣고 말하는 중 여부를 계산한다 (blendshape가 없으면 0으로 본다) */
export function mouthActivity(win: MouthActivityWindow, t: number, blendshapes: Record<string, number>, th: Thresholds): MouthActivity {
  win.push(t, blendshapes[BLENDSHAPE.jawOpen] ?? 0);
  const jawOpenStd = win.std(th.motion.minSamples);
  return { jawOpenStd, talking: jawOpenStd !== null && jawOpenStd >= th.talking.jawOpenStdMin };
}
