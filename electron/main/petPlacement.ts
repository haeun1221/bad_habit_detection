// 펫 창 위치·말풍선 방향 계산 (SPEC 8.2, DEC-022, DEC-030, DEC-050). electron은 타입만 쓴다(unit 테스트 대상).
// 모든 값은 DIP. 기준은 펫 위치(펫 영역 왼쪽 위)이고, 창 위치는 펫 위치와 방향에서 나온다.
// - 방향: 펫 위로 말풍선 자리(창 높이 − 펫 영역)가 workArea 안에 들어가면 above(말풍선 위), 아니면 below(말풍선 아래, 펫이 창 맨 위).
// - 드래그: 시작 펫 위치 + (지금 포인터 − 시작 포인터)를 placePet에 넣는다(창 전체가 workArea 안).
// - 복원: 저장된 펫 영역 사각형이 어떤 workArea와도 겹치지 않으면 기본 위치(above). 겹치면 가장 많이 겹치는 workArea로 placePet.
// task-11(DEC-069): 창 크기·펫 영역·말풍선 자리는 petGeometry(배율) 결과를 마지막 인자로 받는다(없으면 배율 1 = 기존 값).
import type { Rectangle } from 'electron';
import { BASE_PET_GEOMETRY, type PetGeometry } from '../../src/shared/petGeometry';
import type { PetPlacement } from '../../src/shared/types';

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

/** placePet 결과: 창 위치, 말풍선 방향, 제한까지 적용한 실제 펫 위치 */
export interface Placed {
  window: Point;
  placement: PetPlacement;
  pet: Point;
}

/** 펫 위 말풍선 자리의 높이 (창 높이 − 펫 영역) */
export function balloonAreaDip(geo: PetGeometry = BASE_PET_GEOMETRY): number {
  return geo.windowDip.height - geo.petAreaDip;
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

/** 펫 위로 말풍선 자리가 workArea 위쪽 안에 들어가면 above, 아니면 below */
export function placementFor(petY: number, workArea: Rectangle, geo: PetGeometry = BASE_PET_GEOMETRY): PetPlacement {
  return petY - balloonAreaDip(geo) >= workArea.y ? 'above' : 'below';
}

/** 펫 위치와 방향 → 창 위치. above면 펫이 창 맨 아래, below면 펫이 창 맨 위 */
export function windowFromPet(pet: Point, placement: PetPlacement, geo: PetGeometry = BASE_PET_GEOMETRY): Point {
  return placement === 'above' ? { x: pet.x, y: pet.y - balloonAreaDip(geo) } : { x: pet.x, y: pet.y };
}

/** 창 위치와 방향 → 펫 위치 (windowFromPet의 반대) */
export function petFromWindow(window: Point, placement: PetPlacement, geo: PetGeometry = BASE_PET_GEOMETRY): Point {
  return placement === 'above' ? { x: window.x, y: window.y + balloonAreaDip(geo) } : { x: window.x, y: window.y };
}

/** 방향을 정하고 → 창 위치를 만들고 → 창 전체를 workArea 안으로 자르고 → 자른 창에서 실제 펫 위치를 다시 계산한다 */
export function placePet(pet: Point, workArea: Rectangle, geo: PetGeometry = BASE_PET_GEOMETRY): Placed {
  const placement = placementFor(pet.y, workArea, geo);
  const window = clampToWorkArea(windowFromPet(pet, placement, geo), geo.windowDip, workArea);
  return { window, placement, pet: petFromWindow(window, placement, geo) };
}

/** 드래그 중 위치: 시작 펫 위치 + 포인터 이동량 (workArea는 포인터에 가장 가까운 디스플레이의 것) */
export function dragPosition(
  startPet: Point,
  startPointer: Point,
  pointer: Point,
  workArea: Rectangle,
  geo: PetGeometry = BASE_PET_GEOMETRY,
): Placed {
  return placePet({ x: startPet.x + pointer.x - startPointer.x, y: startPet.y + pointer.y - startPointer.y }, workArea, geo);
}

const HALF = 2;

/**
 * 배율 변경 (task-11, DEC-069): 펫 영역 아래 가운데(발 위치)를 고정하고 새 크기로 placePet.
 * 펫 위치는 펫 영역 왼쪽 위이고 펫 영역은 창 너비 전체라, 발 x = pet.x + 창 너비 / 2, 발 y = pet.y + petAreaDip.
 */
export function rescalePet(pet: Point, from: PetGeometry, to: PetGeometry, workArea: Rectangle): Placed {
  const footX = pet.x + from.windowDip.width / HALF;
  const footY = pet.y + from.petAreaDip;
  return placePet({ x: Math.round(footX - to.windowDip.width / HALF), y: footY - to.petAreaDip }, workArea, to);
}

/** 기본 위치(창 왼쪽 위)에서 만든 결과 (방향 above) */
function fromDefaultWindow(window: Point, geo: PetGeometry): Placed {
  return { window, placement: 'above', pet: petFromWindow(window, 'above', geo) };
}

/**
 * 저장 위치 복원. 저장 값이 없거나 펫 영역 사각형(창 너비 × petAreaDip)이 모든 디스플레이 밖이면 기본 위치(창 왼쪽 위 = fallbackWindow, above).
 * 겹치면 가장 많이 겹치는 디스플레이의 workArea로 placePet.
 */
export function restorePosition(
  saved: Point | null,
  displays: readonly DisplayArea[],
  fallbackWindow: Point,
  geo: PetGeometry = BASE_PET_GEOMETRY,
): Placed {
  if (!saved) return fromDefaultWindow(fallbackWindow, geo);
  const rect = { x: saved.x, y: saved.y, width: geo.windowDip.width, height: geo.petAreaDip };
  let best: DisplayArea | null = null;
  let bestArea = 0;
  for (const d of displays) {
    const area = overlapArea(rect, d.workArea);
    if (area > bestArea) {
      best = d;
      bestArea = area;
    }
  }
  return best ? placePet({ x: saved.x, y: saved.y }, best.workArea, geo) : fromDefaultWindow(fallbackWindow, geo);
}
