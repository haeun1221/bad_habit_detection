// 턱 괴기 판정 (SPEC 4.3, DEC-006, FR-04). 손별 점수를 합산하고 가장 높은 손을 쓴다.
//
// 신호(가중치 thresholds.chinRest.w):
//   baseInZone     손목 또는 MCP가 chinZone 안 (손바닥·손목·주먹·마디가 턱·볼 아래를 받침)
//   wristBelowChin 손목이 턱 끝보다 아래 (얼굴 좌표계)
//   fingersUp      손목→중지 MCP 방향이 얼굴 위쪽에서 fingersUpMaxDeg 안
//   headTilt       머리 roll이 손 쪽으로 minTiltDeg 이상
//   moveTogether   머리-손 상대 이동(relMotion) ≤ maxRelMotion
//   tipOnly (−)    손끝이 입 구역(innerMouth 또는 lipOutline 띠) 안이고 손목·MCP는 모두 밖
// match = 점수 ≥ scoreMatch 그리고 머리 이동 ≤ maxHeadMotion
// ambiguous = scoreUncertain ≤ 점수 < scoreMatch
// confidence = (점수 − scoreUncertain) / (최대 점수 − scoreUncertain), 0~1
// 얼굴이 없거나 손이 없으면 판단 보류(FR-07).
import type { Thresholds } from '../config/thresholds';
import { inChinZone, inInnerMouth, inLipArea } from '../features/faceZones';
import { clamp } from '../features/geometry';
import type { Features, HandFeatures } from '../features/index';
import type { HabitState } from '../shared/types';
import { HabitStateMachine, NO_INPUT, type Signal } from './stateMachine';

export interface ChinRestSignals {
  baseInZone: boolean;
  wristBelowChin: boolean;
  fingersUp: boolean;
  headTilt: boolean;
  moveTogether: boolean;
  tipOnly: boolean;
}

export interface ChinRestDetail extends Signal {
  /** 판단 근거: 입력 없음(얼굴·손) / 점수 */
  reason: 'noFace' | 'noHand' | 'score';
  score: number;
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
  return {
    baseInZone: base.some((p) => inChinZone(p, f.zones)),
    wristBelowChin: hand.wrist[1] > f.zones.chin[1],
    fingersUp: Math.abs(hand.fingerAngleDeg) <= c.fingersUpMaxDeg,
    headTilt: f.pose.rollDeg * hand.side >= c.minTiltDeg,
    moveTogether: hand.relMotion !== null && hand.relMotion <= c.maxRelMotion,
    tipOnly: tipsInMouth && !baseInMouth,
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

/** 양의 가중치 합 */
export function maxScore(c: Cfg): number {
  return Object.values(c.w).reduce((sum, w) => sum + Math.max(0, w), 0);
}

export function chinRestSignal(f: Features | null, th: Thresholds): ChinRestDetail {
  const c = th.chinRest;
  if (!f) return { ...NO_INPUT, reason: 'noFace', score: 0, headMotion: null, signals: null, handIndex: null };
  if (f.hands.length === 0) return { ...NO_INPUT, reason: 'noHand', score: 0, headMotion: f.headMotion, signals: null, handIndex: null };
  let best = -Infinity;
  let bestSignals: ChinRestSignals | null = null;
  let bestIndex: number | null = null;
  f.hands.forEach((hand, i) => {
    const s = handSignals(f, hand, th);
    const score = scoreOf(s, c);
    if (score > best) {
      best = score;
      bestSignals = s;
      bestIndex = i;
    }
  });
  const still = f.headMotion !== null && f.headMotion <= c.maxHeadMotion;
  const match = best >= c.scoreMatch && still;
  const ambiguous = best >= c.scoreUncertain && best < c.scoreMatch;
  const confidence = clamp((best - c.scoreUncertain) / (maxScore(c) - c.scoreUncertain), 0, 1);
  return { match, ambiguous, confidence, reason: 'score', score: best, headMotion: f.headMotion, signals: bestSignals, handIndex: bestIndex };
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
    step(f, t) {
      last = chinRestSignal(f, th);
      return sm.step(last, t);
    },
  };
}
