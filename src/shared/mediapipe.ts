// MediaPipe 출력의 고정 크기·번호·이름 (SPEC 3장, 4.2). 순수 데이터라 어디서나 import할 수 있다.
// @mediapipe/tasks-vision 1.3.0의 FaceLandmarker/HandLandmarker 연결 상수와 같은지
// tests/unit/provider.test.ts가 확인한다 (task-02).

/** Face Landmarker 랜드마크 수 (468 + 홍채 10) */
export const FACE_LANDMARK_COUNT = 478;
/** Hand Landmarker 랜드마크 수 */
export const HAND_LANDMARK_COUNT = 21;
/** 4x4 얼굴 변환 행렬 원소 수 */
export const FACE_MATRIX_SIZE = 16;
/** 한 프레임 최대 손 수 */
export const MAX_HANDS = 2;

/** SPEC 4.2 얼굴 랜드마크 번호 (task-02에서 FACE_OVAL·LIPS 연결과 대조) */
export const FACE = {
  /** 얼굴 너비 기준 (얼굴 윤곽의 좌우 끝, 화면 기준 왼쪽 234 / 오른쪽 454) */
  widthLeft: 234,
  widthRight: 454,
  /** 턱 끝 (얼굴 윤곽 맨 아래) */
  chin: 152,
  /** 안쪽 입술 윤곽의 윗입술 중앙 / 아랫입술 중앙 */
  upperLipInner: 13,
  lowerLipInner: 14,
  /** 바깥 입술 윤곽의 윗입술 중앙 / 아랫입술 중앙 */
  upperLipOuter: 0,
  lowerLipOuter: 17,
  /** 입꼬리 */
  mouthLeft: 61,
  mouthRight: 291,
} as const;

/** 얼굴 윤곽 (FACE_LANDMARKS_FACE_OVAL 순서, 10=이마 위에서 시계 방향) */
export const FACE_OVAL: readonly number[] = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];

/** 바깥 입술 윤곽: 61에서 291까지 윗입술 / 아랫입술 (FACE_LANDMARKS_LIPS) */
export const LIPS_OUTER_UPPER: readonly number[] = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291];
export const LIPS_OUTER_LOWER: readonly number[] = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291];
/** 안쪽 입술 윤곽: 78에서 308까지 윗입술 / 아랫입술 (FACE_LANDMARKS_LIPS) */
export const LIPS_INNER_UPPER: readonly number[] = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
export const LIPS_INNER_LOWER: readonly number[] = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];

/** SPEC 4.2 손 랜드마크 번호 (HAND_CONNECTIONS와 대조) */
export const HAND = {
  wrist: 0,
  thumbTip: 4,
  indexTip: 8,
  middleTip: 12,
  ringTip: 16,
  pinkyTip: 20,
} as const;
export const HAND_TIPS: readonly number[] = [4, 8, 12, 16, 20];
/** 검지·중지·약지·새끼 MCP (손가락 뿌리) */
export const HAND_MCPS: readonly number[] = [5, 9, 13, 17];
/** 손가락 사슬 (손목 0에서 시작): 엄지 1-4, 검지 5-8, 중지 9-12, 약지 13-16, 새끼 17-20 */
export const HAND_FINGERS: readonly (readonly number[])[] = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

/**
 * Face Landmarker blendshape 카테고리 이름 52개 (공식 문서 순서). 공급자는 index가 아니라 categoryName으로 읽는다.
 * tasks-vision 1.3.0 wasm에 들어 있는 이름과 대조했다. 실제 얼굴 출력으로는 녹화 픽스처에서 다시 확인한다.
 */
export const BLENDSHAPE_NAMES: readonly string[] = [
  '_neutral', 'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'cheekPuff',
  'cheekSquintLeft', 'cheekSquintRight', 'eyeBlinkLeft', 'eyeBlinkRight', 'eyeLookDownLeft', 'eyeLookDownRight',
  'eyeLookInLeft', 'eyeLookInRight', 'eyeLookOutLeft', 'eyeLookOutRight', 'eyeLookUpLeft', 'eyeLookUpRight',
  'eyeSquintLeft', 'eyeSquintRight', 'eyeWideLeft', 'eyeWideRight', 'jawForward', 'jawLeft', 'jawOpen', 'jawRight',
  'mouthClose', 'mouthDimpleLeft', 'mouthDimpleRight', 'mouthFrownLeft', 'mouthFrownRight', 'mouthFunnel', 'mouthLeft',
  'mouthLowerDownLeft', 'mouthLowerDownRight', 'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthRight',
  'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper', 'mouthSmileLeft', 'mouthSmileRight',
  'mouthStretchLeft', 'mouthStretchRight', 'mouthUpperUpLeft', 'mouthUpperUpRight', 'noseSneerLeft', 'noseSneerRight',
];

/** SPEC 4.2에서 판정에 쓰는 blendshape */
export const BLENDSHAPE = {
  mouthRollLower: 'mouthRollLower',
  mouthRollUpper: 'mouthRollUpper',
  mouthPressLeft: 'mouthPressLeft',
  mouthPressRight: 'mouthPressRight',
  jawOpen: 'jawOpen',
} as const;
