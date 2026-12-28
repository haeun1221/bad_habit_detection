// 펫 돌아다니기 다음 위치 (task-11, FR-24, SPEC 8.2.2, DEC-069). 순수 로직: Electron·브라우저 API를 쓰지 않는다.
// 메인이 thresholds.pet.wander.tickMs마다 부르고 x만 바꿔 창을 옮긴다(y·말풍선 방향은 그대로).
// - walk: x += dir × speed × dt. 끝(bounds)에 닿으면 그 끝에 맞추고 방향을 바꾸고 pause로.
// - remainingMs가 0 이하가 되면 phase를 바꾸고 새 길이를 rand로 min~max에서 고른다(pause → walk일 때 방향도 rand로).
// - x는 항상 bounds 안. 난수는 인자로 받는다(테스트에서 고정).
import { thresholds } from '../config/thresholds';

export interface WanderState {
  /** 펫 창 왼쪽 x (DIP, 소수 가능) */
  x: number;
  dir: -1 | 1;
  phase: 'walk' | 'pause';
  remainingMs: number;
}

/** 펫 창 왼쪽 x가 workArea 안에 있는 범위 (DIP) */
export interface WanderBounds {
  minX: number;
  maxX: number;
}

const W = thresholds.pet.wander;
const MS_PER_SEC = 1000;
const HALF = 0.5;

function between(min: number, max: number, rand: () => number): number {
  return min + (max - min) * rand();
}

function clampX(x: number, b: WanderBounds): number {
  return Math.min(Math.max(x, b.minX), Math.max(b.minX, b.maxX));
}

/** 틱 사이 실제 경과 시간 (ms): 0 ~ maxDtMs로 자른다 (DEC-070 검수 반영 3: 타이머 지연을 반영하되 밀리면 순간이동하지 않게) */
export function wanderDt(prevAt: number, now: number): number {
  return Math.min(W.maxDtMs, Math.max(0, now - prevAt));
}

/** 새 멈춤 길이 */
export function pauseMs(rand: () => number): number {
  return between(W.pauseMinMs, W.pauseMaxMs, rand);
}

/** 새 걷기 길이 */
export function walkMs(rand: () => number): number {
  return between(W.walkMinMs, W.walkMaxMs, rand);
}

/** 돌아다니기 시작 상태: 지금 x에서 잠깐 멈춤으로 시작한다(드래그로 놓은 뒤에도 같다) */
export function startWander(x: number, bounds: WanderBounds, rand: () => number): WanderState {
  return { x: clampX(x, bounds), dir: rand() < HALF ? -1 : 1, phase: 'pause', remainingMs: pauseMs(rand) };
}

export function nextWander(state: WanderState, dtMs: number, bounds: WanderBounds, rand: () => number): WanderState {
  const x0 = clampX(state.x, bounds);
  const remainingMs = state.remainingMs - dtMs;
  if (state.phase === 'walk') {
    const x = x0 + state.dir * W.speedDipPerSec * (dtMs / MS_PER_SEC);
    const edge = state.dir > 0 ? Math.max(bounds.minX, bounds.maxX) : bounds.minX;
    const hit = state.dir > 0 ? x >= edge : x <= edge;
    if (hit) return { x: edge, dir: state.dir > 0 ? -1 : 1, phase: 'pause', remainingMs: pauseMs(rand) };
    if (remainingMs <= 0) return { x, dir: state.dir, phase: 'pause', remainingMs: pauseMs(rand) };
    return { ...state, x, remainingMs };
  }
  if (remainingMs <= 0) {
    // 끝에 붙어 있으면 안쪽으로, 아니면 rand로 방향
    let dir: -1 | 1 = rand() < HALF ? -1 : 1;
    if (x0 <= bounds.minX) dir = 1;
    else if (x0 >= bounds.maxX) dir = -1;
    return { x: x0, dir, phase: 'walk', remainingMs: walkMs(rand) };
  }
  return { ...state, x: x0, remainingMs };
}
