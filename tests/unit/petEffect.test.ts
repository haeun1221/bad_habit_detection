import { describe, expect, it } from 'vitest';
import { petEffectFilter, petEffects, scaledDip } from '../../src/config/petEffects';
import { resolvePetEffect } from '../../src/shared/petEffect';

describe('resolvePetEffect (SPEC 8.2.1)', () => {
  it('자동 + 라이트 → light', () => expect(resolvePetEffect('auto', false)).toBe('light'));
  it('자동 + 다크 → dark', () => expect(resolvePetEffect('auto', true)).toBe('dark'));
  it('밝은 → light (osDark와 무관)', () => {
    expect(resolvePetEffect('light', false)).toBe('light');
    expect(resolvePetEffect('light', true)).toBe('light');
  });
  it('어두운 → dark (osDark와 무관)', () => {
    expect(resolvePetEffect('dark', false)).toBe('dark');
    expect(resolvePetEffect('dark', true)).toBe('dark');
  });
});

describe('petEffects 값 (SPEC 8.2.1 표, task-11 DEC-069 그림자 축소)', () => {
  it('light·dark filter와 바닥 그림자가 표와 같다 (배율 1)', () => {
    expect(petEffectFilter('light')).toBe('drop-shadow(0 0 1.5px rgba(255,255,255,0.9)) drop-shadow(0 2px 4px rgba(0,0,0,0.25))');
    expect(petEffects.light.floorShadow).toEqual({ color: 'rgba(0,0,0,0.28)', blurDip: 2, widthRatio: 0.7, heightDip: 6 });
    expect(petEffectFilter('dark')).toBe('drop-shadow(0 0 5px rgba(166,215,133,0.6)) drop-shadow(0 2px 4px rgba(0,0,0,0.5))');
    expect(petEffects.dark.floorShadow).toBeNull();
  });

  it('px 값은 배율을 곱한다 (소수 2자리)', () => {
    expect(petEffectFilter('light', 1.6)).toBe('drop-shadow(0 0 2.4px rgba(255,255,255,0.9)) drop-shadow(0 3.2px 6.4px rgba(0,0,0,0.25))');
    expect(scaledDip(1.5, 1.3)).toBe(1.95);
  });

  it('그림자 아래 끝이 idle 발바닥 아래 여백(9 DIP) 안이다', () => {
    const s = petEffects.light.shadow;
    const f = petEffects.light.floorShadow!;
    expect(s.offsetYDip + s.blurDip).toBeLessThanOrEqual(9);
    expect(f.heightDip / 2 + 2 * f.blurDip).toBeLessThanOrEqual(9);
  });
});
