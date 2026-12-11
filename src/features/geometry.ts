// 기초 기하 함수 (SPEC 4.2). 순수 함수만 둔다.
// 2D 좌표만 다룬다. 얼굴 좌표계(faceZones.ts)에서는 단위가 얼굴 너비다.

export type Vec2 = readonly [number, number];

const RAD_TO_DEG = 180 / Math.PI;

export function add(a: Vec2, b: Vec2): Vec2 {
  return [a[0] + b[0], a[1] + b[1]];
}

export function sub(a: Vec2, b: Vec2): Vec2 {
  return [a[0] - b[0], a[1] - b[1]];
}

export function scale(a: Vec2, k: number): Vec2 {
  return [a[0] * k, a[1] * k];
}

export function dot(a: Vec2, b: Vec2): number {
  return a[0] * b[0] + a[1] * b[1];
}

export function length(a: Vec2): number {
  return Math.hypot(a[0], a[1]);
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function centroid(points: readonly Vec2[]): Vec2 {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
  }
  const n = Math.max(points.length, 1);
  return [x / n, y / n];
}

/**
 * 벡터가 "위"(−y, 화면·얼굴 좌표 모두 y가 아래로 증가)에서 몇 도 돌아갔는지.
 * 0 = 위, +90 = +x 쪽, −90 = −x 쪽, ±180 = 아래.
 */
export function angleFromUpDeg(v: Vec2): number {
  return Math.atan2(v[0], -v[1]) * RAD_TO_DEG;
}

/** 점이 다각형 안에 있는지 (ray casting). 다각형은 닫지 않은 꼭짓점 목록 */
export function pointInPolygon(p: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** 꼭짓점을 기준점에서 바깥쪽으로 amount만큼 민다 (기준점 기본값: 꼭짓점 중심) */
export function expandPolygon(polygon: readonly Vec2[], amount: number, from: Vec2 = centroid(polygon)): Vec2[] {
  return polygon.map((p) => {
    const d = sub(p, from);
    const len = length(d);
    return len === 0 ? p : add(p, scale(d, amount / len));
  });
}

/** 점과 선분 사이 거리 */
export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const len2 = dot(ab, ab);
  const s = len2 === 0 ? 0 : Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2));
  return distance(p, add(a, scale(ab, s)));
}

/** 점과 꺾은선(closed=true면 닫힌 윤곽) 사이 최소 거리 */
export function distanceToPolyline(p: Vec2, points: readonly Vec2[], closed = false): number {
  let best = Infinity;
  const n = points.length;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) best = Math.min(best, distanceToSegment(p, points[i]!, points[(i + 1) % n]!));
  return n === 1 ? distance(p, points[0]!) : best;
}

/** 점들의 흩어짐: 평균점에서의 거리 제곱 평균의 제곱근 (x, y 분산 합의 제곱근) */
export function spread(points: readonly Vec2[]): number {
  if (points.length === 0) return 0;
  const m = centroid(points);
  let s = 0;
  for (const p of points) s += (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2;
  return Math.sqrt(s / points.length);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
