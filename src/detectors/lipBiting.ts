// 입술 깨물기/뜯기 판정 (SPEC 4.3, DEC-006, DEC-010, FR-06, task-04). 두 신호 중 하나가 이어지면 인정한다.
// DEC-038: MVP는 (b) 집기만 판정한다. (a)는 lip.noHandEnabled가 false면 match도 확신도도 내지 않는다(값은 개발 표시용으로 계산).
//
// 행동 정의(DEC-006)의 핵심 조건은 모두 **필수**다(lesson 001 Prevention 7):
//   (a) 손 없음: 입 근처(바깥 입술 윤곽에서 lip.handNearMouth 이내)에 손 점(손끝·손목·MCP)이 없고,
//       max(mouthRollLower, mouthRollUpper, 평균 mouthPress) ≥ lip.blendshapeMin.
//   (b) 집기: 엄지-검지 끝 거리 ≤ lip.pinchMax, 두 끝의 중점이 lipOutline 띠(zones.lipBand) 안,
//       중점의 작은 반복 움직임(lip.motionMin~motionMax 또는 lip.minReversals/초).
//   말하는 중(features.mouth.talking)이면 판정하지 않는다: match = false, 판단 보류, confidence 0.
// confidence: (a) blendshape 값의 초과 정도, (b) 집기 거리·위치·움직임 충족 정도의 평균. 둘 중 큰 값.
// DEC-059(lesson 008): 집는 손(best)의 검지 끝 깊이(innerMouthDepth)와 "안쪽 입술선 근처"(깊이 ≥ −zones.boundaryMargin) 여부를
// 판단 근거로 내놓는다. 이 판정기는 match를 바꾸지 않고, 통합기(combine.ts)가 손톱·입술 둘 다 보류(ambiguous_mouth)로 바꾼다.
// 얼굴이 없으면 판단 보류(입력 없음). 손: (a)가 꺼져 있으면(lip.noHandEnabled = false, DEC-038) 판정에 쓰는 신호가 (b) 집기뿐이라
// 손이 필수 입력이다. 손이 없으면 입력 없음(noHand) → 판단 보류(FR-07, SPEC 4.3 공통 규칙, 알림·기록 없음).
// (a)가 켜져 있으면 손 없이도 판정하므로 손은 필수 입력이 아니다.
import type { Thresholds } from '../config/thresholds';
import { distanceToLips, innerMouthDepth } from '../features/faceZones';
import type { Features, HandFeatures } from '../features/index';
import { BLENDSHAPE, HAND, HAND_TIPS } from '../shared/mediapipe';
import { atLeastScore, atMostScore, mean, repeatMotion } from './confidence';
import { lipPinchPosture } from './lipPinch';
import { createSignalDetector, type DetailBase, type SignalDetector } from './signalDetector';
import { NO_INPUT } from './stateMachine';

/** blendshape 값의 최대 (0~1) */
const BLENDSHAPE_FULL = 1;
/** HandFeatures.tips 안의 검지 끝 위치 */
const INDEX_TIP = HAND_TIPS.indexOf(HAND.indexTip);

export interface LipDetail extends DetailBase {
  /** noFace·noHand = 입력 없음(noHand는 (a)가 꺼져 있을 때만), talking = 말하는 중(보류), blendshape = (a) 충족, pinch = (b) 충족, none = 둘 다 아님 */
  reason: 'noFace' | 'noHand' | 'talking' | 'blendshape' | 'pinch' | 'none';
  /** match일 때 어느 신호인지 */
  mode: 'blendshape' | 'pinch' | null;
  talking: boolean;
  jawOpenStd: number | null;
  /** 입 근처에 손이 있음 ((a)를 막는다) */
  handNearMouth: boolean;
  /** max(mouthRollLower, mouthRollUpper, 평균 mouthPress) */
  blendshape: number;
  /** (a) 손 없이 깨물기 판정이 켜져 있는지 (lip.noHandEnabled, DEC-038) */
  noHandEnabled: boolean;
  /** (b)에 쓴 손의 엄지-검지 거리. 손이 없으면 null */
  pinch: number | null;
  /** (b)에 쓴 손의 집기 중점 흩어짐 */
  pinchMotionStd: number | null;
  /** (b)에 쓴 손(집는 손)의 검지 끝 깊이 (innerMouthDepth: 안 +, 밖 −). 손이 없으면 null (DEC-059) */
  pinchIndexDepth: number | null;
  /** 집는 손의 검지 끝이 안쪽 입술선 근처(깊이 ≥ −zones.boundaryMargin). 통합기가 ambiguous_mouth에 쓴다 (DEC-059) */
  pinchIndexNearInnerLine: boolean;
  handIndex: number | null;
}

export function lipBlendshape(b: Record<string, number>): number {
  const press = ((b[BLENDSHAPE.mouthPressLeft] ?? 0) + (b[BLENDSHAPE.mouthPressRight] ?? 0)) / 2;
  return Math.max(b[BLENDSHAPE.mouthRollLower] ?? 0, b[BLENDSHAPE.mouthRollUpper] ?? 0, press);
}

function handNear(f: Features, hand: HandFeatures, th: Thresholds): boolean {
  return [...hand.tips, hand.wrist, ...hand.mcps].some((p) => distanceToLips(p, f.zones) <= th.lip.handNearMouth);
}

interface PinchEval {
  match: boolean;
  confidence: number;
  handIndex: number;
}

function pinchOf(f: Features, hand: HandFeatures, handIndex: number, th: Thresholds): PinchEval {
  const h = th.confidence.atThreshold;
  const { pinchOk, dist, placeOk } = lipPinchPosture(f, hand, th);
  const motion = repeatMotion(hand.pinchMotion, th.lip, h);
  const confidence = mean([atMostScore(hand.pinch, th.lip.pinchMax, h), atMostScore(dist, th.zones.lipBand, h), motion.score]);
  return { match: pinchOk && placeOk && motion.ok, confidence, handIndex };
}

export function lipSignal(f: Features | null, th: Thresholds): LipDetail {
  if (!f) {
    return {
      ...NO_INPUT,
      reason: 'noFace',
      mode: null,
      talking: false,
      jawOpenStd: null,
      handNearMouth: false,
      blendshape: 0,
      noHandEnabled: th.lip.noHandEnabled,
      pinch: null,
      pinchMotionStd: null,
      pinchIndexDepth: null,
      pinchIndexNearInnerLine: false,
      handIndex: null,
    };
  }
  const h = th.confidence.atThreshold;
  const near = f.hands.some((hand) => handNear(f, hand, th));
  const bs = lipBlendshape(f.blendshapes);
  // (a) 손이 입 근처에 있으면 blendshape 신호는 쓰지 않는다 (물 마시기·음식 등). 스위치가 꺼져 있으면(DEC-038) 쓰지 않는다
  const aOn = th.lip.noHandEnabled && !near;
  const aMatch = aOn && bs >= th.lip.blendshapeMin;
  const aConfidence = aOn ? atLeastScore(bs, th.lip.blendshapeMin, BLENDSHAPE_FULL, h) : 0;
  // (b) 손별로 보고, match인 손을 먼저, 그다음 확신도가 높은 손을 쓴다
  const pinches = f.hands.map((hand, i) => pinchOf(f, hand, i, th));
  const best = pinches.reduce<PinchEval | null>(
    (a, p) => (!a || (p.match && !a.match) || (p.match === a.match && p.confidence > a.confidence) ? p : a),
    null,
  );
  const bestHand = best ? f.hands[best.handIndex]! : null;
  const indexTip = bestHand ? bestHand.tips[INDEX_TIP] : undefined;
  const pinchIndexDepth = indexTip ? innerMouthDepth(indexTip, f.zones) : null;
  const common = {
    talking: f.mouth.talking,
    jawOpenStd: f.mouth.jawOpenStd,
    handNearMouth: near,
    blendshape: bs,
    noHandEnabled: th.lip.noHandEnabled,
    pinch: bestHand ? bestHand.pinch : null,
    pinchMotionStd: bestHand ? bestHand.pinchMotion.std : null,
    pinchIndexDepth,
    pinchIndexNearInnerLine: pinchIndexDepth !== null && pinchIndexDepth >= -th.zones.boundaryMargin,
    handIndex: best ? best.handIndex : null,
  };
  // (a)가 꺼져 있으면 손이 필수 입력: 손이 없으면 입력 없음(판단 보류)
  if (!th.lip.noHandEnabled && f.hands.length === 0) return { ...NO_INPUT, reason: 'noHand', mode: null, ...common };
  if (f.mouth.talking) return { match: false, ambiguous: true, confidence: 0, reason: 'talking', mode: null, ...common };
  const bMatch = best?.match ?? false;
  const confidence = Math.max(aConfidence, best?.confidence ?? 0);
  if (bMatch) return { match: true, ambiguous: false, confidence, reason: 'pinch', mode: 'pinch', ...common };
  if (aMatch) return { match: true, ambiguous: false, confidence, reason: 'blendshape', mode: 'blendshape', ...common };
  return { match: false, ambiguous: false, confidence, reason: 'none', mode: null, ...common };
}

export type LipBitingDetector = SignalDetector<LipDetail>;

/** th는 timing(fast)의 결과를 넘긴다 (?fast=1이면 dwellMs가 1/10) */
export function createLipBitingDetector(th: Thresholds): LipBitingDetector {
  return createSignalDetector('lipBiting', { dwellMs: th.dwellMs.lipBiting, gapMs: th.gapMs }, (f) => lipSignal(f, th));
}
