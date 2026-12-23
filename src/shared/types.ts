// 공통 타입 (SPEC 3장)

export type Habit = 'chinRest' | 'nailBiting' | 'lipBiting';

/** MediaPipe 정규화 좌표 (x, y: 0~1, z: 상대 깊이) */
export type Vec3 = [number, number, number];

export interface FaceResult {
  /** 478점 */
  landmarks: Vec3[];
  /** 이름 → 0~1 */
  blendshapes: Record<string, number>;
  /** 4x4 얼굴 변환 행렬(16개, column-major) */
  matrix: number[] | null;
}

export type Handedness = 'Left' | 'Right';

export interface HandResult {
  /** MediaPipe 판정 그대로(카메라 영상을 좌우 반전하지 않고 넣는다) */
  handedness: Handedness;
  /** 21점 */
  landmarks: Vec3[];
}

export interface FrameMeta {
  /** 64x36 평균 휘도 0~1, 1초마다 한 프레임에만 들어간다 */
  brightness?: number;
  /** getUserMedia 오류 이름(NotAllowedError 등) 또는 'ended'(트랙 종료) */
  cameraError?: string;
  /**
   * 손 추론을 건너뛰고 직전 손 결과를 다시 쓴 프레임이면 true (DEC-056, lesson 007). 공급자만 단다.
   * 특징 계산은 이 프레임의 손을 움직임 창에 넣지 않고, 판정기는 직전 판정을 이어 간다. 없으면 새 관측
   */
  handsReused?: boolean;
}

export interface Frame {
  /** ms. performance.now() 기반 단조 증가 */
  t: number;
  face: null | FaceResult;
  /** 0~2개 */
  hands: HandResult[];
  meta?: FrameMeta;
}

/** none=아님, candidate=신호 있음·머무름 누적 중, uncertain=판단 보류, confirmed=확정 */
export type Verdict = 'none' | 'candidate' | 'uncertain' | 'confirmed';

export interface HabitState {
  habit: Habit;
  verdict: Verdict;
  /** 0~1 */
  confidence: number;
  since: number;
}

export interface HabitEvent {
  id: string;
  habit: Habit;
  /** epoch ms */
  startedAt: number;
  endedAt: number | null;
  durationMs: number;
  /** 발생 동안 최대 확신도 */
  confidence: number;
  /** 쿨다운 때문에 알리지 않았으면 false */
  alerted: boolean;
  /** 개발 모드 "아니에요" */
  falsePositive?: true;
}

export interface Segment {
  startedAt: number;
  endedAt: number | null;
  mode: 'all' | 'selected';
  habits: Habit[];
}

export interface Session {
  id: string;
  startedAt: number;
  endedAt: number | null;
  segments: Segment[];
  events: HabitEvent[];
}

export interface Settings {
  version: 1;
  detectionMode: 'all' | 'selected';
  selectedHabits: Habit[];
  /** DIP. DEC-050부터 펫 영역의 왼쪽 위(창 왼쪽 위가 아님, SPEC 8.2) */
  petPosition: { x: number; y: number; displayId: number } | null;
  firstRunDone: boolean;
  /** 대시보드 테마 선택 (task-08, DEC-061). 기본 'system' */
  theme: ThemePreference;
  /** 펫 배경 효과 선택 (task-09, DEC-067). 없으면 'auto' */
  petEffect?: PetEffectPreference;
  /** 펫 크기 배율 0.8~1.6 (task-11, DEC-069). 없으면 1 */
  petScale?: number;
  /** 같은 습관 알림 간격 ms (thresholds.alert.intervalOptionsMs 중 하나, task-11). 없거나 모르는 값이면 alert.cooldownMs */
  alertIntervalMs?: number;
  /** 펫 움직임 (task-11). 없으면 'still' */
  petMotion?: PetMotion;
}

/** 펫 움직임: 가만히 / 돌아다니기 (FR-24, SPEC 8.2.2) */
export type PetMotion = 'still' | 'wander';

/** 펫 배경 효과 선택: 자동(OS 다크 여부) / 밝은 배경 / 어두운 배경 (FR-23, SPEC 8.2.1) */
export type PetEffectPreference = 'auto' | 'light' | 'dark';

/** 펫 창에 실제로 거는 효과 (SPEC 8.2.1) */
export type PetEffect = 'light' | 'dark';

/** 대시보드 테마 선택: 시스템 따름 / 다크 / 라이트 (FR-22, SPEC 8.3.1) */
export type ThemePreference = 'system' | 'dark' | 'light';

/** 말풍선이 펫 위(normal) / 아래(flipped). 메인이 정해 pet:layout으로 알린다 (DEC-050, SPEC 8.2) */
export type PetPlacement = 'above' | 'below';

/** 공급자 상태 (SPEC 4.1). gpu-failed-cpu = GPU 생성 실패 후 CPU로 준비됨(사용 가능) */
export type ProviderStatus = 'loading' | 'ready' | 'gpu-failed-cpu' | 'error';

export type SessionStateName = 'idle' | 'loading' | 'running' | 'error';

export type FaceNoticeReason =
  | 'cameraUnavailable'
  | 'cameraBlocked'
  | 'tooDark'
  | 'outOfFrame'
  | 'tooFar'
  | 'notDetected';

// ---- 픽스처 (SPEC 9장) ----

export const FIXTURE_VERSION = 1;

export type FixtureKind = 'synthetic' | 'recorded' | 'false-positive';
export type FixtureExpected = 'positive' | 'negative';

export interface FixtureLabel {
  habit: Habit | null;
  expected: FixtureExpected;
}

export interface Fixture {
  version: typeof FIXTURE_VERSION;
  /** 예: recorded/chinrest-01 */
  name: string;
  kind: FixtureKind;
  label: FixtureLabel;
  note: string;
  fps: number;
  /** t는 0부터 */
  frames: Frame[];
}
