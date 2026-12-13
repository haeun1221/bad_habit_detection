// 얼굴 미인식 이유 (SPEC 4.3, DEC-018, task-06): 우선순위 6개, afterMs(10초) 미만이면 null.
import { describe, expect, it } from 'vitest';
import { thresholds, timing } from '../../src/config/thresholds';
import { createFaceVisibility } from '../../src/detectors/faceVisibility';
import type { Frame, FrameMeta } from '../../src/shared/types';
import { frontalFace } from '../fixtures/synthetic/build';

const AFTER = thresholds.faceNotice.afterMs;

function noFace(t: number, meta?: FrameMeta): Frame {
  return { t, face: null, hands: [], ...(meta ? { meta } : {}) };
}

function withFace(t: number, center: [number, number] = [0.5, 0.5], width?: number): Frame {
  return { t, face: frontalFace({ center, ...(width !== undefined ? { width } : {}) }), hands: [] };
}

/** 얼굴을 한 번 보여 준 뒤 afterMs 동안 얼굴 없음 → 마지막 프레임의 이유 */
function after(first: Frame | null, meta?: FrameMeta, lastMeta?: FrameMeta) {
  const v = createFaceVisibility();
  if (first) v.step(first);
  const start = (first?.t ?? 0) + 1;
  const results = [v.step(noFace(start, meta)), v.step(noFace(start + AFTER - 1, lastMeta ?? meta))];
  results.push(v.step(noFace(start + AFTER, lastMeta ?? meta)));
  return results;
}

describe('faceVisibility', () => {
  it('얼굴 없음이 afterMs 미만이면 null, 이상이면 이유 (기본 notDetected)', () => {
    expect(after(withFace(0))).toEqual([null, null, 'notDetected']);
  });

  it('얼굴이 다시 보이면 null로 돌아가고 시간을 다시 센다', () => {
    const v = createFaceVisibility();
    v.step(noFace(0));
    expect(v.step(noFace(AFTER))).toBe('notDetected');
    expect(v.step(withFace(AFTER + 1))).toBeNull();
    expect(v.step(noFace(AFTER + 2))).toBeNull();
    expect(v.step(noFace(2 * AFTER + 1))).toBeNull();
    expect(v.step(noFace(2 * AFTER + 2))).toBe('notDetected');
  });

  it('1. 카메라 오류가 가장 먼저 (어둡고 가장자리여도)', () => {
    expect(after(withFace(0, [0.01, 0.5]), { cameraError: 'NotAllowedError', brightness: 0 }).at(-1)).toBe('cameraUnavailable');
  });

  it('2. 밝기 < blockedBrightness → cameraBlocked (어두움보다 먼저)', () => {
    expect(after(withFace(0), { brightness: thresholds.faceNotice.blockedBrightness / 2 }).at(-1)).toBe('cameraBlocked');
  });

  it('3. 밝기 < darkBrightness → tooDark', () => {
    const b = (thresholds.faceNotice.blockedBrightness + thresholds.faceNotice.darkBrightness) / 2;
    expect(after(withFace(0, [0.01, 0.5]), { brightness: b }).at(-1)).toBe('tooDark');
  });

  it('밝기는 마지막으로 받은 값을 쓴다 (1초마다 한 프레임에만 들어옴)', () => {
    expect(after(withFace(0), { brightness: 0 }, {}).at(-1)).toBe('cameraBlocked');
  });

  it('4. 마지막 얼굴 중심이 테두리 edgeMargin 안 → outOfFrame (너무 멂보다 먼저)', () => {
    const m = thresholds.faceNotice.edgeMargin;
    expect(after(withFace(0, [m / 2, 0.5], 0.05), { brightness: 0.5 }).at(-1)).toBe('outOfFrame');
    expect(after(withFace(0, [0.5, 1 - m / 2]), { brightness: 0.5 }).at(-1)).toBe('outOfFrame');
  });

  it('5. 마지막 얼굴 너비 < minFaceWidth → tooFar', () => {
    expect(after(withFace(0, [0.5, 0.5], thresholds.faceNotice.minFaceWidth / 2), { brightness: 0.5 }).at(-1)).toBe('tooFar');
    expect(after(withFace(0, [0.5, 0.5], thresholds.faceNotice.minFaceWidth * 2), { brightness: 0.5 }).at(-1)).toBe('notDetected');
  });

  it('6. 얼굴을 한 번도 못 봤고 밝기 정상 → notDetected', () => {
    expect(after(null, { brightness: 0.5 }).at(-1)).toBe('notDetected');
  });

  it('?fast=1이면 afterMs가 1/10', () => {
    const v = createFaceVisibility(timing(true));
    v.step(noFace(0));
    expect(v.step(noFace(AFTER / 10 - 1))).toBeNull();
    expect(v.step(noFace(AFTER / 10))).toBe('notDetected');
  });

  it('reset하면 기억한 밝기·얼굴을 지운다', () => {
    const v = createFaceVisibility();
    v.step(noFace(0, { brightness: 0 }));
    v.reset();
    v.step(noFace(1));
    expect(v.step(noFace(1 + AFTER))).toBe('notDetected');
  });
});
