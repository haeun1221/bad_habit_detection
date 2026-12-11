// 미리보기 오버레이: 랜드마크 점만 그린다 (개발 모드 전용). 영상은 저장하지 않는다.
import { FACE } from '../../shared/mediapipe';
import type { Frame, Vec3 } from '../../shared/types';

const COLOR = {
  face: 'rgba(80, 200, 255, 0.8)',
  key: '#ffd400',
  Left: '#3ddc84',
  Right: '#ff5fa2',
} as const;
const RADIUS = { face: 1.2, key: 3.5, hand: 3 } as const;
const KEY_POINTS: readonly number[] = Object.values(FACE);

function dot(ctx: CanvasRenderingContext2D, p: Vec3, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.arc(p[0] * w, p[1] * h, r, 0, Math.PI * 2);
  ctx.fill();
}

export function drawOverlay(ctx: CanvasRenderingContext2D, frame: Frame | null): void {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!frame) return;
  if (frame.face) {
    ctx.fillStyle = COLOR.face;
    for (const p of frame.face.landmarks) dot(ctx, p, w, h, RADIUS.face);
    ctx.fillStyle = COLOR.key;
    for (const i of KEY_POINTS) {
      const p = frame.face.landmarks[i];
      if (p) dot(ctx, p, w, h, RADIUS.key);
    }
  }
  for (const hand of frame.hands) {
    ctx.fillStyle = COLOR[hand.handedness];
    for (const p of hand.landmarks) dot(ctx, p, w, h, RADIUS.hand);
  }
}
