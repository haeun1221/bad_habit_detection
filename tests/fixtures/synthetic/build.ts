// 합성 픽스처 생성기 뼈대 (SPEC 9장, task-02).
// 기본 정면 얼굴(478점, MediaPipe 번호 배치) + 손 배치(21점) + 시간에 따른 움직임으로 Fixture를 만든다.
// JSON으로 커밋하지 않고 테스트·하네스 안에서 만든다. 턱 괴기 장면은 task-03, 손톱·입술 장면은 task-04.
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
import { thresholds, type Thresholds } from '../../../src/config/thresholds';
import { innerMouthDepth } from '../../../src/features/faceZones';
import { computeFeatures, createFeatureHistory } from '../../../src/features/index';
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
  /** 얼굴 변환 행렬 (기본: rollDeg에 맞는 회전 행렬) */
  matrix?: number[] | null;
  /** 머리 기울기(도). 양수 = 머리 위쪽이 화면 오른쪽(454 쪽)으로 (src/features/headPose.ts 부호) */
  rollDeg?: number;
}

/** 영상 가로세로비: 정규화 좌표의 x에 곱하면 y와 같은 단위가 된다 (src/features/faceZones.ts와 같음) */
export const ASPECT = thresholds.camera.width / thresholds.camera.height;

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

/**
 * roll만 있는 얼굴 변환 행렬 (column-major). 행렬 공간은 y가 위라서 영상에서 시계 방향(머리 위쪽이 오른쪽)인 roll은
 * 행렬의 z축 회전 −roll이다.
 */
export function rollMatrix(rollDeg: number): number[] {
  const c = Math.cos(rollDeg * DEG);
  const s = Math.sin(rollDeg * DEG);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** 가로세로비를 맞춘 공간에서 (cx, cy) 둘레로 시계 방향(영상 기준) roll만큼 돌린다 */
function rotateAround(p: Vec3, cx: number, cy: number, rollDeg: number): Vec3 {
  if (rollDeg === 0) return p;
  const c = Math.cos(rollDeg * DEG);
  const s = Math.sin(rollDeg * DEG);
  const dx = (p[0] - cx) * ASPECT;
  const dy = p[1] - cy;
  return [cx + (dx * c - dy * s) / ASPECT, cy + dx * s + dy * c, p[2]];
}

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

  const roll = options.rollDeg ?? 0;
  return {
    landmarks: pts.map((p) => rotateAround(p, cx, cy, roll)),
    blendshapes: zeroBlendshapes(options.blendshapes),
    matrix: options.matrix === undefined ? (roll === 0 ? [...IDENTITY_MATRIX] : rollMatrix(roll)) : options.matrix,
  };
}

/**
 * 얼굴 좌표계(src/features/faceZones.ts: 원점 턱 끝, x = 234→454, y = 아래, 단위 = 얼굴 너비)의 점 (u, v)를
 * frontalFace(options)의 정규화 영상 좌표로 바꾼다.
 */
export function facePoint(options: FaceOptions, u: number, v: number): [number, number] {
  const [cx, cy] = options.center ?? DEFAULT_FACE.center;
  const w = options.width ?? DEFAULT_FACE.width;
  const h = w * (options.aspect ?? DEFAULT_FACE.aspect);
  const width = w * ASPECT; // 가로세로비를 맞춘 얼굴 너비
  const p: Vec3 = [cx + (u * width) / ASPECT, cy + h / 2 + v * width, 0];
  const r = rotateAround(p, cx, cy, options.rollDeg ?? 0);
  // 턱 끝 기준 오프셋도 같이 돌린다: 원점(턱 끝)을 돌린 뒤 축을 따라 놓은 것과 같다
  return [r[0], r[1]];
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

export interface FaceHandOptions {
  handedness: Handedness;
  /** 손목 위치 (얼굴 좌표계) */
  wrist: [number, number];
  /** 손가락 방향 (얼굴 좌표계, 0 = 얼굴 위쪽, +90 = 얼굴 +x 쪽) */
  angleDeg: number;
  /** 손목 → 중지 MCP 거리 (얼굴 너비 단위) */
  size?: number;
  curl?: number;
}

/** 손목→중지 MCP 기본 거리 (얼굴 너비 단위, 녹화 픽스처 실측 0.3~0.45 정도) */
const DEFAULT_FACE_HAND_SIZE = 0.38;

/** 얼굴 좌표계로 손을 놓는다 (얼굴의 roll을 따라 돈다) */
export function placeHandOnFace(face: FaceOptions, options: FaceHandOptions): HandResult {
  const roll = face.rollDeg ?? 0;
  const width = (face.width ?? DEFAULT_FACE.width) * ASPECT;
  const [wx, wy] = facePoint(face, options.wrist[0], options.wrist[1]);
  // 가로세로비를 맞춘 공간에서 놓고 x를 되돌린다
  const hand = placeHand({
    handedness: options.handedness,
    wrist: [wx * ASPECT, wy],
    angleDeg: options.angleDeg + roll,
    size: (options.size ?? DEFAULT_FACE_HAND_SIZE) * width,
    curl: options.curl,
  });
  return { ...hand, landmarks: hand.landmarks.map((p) => [p[0] / ASPECT, p[1], p[2]]) };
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

// ---- 턱 괴기 장면 (task-03) ----

/** 턱 괴기 장면의 머리 기울기: 손(+x) 쪽으로 */
const CHIN_REST_ROLL_DEG = 10;
/** 자연스러운 작은 흔들림: 머리와 손이 함께 움직인다 (정규화 좌표 진폭, 주기 ms) */
const SWAY_AMPLITUDE = 0.002;
const SWAY_PERIOD_MS = 2_000;

function sway(t: number): [number, number] {
  const [cx, cy] = DEFAULT_FACE.center;
  return [cx + SWAY_AMPLITUDE * Math.sin((2 * Math.PI * t) / SWAY_PERIOD_MS), cy];
}

/** 턱 괴기: 왼손(Left) 손목이 턱 끝 아래 +x 쪽, 손바닥·MCP가 턱선(볼 아래)에 닿고 손가락은 볼을 따라 위로, 머리는 손 쪽으로 기움 */
export function chinRestScene(t: number): Scene {
  const face: FaceOptions = { center: sway(t), rollDeg: CHIN_REST_ROLL_DEG };
  return {
    face: frontalFace(face),
    hands: [placeHandOnFace(face, { handedness: 'Left', wrist: [0.2, 0.1], angleDeg: 40, curl: 0.2 })],
  };
}

/** 손끝만: 손은 턱 아래 +x 쪽에서 비스듬히 올라오고 손끝이 아랫입술에 닿음. 머리는 곧음 */
export function fingertipScene(t: number): Scene {
  const face: FaceOptions = { center: sway(t) };
  return {
    face: frontalFace(face),
    hands: [placeHandOnFace(face, { handedness: 'Left', wrist: [0.65, 0.3], angleDeg: -50 })],
  };
}

/** 휴대폰 보기 장면의 머리 기울기: 휴대폰 든 손(+x) 쪽으로 (lesson 001) */
const PHONE_TILT_ROLL_DEG = 15;
/** 휴대폰 든 손: 얼굴 +x 쪽 바깥, 손목은 턱 끝보다 아래, 손가락은 위로. 손목·MCP는 받침 구역 밖 (lesson 001 녹화 실측 위치) */
const PHONE_HAND = { wrist: [1.3, 0.3] as [number, number], angleDeg: 0 };

/**
 * 머리를 기울인 채 휴대폰 보기 (lesson 001): 손목 아래·손가락 위·머리가 손 쪽으로 기움·머리와 손이 함께 정지로
 * 받침 외 신호가 모두 켜져 점수가 scoreMatch에 닿지만, 손목·MCP는 얼굴에 닿지 않는다
 */
export function phoneTiltScene(t: number): Scene {
  const face: FaceOptions = { center: sway(t), rollDeg: PHONE_TILT_ROLL_DEG };
  return { face: frontalFace(face), hands: [placeHandOnFace(face, { handedness: 'Left', ...PHONE_HAND })] };
}

/** 턱 괴기 손(왼손, +x 쪽) + 반대쪽(−x)에서 휴대폰을 든 오른손 (lesson 001: 받침 있는 손으로 판정) */
export function chinRestWithPhoneScene(t: number): Scene {
  const face: FaceOptions = { center: sway(t), rollDeg: CHIN_REST_ROLL_DEG };
  const chin = chinRestScene(t);
  const phone = placeHandOnFace(face, { handedness: 'Right', wrist: [-PHONE_HAND.wrist[0], PHONE_HAND.wrist[1]], angleDeg: PHONE_HAND.angleDeg });
  return { face: chin.face, hands: [...chin.hands, phone] };
}

/** 손 없이 정면 얼굴 */
export function faceOnlyScene(t: number): Scene {
  return { face: frontalFace({ center: sway(t) }), hands: [] };
}

/** 구간별 장면: [끝 시각(ms), 장면] 순서대로 */
function timeline(parts: readonly [number, (t: number) => Scene][]): (t: number) => Scene {
  return (t) => (parts.find(([end]) => t < end) ?? parts[parts.length - 1]!)[1](t);
}

/** 손이 얼굴 옆(+x 쪽 바깥)을 아래에서 위로 지나감 */
const PASS_FROM_V = 0.8;
const PASS_TO_V = -1.2;
const PASS_U = 0.95;
function handPassScene(startMs: number, durationMs: number) {
  return (t: number): Scene => {
    const face: FaceOptions = { center: sway(t) };
    const k = (t - startMs) / durationMs;
    if (k < 0 || k > 1) return { face: frontalFace(face), hands: [] };
    const v = PASS_FROM_V + (PASS_TO_V - PASS_FROM_V) * k;
    return { face: frontalFace(face), hands: [placeHandOnFace(face, { handedness: 'Left', wrist: [PASS_U, v], angleDeg: 0 })] };
  };
}

// ---- 손톱·입술 장면 (task-04) ----

/** 손톱 장면의 입 벌림 (얼굴 너비 대비): 손끝이 들어갈 innerMouth 영역이 생긴다 */
const NAIL_MOUTH_OPEN = 0.08;
/** 작은 반복 움직임: 얼굴 좌표계 진폭(얼굴 너비)과 주기. 흩어짐 ≈ 진폭/√2 ≈ 0.011 (nail/lip.motionMin~motionMax 안) */
const REPEAT_AMPLITUDE = 0.015;
const REPEAT_PERIOD_MS = 500;
/** 손끝 외 손가락을 거의 다 굽혀 입에서 떨어뜨린다 */
const CURLED = 0.9;
/** 집기: 검지 끝은 아랫입술 바깥 윤곽 아래 0.045, 엄지 끝은 그 아래 0.05 (집기 거리 0.05, 중점은 lipOutline 띠 안) */
const PINCH_U = 0.12;
const PINCH_INDEX_DV = 0.045;
const PINCH_THUMB_DV = 0.095;
/** 손 없이 입술 말아 넣기: mouthRollLower 값 (lip.blendshapeMin 0.5 위) */
const LIP_ROLL_VALUE = 0.7;
/** 말하기: jawOpen 평균·진폭·주기 (표준편차 ≈ 0.18, talking.jawOpenStdMin 0.08 위) */
const TALK_JAW_MEAN = 0.25;
const TALK_JAW_AMPLITUDE = 0.25;
const TALK_PERIOD_MS = 600;
/** 손끝·집기 장면 길이: 머무름(3초) + 움직임 창이 찰 시간 */
const MOUTH_SCENE_SECONDS = 5;

/** 입 중심(안쪽 입술 중앙)의 얼굴 좌표 (frontalFace 배치 기준) */
export function mouthFacePoint(face: FaceOptions = {}): [number, number] {
  const aspect = face.aspect ?? DEFAULT_FACE.aspect;
  return [0, ((MOUTH_DROP - 0.5) * aspect) / ASPECT];
}

/** 손 랜드마크 일부를 얼굴 좌표의 점으로 바꾼다 (손끝을 원하는 곳에 둘 때) */
export function withPoints(hand: HandResult, face: FaceOptions, points: Record<number, [number, number]>): HandResult {
  const landmarks = hand.landmarks.map((p, i): Vec3 => {
    const target = points[i];
    if (!target) return p;
    const [x, y] = facePoint(face, target[0], target[1]);
    return [x, y, 0];
  });
  return { ...hand, landmarks };
}

function repeatOffset(t: number, moving: boolean): number {
  return moving ? REPEAT_AMPLITUDE * Math.sin((2 * Math.PI * t) / REPEAT_PERIOD_MS) : 0;
}

/** 오른손 검지 끝만 입 안쪽(innerMouth) 가운데, 나머지 손가락은 굽힘. moving이면 좌우로 작게 반복 */
function nailHand(face: FaceOptions, t: number, moving: boolean): HandResult {
  const d = repeatOffset(t, moving);
  const [mu, mv] = mouthFacePoint(face);
  const hand = placeHandOnFace(face, { handedness: 'Right', wrist: [0.15 + d, 0.35], angleDeg: -10, curl: CURLED });
  return withPoints(hand, face, { 8: [mu + d, mv] });
}

/** 왼손(+x 쪽에서 옴) 엄지·검지 끝을 모아 아랫입술 바깥 윤곽 근처를 집음. moving이면 좌우로 작게 반복 */
function pinchHand(face: FaceOptions, t: number, moving: boolean): HandResult {
  const d = repeatOffset(t, moving);
  const [, mv] = mouthFacePoint(face);
  const hand = placeHandOnFace(face, { handedness: 'Left', wrist: [0.75 + d, -0.05], angleDeg: -80, curl: CURLED });
  return withPoints(hand, face, { 8: [PINCH_U + d, mv + PINCH_INDEX_DV], 4: [PINCH_U + d, mv + PINCH_THUMB_DV] });
}

/** 손톱 물어뜯기: 검지 끝 하나가 입 안쪽에서 작게 반복 (moving=false면 정지) */
export function nailScene(moving: boolean) {
  return (t: number): Scene => {
    const face: FaceOptions = { center: sway(t), mouthOpen: NAIL_MOUTH_OPEN };
    return { face: frontalFace(face), hands: [nailHand(face, t, moving)] };
  };
}

/** 입술 뜯기(b): 엄지·검지 집기가 아랫입술 윤곽 근처에서 작게 반복 */
export function lipPinchScene(t: number): Scene {
  const face: FaceOptions = { center: sway(t) };
  return { face: frontalFace(face), hands: [pinchHand(face, t, true)] };
}

function talkingJaw(t: number, talking: boolean): number {
  return talking ? TALK_JAW_MEAN + TALK_JAW_AMPLITUDE * Math.sin((2 * Math.PI * t) / TALK_PERIOD_MS) : 0;
}

/** 입술 말아 넣기(a): 손 없음 + mouthRollLower. talking이면 jawOpen이 빠르게 바뀜(말하는 중). (a)는 MVP에서 꺼져 있다(DEC-038) */
export function lipRollScene(talking: boolean) {
  return (t: number): Scene => {
    const jawOpen = talkingJaw(t, talking);
    return { face: frontalFace({ center: sway(t), blendshapes: { mouthRollLower: LIP_ROLL_VALUE, jawOpen } }), hands: [] };
  };
}

/** 입술 뜯기(b) 집기 반복 + 말하는 중(jawOpen이 빠르게 바뀜) → 말하는 중 보류 규칙이 (b)에도 적용 */
export function lipPinchTalkingScene(t: number): Scene {
  const face: FaceOptions = { center: sway(t), blendshapes: { jawOpen: talkingJaw(t, true) } };
  return { face: frontalFace(face), hands: [pinchHand(face, t, true)] };
}

/** 손톱(오른손 검지 입 안)과 입술 집기(왼손)가 동시에 → 둘 다 판단 보류 (ambiguous_mouth) */
export function nailAndPinchScene(t: number): Scene {
  const face: FaceOptions = { center: sway(t), mouthOpen: NAIL_MOUTH_OPEN };
  return { face: frontalFace(face), hands: [nailHand(face, t, true), pinchHand(face, t, true)] };
}

/**
 * 턱 괴기(왼손, +x 쪽) + 손톱(오른손 검지 입 안 반복)이 동시에 (task-06 하네스 e2e: 개발 모드 말풍선 2개 쌓기).
 * 습관 두 개가 함께 확정되므로 라벨(습관 하나)로 표현할 수 없어 SYNTHETIC(혼동 행렬)에는 넣지 않는다.
 * 손톱 손은 nailStartMs부터 들어온다(두 습관의 확정 시각을 맞추려고).
 */
export function chinRestAndNailScene(nailStartMs: number) {
  return (t: number): Scene => {
    const face: FaceOptions = { center: sway(t), rollDeg: CHIN_REST_ROLL_DEG, mouthOpen: NAIL_MOUTH_OPEN };
    const chin = placeHandOnFace(face, { handedness: 'Left', wrist: [0.2, 0.1], angleDeg: 40, curl: 0.2 });
    return { face: frontalFace(face), hands: t < nailStartMs ? [chin] : [chin, nailHand(face, t, true)] };
  };
}

// ---- 안쪽 입술선 띠 장면 (DEC-040, lesson 002) ----

/** 안쪽 입술선 장면의 얼굴: 손톱 장면과 같은 입 벌림, 고정(흔들림 없음) */
export const INNER_LINE_FACE: FaceOptions = { mouthOpen: NAIL_MOUTH_OPEN };
/** 깊이를 찾을 때 입 중심에서 아래로 훑는 범위(얼굴 너비)와 이분법 횟수 */
const INNER_LINE_SEARCH_SPAN = 0.3;
const INNER_LINE_BISECT_STEPS = 30;

function lineTestHand(face: FaceOptions, points: Record<number, [number, number]>): HandResult {
  return withPoints(placeHandOnFace(face, { handedness: 'Right', wrist: [0.15, 0.35], angleDeg: -10, curl: CURLED }), face, points);
}

/**
 * 얼굴 좌표 u의 세로선에서 안쪽 입술선 깊이(innerMouthDepth: 안 +, 밖 −)가 depth인 v (아랫입술 쪽).
 * 특징 계산으로 실제 깊이를 재며 이분법으로 찾는다(합성 얼굴의 입술 모양에 기대지 않는다).
 */
export function innerLineV(face: FaceOptions, u: number, depth: number): number {
  const th = thresholds as unknown as Thresholds;
  const depthAt = (v: number): number => {
    const f = computeFeatures({ t: 0, face: frontalFace(face), hands: [lineTestHand(face, { 8: [u, v] })] }, createFeatureHistory(th, 'none'));
    return f ? innerMouthDepth(f.hands[0]!.tips[1]!, f.zones) : Number.NaN;
  };
  const [, mv] = mouthFacePoint(face);
  let deep = mv;
  let out = mv + INNER_LINE_SEARCH_SPAN;
  for (let i = 0; i < INNER_LINE_BISECT_STEPS; i += 1) {
    const mid = (deep + out) / 2;
    if (depthAt(mid) > depth) deep = mid;
    else out = mid;
  }
  return (deep + out) / 2;
}

export interface InnerLineSceneOptions {
  /** 검지 끝 깊이 (안 +, 밖 −) */
  indexDepth: number;
  /** 엄지 끝 깊이. 없으면 엄지는 굽힌 자리(입에서 멂) */
  thumbDepth?: number;
  /** 엄지 끝의 가로 위치 (검지 기준, 얼굴 너비) */
  thumbDu?: number;
  moving: boolean;
}

/** 오른손 검지(와 엄지) 끝을 안쪽 입술선에서 정한 깊이에 두고, moving이면 좌우로 작게 반복 (DEC-040 테스트) */
export function innerLineScene(options: InnerLineSceneOptions) {
  const face = INNER_LINE_FACE;
  const [mu] = mouthFacePoint(face);
  const thumbU = mu + (options.thumbDu ?? 0);
  const indexV = innerLineV(face, mu, options.indexDepth);
  const thumbV = options.thumbDepth === undefined ? null : innerLineV(face, thumbU, options.thumbDepth);
  return (t: number): Scene => {
    const d = repeatOffset(t, options.moving);
    const points: Record<number, [number, number]> = { 8: [mu + d, indexV] };
    if (thumbV !== null) points[4] = [thumbU + d, thumbV];
    return { face: frontalFace(face), hands: [lineTestHand(face, points)] };
  };
}

/** 다른 손(왼손)의 엄지·검지 끝: 입에서 멀고 서로 떨어져 있어 집기가 아니다 (DEC-059 테스트) */
const OTHER_HAND_THUMB: [number, number] = [-0.7, 0.7];
const OTHER_HAND_INDEX: [number, number] = [-0.4, 0.4];

export interface PinchWithOtherHandOptions extends InnerLineSceneOptions {
  /** 다른 손(왼손) 중지 끝의 안쪽 입술선 깊이 (안 +, 밖 −) */
  otherTipDepth: number;
}

/**
 * innerLineScene의 오른손(집는 손)에 더해, 왼손 중지 끝을 같은 세로선의 안쪽 입술선 깊이 otherTipDepth에 둔다 (DEC-059 테스트:
 * 보류 조건은 집는 손의 검지 끝만 본다). 왼손은 handedness가 달라 DEC-058 중복 제거 대상이 아니다
 */
export function pinchWithOtherHandScene(options: PinchWithOtherHandOptions) {
  const face = INNER_LINE_FACE;
  const [mu] = mouthFacePoint(face);
  const pinching = innerLineScene(options);
  const otherV = innerLineV(face, mu, options.otherTipDepth);
  const other = withPoints(placeHandOnFace(face, { handedness: 'Left', wrist: [-0.5, 0.45], angleDeg: 20, curl: CURLED }), face, {
    4: OTHER_HAND_THUMB,
    8: OTHER_HAND_INDEX,
    12: [mu, otherV],
  });
  return (t: number): Scene => {
    const s = pinching(t);
    return { ...s, hands: [...s.hands, other] };
  };
}

const CHIN = { habit: 'chinRest', expected: 'positive' } as const;
const NAIL = { habit: 'nailBiting', expected: 'positive' } as const;
const LIP = { habit: 'lipBiting', expected: 'positive' } as const;
const NEG = { habit: null, expected: 'negative' } as const;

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
  /** 턱 괴기 12초 → 10초에 확정 */
  'synthetic/chinrest': () =>
    buildFixture({ name: 'synthetic/chinrest', label: CHIN, note: '턱 괴기 12초 (손목·MCP가 턱 아래, 머리 기울임)', seconds: 12, scene: chinRestScene }),
  /** 턱 괴기 9초 후 손을 내림 → 확정 아님 */
  'synthetic/chinrest-short': () =>
    buildFixture({
      name: 'synthetic/chinrest-short',
      label: NEG,
      note: '턱 괴기 9초 후 손 내림 (머무름 부족)',
      seconds: 12,
      scene: timeline([
        [9_000, chinRestScene],
        [Infinity, faceOnlyScene],
      ]),
    }),
  /** 턱 괴기 6초 → 손 1.5초 사라짐 → 6초 → 같은 발생으로 확정 */
  'synthetic/chinrest-gap': () =>
    buildFixture({
      name: 'synthetic/chinrest-gap',
      label: CHIN,
      note: '턱 괴기 6초, 1.5초 끊김, 다시 6초 (2초 이하 끊김은 같은 발생)',
      seconds: 14,
      scene: timeline([
        [6_000, chinRestScene],
        [7_500, faceOnlyScene],
        [Infinity, chinRestScene],
      ]),
    }),
  /** 턱 괴기 6초 → 3초 끊김 → 6초 → 발생이 끊겨 확정 아님 */
  'synthetic/chinrest-long-gap': () =>
    buildFixture({
      name: 'synthetic/chinrest-long-gap',
      label: NEG,
      note: '턱 괴기 6초, 3초 끊김, 다시 6초 (2초 넘는 끊김은 새 발생)',
      seconds: 15,
      scene: timeline([
        [6_000, chinRestScene],
        [9_000, faceOnlyScene],
        [Infinity, chinRestScene],
      ]),
    }),
  /** 손끝만 입술에 12초 → none/uncertain */
  'synthetic/fingertip': () =>
    buildFixture({ name: 'synthetic/fingertip', label: NEG, note: '손끝만 아랫입술에 12초', seconds: 12, scene: fingertipScene }),
  /** 머리를 기울인 채 휴대폰 보기 15초 → 받침이 없어 확정 아님 (lesson 001) */
  'synthetic/phone-tilt': () =>
    buildFixture({ name: 'synthetic/phone-tilt', label: NEG, note: '머리를 손 쪽으로 15° 기울인 채 휴대폰 보기 15초 (받침 없음)', seconds: 15, scene: phoneTiltScene }),
  /** 턱 괴기 손 + 반대쪽 휴대폰 손 12초 → 받침 있는 손으로 확정 (lesson 001) */
  'synthetic/chinrest-with-phone': () =>
    buildFixture({
      name: 'synthetic/chinrest-with-phone',
      label: CHIN,
      note: '왼손 턱 괴기 + 오른손 휴대폰 12초',
      seconds: 12,
      scene: chinRestWithPhoneScene,
    }),
  /** 손톱: 검지 끝 하나가 입 안쪽에서 작게 반복 5초 → 3초에 확정 (task-04) */
  'synthetic/nail': () =>
    buildFixture({ name: 'synthetic/nail', label: NAIL, note: '검지 끝 하나가 입 안쪽에서 작게 반복 5초', seconds: MOUTH_SCENE_SECONDS, scene: nailScene(true) }),
  /** 손끝이 입 안쪽에 정지 (반복 없음) → 손톱 아님 */
  'synthetic/nail-still': () =>
    buildFixture({ name: 'synthetic/nail-still', label: NEG, note: '검지 끝이 입 안쪽에 정지 5초 (반복 움직임 없음)', seconds: MOUTH_SCENE_SECONDS, scene: nailScene(false) }),
  /** 입술 뜯기(b): 엄지·검지 집기가 아랫입술 윤곽 근처에서 반복 5초 → 확정 */
  'synthetic/lip-pinch': () =>
    buildFixture({ name: 'synthetic/lip-pinch', label: LIP, note: '엄지·검지 끝을 모아 아랫입술 윤곽 근처에서 작게 반복 5초', seconds: MOUTH_SCENE_SECONDS, scene: lipPinchScene }),
  /** 입술 말아 넣기(a): 손 없이 mouthRollLower 5초. (a)가 켜져 있으면 확정. MVP는 꺼져 있어 범위 밖 양성(DEC-038) */
  'synthetic/lip-roll': () =>
    buildFixture({ name: 'synthetic/lip-roll', label: LIP, note: '손 없이 입술 말아 넣기 (mouthRollLower 0.7) 5초', seconds: MOUTH_SCENE_SECONDS, scene: lipRollScene(false) }),
  /** 말하면서 말아 넣기와 비슷한 값 → 입술 확정 없음 ((a)를 켜도 말하는 중이라 보류) */
  'synthetic/lip-roll-talking': () =>
    buildFixture({
      name: 'synthetic/lip-roll-talking',
      label: NEG,
      note: '말하는 중(jawOpen이 빠르게 바뀜) + mouthRollLower 0.7, 5초',
      seconds: MOUTH_SCENE_SECONDS,
      scene: lipRollScene(true),
    }),
  /** 집기 반복 + 말하는 중 → 입술 확정 없음 (말하는 중 보류는 (b)에도 적용) */
  'synthetic/lip-pinch-talking': () =>
    buildFixture({
      name: 'synthetic/lip-pinch-talking',
      label: NEG,
      note: '엄지·검지 집기 반복 + 말하는 중(jawOpen이 빠르게 바뀜) 5초',
      seconds: MOUTH_SCENE_SECONDS,
      scene: lipPinchTalkingScene,
    }),
  /** 손톱과 집기가 동시에 → 둘 다 판단 보류 */
  'synthetic/nail-and-pinch': () =>
    buildFixture({
      name: 'synthetic/nail-and-pinch',
      label: NEG,
      note: '오른손 검지 끝 입 안쪽 반복 + 왼손 엄지·검지 집기 반복 5초 (ambiguous_mouth)',
      seconds: MOUTH_SCENE_SECONDS,
      scene: nailAndPinchScene,
    }),
  /** 손이 얼굴 옆을 지나감 → 확정 아님 */
  'synthetic/hand-pass': () =>
    buildFixture({ name: 'synthetic/hand-pass', label: NEG, note: '손이 얼굴 옆을 3초 동안 아래에서 위로 지나감', seconds: 8, scene: handPassScene(2_000, 3_000) }),
};
