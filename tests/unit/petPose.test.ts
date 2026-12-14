// 펫 마리모 포즈 (사용자 검수: 펫을 마리모 PNG로 교체). 우선순위 alert > greet > idle, hit 영역 모양(lesson 003 의미 유지).
import { describe, expect, it } from 'vitest';
import {
  alignPoint,
  inPetHit,
  PET_IMAGE_PX,
  PET_POSES,
  petMotion,
  petMotionStyle,
  petPose,
  petPoseAlign,
  petPoseAlignTransform,
  petPoseBody,
} from '../../src/windows/pet/petPose';

describe('petPose', () => {
  it('우선순위 alert > greet > idle', () => {
    expect(petPose({ balloonCount: 0, greeting: false })).toBe('idle');
    expect(petPose({ balloonCount: 0, greeting: true })).toBe('greet');
    expect(petPose({ balloonCount: 1, greeting: false })).toBe('alert');
    expect(petPose({ balloonCount: 2, greeting: true })).toBe('alert');
  });
});

describe('petHitShapes (viewBox 0~100)', () => {
  it.each(PET_POSES)('%s: 몸통 중심은 펫, 모서리·새싹 줄기 위·몸 옆·발 아래 그림자 자리는 통과', (pose) => {
    expect(inPetHit(pose, 50, 55)).toBe(true);
    for (const [x, y] of [
      [3, 3],
      [97, 3],
      [3, 97],
      [97, 97],
      [50, 10],
      [5, 55],
      [25, 93],
    ] as const) {
      expect(inPetHit(pose, x, y), `${pose} ${x},${y}`).toBe(false);
    }
  });

  it('팔·발은 포즈마다 그 자리가 펫 (이미지 좌표를 포즈 보정한 자리)', () => {
    const hit = (pose: (typeof PET_POSES)[number], x: number, y: number) => {
      const p = alignPoint(pose, x, y);
      return inPetHit(pose, p.x, p.y);
    };
    expect(hit('alert', 16, 37)).toBe(true);
    expect(hit('greet', 17, 51)).toBe(true);
    expect(hit('greet', 37, 88)).toBe(true);
    expect(hit('idle', 21, 68)).toBe(true);
    expect(inPetHit('idle', 21, 68)).toBe(true);
    expect(inPetHit('idle', 37, 83)).toBe(true);
    // idle에는 팔이 위로 올라가 있지 않다
    expect(inPetHit('idle', 16, 37)).toBe(false);
  });
});

describe('petPoseAlign (포즈 간 크기·위치 맞춤, idle 기준)', () => {
  const unit = 100 / PET_IMAGE_PX;
  it('idle은 보정 없음', () => {
    expect(petPoseAlign('idle')).toEqual({ scale: 1, dx: 0, dy: 0 });
  });

  it.each(PET_POSES)('%s: 보정 후 몸통 위·아래·가로 중심이 idle과 같다', (pose) => {
    const base = petPoseBody.idle;
    const b = petPoseBody[pose];
    const top = alignPoint(pose, b.cx * unit, b.top * unit);
    const bottom = alignPoint(pose, b.cx * unit, b.bottom * unit);
    expect(top.y).toBeCloseTo(base.top * unit, 6);
    expect(bottom.y).toBeCloseTo(base.bottom * unit, 6);
    expect(top.x).toBeCloseTo(base.cx * unit, 6);
  });

  it('greet은 약간 키우고 위로, alert은 거의 그대로 아래로', () => {
    const g = petPoseAlign('greet');
    expect(g.scale).toBeCloseTo(353 / 345, 6);
    expect(g.dy).toBeLessThan(-5);
    const a = petPoseAlign('alert');
    expect(a.scale).toBeCloseTo(353 / 352, 6);
    expect(a.dy).toBeGreaterThan(4.5);
    expect(petPoseAlignTransform('greet')).toMatch(/^translate\(.+%, .+%\) scale\(.+\)$/);
  });
});

describe('petMotion', () => {
  it('crossfade는 200~250ms, CSS 변수로 나간다', () => {
    expect(petMotion.crossfadeMs).toBeGreaterThanOrEqual(200);
    expect(petMotion.crossfadeMs).toBeLessThanOrEqual(250);
    const style = petMotionStyle();
    expect(style['--pet-crossfade']).toBe(`${petMotion.crossfadeMs}ms`);
    expect(style['--pet-greet-lift']).toBe(`${-petMotion.greet.liftDip}px`);
  });
});
