// 모든 판정 기준값 (SPEC 5장). 숫자는 이 파일에만 둔다.
// 초기값이다. 조정은 가벼운 수정 절차(WORKFLOW 16).

export const thresholds = {
  dwellMs: { chinRest: 10_000, nailBiting: 3_000, lipBiting: 3_000 },
  gapMs: 2_000,
  alert: { cooldownMs: 60_000, balloonMs: 5_000, maxStacked: 3, stackGapDip: 8 },
  talking: { windowMs: 1_000, jawOpenStdMin: 0.08 },
  perf: { minFps: 15 },
  zones: { lipBand: 0.06, chinBelow: 0.25, boundaryMargin: 0.02 },
  motion: { windowMs: 1_000 },
  chinRest: {
    w: { baseInZone: 2, wristBelowChin: 1, fingersUp: 1, headTilt: 1, moveTogether: 1, tipOnly: -3 },
    scoreMatch: 4,
    scoreUncertain: 3,
    minTiltDeg: 5,
    maxHeadMotion: 0.02,
  },
  nail: { motionMin: 0.003, motionMax: 0.03, minReversals: 2 },
  lip: { handNearMouth: 0.35, blendshapeMin: 0.5, pinchMax: 0.08 },
  faceNotice: { afterMs: 10_000, blockedBrightness: 0.03, darkBrightness: 0.15, edgeMargin: 0.05, minFaceWidth: 0.12 },
  pet: { windowDip: { width: 160, height: 320 }, clickMaxMoveDip: 5 },
  report: { minDetectMinutes: 10, minCount: 3, prevSessionMinMinutes: 5, secondHabitMinRatio: 0.3, topN: 2, retentionDays: 30 },
  dev: { snapshotMs: 3_000 },
  fastFactor: 0.1,
} as const;

/**
 * ?fast=1 일 때 fastFactor를 곱하는 시간 값 (SPEC 1.2: 머무름, 쿨다운, 말풍선 표시, 얼굴 미인식 안내).
 * 이름이 …Ms인 값 중 이 경로에 있는 것만 줄인다. 분석 창(talking.windowMs, motion.windowMs)과
 * 개발 스냅샷 길이(dev.snapshotMs), 끊김 허용(gapMs)은 판정 결과를 바꾸므로 줄이지 않는다.
 * 경로가 객체(dwellMs)이면 그 안의 숫자 전부에 적용한다.
 */
export const FAST_SCALED_PATHS: readonly string[] = [
  'dwellMs',
  'alert.cooldownMs',
  'alert.balloonMs',
  'faceNotice.afterMs',
];

type Widen<T> = T extends number ? number : { readonly [K in keyof T]: Widen<T[K]> };
export type Thresholds = Widen<typeof thresholds>;

function scaleAll(value: unknown, factor: number): unknown {
  if (typeof value === 'number') return Math.round(value * factor); // ms 정수
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scaleAll(v, factor)]));
  }
  return value;
}

function copyWithScale(value: unknown, path: string, factor: number): unknown {
  if (path !== '' && FAST_SCALED_PATHS.includes(path)) return scaleAll(value, factor);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, copyWithScale(v, path === '' ? k : `${path}.${k}`, factor)]),
    );
  }
  return value;
}

/** 시간 값에만 fastFactor를 적용한 사본을 반환한다. fast=false면 같은 값의 사본. 원본은 바꾸지 않는다. */
export function timing(fast: boolean): Thresholds {
  return copyWithScale(thresholds, '', fast ? thresholds.fastFactor : 1) as Thresholds;
}
