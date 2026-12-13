// 펫 창 위치 (SPEC 8.2, DEC-022, DEC-030, task-06): 드래그 중 workArea 제한, 저장 위치 복원(화면 밖이면 기본 위치).
import { describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import { clampToWorkArea, dragPosition, restorePosition } from '../../electron/main/petPlacement';
import { petDefaultPosition } from '../../electron/main/windowOptions';

const size = thresholds.pet.windowDip;
const primary = { x: 0, y: 0, width: 1920, height: 1040 };
const right = { x: 1920, y: 0, width: 1280, height: 984 };
const displays = [
  { id: 1, workArea: primary },
  { id: 2, workArea: right },
];

describe('petPlacement', () => {
  it('드래그: 포인터 이동만큼 옮기고, 창 전체가 workArea 안에 있게 자른다 (위쪽으로 끌어도 말풍선 영역까지 보임)', () => {
    expect(dragPosition({ x: 100, y: 100 }, { x: 500, y: 500 }, { x: 520, y: 450 }, size, primary)).toEqual({ x: 120, y: 50 });
    expect(dragPosition({ x: 100, y: 100 }, { x: 500, y: 500 }, { x: 0, y: -900 }, size, primary)).toEqual({ x: 0, y: 0 });
    expect(dragPosition({ x: 100, y: 100 }, { x: 0, y: 0 }, { x: 5000, y: 5000 }, size, primary)).toEqual({
      x: primary.width - size.width,
      y: primary.height - size.height,
    });
  });

  it('clampToWorkArea: 작업 영역 원점이 0이 아니어도(작업 표시줄이 위·왼쪽)', () => {
    const wa = { x: 48, y: 40, width: 1000, height: 700 };
    expect(clampToWorkArea({ x: 0, y: 0 }, size, wa)).toEqual({ x: 48, y: 40 });
  });

  it('복원: 저장 위치가 디스플레이와 겹치면 그대로(그 workArea 안으로 자름)', () => {
    const fallback = petDefaultPosition(primary);
    expect(restorePosition({ x: 300, y: 200 }, size, displays, fallback)).toEqual({ x: 300, y: 200 });
    expect(restorePosition({ x: 2000, y: 100 }, size, displays, fallback)).toEqual({ x: 2000, y: 100 });
    // 일부만 걸쳐 있으면 안으로 넣는다
    expect(restorePosition({ x: -50, y: 900 }, size, displays, fallback)).toEqual({ x: 0, y: primary.height - size.height });
  });

  it('복원: 저장 값이 없거나 어떤 workArea와도 겹치지 않으면 기본 위치(주 디스플레이 오른쪽 아래)', () => {
    const fallback = petDefaultPosition(primary);
    expect(restorePosition(null, size, displays, fallback)).toEqual(fallback);
    // 떼어 낸 모니터에 있던 위치
    expect(restorePosition({ x: -2000, y: 100 }, size, displays, fallback)).toEqual(fallback);
    expect(restorePosition({ x: 3300, y: 100 }, size, displays, fallback)).toEqual(fallback);
  });
});
