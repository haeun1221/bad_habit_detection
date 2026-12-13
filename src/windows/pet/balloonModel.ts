// 펫 말풍선 상태 (SPEC 8.2, DEC-016, DEC-020, DEC-030, task-06). 순수 로직: Electron·DOM을 쓰지 않는다.
// - 일반 실행(DEC-016): 말풍선 1개. 떠 있는 동안 새 알림이 오면 줄을 추가(도착 순)하고 표시 시간을 다시 센다.
//   같은 습관이 다시 오면 줄을 늘리지 않고 그 줄만 갱신한다.
// - 개발 모드(DEC-030): 습관마다 말풍선 1개, 최대 maxStacked개. 배열 순서 = 위에서 아래(확신도 내림차순, 같으면 먼저 온 것이 위).
//   같은 습관이 다시 오면 그 말풍선을 갱신(확신도·이벤트·타이머)하고 다시 정렬한다. 말풍선마다 타이머가 따로 돈다.
// - 마우스를 올린 말풍선은 사라지지 않는다(DEC-020). 마우스가 떠나면 그때부터 표시 시간을 다시 센다.
// - 방향(DEC-050): 목록 순서는 방향과 상관없이 같고, 화면 위에서 아래로 그린다(확신도 높은 것이 화면 위쪽).
//   above면 목록 마지막이, below면 목록 첫째가 펫에 가장 가깝고 꼬리가 붙는다(nearestToPet).
import type { AlertPayload } from '../../shared/ipc';
import type { Habit, PetPlacement } from '../../shared/types';

export interface BalloonLine {
  habit: Habit;
  eventId: string;
  confidence: number;
}

export interface Balloon {
  /** 일반 실행 'main', 개발 모드는 습관 이름 */
  key: string;
  /** 일반 실행은 습관마다 한 줄, 개발 모드는 한 줄 */
  lines: BalloonLine[];
  /** 줄 확신도 최대 (개발 모드 정렬 기준) */
  confidence: number;
  /** 이 시각(ms)이 지나면 사라진다 (hover 중이면 무시) */
  expiresAt: number;
  hovered: boolean;
  /** 같은 확신도일 때 먼저 온 것이 위 */
  order: number;
}

export interface BalloonOptions {
  dev: boolean;
  /** 표시 시간 (timing(fast).alert.balloonMs) */
  balloonMs: number;
  /** 개발 모드 최대 개수 (alert.maxStacked) */
  maxStacked: number;
}

export interface BalloonState {
  /** 위에서 아래 순서 */
  balloons: Balloon[];
  /** 다음 말풍선 순번 */
  seq: number;
}

export const NORMAL_KEY = 'main';

export function emptyBalloons(): BalloonState {
  return { balloons: [], seq: 0 };
}

function maxConfidence(lines: readonly BalloonLine[]): number {
  return lines.reduce((m, l) => Math.max(m, l.confidence), 0);
}

function sortDev(balloons: Balloon[]): Balloon[] {
  return [...balloons].sort((a, b) => b.confidence - a.confidence || a.order - b.order);
}

function toLine(alert: AlertPayload): BalloonLine {
  return { habit: alert.habit, eventId: alert.eventId, confidence: alert.confidence };
}

/** 알림 하나를 받는다 */
export function addAlert(state: BalloonState, alert: AlertPayload, now: number, opts: BalloonOptions): BalloonState {
  const expiresAt = now + opts.balloonMs;
  const line = toLine(alert);

  if (!opts.dev) {
    const current = state.balloons[0];
    const lines = current ? [...current.lines] : [];
    const i = lines.findIndex((l) => l.habit === alert.habit);
    if (i >= 0) lines[i] = line;
    else lines.push(line);
    const balloon: Balloon = {
      key: NORMAL_KEY,
      lines,
      confidence: maxConfidence(lines),
      expiresAt,
      hovered: current?.hovered ?? false,
      order: current?.order ?? state.seq,
    };
    return { balloons: [balloon], seq: current ? state.seq : state.seq + 1 };
  }

  const existing = state.balloons.find((b) => b.key === alert.habit);
  let balloons: Balloon[];
  let seq = state.seq;
  if (existing) {
    balloons = state.balloons.map((b) => (b === existing ? { ...b, lines: [line], confidence: line.confidence, expiresAt } : b));
  } else {
    const added: Balloon = { key: alert.habit, lines: [line], confidence: line.confidence, expiresAt, hovered: false, order: seq };
    seq += 1;
    balloons = [...state.balloons, added];
    // 최대 개수를 넘으면 가장 먼저 온 말풍선부터 뺀다
    while (balloons.length > opts.maxStacked) {
      const oldest = balloons.filter((b) => b !== added).reduce((a, b) => (a.order <= b.order ? a : b));
      balloons = balloons.filter((b) => b !== oldest);
    }
  }
  return { balloons: sortDev(balloons), seq };
}

/** now에 시간이 다 된 말풍선을 뺀다 (hover 중이면 남긴다) */
export function expire(state: BalloonState, now: number): BalloonState {
  const balloons = state.balloons.filter((b) => b.hovered || b.expiresAt > now);
  return balloons.length === state.balloons.length ? state : { ...state, balloons };
}

/** 마우스를 올리거나 뗀다. 뗄 때 표시 시간을 다시 센다 */
export function setHover(state: BalloonState, key: string, hovered: boolean, now: number, opts: Pick<BalloonOptions, 'balloonMs'>): BalloonState {
  let changed = false;
  const balloons = state.balloons.map((b) => {
    if (b.key !== key || b.hovered === hovered) return b;
    changed = true;
    return hovered ? { ...b, hovered } : { ...b, hovered, expiresAt: now + opts.balloonMs };
  });
  return changed ? { ...state, balloons } : state;
}

/** 말풍선을 바로 닫는다 (개발 모드 "아니에요") */
export function dismiss(state: BalloonState, key: string): BalloonState {
  return { ...state, balloons: state.balloons.filter((b) => b.key !== key) };
}

/** 다음으로 사라질 시각 (hover 중인 말풍선 제외). 없으면 null */
export function nextExpiry(state: BalloonState): number | null {
  const times = state.balloons.filter((b) => !b.hovered).map((b) => b.expiresAt);
  return times.length > 0 ? Math.min(...times) : null;
}

/** 펫에 가장 가까운 말풍선(꼬리가 붙는 것): above면 목록 마지막(펫 바로 위), below면 목록 첫째(펫 바로 아래). 없으면 null */
export function nearestToPet<T>(list: readonly T[], placement: PetPlacement): T | null {
  return (placement === 'above' ? list.at(-1) : list[0]) ?? null;
}
