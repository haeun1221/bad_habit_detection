// 공통 판정 상태 머신 (SPEC 4.3). 습관마다 같은 모양이다.
//
//   none ──match──▶ candidate ──match 누적이 dwellMs에 닿음──▶ confirmed
//   candidate/confirmed ──마지막 match 뒤 gapMs 넘게 match 없음──▶ none (발생 종료)
//   ambiguous 또는 얼굴/필요한 손 없음 ──▶ uncertain (머무름 누적 정지)
//
// - 머무름은 match인 프레임 사이 시간만 더한다(앞 프레임과의 간격). uncertain·끊김 프레임은 더하지 않는다.
// - gapMs 이하의 끊김(아님·보류 모두)은 같은 candidate/발생으로 본다. 그동안 confirmed는 confirmed로 유지한다
//   (같은 발생이 이어지는 중이므로 data-habit-state가 깜빡이지 않게 한다).
// - candidate/confirmed의 since는 candidate 시작 시각이다(이벤트 startedAt, 지속 시간에 머무름 포함).
// 시간 값(dwellMs, gapMs)은 생성할 때 받는다. ?fast=1이면 호출하는 쪽이 timing(true)의 값을 넘긴다.
import type { Habit, HabitState, Verdict } from '../shared/types';

export interface Signal {
  match: boolean;
  ambiguous: boolean;
  /** 0~1 */
  confidence: number;
}

/** 얼굴이나 필요한 손이 없어서 판단할 수 없음 */
export const NO_INPUT: Signal = { match: false, ambiguous: true, confidence: 0 };

export interface StateMachineTiming {
  dwellMs: number;
  gapMs: number;
}

type Phase = 'none' | 'candidate' | 'confirmed';

export class HabitStateMachine {
  private phase: Phase = 'none';
  private startedAt = 0;
  private dwell = 0;
  private lastMatchT = 0;
  private lastT: number | null = null;
  private lastWasMatch = false;
  private verdict: Verdict = 'none';
  private since = 0;
  private prevPhase: Phase = 'none';

  constructor(
    readonly habit: Habit,
    private readonly timing: StateMachineTiming,
  ) {}

  step(signal: Signal, t: number): HabitState {
    const dt = this.lastT === null ? 0 : Math.max(0, t - this.lastT);
    this.lastT = t;

    if (this.phase !== 'none' && !signal.match && t - this.lastMatchT > this.timing.gapMs) {
      this.phase = 'none';
      this.dwell = 0;
    }

    if (signal.match) {
      if (this.phase === 'none') {
        this.phase = 'candidate';
        this.startedAt = t;
        this.dwell = 0;
      } else if (this.lastWasMatch) {
        this.dwell += dt;
      }
      this.lastMatchT = t;
      if (this.phase === 'candidate' && this.dwell >= this.timing.dwellMs) this.phase = 'confirmed';
    }
    this.lastWasMatch = signal.match;

    let verdict: Verdict;
    if (this.phase === 'confirmed') verdict = 'confirmed';
    else if (signal.ambiguous) verdict = 'uncertain';
    else verdict = this.phase;

    // none 단계의 since: 같은 판정(아님/보류)이 이어지면 그대로, 바뀌면 지금
    const keep = this.phase === 'none' && this.prevPhase === 'none' && verdict === this.verdict;
    const since = this.phase === 'none' ? (keep ? this.since : t) : this.startedAt;
    this.verdict = verdict;
    this.since = since;
    this.prevPhase = this.phase;
    return { habit: this.habit, verdict, confidence: signal.confidence, since };
  }

  /** 현재 candidate의 누적 머무름 (ms) */
  get dwellMs(): number {
    return this.phase === 'none' ? 0 : this.dwell;
  }

  reset(): void {
    this.phase = 'none';
    this.dwell = 0;
    this.lastT = null;
    this.lastWasMatch = false;
    this.verdict = 'none';
    this.since = 0;
    this.prevPhase = 'none';
  }
}
