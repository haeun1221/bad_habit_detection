// 펫 창 배치 handshake (lesson 004): 최신 seq의 답이나 그 seq의 타임아웃에서만 다시 보이고, 오래된 답·타이머는 무시한다.
import { describe, expect, it } from 'vitest';
import { beginLayout, initialGate, isHidden, layoutApplied, layoutTimeout } from '../../electron/main/petLayoutGate';

describe('petLayoutGate', () => {
  it('처음에는 보이고, begin하면 새 seq로 숨긴다', () => {
    const g0 = initialGate();
    expect(isHidden(g0)).toBe(false);
    const g1 = beginLayout(g0);
    expect(g1).toEqual({ seq: 1, pending: 1 });
    expect(isHidden(g1)).toBe(true);
  });

  it('최신 seq의 applied면 다시 보인다', () => {
    const g = beginLayout(initialGate());
    const step = layoutApplied(g, 1);
    expect(step.reveal).toBe(true);
    expect(isHidden(step.gate)).toBe(false);
    expect(step.gate.seq).toBe(1);
  });

  it('숨김 중 방향이 다시 바뀌면 오래된 seq의 applied는 무시하고 최신 seq만 기다린다', () => {
    const g = beginLayout(beginLayout(initialGate()));
    expect(g).toEqual({ seq: 2, pending: 2 });
    const stale = layoutApplied(g, 1);
    expect(stale.reveal).toBe(false);
    expect(stale.gate).toBe(g);
    expect(layoutApplied(stale.gate, 2).reveal).toBe(true);
  });

  it('보이는 상태에서 온 applied(중복·늦은 답)는 아무것도 하지 않는다', () => {
    const shown = layoutApplied(beginLayout(initialGate()), 1).gate;
    const again = layoutApplied(shown, 1);
    expect(again.reveal).toBe(false);
    expect(again.gate).toBe(shown);
  });

  it('답이 없으면 그 seq의 타임아웃에서 다시 보인다', () => {
    const g = beginLayout(initialGate());
    const step = layoutTimeout(g, 1);
    expect(step.reveal).toBe(true);
    expect(isHidden(step.gate)).toBe(false);
  });

  it('오래된 타이머는 무시한다 (최신 seq의 타이머만 다시 보인다)', () => {
    const g = beginLayout(beginLayout(initialGate()));
    expect(layoutTimeout(g, 1).reveal).toBe(false);
    expect(layoutTimeout(g, 2).reveal).toBe(true);
  });

  it('applied로 이미 보인 뒤의 타임아웃은 무시한다', () => {
    const shown = layoutApplied(beginLayout(initialGate()), 1).gate;
    expect(layoutTimeout(shown, 1).reveal).toBe(false);
  });
});
