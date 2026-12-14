// 펫 마리모 포즈 (사용자 검수: 펫을 마리모 PNG로 교체). 우선순위 alert > greet > idle, hit 영역 모양(lesson 003 의미 유지).
import { describe, expect, it } from 'vitest';
import { inPetHit, PET_POSES, petMotion, petMotionStyle, petPose } from '../../src/windows/pet/petPose';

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

  it('팔·발은 포즈마다 그 자리가 펫', () => {
    expect(inPetHit('alert', 16, 37)).toBe(true);
    expect(inPetHit('greet', 17, 51)).toBe(true);
    expect(inPetHit('idle', 21, 68)).toBe(true);
    expect(inPetHit('idle', 37, 83)).toBe(true);
    // idle에는 팔이 위로 올라가 있지 않다
    expect(inPetHit('idle', 16, 37)).toBe(false);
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
