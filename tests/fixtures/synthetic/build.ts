// 합성 픽스처 생성기 뼈대 (SPEC 9장, task-02).
// 기본 정면 얼굴(478점, MediaPipe 번호 배치) + 손 배치(21점) + 시간에 따른 움직임으로 Fixture를 만든다.
// JSON으로 커밋하지 않고 테스트·하네스 안에서 만든다. 습관별 장면(턱 괴기 등)은 task-03/04에서 이 함수들로 추가한다.
// 좌표는 MediaPipe 정규화 좌표(x, y: 0~1, 왼쪽 위 원점, 카메라 영상을 좌우 반전하지 않은 상태)다.
import {
  BLENDSHAPE_NAMES,
  FACE,
  FACE_LANDMARK_COUNT,
  FACE_OVAL,
  HAND_FINGERS,
  HAND_LANDMARK_COUNT,
  LIPS_INNER_LOWER,
  LIPS_INNER_UPPER,
  LIPS_OUTER_LOWER,
  LIPS_OUTER_UPPER,
} from '../../../src/shared/mediapipe';
import { FIXTURE_VERSION, type FaceResult, type Fixture, type FixtureLabel, type Frame, type HandResult, type Handedness, type Vec3 } from '../../../src/shared/types';

export const DEFAULT_FPS = 15;
const MS_PER_SECOND = 1000;
const DEG = Math.PI / 180;

// ---- 얼굴 ----

export interface FaceOptions {
  /** 얼굴 중심 (정규화) */
  center?: [number, number];
  /** 얼굴 너비 = 234–454 거리 (정규화) */
  width?: number;
  /** 얼굴 높이 / 너비 */
  aspect?: number;
  /** 입 벌림 (얼굴 너비 대비, 안쪽 입술 13–14 거리) */
  mouthOpen?: number;
  /** blendshape 덮어쓰기 (나머지는 0) */
  blendshapes?: Record<string, number>;
  /** 얼굴 변환 행렬 (기본: 단위 행렬) */
  matrix?: number[] | null;
}

const DEFAULT_FACE = { center: [0.5, 0.45] as [number, number], width: 0.3, aspect: 1.35, mouthOpen: 0 };
/** 입 중심: 얼굴 중심에서 아래로 얼굴 높이의 비율 */
const MOUTH_DROP = 0.27;
/** 입 너비 / 얼굴 너비 */
const MOUTH_WIDTH = 0.4;
/** 입술 두께 / 얼굴 너비 */
const LIP_THICKNESS = 0.05;
/** 윤곽선이 아닌 점을 채우는 타원의 크기 비율 */
const FILL_SCALE = 0.85;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export const IDENTITY_MATRIX: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function zeroBlendshapes(overrides: Record<string, number> = {}): Record<string, number> {
  return Object.fromEntries(BLENDSHAPE_NAMES.map((n) => [n, overrides[n] ?? 0]));
}

/** 기본 정면 얼굴. 윤곽(FACE_OVAL)과 입술 윤곽은 번호대로, 나머지 점은 얼굴 안쪽에 고르게 놓는다 */
export function frontalFace(options: FaceOptions = {}): FaceResult {
  const [cx, cy] = options.center ?? DEFAULT_FACE.center;
  const w = options.width ?? DEFAULT_FACE.width;
  const h = w * (options.aspect ?? DEFAULT_FACE.aspect);
  const open = (options.mouthOpen ?? DEFAULT_FACE.mouthOpen) * w;
  const pts: Vec3[] = [];

  // 나머지 점: 해바라기 배치로 얼굴 타원 안을 채운다
  for (let i = 0; i < FACE_LANDMARK_COUNT; i++) {
    const r = Math.sqrt((i + 0.5) / FACE_LANDMARK_COUNT) * FILL_SCALE;
    const a = i * GOLDEN_ANGLE;
    pts.push([cx + (Math.cos(a) * r * w) / 2, cy + (Math.sin(a) * r * h) / 2, 0]);
  }

  // 얼굴 윤곽: 10(이마 위)에서 시계 방향(화면 기준)
  FACE_OVAL.forEach((idx, k) => {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / FACE_OVAL.length;
    pts[idx] = [cx + (Math.cos(a) * w) / 2, cy + (Math.sin(a) * h) / 2, 0];
  });
  // 너비 기준점과 턱 끝은 정확히 둔다
  pts[FACE.widthLeft] = [cx - w / 2, cy, 0];
  pts[FACE.widthRight] = [cx + w / 2, cy, 0];
  pts[FACE.chin] = [cx, cy + h / 2, 0];

  // 입술: 61(화면 왼쪽 입꼬리) → 291(화면 오른쪽)
  const my = cy + MOUTH_DROP * h;
  const mw = MOUTH_WIDTH * w;
  const lip = LIP_THICKNESS * w;
  const arc = (ids: readonly number[], halfWidth: number, dy: (s: number) => number) =>
    ids.forEach((idx, k) => {
      const s = k / (ids.length - 1); // 0~1
      pts[idx] = [cx - halfWidth + 2 * halfWidth * s, my + dy(Math.sin(Math.PI * s)), 0];
    });
  arc(LIPS_OUTER_UPPER, mw / 2, (b) => -(lip + open / 2) * b);
  arc(LIPS_OUTER_LOWER, mw / 2, (b) => (lip + open / 2) * b);
  arc(LIPS_INNER_UPPER, mw * 0.4, (b) => (-open / 2) * b);
  arc(LIPS_INNER_LOWER, mw * 0.4, (b) => (open / 2) * b);

  return {
    landmarks: pts,
    blendshapes: zeroBlendshapes(options.blendshapes),
    matrix: options.matrix === undefined ? [...IDENTITY_MATRIX] : options.matrix,
  };
}

// ---- 손 ----

export interface HandOptions {
  handedness: Handedness;
  /** 손목 위치 (정규화) */
  wrist: [number, number];
  /** 손가락이 향하는 방향. 0 = 화면 위쪽, 90 = 화면 오른쪽 (도) */
  angleDeg?: number;
  /** 손목 → 중지 MCP 거리 (정규화) */
  size?: number;
  /** 손가락 굽힘 0(폄) ~ 1(주먹). 엄지 제외 */
  curl?: number;
}

/** 손바닥 폭 방향으로 MCP가 퍼진 정도 (size 대비): 검지, 중지, 약지, 새끼 */
const MCP_SPREAD = [0.3, 0.1, -0.1, -0.3];
/** 손가락 마디 길이 (size 대비) */
const PHALANX = 0.32;
/** 엄지 뿌리(CMC) 위치 (size 대비): 앞쪽, 옆쪽 */
const THUMB_BASE: [number, number] = [0.25, 0.4];
const DEFAULT_HAND_SIZE = 0.12;
/** curl=1일 때 마디마다 꺾이는 각도 */
const MAX_JOINT_BEND_DEG = 80;
/** 엄지가 손 방향에서 벌어진 각도 */
const THUMB_ANGLE_DEG = 40;

/** 손 21점. 손목 0, 엄지 1-4, 검지 5-8, 중지 9-12, 약지 13-16, 새끼 17-20 */
export function placeHand(options: HandOptions): HandResult {
  const size = options.size ?? DEFAULT_HAND_SIZE;
  const a = (options.angleDeg ?? 0) * DEG;
  const curl = options.curl ?? 0;
  const dir: [number, number] = [Math.sin(a), -Math.cos(a)];
  // 손바닥이 카메라를 볼 때, 좌우 반전하지 않은 영상에서 오른손 엄지는 화면 오른쪽(엄지 쪽 = side 방향)
  const side = options.handedness === 'Right' ? 1 : -1;
  const perp: [number, number] = [-dir[1] * side, dir[0] * side];
  const [wx, wy] = options.wrist;
  const at = (forward: number, sideways: number): Vec3 => [
    wx + (dir[0] * forward + perp[0] * sideways) * size,
    wy + (dir[1] * forward + perp[1] * sideways) * size,
    0,
  ];

  const pts: Vec3[] = new Array<Vec3>(HAND_LANDMARK_COUNT);
  pts[0] = at(0, 0);
  HAND_FINGERS.forEach((chain, f) => {
    const isThumb = f === 0;
    const base = isThumb ? at(THUMB_BASE[0], THUMB_BASE[1]) : at(1, MCP_SPREAD[f - 1]!);
    // 엄지는 바깥쪽으로 비스듬히, 나머지는 손 방향으로
    const ang = isThumb ? a + side * THUMB_ANGLE_DEG * DEG : a;
    const step: [number, number] = [Math.sin(ang), -Math.cos(ang)];
    let [x, y] = [base[0], base[1]];
    chain.forEach((idx, j) => {
      if (j > 0) {
        // 굽힘은 카메라 쪽으로 접히는 것으로 보고, 화면에는 마디가 짧아지다가 뒤로 돌아오는 것으로 투영한다
        const bend = isThumb ? 0 : j * curl * MAX_JOINT_BEND_DEG * DEG;
        x += step[0] * PHALANX * size * Math.cos(bend);
        y += step[1] * PHALANX * size * Math.cos(bend);
      }
      pts[idx] = [x, y, 0];
    });
  });
  return { handedness: options.handedness, landmarks: pts };
}

// ---- 픽스처 ----

export interface Scene {
  face: FaceResult | null;
  hands: HandResult[];
}

export interface BuildOptions {
  /** 'synthetic/<이름>' */
  name: string;
  label: FixtureLabel;
  note?: string;
  fps?: number;
  seconds: number;
  /** 시각 t(ms, 0부터)의 장면 */
  scene: (t: number, i: number) => Scene;
}

export function buildFixture(options: BuildOptions): Fixture {
  const fps = options.fps ?? DEFAULT_FPS;
  const count = Math.max(1, Math.round(options.seconds * fps));
  const frames: Frame[] = [];
  for (let i = 0; i < count; i++) {
    const t = Math.round((i * MS_PER_SECOND) / fps);
    const { face, hands } = options.scene(t, i);
    frames.push({ t, face, hands });
  }
  return { version: FIXTURE_VERSION, name: options.name, kind: 'synthetic', label: options.label, note: options.note ?? '', fps, frames };
}

/** 이름으로 만드는 합성 픽스처 (하네스 ?mock=synthetic/<이름>) */
export const SYNTHETIC: Record<string, () => Fixture> = {
  /** 정면 얼굴만, 손 없음, 5초 */
  'synthetic/neutral': () =>
    buildFixture({
      name: 'synthetic/neutral',
      label: { habit: null, expected: 'negative' },
      note: '정면 얼굴, 손 없음',
      seconds: 5,
      scene: () => ({ face: frontalFace(), hands: [] }),
    }),
};
