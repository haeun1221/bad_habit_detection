// 머리 자세 (SPEC 4.2): Face Landmarker 얼굴 변환 행렬 → roll/pitch/yaw(도).
//
// 행렬은 column-major 4x4다(task-03에서 녹화 픽스처로 확인: 평행 이동이 12~14번, 3·7·11번이 0, 15번이 1).
// 회전 R[row][col] = m[col * 4 + row]. 행렬 공간은 y가 위(영상과 반대)라서, 행렬의 z축 회전 각 atan2(R10, R00)은
// 영상에서 반시계 방향이 양수다. 여기서는 판정에 쓰기 쉽게 roll의 부호를 얼굴 좌표계(faceZones.ts)에 맞춘다:
//   roll > 0 = 머리 위쪽이 얼굴 +x 쪽(454 쪽, 반전 없는 정면 영상에서 화면 오른쪽)으로 기울어짐.
// 녹화 픽스처에서 이 값은 랜드마크 234→454 선의 기울기와 부호·크기가 같다(features.test.ts).
// 행렬이 없으면 roll만 랜드마크 선의 기울기로 계산하고 pitch/yaw는 null이다.
import type { Vec3 } from '../shared/types';
import { FACE } from '../shared/mediapipe';
import { toImage } from './faceZones';

const RAD_TO_DEG = 180 / Math.PI;
const MATRIX_STRIDE = 4;

export interface HeadPose {
  rollDeg: number;
  pitchDeg: number | null;
  yawDeg: number | null;
  source: 'matrix' | 'landmarks';
}

function r(m: readonly number[], row: number, col: number): number {
  return m[col * MATRIX_STRIDE + row] ?? 0;
}

/** column-major 행렬에서 ZYX 오일러 각 (도). roll 부호는 위 설명대로 얼굴 좌표계 기준 */
export function poseFromMatrix(m: readonly number[]): HeadPose {
  const roll = -Math.atan2(r(m, 1, 0), r(m, 0, 0)) * RAD_TO_DEG;
  const yaw = Math.asin(Math.max(-1, Math.min(1, -r(m, 2, 0)))) * RAD_TO_DEG;
  const pitch = Math.atan2(r(m, 2, 1), r(m, 2, 2)) * RAD_TO_DEG;
  return { rollDeg: roll, pitchDeg: pitch, yawDeg: yaw, source: 'matrix' };
}

/** 234→454 선의 영상 속 기울기 (도). 양수 = 454 쪽이 아래 = 머리 위쪽이 454 쪽으로 기울어짐 */
export function rollFromLandmarks(landmarks: readonly Vec3[], aspect: number): number {
  const a = landmarks[FACE.widthLeft];
  const b = landmarks[FACE.widthRight];
  if (!a || !b) return 0;
  const [ax, ay] = toImage(a, aspect);
  const [bx, by] = toImage(b, aspect);
  return Math.atan2(by - ay, bx - ax) * RAD_TO_DEG;
}

export function headPose(landmarks: readonly Vec3[], matrix: readonly number[] | null, aspect: number): HeadPose {
  if (matrix) return poseFromMatrix(matrix);
  return { rollDeg: rollFromLandmarks(landmarks, aspect), pitchDeg: null, yawDeg: null, source: 'landmarks' };
}
