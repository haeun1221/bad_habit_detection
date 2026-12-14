// 손톱·입술 통합 (SPEC 4.3 통합기, DEC-017, task-04).
// 손끝 하나(손톱)인지 집는 모양(입술 (b))인지 애매하면 둘 다 판단 보류로 바꾸고, 개발 로그 ambiguous_mouth로 센다.
//   애매함 = 입술 (b) 집기 신호가 match인데
//            손톱 신호도 match이거나(같은 프레임에 둘 다), 어떤 손끝이 입 안(선 안쪽으로 zones.innerLineBand 이상, tipsInMouth > 0).
//   안쪽 입술선 위(± 띠)의 손끝은 이 조건의 근거로 세지 않는다(DEC-040, lesson 002): 입술을 집는 손끝은 늘 이 선 위에 놓인다.
//   (예외는 아래 DEC-059: 집는 손의 검지 끝 하나만 따로 본다.)
// DEC-059(lesson 008): 입술 (b) 집기 match이고 집는 손의 검지 끝이 안쪽 입술선 근처(깊이 ≥ −zones.boundaryMargin,
//   lip.pinchIndexNearInnerLine)여도 애매함이다. 손톱을 잘게 물며 엄지를 입술에 댄 자세가 집기 조건을 모두 채우기 때문이다
//   (nail-03·04·05). 이 자세로 입술을 집는 경우(lip-05)는 세지 않는다(정밀도 우선, DEC-007).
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
  /** 애매함의 이유 (개발 표시). 애매하지 않으면 null */
  cause: AmbiguousMouthCause | null;
}

/**
 * tipInMouth = 손톱 match이거나 입 안 손끝이 있음 (DEC-017 Note, DEC-040),
 * pinchIndexNearLine = 집는 검지 끝이 안쪽 입술선 근처 (DEC-059)
 */
export type AmbiguousMouthCause = 'tipInMouth' | 'pinchIndexNearLine';

function signalOf(d: Signal): Signal {
  return { match: d.match, ambiguous: d.ambiguous, confidence: d.confidence };
}

function hold(d: Signal): Signal {
  return { match: false, ambiguous: true, confidence: d.confidence };
}

export function combineMouth(nail: NailDetail, lip: LipDetail): MouthCombined {
  const pinch = lip.match && lip.mode === 'pinch';
  const cause: AmbiguousMouthCause | null = !pinch
    ? null
    : nail.match || nail.tipsInMouth > 0
      ? 'tipInMouth'
      : lip.pinchIndexNearInnerLine
        ? 'pinchIndexNearLine'
        : null;
  const ambiguousMouth = cause !== null;
  if (!ambiguousMouth) return { nail: signalOf(nail), lip: signalOf(lip), ambiguousMouth, cause };
  return { nail: hold(nail), lip: hold(lip), ambiguousMouth, cause };
}

/** ambiguous_mouth 메모리 카운터 (개발 모드 로그) */
export interface AmbiguousMouthCounter {
  /** ambiguous_mouth 프레임 수 */
  frames: number;
  /** 연속 구간 수 (아님 → 애매함으로 바뀐 횟수) */
  episodes: number;
}
