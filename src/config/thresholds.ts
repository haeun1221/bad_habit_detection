// 모든 판정 기준값 (SPEC 5장). 숫자는 이 파일에만 둔다.
// 초기값이다. 조정은 가벼운 수정 절차(WORKFLOW 16).

export const thresholds = {
  dwellMs: { chinRest: 10_000, nailBiting: 3_000, lipBiting: 3_000 },
  gapMs: 2_000,
  /** intervalOptionsMs(task-11, DEC-069; DEC-070 1/5/10/30분): 대시보드 "알림 간격" 선택지. 기본은 cooldownMs. fast는 고른 값에 fastFactor */
  alert: { cooldownMs: 60_000, balloonMs: 5_000, maxStacked: 3, stackGapDip: 8, intervalOptionsMs: [60_000, 300_000, 600_000, 1_800_000] },
  talking: { windowMs: 1_000, jawOpenStdMin: 0.08 },
  /** fpsWindowMs: 처리 fps 계산 주기. minFps 미만이면 Hand 추론을 격프레임으로 (SPEC 4.1) */
  perf: { minFps: 15, fpsWindowMs: 1_000 },
  /**
   * 웹캠 요청 크기, 밝기 샘플 크기·주기 (SPEC 4.1, task-02).
   * framePollMs: 창이 숨겨져 requestVideoFrameCallback이 멈출 때 다음 프레임을 확인하는 타이머 간격
   */
  camera: { width: 640, height: 480, brightnessSample: { width: 64, height: 36 }, brightnessIntervalMs: 1_000, framePollMs: 30 },
  /** MediaPipe 옵션 (SPEC 4.1: 얼굴 1개, 손 2개) */
  model: { numFaces: 1, numHands: 2 },
  /** 좌표 녹화 도구 (task-02): 카운트다운, 최대 길이, 저장 시 반올림 자릿수 */
  recorder: { countdownMs: 3_000, maxMs: 30_000, coordDecimals: 4, blendshapeDecimals: 3 },
  /**
   * sideBand: 얼굴 옆선 띠 너비 (DEC-036, lesson 001). 광대선 아래 얼굴 옆선(FACE_OVAL 454→152→234)에서 이 거리 이내면 받침 구역.
   * 녹화 실측: 양성 손목·MCP 거리 최대 0.107, 휴대폰 부정 최소 0.543. 0.05~0.25 모두 같은 결과
   * innerLineBand: 안쪽 입술선(innerMouth 경계) ± 이 값을 "선 위"로 본다 (DEC-040, lesson 002). 선 위의 손끝은 손톱의 핵심 조건으로 세지 않는다.
   *   손톱 입 안 손끝 = 선 안쪽으로 이 값 이상 들어감. 손끝 하나 = 나머지 손끝이 모두 선 바깥으로 이 값 넘게 떨어짐.
   *   녹화 실측(손톱 match 프레임의 입 안 손끝 깊이 p50): 손톱 0.026~0.032, 입술 집기 0.004~0.012.
   *   통과 범위 0.005~0.0175 (아래 경계 lip-05, 위 경계 nail-03). 0.01은 가운데 값
   */
  zones: { lipBand: 0.06, chinBelow: 0.25, boundaryMargin: 0.02, sideBand: 0.15, innerLineBand: 0.01 },
  /**
   * minSamples: 움직임 통계를 내는 최소 표본 수 (창 안 프레임 수).
   * reversalStep: 방향 전환을 셀 때 무시하는 떨림 크기 (얼굴 너비, task-04). 이보다 작은 이동은 방향 전환으로 세지 않는다
   */
  motion: { windowMs: 1_000, minSamples: 3, reversalStep: 0.01 },
  /**
   * 랜드마크 떨림 보정 (SPEC 4.2, DEC-003). kind: 'oneEuro' | 'ema' | 'none'.
   * oneEuro: minCutoffHz(정지 시 차단 주파수), beta(속도에 따른 차단 주파수 증가), dCutoffHz(속도 추정 차단 주파수).
   * ema: alpha(프레임당 새 값 비율).
   */
  smoothing: {
    kind: 'oneEuro' as 'oneEuro' | 'ema' | 'none',
    oneEuro: { minCutoffHz: 1, beta: 20, dCutoffHz: 1 },
    ema: { alpha: 0.5 },
  },
  /**
   * 턱 괴기 (SPEC 4.3). 거리 단위 = 얼굴 너비.
   * fingersUpMaxDeg: 손목→중지 MCP 방향이 얼굴 위쪽에서 이 각도 안이면 "손가락이 위를 향함".
   * maxRelMotion: 머리-손 상대 이동(손바닥 중심 흩어짐)이 이 값 이하이면 "머리와 손이 함께 움직임".
   * maxHeadMotionTogether (lesson 006): 고른 손이 머리와 함께 움직이면(moveTogether) 머리 이동을 maxHeadMotion 대신 이 값까지 허용한다.
   *   녹화 실측(점수 충족·받침·moveTogether인데 머리 이동 > 0.05로 끊긴 프레임의 머리 이동): chinrest-05 p50 0.073 p90 0.113 최대 0.184,
   *   chinrest-06 p50 0.118 p90 0.207 최대 0.310. 부정 녹화 25개 중 이런 프레임은 0개(neg-scratching 7프레임·neg-drinking 1프레임은 moveTogether 아님).
   *   통과 범위 0.10 이상(0.09면 chinrest-06 머무름 9.5s로 놓침, 0.10~10 모두 부정 확정 0). 0.2는 chinrest-06 p90을 덮고 neg-drinking 머리 이동 0.391보다 작다
   */
  chinRest: {
    w: { baseInZone: 2, wristBelowChin: 1, fingersUp: 1, headTilt: 1, moveTogether: 1, tipOnly: -3 },
    scoreMatch: 4,
    scoreUncertain: 3,
    minTiltDeg: 5,
    maxHeadMotion: 0.05,
    fingersUpMaxDeg: 75,
    maxRelMotion: 0.02,
    tipMouthBand: 0.13,
    maxHeadMotionTogether: 0.2,
  },
  /**
   * 손톱 물어뜯기 (SPEC 4.3, task-04). 손끝 하나가 innerMouth 안 + 그 손끝의 작은 반복 움직임(얼굴 좌표계, 최근 motion.windowMs).
   * 작음: 흩어짐 ≤ motionMax. 반복: 흩어짐 ≥ motionMin 또는 방향 전환 ≥ minReversals/초.
   * 녹화 실측(입 안 손끝 하나인 프레임의 흩어짐): 양성 p10 0.004~0.007, p50 0.007~0.013 / 과자 먹기 p10 0.12
   */
  nail: { motionMin: 0.003, motionMax: 0.03, minReversals: 2 },
  /**
   * 입술 깨물기/뜯기 (SPEC 4.3, task-04). MVP는 (b)만 판정한다(DEC-038, noHandEnabled).
   * (a) 입 근처(handNearMouth) 손 없음 + max(mouthRollLower, mouthRollUpper, 평균 mouthPress) ≥ blendshapeMin.
   * (b) 엄지-검지 끝 거리 ≤ pinchMax, 두 끝의 중점이 lipOutline 띠 안, 중점의 작은 반복 움직임(motionMin~motionMax 또는 minReversals/초).
   * pinchMax 0.08 → 0.12 (task-04): 입술을 집으면 두 손끝 사이에 입술이 끼어 거리가 0이 되지 않는다. 녹화 lip-03 집기 거리 p50 0.113.
   *   녹화 통과 범위 0.10~0.18 (0.10 미만이면 lip-03 놓침, 0.20이면 nail-01이 입술로 확정). 근거와 분포는 docs/reports/task-04.md
   */
  lip: {
    /**
     * (a) 손 없이 깨물기 판정 스위치 (DEC-038): MVP는 꺼 둔다. blendshape가 녹화(lip-01, lip-02)에서 반응하지 않아
     * (mouthRollLower 최대 0.01, mouthPress 최대 0.41 < 물 마시기 0.83) 판정할 수 없다. 코드와 (a) 기준값은 남겨 두고
     * 개인 캘리브레이션과 함께 여유 시 다시 시도한다
     */
    noHandEnabled: false as boolean,
    handNearMouth: 0.35,
    blendshapeMin: 0.5,
    pinchMax: 0.12,
    motionMin: 0.003,
    motionMax: 0.03,
    minReversals: 2,
  },
  /**
   * 손톱·입술 확신도 (SPEC 4.3, DEC-030): 조건마다 충족 정도(0~1)를 내고 평균한다.
   * 기준값과 딱 같은 값의 충족 정도가 atThreshold이고, 기준에서 멀리 충족할수록 1, 멀리 벗어날수록 0에 가깝다.
   * 범위 조건(작은 반복 움직임)은 충족하면 1이다 (src/detectors/confidence.ts).
   */
  confidence: { atThreshold: 0.5 },
  faceNotice: { afterMs: 10_000, blockedBrightness: 0.03, darkBrightness: 0.15, edgeMargin: 0.05, minFaceWidth: 0.12 },
  /**
   * 펫 창 (SPEC 8.2). petAreaDip(DEC-050): 창 안에서 펫이 차지하는 띠의 높이(창 너비 전체). 펫 SVG(정사각형)의 한 변이기도 하다.
   * 말풍선 자리 = windowDip.height − petAreaDip.
   * layoutRevealTimeoutMs(lesson 004): 방향이 바뀌어 펫 창을 숨긴(opacity 0) 뒤 펫 창이 pet:layoutApplied로 답하지 않으면
   * 이 시간 뒤에 강제로 다시 보인다.
   * scale(task-11, DEC-069; DEC-070 step 0.2 구간): 펫 크기 배율 슬라이더 범위·단위·기본. windowDip·petAreaDip은 배율 1의 값이다(petGeometry).
   * wander(task-11, DEC-069): 돌아다니기 속도(DIP/s)·틱 간격·걷기/멈춤 길이 범위(ms). fast로 줄이지 않는다.
   *   DEC-070 검수 반영 3: 틱 16ms(약 60fps), 실제 경과 시간으로 걷되 한 틱 최대 maxDtMs(타이머가 밀려도 순간이동 없음).
   */
  pet: {
    windowDip: { width: 160, height: 320 },
    petAreaDip: 120,
    clickMaxMoveDip: 5,
    layoutRevealTimeoutMs: 300,
    scale: { min: 0.8, max: 1.6, step: 0.2, default: 1 },
    wander: { speedDipPerSec: 20, tickMs: 16, maxDtMs: 100, walkMinMs: 3_000, walkMaxMs: 8_000, pauseMinMs: 1_500, pauseMaxMs: 4_000 },
  },
  /** 세션 저장 (SPEC 7장, task-05): 진행 중 세션을 autosaveMs마다 저장한다. 보관 기간은 report.retentionDays */
  session: { autosaveMs: 30_000 },
  /**
   * 리포트 (SPEC 10장, DEC-025). weekDays: '최근 7일' 탭이 포함하는 날짜 수(오늘 포함).
   * sessionBucketMinutes: 세션 상세 타임라인 한 칸의 길이(분, task-06)
   */
  report: {
    minDetectMinutes: 10,
    minCount: 3,
    prevSessionMinMinutes: 5,
    secondHabitMinRatio: 0.3,
    topN: 2,
    retentionDays: 30,
    weekDays: 7,
    sessionBucketMinutes: 5,
  },
  dev: { snapshotMs: 3_000 },
  /** 시스템 트레이 (task-12, SPEC 14.1): 아이콘 크기(DIP, 고DPI 표현 포함), 정지 아이콘 회색조 휘도 가중치(BT.601) */
  tray: { iconDip: 16, iconHiDpiScale: 2, luminance: { r: 0.299, g: 0.587, b: 0.114 } },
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

type Widen<T> = T extends number ? number : T extends string ? T : { readonly [K in keyof T]: Widen<T[K]> };
export type Thresholds = Widen<typeof thresholds>;

function scaleAll(value: unknown, factor: number): unknown {
  if (typeof value === 'number') return Math.round(value * factor); // ms 정수
  if (Array.isArray(value)) return value.map((v) => scaleAll(v, factor));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scaleAll(v, factor)]));
  }
  return value;
}

function copyWithScale(value: unknown, path: string, factor: number): unknown {
  if (path !== '' && FAST_SCALED_PATHS.includes(path)) return scaleAll(value, factor);
  if (Array.isArray(value)) return [...value];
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
