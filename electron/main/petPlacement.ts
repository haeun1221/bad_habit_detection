// 펫 창 위치 계산 (SPEC 8.2, DEC-011, DEC-022, DEC-030, task-06). electron은 타입만 쓴다(unit 테스트 대상).
// 모든 값은 DIP.
// - 드래그: 시작할 때 창 위치 + (지금 포인터 − 시작 포인터). 창 전체가 포인터가 있는 디스플레이의 workArea 안에 있게 자른다.
// - 복원: 저장 위치의 창 사각형이 어떤 디스플레이 workArea와도 겹치지 않으면 기본 위치(주 디스플레이 오른쪽 아래).
//   겹치면 가장 많이 겹치는 디스플레이의 workArea 안으로 잘라서 쓴다(일부가 화면 밖에 걸리지 않게).
import type { Rectangle } from 'electron';

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface DisplayArea {
  id: number;
  workArea: Rectangle;
}

/** 창(pos, size)이 workArea 안에 들어가도록 자른다. 창이 workArea보다 크면 왼쪽·위를 맞춘다 */
export function clampToWorkArea(pos: Point, size: Size, workArea: Rectangle): Point {
  const maxX = workArea.x + workArea.width - size.width;
  const maxY = workArea.y + workArea.height - size.height;
  return {
    x: Math.round(Math.max(workArea.x, Math.min(pos.x, maxX))),
    y: Math.round(Math.max(workArea.y, Math.min(pos.y, maxY))),
  };
}

/** 두 사각형이 겹치는 넓이 (안 겹치면 0) */
export function overlapArea(a: Rectangle, b: Rectangle): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** 드래그 중 창 위치 */
export function dragPosition(startWindow: Point, startPointer: Point, pointer: Point, size: Size, workArea: Rectangle): Point {
  return clampToWorkArea({ x: startWindow.x + pointer.x - startPointer.x, y: startWindow.y + pointer.y - startPointer.y }, size, workArea);
}

/** 저장 위치 복원. 저장 값이 없거나 모든 디스플레이 밖이면 fallback(기본 위치) */
export function restorePosition(saved: Point | null, size: Size, displays: readonly DisplayArea[], fallback: Point): Point {
  if (!saved) return fallback;
  const rect = { ...saved, ...size };
  let best: DisplayArea | null = null;
  let bestArea = 0;
  for (const d of displays) {
    const area = overlapArea(rect, d.workArea);
    if (area > bestArea) {
      best = d;
      bestArea = area;
    }
  }
  return best ? clampToWorkArea(saved, size, best.workArea) : fallback;
}
