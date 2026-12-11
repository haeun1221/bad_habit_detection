// 손 모양 (SPEC 4.2): 손끝 5개, 손목, MCP 4개, 손가락 방향, 엄지-검지 집기 거리. 모두 얼굴 좌표계(단위: 얼굴 너비).
import { HAND, HAND_MCPS, HAND_TIPS } from '../shared/mediapipe';
import type { Handedness, HandResult } from '../shared/types';
import type { FaceFrame } from './faceZones';
import { toFace } from './faceZones';
import { angleFromUpDeg, centroid, distance, sub, type Vec2 } from './geometry';

/** 중지 MCP (손가락 방향 기준) */
const MIDDLE_MCP = HAND_MCPS[1]!;

export interface HandShape {
  handedness: Handedness;
  wrist: Vec2;
  /** 검지·중지·약지·새끼 MCP */
  mcps: Vec2[];
  /** 엄지·검지·중지·약지·새끼 끝 */
  tips: Vec2[];
  /** 손바닥 중심 = 손목과 MCP 4개의 평균 */
  palm: Vec2;
  /** 손목 → 중지 MCP 방향. 0 = 얼굴 위쪽, +90 = 얼굴 +x 쪽 (도) */
  fingerAngleDeg: number;
  /** 엄지 끝–검지 끝 거리 */
  pinch: number;
  /** 엄지 끝·검지 끝의 중점 (입술 뜯기 집기 위치, task-04) */
  pinchMid: Vec2;
  /** 손목 → 중지 MCP 거리 (손 크기) */
  size: number;
}

export function handShape(hand: HandResult, frame: FaceFrame): HandShape {
  const at = (i: number): Vec2 => toFace(frame, hand.landmarks[i] ?? [0, 0, 0]);
  const wrist = at(HAND.wrist);
  const mcps = HAND_MCPS.map(at);
  const tips = HAND_TIPS.map(at);
  const middle = at(MIDDLE_MCP);
  return {
    handedness: hand.handedness,
    wrist,
    mcps,
    tips,
    palm: centroid([wrist, ...mcps]),
    fingerAngleDeg: angleFromUpDeg(sub(middle, wrist)),
    pinch: distance(at(HAND.thumbTip), at(HAND.indexTip)),
    pinchMid: centroid([at(HAND.thumbTip), at(HAND.indexTip)]),
    size: distance(wrist, middle),
  };
}
