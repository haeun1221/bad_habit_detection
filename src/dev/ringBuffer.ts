// 최근 프레임 링 버퍼 (SPEC 2장, DEC-021, task-06). 개발 모드에서만 감지 창이 쓴다.
// 마지막 프레임 시각에서 dev.snapshotMs(3초) 안의 프레임만 메모리에 둔다. 파일로 저장하지 않는다
// (개발 모드 "아니에요"를 누르면 메인이 dev:snapshot으로 받아 tests/fixtures/false-positives/에 저장한다).
import { thresholds } from '../config/thresholds';
import type { Frame } from '../shared/types';

export class FrameRingBuffer {
  private frames: Frame[] = [];
  constructor(private readonly windowMs: number = thresholds.dev.snapshotMs) {}

  push(frame: Frame): void {
    this.frames.push(frame);
    const from = frame.t - this.windowMs;
    let drop = 0;
    while (drop < this.frames.length && this.frames[drop]!.t < from) drop += 1;
    if (drop > 0) this.frames.splice(0, drop);
  }

  /** 최근 windowMs 프레임 (복사본, 오래된 것부터) */
  snapshot(): Frame[] {
    return [...this.frames];
  }

  clear(): void {
    this.frames = [];
  }

  get size(): number {
    return this.frames.length;
  }
}
