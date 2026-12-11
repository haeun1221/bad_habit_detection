// 특징 계산 (SPEC 4.2): Frame → Features. 얼굴이 없으면 null.
// 움직임은 시간 창이 필요해서 호출 사이의 상태(FeatureHistory)를 받는다: computeFeatures(frame, history).
import { thresholds as defaultThresholds, type Thresholds } from '../config/thresholds';
import { FACE } from '../shared/mediapipe';
import type { Frame } from '../shared/types';
import { buildZones, faceFrameOf, imageAspect, toFace, toImage, type FaceZones } from './faceZones';
import { centroid, type Vec2 } from './geometry';
import { handShape, type HandShape } from './handShape';
import { headPose, type HeadPose } from './headPose';
import { MotionWindow } from './motion';
import { FrameSmoother, type SmoothingKind } from './smoothing';

export interface HandFeatures extends HandShape {
  /** 손바닥이 얼굴 중심선의 어느 쪽인지: +1 = 얼굴 +x 쪽(454 쪽), −1 = 반대쪽 */
  side: 1 | -1;
  /** 머리-손 상대 이동: 최근 motion.windowMs 동안 얼굴 좌표계에서 손바닥 중심의 흩어짐. 표본 부족이면 null */
  relMotion: number | null;
}

export interface Features {
  t: number;
  /** 얼굴 너비 (가로세로비를 맞춘 영상 좌표, 영상 높이 = 1) */
  faceWidth: number;
  pose: HeadPose;
  /** 머리 이동: 최근 motion.windowMs 동안 얼굴 중심(234·454 중점)의 흩어짐 / 얼굴 너비. 표본 부족이면 null */
  headMotion: number | null;
  zones: FaceZones;
  hands: HandFeatures[];
  blendshapes: Record<string, number>;
}

export interface FeatureHistory {
  readonly th: Thresholds;
  readonly smoother: FrameSmoother;
  readonly head: MotionWindow;
  readonly hands: Map<string, MotionWindow>;
}

export function createFeatureHistory(th: Thresholds = defaultThresholds, smoothing: SmoothingKind = th.smoothing.kind): FeatureHistory {
  return { th, smoother: new FrameSmoother(smoothing, th.smoothing), head: new MotionWindow(th.motion.windowMs), hands: new Map() };
}

export function computeFeatures(raw: Frame, history: FeatureHistory): Features | null {
  const { th } = history;
  const frame = history.smoother.smooth(raw);
  const aspect = imageAspect(th);
  const face = frame.face;
  const ff = face ? faceFrameOf(face.landmarks, aspect) : null;
  if (!face || !ff) {
    history.head.clear();
    history.hands.clear();
    return null;
  }
  const lm = face.landmarks;
  const local = (i: number): Vec2 => toFace(ff, lm[i] ?? [0, 0, 0]);
  const zones = buildZones(local, th);

  const center = centroid([toImage(lm[FACE.widthLeft]!, aspect), toImage(lm[FACE.widthRight]!, aspect)]);
  history.head.push(frame.t, [center[0] / ff.width, center[1] / ff.width]);

  const seen = new Set<string>();
  const hands: HandFeatures[] = frame.hands.map((h) => {
    const shape = handShape(h, ff);
    seen.add(h.handedness);
    let win = history.hands.get(h.handedness);
    if (!win) {
      win = new MotionWindow(th.motion.windowMs);
      history.hands.set(h.handedness, win);
    }
    win.push(frame.t, shape.palm);
    return { ...shape, side: shape.palm[0] >= 0 ? 1 : -1, relMotion: win.std(th.motion.minSamples) };
  });
  for (const key of [...history.hands.keys()]) if (!seen.has(key)) history.hands.delete(key);

  return {
    t: frame.t,
    faceWidth: ff.width,
    pose: headPose(lm, face.matrix, aspect),
    headMotion: history.head.std(th.motion.minSamples),
    zones,
    hands,
    blendshapes: face.blendshapes,
  };
}

export type { FaceZones } from './faceZones';
export type { HeadPose } from './headPose';
export type { HandShape } from './handShape';
export type { SmoothingKind } from './smoothing';
