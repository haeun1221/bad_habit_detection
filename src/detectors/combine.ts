// 손톱·입술 통합 (SPEC 4.3 통합기, DEC-017, task-04).
// 손끝 하나(손톱)인지 집는 모양(입술 (b))인지 애매하면 둘 다 판단 보류로 바꾸고, 개발 로그 ambiguous_mouth로 센다.
//   애매함 = 입술 (b) 집기 신호가 match인데
//            손톱 신호도 match이거나(같은 프레임에 둘 다), 어떤 손끝이 입 안(선 안쪽으로 zones.innerLineBand 이상, tipsInMouth > 0).
//   안쪽 입술선 위(± 띠)의 손끝은 보류 근거로 세지 않는다(DEC-040, lesson 002): 입술을 집는 손끝은 늘 이 선 위에 놓인다.
// 입술 (a)(손 없음)는 입 근처에 손이 없을 때만 나오므로 손톱과 겹치지 않는다.
import type { NailDetail } from './nailBiting';
import type { LipDetail } from './lipBiting';
import type { Signal } from './stateMachine';

export const AMBIGUOUS_MOUTH = 'ambiguous_mouth';

export interface MouthCombined {
  nail: Signal;
  lip: Signal;
  /** 이 프레임이 ambiguous_mouth인지 */
  ambiguousMouth: boolean;
}

function signalOf(d: Signal): Signal {
  return { match: d.match, ambiguous: d.ambiguous, confidence: d.confidence };
}

function hold(d: Signal): Signal {
  return { match: false, ambiguous: true, confidence: d.confidence };
}

export function combineMouth(nail: NailDetail, lip: LipDetail): MouthCombined {
  const pinch = lip.match && lip.mode === 'pinch';
  const ambiguousMouth = pinch && (nail.match || nail.tipsInMouth > 0);
  if (!ambiguousMouth) return { nail: signalOf(nail), lip: signalOf(lip), ambiguousMouth };
  return { nail: hold(nail), lip: hold(lip), ambiguousMouth };
}

/** ambiguous_mouth 메모리 카운터 (개발 모드 로그) */
export interface AmbiguousMouthCounter {
  /** ambiguous_mouth 프레임 수 */
  frames: number;
  /** 연속 구간 수 (아님 → 애매함으로 바뀐 횟수) */
  episodes: number;
}
