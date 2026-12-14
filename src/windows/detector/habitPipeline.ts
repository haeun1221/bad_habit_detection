// 감지 루프의 판정 단계 (SPEC 4.2~4.3, task-03): 프레임 → 특징 → 판정 → HabitState[].
// 시간 값은 timing(fast)로 받는다(?fast=1이면 머무름 1/10, DEC-033). 알림·기록은 task-05/06.
// task-04: 개발 모드(dev)면 ambiguous_mouth 구간 시작을 console에 남긴다(DEC-017). 카운터는 detectors.ambiguousMouth.
import { timing } from '../../config/thresholds';
import { devText } from '../../content/advice';
import { createHabitDetectors, HABITS, type HabitDetectors } from '../../detectors/index';
import type { ChinRestDetector } from '../../detectors/chinRest';
import type { LipBitingDetector } from '../../detectors/lipBiting';
import type { NailBitingDetector } from '../../detectors/nailBiting';
import { computeFeatures, createFeatureHistory, type FeatureHistory } from '../../features/index';
import type { Frame, Habit, HabitState } from '../../shared/types';

export interface HabitPipeline {
  readonly detectors: HabitDetectors;
  step(frame: Frame): HabitState[];
}

/** dev: 개발 모드 여부. 함수면 로그를 남길 때마다 지금 값을 읽는다(감지 창: 세션 중 스위치를 바꿀 수 있다, DEC-051) */
export function createHabitPipeline(options: { fast: boolean; habits?: readonly Habit[]; dev?: boolean | (() => boolean) }): HabitPipeline {
  const th = timing(options.fast);
  const history: FeatureHistory = createFeatureHistory(th);
  const dev = options.dev;
  const devOn = typeof dev === 'function' ? dev : () => dev === true;
  const detectors = createHabitDetectors({
    habits: options.habits,
    thresholds: th,
    onAmbiguousMouth: dev
      ? (t, c) => {
          if (devOn()) console.info(devText.ambiguousMouthLog, { t, episodes: c.episodes, frames: c.frames });
        }
      : undefined,
  });
  return {
    detectors,
    step(frame) {
      return detectors.step(computeFeatures(frame, history), frame.t);
    },
  };
}

/** 처음 상태 (모두 none) */
export function initialHabitStates(): HabitState[] {
  return HABITS.map((habit) => ({ habit, verdict: 'none', confidence: 0, since: 0 }));
}

/** data-habit-state 값: "<habit>:<verdict>" (SPEC 8.1) */
export function habitStateAttr(s: HabitState): string {
  return `${s.habit}:${s.verdict}`;
}

/** 개발 표시용: 턱 괴기 판단 근거 (점수, 받침 여부(입력 없음이면 null), 고른 손의 입술 집기 자세(DEC-053, 입력 없음이면 null), 누적 머무름) */
export function chinRestDebug(p: HabitPipeline): { score: number; supported: boolean | null; pinchPosture: boolean | null; dwellMs: number } | null {
  const d = p.detectors.detectors.get('chinRest') as ChinRestDetector | undefined;
  if (!d) return null;
  return { score: d.last?.score ?? 0, supported: d.last?.supported ?? null, pinchPosture: d.last?.signals?.pinchPosture ?? null, dwellMs: d.dwellMs };
}

export interface MouthDebug {
  nail: { reason: string; tipsInMouth: number; maxTipDepth: number | null; motionStd: number | null; dwellMs: number } | null;
  lip: {
    reason: string;
    blendshape: number;
    noHandEnabled: boolean;
    pinch: number | null;
    /** 집는 검지 끝 깊이와 안쪽 입술선 근처 여부 (DEC-059) */
    pinchIndexDepth: number | null;
    pinchIndexNearInnerLine: boolean;
    talking: boolean;
    dwellMs: number;
  } | null;
  ambiguousMouth: { episodes: number; frames: number };
}

/** 개발 표시용: 손톱·입술 판단 근거와 ambiguous_mouth 카운터 (task-04) */
export function mouthDebug(p: HabitPipeline): MouthDebug {
  const nail = p.detectors.detectors.get('nailBiting') as NailBitingDetector | undefined;
  const lip = p.detectors.detectors.get('lipBiting') as LipBitingDetector | undefined;
  const n = nail?.last;
  const l = lip?.last;
  return {
    nail: nail ? { reason: n?.reason ?? 'noFace', tipsInMouth: n?.tipsInMouth ?? 0, maxTipDepth: n?.maxTipDepth ?? null, motionStd: n?.motionStd ?? null, dwellMs: nail.dwellMs } : null,
    lip: lip ? { reason: l?.reason ?? 'noFace', blendshape: l?.blendshape ?? 0, noHandEnabled: p.detectors.th.lip.noHandEnabled, pinch: l?.pinch ?? null, pinchIndexDepth: l?.pinchIndexDepth ?? null, pinchIndexNearInnerLine: l?.pinchIndexNearInnerLine ?? false, talking: l?.talking ?? false, dwellMs: lip.dwellMs } : null,
    ambiguousMouth: { ...p.detectors.ambiguousMouth },
  };
}
