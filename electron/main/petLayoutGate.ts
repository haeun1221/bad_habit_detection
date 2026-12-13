// 펫 창 배치 handshake 상태 (lesson 004, DEC-050). electron을 import하지 않는다(unit 테스트 대상).
// 방향이 바뀌거나 펫 페이지가 (다시) 로드되면 begin: 새 seq를 만들고 창을 숨긴다(opacity 0).
// 펫 창이 그 seq를 그린 뒤 pet:layoutApplied { seq }로 답하면 다시 보인다. 오래된 seq의 답은 무시한다.
// 답이 없으면 메인 타이머(thresholds.pet.layoutRevealTimeoutMs)가 timeout(seq)으로 다시 보인다. 오래된 타이머는 무시한다.

export interface LayoutGate {
  /** 마지막으로 보낸 pet:layout의 seq */
  readonly seq: number;
  /** 답을 기다리는 seq (숨김 중). null이면 보이는 상태 */
  readonly pending: number | null;
}

export interface GateStep {
  gate: LayoutGate;
  /** true면 지금 다시 보인다 */
  reveal: boolean;
}

/** 처음 상태: seq 0, 보이는 상태 (펫 창은 opacity 0으로 만들고 로드 때 begin으로 숨김 handshake를 시작한다) */
export function initialGate(): LayoutGate {
  return { seq: 0, pending: null };
}

/** 새 배치 시작: 다음 seq를 만들고 그 seq의 답을 기다린다(숨김). 숨김 중에 다시 불러도 최신 seq만 기다린다 */
export function beginLayout(gate: LayoutGate): LayoutGate {
  const seq = gate.seq + 1;
  return { seq, pending: seq };
}

/** 펫 창의 답: 기다리는 최신 seq이면 다시 보인다. 아니면(오래된 seq, 이미 보임) 무시 */
export function layoutApplied(gate: LayoutGate, seq: number): GateStep {
  if (gate.pending === null || seq !== gate.pending) return { gate, reveal: false };
  return { gate: { seq: gate.seq, pending: null }, reveal: true };
}

/** 안전장치 타이머: 그 seq를 아직 기다리고 있으면 강제로 다시 보인다. 오래된 타이머는 무시 */
export function layoutTimeout(gate: LayoutGate, seq: number): GateStep {
  return layoutApplied(gate, seq);
}

/** 숨김 중인가 */
export function isHidden(gate: LayoutGate): boolean {
  return gate.pending !== null;
}
