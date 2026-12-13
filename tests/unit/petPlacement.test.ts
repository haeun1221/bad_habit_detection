// 펫 창 위치·말풍선 방향 (SPEC 8.2, 11.1, DEC-022, DEC-030, DEC-050).
// 기준은 펫 위치(펫 영역 왼쪽 위). 말풍선 자리 = windowDip.height − petAreaDip.
import { describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import {
  clampToWorkArea,
  dragPosition,
  placementFor,
  placePet,
  restorePosition,
  windowFromPet,
} from '../../electron/main/petPlacement';
import { petDefaultPosition } from '../../electron/main/windowOptions';

const size = thresholds.pet.windowDip;
const PET = thresholds.pet.petAreaDip;
const AREA = size.height - PET; // 말풍선 자리
const primary = { x: 0, y: 0, width: 1920, height: 1040 };
const right = { x: 1920, y: 0, width: 1280, height: 984 };
const displays = [
  { id: 1, workArea: primary },
  { id: 2, workArea: right },
];
/** 작업 표시줄이 위에 있는 workArea (원점이 0이 아님) */
const topBar = { x: 0, y: 48, width: 1920, height: 992 };

describe('placementFor', () => {
  it('펫 위 말풍선 자리가 workArea 안이면 above, 모자라면 below (경계: petY − 자리 = workArea.y)', () => {
    expect(placementFor(topBar.y + AREA + 1, topBar)).toBe('above');
    expect(placementFor(topBar.y + AREA, topBar)).toBe('above');
    expect(placementFor(topBar.y + AREA - 1, topBar)).toBe('below');
  });
});

describe('windowFromPet', () => {
  it('above면 펫이 창 맨 아래, below면 펫이 창 맨 위', () => {
    expect(windowFromPet({ x: 10, y: 500 }, 'above')).toEqual({ x: 10, y: 500 - AREA });
    expect(windowFromPet({ x: 10, y: 50 }, 'below')).toEqual({ x: 10, y: 50 });
  });
});

describe('placePet', () => {
  it('above: 창 = 펫 − 말풍선 자리, below: 창 = 펫', () => {
    expect(placePet({ x: 300, y: 600 }, primary)).toEqual({ window: { x: 300, y: 600 - AREA }, placement: 'above', pet: { x: 300, y: 600 } });
    expect(placePet({ x: 300, y: 100 }, primary)).toEqual({ window: { x: 300, y: 100 }, placement: 'below', pet: { x: 300, y: 100 } });
  });

  it('below에서는 펫이 workArea 맨 위까지 간다 (위로 넘으면 맨 위에 붙음)', () => {
    expect(placePet({ x: 300, y: topBar.y }, topBar).pet).toEqual({ x: 300, y: topBar.y });
    expect(placePet({ x: 300, y: topBar.y - 500 }, topBar)).toEqual({ window: { x: 300, y: topBar.y }, placement: 'below', pet: { x: 300, y: topBar.y } });
  });

  it('above에서 펫의 가장 높은 자리는 workArea.y + 말풍선 자리 (창 위쪽이 workArea 위에 닿음)', () => {
    const r = placePet({ x: 300, y: topBar.y + AREA }, topBar);
    expect(r).toEqual({ window: { x: 300, y: topBar.y }, placement: 'above', pet: { x: 300, y: topBar.y + AREA } });
  });

  it('아래쪽·오른쪽 끝: 창 아래가 workArea 아래에 닿을 때까지, 창 전체가 workArea 안', () => {
    const r = placePet({ x: 5000, y: 5000 }, topBar);
    expect(r.placement).toBe('above');
    expect(r.window).toEqual({ x: topBar.width - size.width, y: topBar.y + topBar.height - size.height });
    expect(r.pet).toEqual({ x: topBar.width - size.width, y: topBar.y + topBar.height - PET });
  });

  it('workArea가 창보다 작으면 왼쪽·위를 맞춘다', () => {
    const tiny = { x: 10, y: 20, width: 100, height: 200 };
    expect(placePet({ x: 500, y: 500 }, tiny).window).toEqual({ x: 10, y: 20 });
  });

  it('경계를 넘을 때 펫 위치는 연속이고 창만 말풍선 자리만큼 옮겨진다', () => {
    const above = placePet({ x: 300, y: topBar.y + AREA }, topBar);
    const below = placePet({ x: 300, y: topBar.y + AREA - 1 }, topBar);
    expect(above.placement).toBe('above');
    expect(below.placement).toBe('below');
    expect(below.pet.y - above.pet.y).toBe(-1);
    expect(below.window.y - above.window.y).toBe(AREA - 1);
  });
});

describe('dragPosition', () => {
  it('시작 펫 위치 + 포인터 이동량', () => {
    expect(dragPosition({ x: 100, y: 600 }, { x: 500, y: 500 }, { x: 520, y: 450 }, primary)).toEqual({
      window: { x: 120, y: 550 - AREA },
      placement: 'above',
      pet: { x: 120, y: 550 },
    });
  });

  it('위로 끌어 경계를 지나면 below로 바뀌고, 더 끌면 펫이 workArea 맨 위에 붙는다', () => {
    const start = { x: 300, y: topBar.y + AREA + 50 };
    const p0 = { x: 1000, y: 800 };
    expect(dragPosition(start, p0, { x: 1000, y: 800 - 50 }, topBar).placement).toBe('above');
    expect(dragPosition(start, p0, { x: 1000, y: 800 - 51 }, topBar).placement).toBe('below');
    expect(dragPosition(start, p0, { x: 0, y: -900 }, topBar)).toEqual({ window: { x: 0, y: topBar.y }, placement: 'below', pet: { x: 0, y: topBar.y } });
  });
});

describe('clampToWorkArea', () => {
  it('작업 영역 원점이 0이 아니어도(작업 표시줄이 위·왼쪽)', () => {
    const wa = { x: 48, y: 40, width: 1000, height: 700 };
    expect(clampToWorkArea({ x: 0, y: 0 }, size, wa)).toEqual({ x: 48, y: 40 });
  });
});

describe('restorePosition', () => {
  const fallback = petDefaultPosition(primary);

  it('저장 값이 없거나 펫 영역이 어떤 workArea와도 겹치지 않으면 기본 위치(창 오른쪽 아래, above)', () => {
    const def = { window: fallback, placement: 'above', pet: { x: fallback.x, y: fallback.y + AREA } };
    expect(restorePosition(null, displays, fallback)).toEqual(def);
    // 떼어 낸 모니터에 있던 위치
    expect(restorePosition({ x: -2000, y: 100 }, displays, fallback)).toEqual(def);
    expect(restorePosition({ x: 3300, y: 100 }, displays, fallback)).toEqual(def);
  });

  it('저장 위치가 화면 가운데면 above, 화면 맨 위면 below', () => {
    expect(restorePosition({ x: 300, y: 500 }, displays, fallback)).toEqual({ window: { x: 300, y: 500 - AREA }, placement: 'above', pet: { x: 300, y: 500 } });
    expect(restorePosition({ x: 300, y: 0 }, displays, fallback)).toEqual({ window: { x: 300, y: 0 }, placement: 'below', pet: { x: 300, y: 0 } });
  });

  it('일부만 걸쳐 있으면 workArea 안으로 넣는다', () => {
    expect(restorePosition({ x: -50, y: 1000 }, displays, fallback)).toEqual({
      window: { x: 0, y: primary.height - size.height },
      placement: 'above',
      pet: { x: 0, y: primary.height - PET },
    });
  });

  it('다중 디스플레이: 펫 영역이 가장 많이 겹치는 디스플레이를 고른다', () => {
    // 펫 영역(160 너비) 중 100이 오른쪽 모니터, 60이 주 모니터 → 오른쪽 모니터 안으로
    const r = restorePosition({ x: 1920 - 60, y: 500 }, displays, fallback);
    expect(r.window.x).toBe(1920);
    expect(r.placement).toBe('above');
    // 오른쪽 모니터 아래쪽 밖(984 아래)에 조금 걸치면 그 모니터 workArea 안으로
    const low = restorePosition({ x: 2000, y: 950 }, displays, fallback);
    expect(low.window).toEqual({ x: 2000, y: right.height - size.height });
  });
});
