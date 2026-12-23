// 알림 쿨다운 (SPEC 4.4, NFR-02): 습관별 60초, 쿨다운 중 확정은 알리지 않음, 습관마다 독립. ?fast=1이면 1/10 (DEC-033).
import { describe, expect, it } from 'vitest';
import { thresholds, timing } from '../../src/config/thresholds';
import { createAlertPolicy } from '../../src/session/alertPolicy.pure';

const COOLDOWN = thresholds.alert.cooldownMs;

describe('alertPolicy', () => {
  it('첫 확정은 알린다', () => {
    const p = createAlertPolicy(COOLDOWN);
    expect(p.lastAlertAt('chinRest')).toBeNull();
    expect(p.decide('chinRest', 1_000)).toBe(true);
    expect(p.lastAlertAt('chinRest')).toBe(1_000);
  });

  it('같은 습관은 마지막 알림 뒤 cooldownMs 전에는 알리지 않고, 지나면 다시 알린다', () => {
    const p = createAlertPolicy(COOLDOWN);
    expect(p.decide('nailBiting', 0)).toBe(true);
    expect(p.decide('nailBiting', COOLDOWN - 1)).toBe(false);
    expect(p.decide('nailBiting', COOLDOWN)).toBe(true);
  });

  it('알리지 않은 확정은 쿨다운 기준 시각을 바꾸지 않는다 (마지막 "알림" 기준)', () => {
    const p = createAlertPolicy(COOLDOWN);
    p.decide('lipBiting', 0);
    expect(p.decide('lipBiting', COOLDOWN / 2)).toBe(false);
    expect(p.lastAlertAt('lipBiting')).toBe(0);
    expect(p.decide('lipBiting', COOLDOWN)).toBe(true);
  });

  it('습관마다 쿨다운을 따로 센다', () => {
    const p = createAlertPolicy(COOLDOWN);
    expect(p.decide('chinRest', 0)).toBe(true);
    expect(p.decide('nailBiting', 1)).toBe(true);
    expect(p.decide('lipBiting', 2)).toBe(true);
    expect(p.decide('chinRest', 3)).toBe(false);
    expect(p.decide('nailBiting', 4)).toBe(false);
  });

  it('fast 쿨다운(timing(true))은 1/10', () => {
    const fast = timing(true).alert.cooldownMs;
    expect(fast).toBe(COOLDOWN * thresholds.fastFactor);
    const p = createAlertPolicy(fast);
    p.decide('chinRest', 0);
    expect(p.decide('chinRest', fast - 1)).toBe(false);
    expect(p.decide('chinRest', fast)).toBe(true);
  });
});

describe('alertCooldownMs (task-11, DEC-069)', () => {
  it('선택지 4개는 그 값, 잘못된 값은 60_000, fast는 1/10', async () => {
    const { alertCooldownMs } = await import('../../src/session/alertPolicy.pure');
    for (const ms of [30_000, 60_000, 180_000, 300_000]) {
      expect(alertCooldownMs(ms, false)).toBe(ms);
      expect(alertCooldownMs(ms, true)).toBe(ms / 10);
    }
    for (const bad of [undefined, null, 0, 12_345, '30000', NaN]) expect(alertCooldownMs(bad, false)).toBe(60_000);
    expect(alertCooldownMs(undefined, true)).toBe(6_000);
  });

  it('쿨다운을 함수로 넘기면 확정 때마다 지금 값을 쓴다', () => {
    let ms = 60_000;
    const p = createAlertPolicy(() => ms);
    expect(p.decide('chinRest', 0)).toBe(true);
    expect(p.decide('chinRest', 30_000)).toBe(false);
    ms = 30_000;
    expect(p.decide('chinRest', 30_000)).toBe(true);
  });
});
