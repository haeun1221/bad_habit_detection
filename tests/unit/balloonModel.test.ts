// 펫 말풍선 상태 (SPEC 8.2, DEC-016, DEC-030, task-06).
// 일반: 한 말풍선에 줄 추가·타이머 재시작. 개발: 쌓기 순서(확신도 내림차순)·최대 3개·같은 습관 갱신·개별 만료. hover 유지.
import { describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import type { AlertPayload } from '../../src/shared/ipc';
import type { Habit } from '../../src/shared/types';
import {
  addAlert,
  dismiss,
  emptyBalloons,
  expire,
  nearestToPet,
  nextExpiry,
  setHover,
  type BalloonOptions,
  type BalloonState,
} from '../../src/windows/pet/balloonModel';

const MS = thresholds.alert.balloonMs;
const normal: BalloonOptions = { dev: false, balloonMs: MS, maxStacked: thresholds.alert.maxStacked };
const dev: BalloonOptions = { ...normal, dev: true };

const alert = (habit: Habit, confidence: number, eventId = `${habit}-${confidence}`): AlertPayload => ({ eventId, habit, confidence });

function apply(opts: BalloonOptions, items: [AlertPayload, number][]): BalloonState {
  return items.reduce((s, [a, t]) => addAlert(s, a, t, opts), emptyBalloons());
}

describe('balloonModel 일반 실행 (DEC-016)', () => {
  it('떠 있는 동안 새 알림 → 같은 말풍선에 줄 추가(도착 순), 표시 시간 재시작', () => {
    const s = apply(normal, [
      [alert('nailBiting', 0.4), 0],
      [alert('chinRest', 0.9), 1_000],
    ]);
    expect(s.balloons).toHaveLength(1);
    expect(s.balloons[0]!.lines.map((l) => l.habit)).toEqual(['nailBiting', 'chinRest']);
    expect(s.balloons[0]!.expiresAt).toBe(1_000 + MS);
    // 첫 알림 기준으로는 지났지만 재시작해서 남아 있다
    expect(expire(s, MS).balloons).toHaveLength(1);
    expect(expire(s, 1_000 + MS).balloons).toHaveLength(0);
  });

  it('같은 습관이 다시 오면 줄을 늘리지 않고 갱신', () => {
    const s = apply(normal, [
      [alert('chinRest', 0.5, 'a'), 0],
      [alert('lipBiting', 0.6), 100],
      [alert('chinRest', 0.8, 'b'), 200],
    ]);
    expect(s.balloons[0]!.lines).toEqual([
      { habit: 'chinRest', eventId: 'b', confidence: 0.8 },
      { habit: 'lipBiting', eventId: 'lipBiting-0.6', confidence: 0.6 },
    ]);
  });

  it('사라진 뒤 새 알림은 새 말풍선(줄 1개)', () => {
    let s = apply(normal, [[alert('chinRest', 0.5), 0]]);
    s = expire(s, MS);
    s = addAlert(s, alert('nailBiting', 0.5), MS + 1, normal);
    expect(s.balloons[0]!.lines.map((l) => l.habit)).toEqual(['nailBiting']);
  });

  it('마우스를 올리면 유지, 떼면 그때부터 다시 센다', () => {
    let s = apply(normal, [[alert('chinRest', 0.5), 0]]);
    s = setHover(s, 'main', true, 100, normal);
    expect(nextExpiry(s)).toBeNull();
    expect(expire(s, 10 * MS).balloons).toHaveLength(1);
    s = setHover(s, 'main', false, 10 * MS, normal);
    expect(nextExpiry(s)).toBe(11 * MS);
    expect(expire(s, 11 * MS - 1).balloons).toHaveLength(1);
    expect(expire(s, 11 * MS).balloons).toHaveLength(0);
  });
});

describe('balloonModel 개발 모드 (DEC-030)', () => {
  it('습관마다 말풍선, 위에서 아래로 확신도 내림차순 (새 말풍선이 오면 다시 정렬)', () => {
    let s = apply(dev, [[alert('nailBiting', 0.5), 0]]);
    s = addAlert(s, alert('chinRest', 0.9), 10, dev);
    expect(s.balloons.map((b) => b.key)).toEqual(['chinRest', 'nailBiting']);
    s = addAlert(s, alert('lipBiting', 0.7), 20, dev);
    expect(s.balloons.map((b) => b.key)).toEqual(['chinRest', 'lipBiting', 'nailBiting']);
    expect(s.balloons.every((b) => b.lines.length === 1)).toBe(true);
  });

  it('같은 확신도면 먼저 온 것이 위', () => {
    const s = apply(dev, [
      [alert('lipBiting', 0.5), 0],
      [alert('chinRest', 0.5), 1],
    ]);
    expect(s.balloons.map((b) => b.key)).toEqual(['lipBiting', 'chinRest']);
  });

  it('최대 3개: 넘으면 가장 먼저 온 말풍선을 뺀다', () => {
    const opts = { ...dev, maxStacked: 2 };
    const s = apply(opts, [
      [alert('chinRest', 0.9), 0],
      [alert('nailBiting', 0.5), 1],
      [alert('lipBiting', 0.7), 2],
    ]);
    expect(s.balloons.map((b) => b.key)).toEqual(['lipBiting', 'nailBiting']);
    const three = apply(dev, [
      [alert('chinRest', 0.9), 0],
      [alert('nailBiting', 0.5), 1],
      [alert('lipBiting', 0.7), 2],
    ]);
    expect(three.balloons).toHaveLength(thresholds.alert.maxStacked);
  });

  it('같은 습관이 다시 오면 그 말풍선 갱신(확신도·이벤트·타이머) 후 다시 정렬', () => {
    let s = apply(dev, [
      [alert('chinRest', 0.9), 0],
      [alert('nailBiting', 0.5, 'n1'), 100],
    ]);
    s = addAlert(s, alert('nailBiting', 0.95, 'n2'), 1_000, dev);
    expect(s.balloons).toHaveLength(2);
    expect(s.balloons.map((b) => b.key)).toEqual(['nailBiting', 'chinRest']);
    expect(s.balloons[0]!.lines).toEqual([{ habit: 'nailBiting', eventId: 'n2', confidence: 0.95 }]);
    expect(s.balloons[0]!.expiresAt).toBe(1_000 + MS);
  });

  it('말풍선마다 따로 만료', () => {
    let s = apply(dev, [
      [alert('chinRest', 0.9), 0],
      [alert('nailBiting', 0.5), 1_000],
    ]);
    expect(nextExpiry(s)).toBe(MS);
    s = expire(s, MS);
    expect(s.balloons.map((b) => b.key)).toEqual(['nailBiting']);
    expect(nextExpiry(s)).toBe(1_000 + MS);
    s = expire(s, 1_000 + MS);
    expect(s.balloons).toHaveLength(0);
  });

  it('hover는 말풍선마다: 올린 것만 남는다', () => {
    let s = apply(dev, [
      [alert('chinRest', 0.9), 0],
      [alert('nailBiting', 0.5), 0],
    ]);
    s = setHover(s, 'nailBiting', true, 10, dev);
    s = expire(s, 2 * MS);
    expect(s.balloons.map((b) => b.key)).toEqual(['nailBiting']);
  });

  it('"아니에요"로 닫으면 그 말풍선만 빠진다', () => {
    const s = apply(dev, [
      [alert('chinRest', 0.9), 0],
      [alert('nailBiting', 0.5), 0],
    ]);
    expect(dismiss(s, 'chinRest').balloons.map((b) => b.key)).toEqual(['nailBiting']);
  });
});

describe('balloonModel 방향 (DEC-050)', () => {
  const stacked = () =>
    apply(dev, [
      [alert('nailBiting', 0.5), 0],
      [alert('chinRest', 0.9), 1],
      [alert('lipBiting', 0.7), 2],
    ]);

  it('목록 순서는 확신도 내림차순이고 방향과 상관없이 같다 (화면 위쪽이 확신도 높은 것)', () => {
    expect(stacked().balloons.map((b) => b.key)).toEqual(['chinRest', 'lipBiting', 'nailBiting']);
  });

  it('펫에 가장 가까운 말풍선: above면 목록 마지막, below면 목록 첫째(확신도 가장 높은 것)', () => {
    const list = stacked().balloons;
    expect(nearestToPet(list, 'above')?.key).toBe('nailBiting');
    expect(nearestToPet(list, 'below')?.key).toBe('chinRest');
    expect(nearestToPet([], 'above')).toBeNull();
    expect(nearestToPet([], 'below')).toBeNull();
  });

  it('일반 실행의 말풍선 1개는 두 방향 모두 그 말풍선', () => {
    const one = apply(normal, [[alert('chinRest', 0.9), 0]]).balloons;
    expect(nearestToPet(one, 'above')?.key).toBe('main');
    expect(nearestToPet(one, 'below')?.key).toBe('main');
  });
});
