// 공통 타입 (SPEC 3장)

export type Habit = 'chinRest' | 'nailBiting' | 'lipBiting';

/** MediaPipe 정규화 좌표 (x, y: 0~1, z: 상대 깊이) */
export type Vec3 = [number, number, number];

export interface Frame {
  /** ms. performance.now() 기반 단조 증가 */
  t: number;
  face: null | {
    /** 478점 */
    landmarks: Vec3[];
    /** 이름 → 0~1 */
    blendshapes: Record<string, number>;
    /** 4x4 얼굴 변환 행렬(16개, column-major) */
    matrix: number[] | null;
  };
  /** 0~2개, 21점 */
  hands: { handedness: 'Left' | 'Right'; landmarks: Vec3[] }[];
  meta?: { brightness?: number; cameraError?: string };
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
  /** DIP */
  petPosition: { x: number; y: number; displayId: number } | null;
  firstRunDone: boolean;
}

export type ProviderStatus = 'loading' | 'ready' | 'gpu-failed-cpu' | 'error';

export type SessionStateName = 'idle' | 'loading' | 'running' | 'error';

export type FaceNoticeReason =
  | 'cameraUnavailable'
  | 'cameraBlocked'
  | 'tooDark'
  | 'outOfFrame'
  | 'tooFar'
  | 'notDetected';
