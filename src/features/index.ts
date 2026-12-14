// 특징 계산 (SPEC 4.2): Frame → Features. 얼굴이 없으면 null.
// 움직임은 시간 창이 필요해서 호출 사이의 상태(FeatureHistory)를 받는다: computeFeatures(frame, history).
// task-04: 손끝·집기 중점의 움직임(손톱·입술 판정의 "작은 반복 움직임")과 입 움직임(말하는 중)을 더했다.
import { thresholds as defaultThresholds, type Thresholds } from '../config/thresholds';
import { FACE } from '../shared/mediapipe';
import type { Frame } from '../shared/types';
import { buildZones, faceFrameOf, imageAspect, toFace, toImage, type FaceZones } from './faceZones';
import { centroid, type Vec2 } from './geometry';
import { handShape, type HandShape } from './handShape';
import { headPose, type HeadPose } from './headPose';
import { MotionWindow } from './motion';
import { mouthActivity, MouthActivityWindow, type MouthActivity } from './mouthActivity';
import { FrameSmoother, type SmoothingKind } from './smoothing';

export interface HandFeatures extends HandShape {
  /** 손바닥이 얼굴 중심선의 어느 쪽인지: +1 = 얼굴 +x 쪽(454 쪽), −1 = 반대쪽 */
  side: 1 | -1;
  /** 머리-손 상대 이동: 최근 motion.windowMs 동안 얼굴 좌표계에서 손바닥 중심의 흩어짐. 표본 부족이면 null */
  relMotion: number | null;
  /** 손끝 5개(엄지·검지·중지·약지·새끼)의 움직임 (얼굴 좌표계, 최근 motion.windowMs) */
  tipMotion: PointMotion[];
  /** 엄지·검지 끝 중점(pinchMid)의 움직임 */
  pinchMotion: PointMotion;
}

/** 점 하나의 최근 움직임. 표본이 motion.minSamples보다 적으면 둘 다 null */
export interface PointMotion {
  /** 흩어짐 (얼굴 너비) */
  std: number | null;
  /** 초당 방향 전환 횟수 (motion.reversalStep보다 작은 떨림은 세지 않음) */
  reversalsPerSec: number | null;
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
  /** 말하는 중 여부 (task-04) */
  mouth: MouthActivity;
  /**
   * 이 프레임의 손이 재사용한 결과인지 (frame.meta.handsReused, DEC-056). 참이면 손 움직임 창에 표본을 넣지 않았고
   * (움직임 값은 직전 창 그대로), 판정기는 손 판정 근거를 새로 만들지 않고 직전 판정을 이어 간다
   */
  handsReused: boolean;
}

export interface FeatureHistory {
  readonly th: Thresholds;
  readonly smoother: FrameSmoother;
  readonly head: MotionWindow;
  readonly hands: Map<string, MotionWindow>;
  /** 손(handedness)별 손끝 5개 움직임 창 */
  readonly tips: Map<string, MotionWindow[]>;
  /** 손(handedness)별 집기 중점 움직임 창 */
  readonly pinch: Map<string, MotionWindow>;
  readonly mouth: MouthActivityWindow;
}

export function createFeatureHistory(th: Thresholds = defaultThresholds, smoothing: SmoothingKind = th.smoothing.kind): FeatureHistory {
  return {
    th,
    smoother: new FrameSmoother(smoothing, th.smoothing),
    head: new MotionWindow(th.motion.windowMs),
    hands: new Map(),
    tips: new Map(),
    pinch: new Map(),
    mouth: new MouthActivityWindow(th.talking.windowMs),
  };
}

function pointMotion(win: MotionWindow, th: Thresholds): PointMotion {
  return { std: win.std(th.motion.minSamples), reversalsPerSec: win.reversalsPerSecond(th.motion.minSamples, th.motion.reversalStep) };
}

function windowOf<T>(map: Map<string, T>, key: string, make: () => T): T {
  let win = map.get(key);
  if (!win) {
    win = make();
    map.set(key, win);
  }
  return win;
}

/**
 * 같은 쪽 손 중복 제거 (DEC-058, lesson 008): handedness가 같은 손이 둘 이상이면 첫 번째 손만 남긴다.
 * MediaPipe가 같은 손을 한 번 더 잡으면(유령 손) 보정기·움직임 창이 handedness로 손을 찾아 같은 관측을 두 번 세게 된다.
 * 특징 계산 입구(보정 전)에서만 거르고, 공급자 출력과 녹화 원본은 그대로 둔다.
 */
export function uniqueHands(frame: Frame): Frame {
  const seen = new Set<string>();
  const hands = frame.hands.filter((h) => {
    if (seen.has(h.handedness)) return false;
    seen.add(h.handedness);
    return true;
  });
  return hands.length === frame.hands.length ? frame : { ...frame, hands };
}

export function computeFeatures(input: Frame, history: FeatureHistory): Features | null {
  const { th } = history;
  const raw = uniqueHands(input);
  // DEC-056: 손을 재사용한 프레임은 손을 새 관측으로 세지 않는다 (공급자가 단 표시만 본다)
  const handsReused = raw.meta?.handsReused === true;
  const frame = history.smoother.smooth(raw, { handsReused });
  const aspect = imageAspect(th);
  const face = frame.face;
  const ff = face ? faceFrameOf(face.landmarks, aspect) : null;
  if (!face || !ff) {
    history.head.clear();
    history.hands.clear();
    history.tips.clear();
    history.pinch.clear();
    history.mouth.clear();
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
    const newWindow = () => new MotionWindow(th.motion.windowMs);
    const win = windowOf(history.hands, h.handedness, newWindow);
    const tipWins = windowOf(history.tips, h.handedness, () => shape.tips.map(newWindow));
    const pinchWin = windowOf(history.pinch, h.handedness, newWindow);
    if (!handsReused) {
      win.push(frame.t, shape.palm);
      shape.tips.forEach((p, i) => tipWins[i]!.push(frame.t, p));
      pinchWin.push(frame.t, shape.pinchMid);
    }
    return {
      ...shape,
      side: shape.palm[0] >= 0 ? 1 : -1,
      relMotion: win.std(th.motion.minSamples),
      tipMotion: tipWins.map((w) => pointMotion(w, th)),
      pinchMotion: pointMotion(pinchWin, th),
    };
  });
  for (const map of [history.hands, history.tips, history.pinch]) {
    for (const key of [...map.keys()]) if (!seen.has(key)) map.delete(key);
  }

  return {
    t: frame.t,
    faceWidth: ff.width,
    pose: headPose(lm, face.matrix, aspect),
    headMotion: history.head.std(th.motion.minSamples),
    zones,
    hands,
    blendshapes: face.blendshapes,
    mouth: mouthActivity(history.mouth, frame.t, face.blendshapes, th),
    handsReused,
  };
}

export type { FaceZones } from './faceZones';
export type { HeadPose } from './headPose';
export type { HandShape } from './handShape';
export type { SmoothingKind } from './smoothing';
export type { MouthActivity } from './mouthActivity';
