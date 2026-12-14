// 턱 괴기 판정 (SPEC 4.3, DEC-006, FR-04). 손별 점수를 합산하고 가장 높은 손을 쓴다.
//
// 신호(가중치 thresholds.chinRest.w):
//   baseInZone     손목 또는 MCP가 받침 구역(chinZone 또는 광대선 아래 얼굴 옆선 띠, DEC-036) 안
//                  (손바닥·손목·주먹·마디가 머리를 받침). 받침은 필수 조건이다(DEC-037, lesson 001)
//                  그 손이 입술 집기 자세(lipPinch.ts, 입술 판정기 (b)의 자세 조건)이면 받침이 아니다(DEC-053, lesson 005)
//   wristBelowChin 손목이 턱 끝보다 아래 (얼굴 좌표계)
//   fingersUp      손목→중지 MCP 방향이 얼굴 위쪽에서 fingersUpMaxDeg 안
//   headTilt       머리 roll이 손 쪽으로 minTiltDeg 이상
//   moveTogether   머리-손 상대 이동(relMotion) ≤ maxRelMotion
//   tipOnly (−)    손끝이 입 구역(innerMouth 또는 lipOutline 띠) 안이고 손목·MCP는 모두 밖
//   pinchPosture   (점수에 쓰지 않음, 개발 표시용) 입술 집기 자세. 참이면 baseInZone이 거짓이 된다
// 받침이 없는 손은 점수를 scoreMatch보다 한 단계 아래로 깎는다(판단 보류까지만). 손이 둘이면 깎은 점수가 가장 높은 손,
// 같으면 받침이 있는 손을 쓴다 → 받침이 있는 손 중 최고 점수가 확정 후보가 된다.
// match = (깎은) 점수 ≥ scoreMatch 그리고 머리 정지(이동 ≤ maxHeadMotion, 또는 고른 손이 moveTogether이고 이동 ≤ maxHeadMotionTogether, lesson 006)
// ambiguous = scoreUncertain ≤ 점수 < scoreMatch
// confidence = (점수 − scoreUncertain) / (최대 점수 − scoreUncertain), 0~1
// 얼굴이 없거나 손이 없으면 판단 보류(FR-07).
import type { Thresholds } from '../config/thresholds';
import { inInnerMouth, inLipArea, inSupportZone } from '../features/faceZones';
import { clamp } from '../features/geometry';
import type { Features, HandFeatures } from '../features/index';
import type { HabitState } from '../shared/types';
import { isLipPinchPosture } from './lipPinch';
import { HabitStateMachine, NO_INPUT, type Signal } from './stateMachine';

export interface ChinRestSignals {
  baseInZone: boolean;
  wristBelowChin: boolean;
  fingersUp: boolean;
  headTilt: boolean;
  moveTogether: boolean;
  tipOnly: boolean;
  /** 입술 집기 자세 (DEC-053). 참이면 받침(baseInZone)으로 세지 않는다. 점수에는 직접 쓰지 않는다 */
  pinchPosture: boolean;
}

export interface ChinRestDetail extends Signal {
  /** 판단 근거: 입력 없음(얼굴·손) / 점수 */
  reason: 'noFace' | 'noHand' | 'score';
  /** 판정에 쓴 점수 (받침이 없으면 깎은 값) */
  score: number;
  /** 고른 손이 받침 구역에 있는지. 입력 없음이면 null */
  supported: boolean | null;
  headMotion: number | null;
  /** 가장 높은 점수를 낸 손의 신호 */
  signals: ChinRestSignals | null;
  handIndex: number | null;
}

type Cfg = Thresholds['chinRest'];

export function handSignals(f: Features, hand: HandFeatures, th: Thresholds): ChinRestSignals {
  const c = th.chinRest;
  const base = [hand.wrist, ...hand.mcps];
  const tipsInMouth = hand.tips.some((p) => inInnerMouth(p, f.zones) || inLipArea(p, f.zones, th, c.tipMouthBand));
  const baseInMouth = base.some((p) => inLipArea(p, f.zones, th, c.tipMouthBand));
  // DEC-053: 입술을 집는 손은 머리를 받치는 행동이 아니다 (DEC-006)
  const pinchPosture = isLipPinchPosture(f, hand, th);
  return {
    baseInZone: !pinchPosture && base.some((p) => inSupportZone(p, f.zones, th)),
    wristBelowChin: hand.wrist[1] > f.zones.chin[1],
    fingersUp: Math.abs(hand.fingerAngleDeg) <= c.fingersUpMaxDeg,
    headTilt: f.pose.rollDeg * hand.side >= c.minTiltDeg,
    moveTogether: hand.relMotion !== null && hand.relMotion <= c.maxRelMotion,
    tipOnly: tipsInMouth && !baseInMouth,
    pinchPosture,
  };
}

export function scoreOf(s: ChinRestSignals, c: Cfg): number {
  return (
    (s.baseInZone ? c.w.baseInZone : 0) +
    (s.wristBelowChin ? c.w.wristBelowChin : 0) +
    (s.fingersUp ? c.w.fingersUp : 0) +
    (s.headTilt ? c.w.headTilt : 0) +
    (s.moveTogether ? c.w.moveTogether : 0) +
    (s.tipOnly ? c.w.tipOnly : 0)
  );
}

/**
 * 판정에 쓰는 점수 (DEC-037): 받침(baseInZone)이 없으면 scoreMatch보다 한 단계 아래로 깎아 확정 후보가 되지 못하게 한다.
 * 가중치가 정수라 점수도 정수다.
 */
export function supportedScore(s: ChinRestSignals, c: Cfg): number {
  const score = scoreOf(s, c);
  return s.baseInZone ? score : Math.min(score, c.scoreMatch - 1);
}

/** 양의 가중치 합 */
export function maxScore(c: Cfg): number {
  return Object.values(c.w).reduce((sum, w) => sum + Math.max(0, w), 0);
}

/**
 * 머리 정지 조건 (lesson 006): 머리가 정지했거나(≤ maxHeadMotion), 받침 손이 머리와 함께 움직이면(moveTogether)
 * maxHeadMotionTogether까지 허용한다. 손으로 턱을 받친 채 얼굴 각도를 바꾸는 경우를 끊지 않는다.
 */
export function isHeadSteady(headMotion: number | null, moveTogether: boolean, c: Cfg): boolean {
  if (headMotion === null) return false;
  return headMotion <= c.maxHeadMotion || (moveTogether && headMotion <= c.maxHeadMotionTogether);
}

export function chinRestSignal(f: Features | null, th: Thresholds): ChinRestDetail {
  const c = th.chinRest;
  if (!f) return { ...NO_INPUT, reason: 'noFace', score: 0, supported: null, headMotion: null, signals: null, handIndex: null };
  if (f.hands.length === 0) {
    return { ...NO_INPUT, reason: 'noHand', score: 0, supported: null, headMotion: f.headMotion, signals: null, handIndex: null };
  }
  let best = -Infinity;
  let bestSignals: ChinRestSignals | null = null;
  let bestIndex: number | null = null;
  f.hands.forEach((hand, i) => {
    const s = handSignals(f, hand, th);
    const score = supportedScore(s, c);
    const preferSupported = score === best && s.baseInZone && !(bestSignals as ChinRestSignals | null)?.baseInZone;
    if (score > best || preferSupported) {
      best = score;
      bestSignals = s;
      bestIndex = i;
    }
  });
  const still = isHeadSteady(f.headMotion, (bestSignals as ChinRestSignals | null)?.moveTogether ?? false, c);
  const match = best >= c.scoreMatch && still;
  const ambiguous = best >= c.scoreUncertain && best < c.scoreMatch;
  const confidence = clamp((best - c.scoreUncertain) / (maxScore(c) - c.scoreUncertain), 0, 1);
  const supported = (bestSignals as ChinRestSignals | null)?.baseInZone ?? false;
  return { match, ambiguous, confidence, reason: 'score', score: best, supported, headMotion: f.headMotion, signals: bestSignals, handIndex: bestIndex };
}

export interface Detector {
  readonly habit: HabitState['habit'];
  step(f: Features | null, t: number): HabitState;
}

export interface ChinRestDetector extends Detector {
  /** 마지막 프레임의 판단 근거 (개발 표시·테스트용) */
  readonly last: ChinRestDetail | null;
  /** 현재 candidate의 누적 머무름 (ms) */
  readonly dwellMs: number;
  /** 신호를 새로 계산하지 않고 상태 머신만 진행한다 (손 재사용 프레임에서 직전 신호를 이어 갈 때, DEC-056) */
  commit(signal: Signal, t: number): HabitState;
}

/** th는 timing(fast)의 결과를 넘긴다 (?fast=1이면 dwellMs가 1/10) */
export function createChinRestDetector(th: Thresholds): ChinRestDetector {
  const sm = new HabitStateMachine('chinRest', { dwellMs: th.dwellMs.chinRest, gapMs: th.gapMs });
  let last: ChinRestDetail | null = null;
  return {
    habit: 'chinRest',
    get last() {
      return last;
    },
    get dwellMs() {
      return sm.dwellMs;
    },
    commit(signal, t) {
      return sm.step(signal, t);
    },
    step(f, t) {
      last = chinRestSignal(f, th);
      return sm.step(last, t);
    },
  };
}
