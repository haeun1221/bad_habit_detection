// 펫 돌아다니기 (task-11, SPEC 8.2.2, DEC-069)
import { describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import { nextWander, startWander, wanderDt, type WanderState } from '../../src/shared/petWander';

const W = thresholds.pet.wander;
const bounds = { minX: 0, maxX: 1000 };
const tick = W.tickMs;
const stepDip = (W.speedDipPerSec * tick) / 1000;
const r0 = () => 0;
const r1 = () => 0.999;

describe('nextWander', () => {
  it('walk: dir × speed × dt만큼 걷는다', () => {
    const s: WanderState = { x: 500, dir: 1, phase: 'walk', remainingMs: 5_000 };
    const n = nextWander(s, tick, bounds, r0);
    expect(n.x).toBeCloseTo(500 + stepDip);
    expect(n.phase).toBe('walk');
    expect(n.remainingMs).toBe(5_000 - tick);
    expect(nextWander({ ...s, dir: -1 }, tick, bounds, r0).x).toBeCloseTo(500 - stepDip);
  });

  it('끝에 닿으면 그 끝에 맞추고 방향을 바꾸고 pause로', () => {
    const right = nextWander({ x: 999.9, dir: 1, phase: 'walk', remainingMs: 5_000 }, tick, bounds, r0);
    expect(right).toEqual({ x: 1000, dir: -1, phase: 'pause', remainingMs: W.pauseMinMs });
    const left = nextWander({ x: 0.1, dir: -1, phase: 'walk', remainingMs: 5_000 }, tick, bounds, r0);
    expect(left).toEqual({ x: 0, dir: 1, phase: 'pause', remainingMs: W.pauseMinMs });
  });

  it('걷기 시간이 끝나면 pause, 길이는 rand로 min~max', () => {
    const n = nextWander({ x: 500, dir: 1, phase: 'walk', remainingMs: tick }, tick, bounds, r1);
    expect(n.phase).toBe('pause');
    expect(n.remainingMs).toBeGreaterThanOrEqual(W.pauseMinMs);
    expect(n.remainingMs).toBeLessThanOrEqual(W.pauseMaxMs);
  });

  it('멈춤 동안은 x가 그대로, 끝나면 walk + 방향·길이를 rand로', () => {
    const p: WanderState = { x: 500, dir: 1, phase: 'pause', remainingMs: 1_000 };
    expect(nextWander(p, tick, bounds, r0)).toEqual({ ...p, remainingMs: 1_000 - tick });
    const w0 = nextWander({ ...p, remainingMs: tick }, tick, bounds, r0);
    expect(w0).toEqual({ x: 500, dir: -1, phase: 'walk', remainingMs: W.walkMinMs });
    const w1 = nextWander({ ...p, remainingMs: tick }, tick, bounds, r1);
    expect(w1.dir).toBe(1);
    expect(w1.remainingMs).toBeLessThanOrEqual(W.walkMaxMs);
  });

  it('끝에 붙어 멈췄다가 걸을 때는 안쪽으로 간다', () => {
    expect(nextWander({ x: 0, dir: -1, phase: 'pause', remainingMs: 0 }, tick, bounds, r0).dir).toBe(1);
    expect(nextWander({ x: 1000, dir: 1, phase: 'pause', remainingMs: 0 }, tick, bounds, r1).dir).toBe(-1);
  });

  it('x는 항상 bounds 안 (오래 돌려도, 밖에서 시작해도)', () => {
    let s = startWander(5_000, bounds, Math.random);
    expect(s.x).toBe(1000);
    for (let i = 0; i < 20_000; i += 1) {
      s = nextWander(s, tick, bounds, Math.random);
      expect(s.x).toBeGreaterThanOrEqual(bounds.minX);
      expect(s.x).toBeLessThanOrEqual(bounds.maxX);
    }
    expect(nextWander({ x: -50, dir: -1, phase: 'pause', remainingMs: 1_000 }, tick, bounds, r0).x).toBe(0);
  });

  it('startWander: 지금 x에서 pause로 시작', () => {
    expect(startWander(300, bounds, r0)).toEqual({ x: 300, dir: -1, phase: 'pause', remainingMs: W.pauseMinMs });
  });
});

describe('wanderDt (DEC-070 검수 반영 3: 60fps 틱, 실제 경과 시간)', () => {
  it('틱은 약 60fps(16ms)', () => {
    expect(W.tickMs).toBeLessThanOrEqual(17);
  });
  it('경과 시간 그대로, 음수는 0, maxDtMs를 넘으면 자른다', () => {
    expect(wanderDt(1_000, 1_016)).toBe(16);
    expect(wanderDt(1_000, 990)).toBe(0);
    expect(wanderDt(1_000, 1_000 + W.maxDtMs * 5)).toBe(W.maxDtMs);
  });
  it('실수 x 누적: 16ms 틱 60번(약 1초)이면 speedDipPerSec 근처만큼 걷는다(반올림 손실 없음)', () => {
    let s: WanderState = { x: 500, dir: 1, phase: 'walk', remainingMs: 60_000 };
    for (let i = 0; i < 60; i += 1) s = nextWander(s, 16, bounds, r0);
    expect(s.x - 500).toBeCloseTo((W.speedDipPerSec * 960) / 1000, 6);
  });
});
