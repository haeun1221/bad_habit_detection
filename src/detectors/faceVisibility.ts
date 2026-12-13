// 얼굴 미인식 이유 추측 (SPEC 4.3 "얼굴 미인식 이유", DEC-018, FR-15, task-06). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// 얼굴 없음이 faceNotice.afterMs(10초, ?fast=1이면 1/10) 이상 이어질 때만 이유 하나를 돌려준다. 그 전과 얼굴이 보이면 null.
// 우선순위: 카메라 오류 → 가려짐(아주 어두움) → 어두움 → 화면 가장자리 → 너무 멂 → 그 밖.
// 밝기는 1초마다 한 프레임에만 들어오므로(meta.brightness) 마지막 값을 기억한다. 얼굴 위치·크기는 마지막으로 보인 얼굴 기준.
import { thresholds as defaultThresholds, type Thresholds } from '../config/thresholds';
import { FACE } from '../shared/mediapipe';
import type { FaceNoticeReason, Frame } from '../shared/types';

export interface FaceVisibility {
  /** 프레임마다 부른다. 안내할 이유 또는 null */
  step(frame: Frame): FaceNoticeReason | null;
  /** 세션을 다시 시작할 때 */
  reset(): void;
}

export function createFaceVisibility(th: Thresholds = defaultThresholds): FaceVisibility {
  const { afterMs, blockedBrightness, darkBrightness, edgeMargin, minFaceWidth } = th.faceNotice;
  // 정규화 y 거리를 정규화 x(영상 너비) 단위로 바꾸는 비율 (SPEC 4.2 가로세로비 보정)
  const yToX = th.camera.height / th.camera.width;

  let missingSince: number | null = null;
  let lastCenter: [number, number] | null = null;
  let lastWidth: number | null = null;
  let brightness: number | undefined;

  const reason = (frame: Frame): FaceNoticeReason => {
    if (frame.meta?.cameraError) return 'cameraUnavailable';
    if (brightness !== undefined && brightness < blockedBrightness) return 'cameraBlocked';
    if (brightness !== undefined && brightness < darkBrightness) return 'tooDark';
    if (lastCenter) {
      const [x, y] = lastCenter;
      if (x < edgeMargin || x > 1 - edgeMargin || y < edgeMargin || y > 1 - edgeMargin) return 'outOfFrame';
    }
    if (lastWidth !== null && lastWidth < minFaceWidth) return 'tooFar';
    return 'notDetected';
  };

  return {
    step(frame) {
      if (frame.meta?.brightness !== undefined) brightness = frame.meta.brightness;
      const face = frame.face;
      if (face) {
        const a = face.landmarks[FACE.widthLeft];
        const b = face.landmarks[FACE.widthRight];
        if (a && b) {
          lastCenter = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          lastWidth = Math.hypot(b[0] - a[0], (b[1] - a[1]) * yToX);
        }
        missingSince = null;
        return null;
      }
      missingSince ??= frame.t;
      return frame.t - missingSince >= afterMs ? reason(frame) : null;
    },
    reset() {
      missingSince = null;
      lastCenter = null;
      lastWidth = null;
      brightness = undefined;
    },
  };
}
