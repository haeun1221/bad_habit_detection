// 입술 집기 자세 (SPEC 4.3, DEC-053, lesson 005). 입술 판정기 (b)의 자세 조건(움직임 조건 제외)이다.
//   엄지-검지 끝 거리 ≤ lip.pinchMax 그리고 두 끝의 중점이 바깥 입술 윤곽에서 zones.lipBand 이내.
// 입술 판정기는 이 자세에 움직임 조건을 더해 (b)를 판정하고, 턱 괴기 판정기는 이 자세의 손을 받침으로 세지 않는다.
import type { Thresholds } from '../config/thresholds';
import { distanceToLips } from '../features/faceZones';
import type { Features, HandFeatures } from '../features/index';

export interface LipPinchPosture {
  /** 엄지-검지 끝 거리 ≤ lip.pinchMax */
  pinchOk: boolean;
  /** 집기 중점과 바깥 입술 윤곽 사이 거리 (윤곽 안이면 0) */
  dist: number;
  /** dist ≤ zones.lipBand */
  placeOk: boolean;
  /** pinchOk 그리고 placeOk */
  posture: boolean;
}

export function lipPinchPosture(f: Features, hand: HandFeatures, th: Thresholds): LipPinchPosture {
  const pinchOk = hand.pinch <= th.lip.pinchMax;
  const dist = distanceToLips(hand.pinchMid, f.zones);
  const placeOk = dist <= th.zones.lipBand;
  return { pinchOk, dist, placeOk, posture: pinchOk && placeOk };
}

export function isLipPinchPosture(f: Features, hand: HandFeatures, th: Thresholds): boolean {
  return lipPinchPosture(f, hand, th).posture;
}
