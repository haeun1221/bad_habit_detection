// 알림 쿨다운 (SPEC 4.4, NFR-02): 습관별 60초, 쿨다운 중 확정은 알리지 않음, 습관마다 독립. ?fast=1이면 1/10 (DEC-033).
import { describe, expect, it } from 'vitest';
import { thresholds, timing } from '../../src/config/thresholds';
import { alertCooldownMs, confirmedAlerts, createAlertPolicy } from '../../src/session/alertPolicy.pure';
import type { Habit, HabitState } from '../../src/shared/types';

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
  it('선택지 4개(1/5/10/30분, DEC-070)는 그 값, 잘못된 값(예전 30초·3분 포함)은 60_000, fast는 1/10', async () => {
    const { alertCooldownMs } = await import('../../src/session/alertPolicy.pure');
    for (const ms of [60_000, 300_000, 600_000, 1_800_000]) {
      expect(alertCooldownMs(ms, false)).toBe(ms);
      expect(alertCooldownMs(ms, true)).toBe(ms / 10);
    }
    for (const bad of [undefined, null, 0, 12_345, '60000', NaN, 30_000, 180_000]) expect(alertCooldownMs(bad, false)).toBe(60_000);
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

describe('유지 중 재알림 (lesson 009, DEC-070)', () => {
  const conf = (habit: Habit, since = 0): HabitState => ({ habit, verdict: 'confirmed', since, confidence: 0.9 });

  it('eventAssembler: confirmed가 이어지면 쿨다운 경과 때마다 repeat, 경과 전에는 없음, 기록(start)은 1회', async () => {
    const { createEventAssembler } = await import('../../src/session/eventAssembler.pure');
    const cooldown = thresholds.alert.cooldownMs;
    const policy = createAlertPolicy(cooldown);
    const a = createEventAssembler({ gapMs: thresholds.gapMs, toEpoch: (t) => t, newId: (h) => h, decideAlert: (h, now) => policy.decide(h, now) });
    const kinds: string[] = [];
    for (let t = 1_000; t <= 1_000 + 2 * cooldown + 500; t += 100) for (const o of a.step([conf('chinRest')], t)) kinds.push(`${o.kind}@${t}`);
    expect(kinds).toEqual(['start@1000', `repeat@${1_000 + cooldown}`, `repeat@${1_000 + 2 * cooldown}`]);
  });

  it('decideAlert가 없으면 repeat를 내지 않는다', async () => {
    const { createEventAssembler } = await import('../../src/session/eventAssembler.pure');
    const a = createEventAssembler({ gapMs: thresholds.gapMs, toEpoch: (t) => t, newId: (h) => h });
    const kinds: string[] = [];
    for (let t = 0; t <= 200_000; t += 1_000) for (const o of a.step([conf('chinRest')], t)) kinds.push(o.kind);
    expect(kinds).toEqual(['start']);
  });

  it('fast(1/10): 유지 중 6초마다 재알림', async () => {
    const { createEventAssembler } = await import('../../src/session/eventAssembler.pure');
    const cooldown = alertCooldownMs(undefined, true);
    expect(cooldown).toBe(6_000);
    const policy = createAlertPolicy(cooldown);
    const a = createEventAssembler({ gapMs: thresholds.gapMs, toEpoch: (t) => t, newId: (h) => h, decideAlert: (h, now) => policy.decide(h, now) });
    const at: number[] = [];
    for (let t = 0; t <= 13_000; t += 100) at.push(...a.step([conf('nailBiting')], t).map(() => t));
    expect(at).toEqual([0, 6_000, 12_000]);
  });

  it('confirmedAlerts (녹화 도구): 확정 진입 때 알리고, 유지 중 쿨다운 전에는 없고, 지나면 다시 알림', () => {
    const policy = createAlertPolicy(60_000);
    const none: HabitState = { habit: 'lipBiting', verdict: 'candidate', since: 0, confidence: 0.5 };
    expect(confirmedAlerts(policy, [conf('chinRest'), none], 0).map((s) => s.habit)).toEqual(['chinRest']);
    expect(confirmedAlerts(policy, [conf('chinRest')], 59_999)).toEqual([]);
    expect(confirmedAlerts(policy, [conf('chinRest')], 60_000).map((s) => s.habit)).toEqual(['chinRest']);
  });
});
