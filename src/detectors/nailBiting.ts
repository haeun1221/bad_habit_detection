// 손톱 물어뜯기 판정 (SPEC 4.3, DEC-006, FR-05, task-04).
//
// 행동 정의(DEC-006): 손끝 하나가 입 안쪽 구역(innerMouth)에 들어가 있고, 작은 반복 움직임이 이어진다.
// 두 조건 모두 **필수**다(lesson 001 Prevention 7: 핵심 조건은 가산점이 아니라 필수 조건).
// 안쪽 입술선 ± zones.innerLineBand는 "선 위"다(DEC-040, lesson 002). 선 위의 손끝은 입 안으로 세지 않는다(입술을 집는 손끝이 놓이는 곳).
//   - 입 안 손끝: 선 안쪽으로 zones.innerLineBand 이상 들어간 손끝(innerMouthDepth ≥ 띠).
//   - 손끝 하나: 모든 손의 손끝 5개 중 입 안 손끝이 정확히 하나이고, 나머지 손끝은 모두 선 바깥으로 띠 넘게 떨어져 있음.
//     입 안 손끝이 둘 이상이거나(손가락 여럿·음식 집기) 다른 손끝이 선 위·안에 있으면(엄지·검지로 입술을 쥠) 판단 보류(multiTip).
//   - 작은 반복 움직임: 그 손끝의 흩어짐(얼굴 좌표계, 최근 motion.windowMs) ≤ nail.motionMax 그리고
//     (≥ nail.motionMin 또는 방향 전환 ≥ nail.minReversals/초). 정지한 손끝은 손톱 아님.
// confidence = 평균(손끝이 innerMouth 중심에 가까운 정도, 반복 움직임 충족 정도). 입 안 손끝이 하나가 아니면 0.
// 얼굴이 없거나 손이 없으면 판단 보류(입력 없음, FR-07).
import type { Thresholds } from '../config/thresholds';
import { innerMouthDepth } from '../features/faceZones';
import { clamp, distance } from '../features/geometry';
import type { Features } from '../features/index';
import { mean, repeatMotion } from './confidence';
import { createSignalDetector, type DetailBase, type SignalDetector } from './signalDetector';
import { NO_INPUT } from './stateMachine';

export interface NailDetail extends DetailBase {
  /** noFace/noHand = 입력 없음, noTip = 입 안 손끝 없음, multiTip = 둘 이상(보류), still = 반복 움직임 없음, match */
  reason: 'noFace' | 'noHand' | 'noTip' | 'multiTip' | 'still' | 'match';
  /** 입 안 손끝 수 (모든 손, 선 안쪽으로 zones.innerLineBand 이상 들어간 손끝, DEC-040). 통합기가 ambiguous_mouth에 쓴다 */
  tipsInMouth: number;
  /** 가장 깊이 들어간 손끝의 깊이 (innerMouthDepth, 안 +, 밖 −). 손이 없으면 null (개발 표시) */
  maxTipDepth: number | null;
  /** 손끝이 innerMouth 안이거나 경계에서 zones.boundaryMargin 이내 (개발 표시용. DEC-040부터 판정에 쓰지 않는다) */
  tipNearInnerMouth: boolean;
  /** 입 안 손끝 하나의 움직임 흩어짐 (얼굴 너비). 없으면 null */
  motionStd: number | null;
  handIndex: number | null;
  tipIndex: number | null;
}

const empty = { tipsInMouth: 0, maxTipDepth: null, tipNearInnerMouth: false, motionStd: null, handIndex: null, tipIndex: null };

/** innerMouth 중심에서 가장 먼 꼭짓점까지 거리 (중심에 가까운 정도의 기준) */
function innerMouthRadius(f: Features): number {
  return Math.max(...f.zones.innerMouth.map((p) => distance(p, f.zones.mouthCenter)));
}

export function nailSignal(f: Features | null, th: Thresholds): NailDetail {
  if (!f) return { ...NO_INPUT, reason: 'noFace', ...empty };
  if (f.hands.length === 0) return { ...NO_INPUT, reason: 'noHand', ...empty };
  const z = f.zones;
  const band = th.zones.innerLineBand;
  const inside: { hand: number; tip: number }[] = [];
  /** 입 안이 아니면서 선 위(선 바깥 띠 이내 또는 선 안쪽 띠 미만)인 손끝 수 */
  let onLine = 0;
  let near = false;
  let maxDepth = -Infinity;
  f.hands.forEach((hand, hi) =>
    hand.tips.forEach((p, ti) => {
      const depth = innerMouthDepth(p, z);
      maxDepth = Math.max(maxDepth, depth);
      if (depth >= band) inside.push({ hand: hi, tip: ti });
      else if (depth >= -band) onLine += 1;
      if (depth >= -th.zones.boundaryMargin) near = true;
    }),
  );
  const base = { tipsInMouth: inside.length, maxTipDepth: maxDepth, tipNearInnerMouth: near };
  if (inside.length === 0) return { match: false, ambiguous: false, confidence: 0, reason: 'noTip', ...empty, ...base };
  if (inside.length > 1 || onLine > 0) return { match: false, ambiguous: true, confidence: 0, reason: 'multiTip', ...empty, ...base };

  const { hand: hi, tip: ti } = inside[0]!;
  const hand = f.hands[hi]!;
  const h = th.confidence.atThreshold;
  const motion = repeatMotion(hand.tipMotion[ti]!, th.nail, h);
  const radius = innerMouthRadius(f);
  const closeness = radius > 0 ? clamp(1 - distance(hand.tips[ti]!, z.mouthCenter) / radius, 0, 1) : 0;
  return {
    match: motion.ok,
    ambiguous: false,
    confidence: clamp(mean([closeness, motion.score]), 0, 1),
    reason: motion.ok ? 'match' : 'still',
    ...base,
    motionStd: hand.tipMotion[ti]!.std,
    handIndex: hi,
    tipIndex: ti,
  };
}

export type NailBitingDetector = SignalDetector<NailDetail>;

/** th는 timing(fast)의 결과를 넘긴다 (?fast=1이면 dwellMs가 1/10) */
export function createNailBitingDetector(th: Thresholds): NailBitingDetector {
  return createSignalDetector('nailBiting', { dwellMs: th.dwellMs.nailBiting, gapMs: th.gapMs }, (f) => nailSignal(f, th));
}
