import { describe, expect, it } from 'vitest';
import { FAST_SCALED_PATHS, thresholds, timing } from '../../src/config/thresholds';

describe('thresholds.timing', () => {
  it('fast=false면 원본과 같은 값을 돌려준다', () => {
    expect(timing(false)).toEqual(thresholds);
  });

  it('fast=true면 머무름·쿨다운·말풍선·얼굴 미인식 안내 시간만 fastFactor(1/10)로 줄인다', () => {
    const f = thresholds.fastFactor;
    const t = timing(true);
    expect(f).toBe(0.1);
    expect(t.dwellMs.chinRest).toBe(thresholds.dwellMs.chinRest * f);
    expect(t.dwellMs.nailBiting).toBe(Math.round(thresholds.dwellMs.nailBiting * f));
    expect(t.dwellMs.lipBiting).toBe(Math.round(thresholds.dwellMs.lipBiting * f));
    expect(t.alert.cooldownMs).toBe(6_000);
    expect(t.alert.balloonMs).toBe(500);
    expect(t.faceNotice.afterMs).toBe(1_000);
  });

  it('fast=true여도 시간이 아닌 값과 분석 창 시간은 그대로 둔다', () => {
    const t = timing(true);
    const expected = {
      ...thresholds,
      dwellMs: t.dwellMs,
      alert: { ...thresholds.alert, cooldownMs: t.alert.cooldownMs, balloonMs: t.alert.balloonMs },
      faceNotice: { ...thresholds.faceNotice, afterMs: t.faceNotice.afterMs },
    };
    expect(t).toEqual(expected);
    expect(t.gapMs).toBe(thresholds.gapMs);
    expect(t.talking.windowMs).toBe(thresholds.talking.windowMs);
    expect(t.motion.windowMs).toBe(thresholds.motion.windowMs);
    expect(t.dev.snapshotMs).toBe(thresholds.dev.snapshotMs);
    expect(t.alert.maxStacked).toBe(thresholds.alert.maxStacked);
    expect(t.chinRest.w.tipOnly).toBe(thresholds.chinRest.w.tipOnly);
  });

  it('줄이는 경로는 모두 …Ms 이름이다', () => {
    for (const path of FAST_SCALED_PATHS) {
      expect(path.split('.').at(-1)).toMatch(/Ms$/);
    }
  });

  it('원본을 바꾸지 않는다', () => {
    timing(true);
    expect(thresholds.dwellMs.chinRest).toBe(10_000);
    expect(thresholds.alert.cooldownMs).toBe(60_000);
  });
});
