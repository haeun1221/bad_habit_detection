// 혼동 행렬 (SPEC 9.2, WORKFLOW 14): 합성 + 녹화(+ 오탐 스냅샷) 픽스처를 모두 재생하고
// 행(기대: chinRest/nailBiting/lipBiting/negative) × 열(예측: 같은 4개 + uncertain만) 표와 습관별 정밀도·재현율(픽스처 단위)을 출력한다.
// - 예측: 픽스처에서 confirmed가 1번이라도 나온 습관(여러 개면 각각 센다). 없으면, 점수가 애매해서 판단 보류한 프레임이
//   있었으면 "uncertain만", 아니면 negative. 얼굴·손이 없어서 보류한 것은 "uncertain만"으로 세지 않는다.
// - task-03: chinRest, task-04: nailBiting·lipBiting이 같은 표에 들어왔다(교차 오판 = 양성 픽스처가 다른 습관으로 확정).
// - 범위 밖 양성(DEC-038): 정확도 집계(표·정밀도·재현율)에서 빼고 따로 한 줄로 보여 준다. 어떤 습관으로도 확정되지 않는지는 계속 단언한다.
// - 녹화는 이 파일에서 한 번만 로드·재생해 모든 describe가 같이 쓴다.
// - 알려진 오탐(DEC-057, lesson 007): DEC로 결정한 (녹화, 잘못 확정되는 습관) 쌍만 정밀도 집계·교차 오판·교차 머무름 margin에서 빼고
//   따로 한 줄로 보고한다. 그 쌍이 더 이상 오판이 아니면 실패해서 목록에서 지우라고 알린다. DEC-059(lesson 008)로 지금은 비어 있다.
// - 알려진 미검출(DEC-059, lesson 008): DEC로 결정해 놓치는 (양성 녹화, 그 습관) 쌍만 재현율 단언과 DEC-039 양성 확정 단언에서 빼고
//   따로 보고한다(재현율 줄에 포함·제외 값을 함께 적는다). 그 쌍이 확정되면 실패해서 목록에서 지우라고 알린다.
// 기준값을 조정할 때만 실행한다(WORKFLOW 1장). 표를 보려면 --silent=false (vitest 5는 통과한 테스트의 콘솔 출력을 숨긴다):
//   npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false
import { describe, expect, it } from 'vitest';
import { timing, type Thresholds } from '../../src/config/thresholds';
import { HABITS } from '../../src/detectors/index';
import { isLipPinchPosture } from '../../src/detectors/lipPinch';
import { distanceToLips, distanceToSideOutline, inInnerMouth, innerMouthDepth, inSupportZone } from '../../src/features/faceZones';
import { distanceToPolyline } from '../../src/features/geometry';
import { computeFeatures, createFeatureHistory } from '../../src/features/index';
import type { Fixture, Habit } from '../../src/shared/types';
import { downsampleFixture } from '../fixtures/downsample';
import { loadAllRecorded } from '../fixtures/load';
import { replayFixture, type ReplayResult } from '../fixtures/replay';
import { SYNTHETIC } from '../fixtures/synthetic/build';

type Row = Habit | 'negative';
type Col = Habit | 'negative' | 'uncertainOnly';
const ROWS: Row[] = [...HABITS, 'negative'];
const COLS: Col[] = [...HABITS, 'negative', 'uncertainOnly'];
/** 판정기가 있는 습관 (task-03 chinRest, task-04 nailBiting·lipBiting) */
const EVALUATED: Habit[] = [...HABITS];
/**
 * 범위 밖 양성 (DEC-038): 입술 (a) "손 없이 깨물기·말아 넣기" 전용 양성. MVP는 (b) 집기만 판정하므로(lip.noHandEnabled = false)
 * 정확도 집계에서 뺀다. 다른 습관(또는 입술)으로 확정되지 않는지는 계속 확인한다.
 */
const OUT_OF_SCOPE: readonly string[] = ['recorded/lip-01', 'recorded/lip-02', 'synthetic/lip-roll'];
/** 완료 조건 (task-03, DEC-019) */
const MIN_PRECISION = 0.9;

/** 알려진 오탐 한 쌍 (SPEC 9.2): 녹화 이름, 잘못 확정되는 습관, 근거 DEC */
export interface KnownFalsePositive {
  fixture: string;
  habit: Habit;
  dec: string;
}
/**
 * 알려진 오탐 목록 (DEC-057, lesson 007). DEC로 결정한 경우만 넣는다. 부정 녹화(neg-*)는 넣을 수 없다(부정 → 습관 0은 예외 없이 단언).
 * 지금은 비어 있다: nail-04 → lipBiting(DEC-057)은 DEC-059(lesson 008, 집는 검지 끝이 안쪽 입술선 근처면 손톱·입술 보류)로 사라져
 * 목록에서 뺐다. 구조는 남겨 둔다(빈 목록에서도 모든 단언이 그대로 동작한다).
 */
const KNOWN_FALSE_POSITIVES: readonly KnownFalsePositive[] = [];

function isKnownFalsePositive(fixture: string, habit: Habit): boolean {
  return KNOWN_FALSE_POSITIVES.some((k) => k.fixture === fixture && k.habit === habit);
}

/**
 * 알려진 미검출 목록 (DEC-059, lesson 008). DEC로 결정해 놓치는 (양성 녹화, 그 녹화의 습관) 쌍만 넣는다.
 * - lip-05 → lipBiting (DEC-059): 입술을 안쪽 입술선 바로 위에서 집어 뜯어 집는 검지 끝이 선 근처(깊이 ≥ −zones.boundaryMargin)에 있다.
 *   손톱을 잘게 물며 엄지를 입술에 대는 자세(nail-03·04·05)와 구분되지 않아 손톱·입술 둘 다 판단 보류한다(정밀도 우선, DEC-007).
 * 재현율 단언과 DEC-039 양성 확정 단언에서만 빼고 따로 보고한다. 다른 습관으로 확정되면 안 되는 것(교차 오판 0)은 그대로 단언한다.
 */
const KNOWN_MISSES: readonly KnownFalsePositive[] = [{ fixture: 'recorded/lip-05', habit: 'lipBiting', dec: 'DEC-059' }];

function isKnownMiss(fixture: string, habit: Habit): boolean {
  return KNOWN_MISSES.some((k) => k.fixture === fixture && k.habit === habit);
}
const MIN_RECALL = 0.7;
const MS_PER_SECOND = 1000;

function expectedRow(f: Fixture): Row {
  return f.label.expected === 'positive' && f.label.habit ? f.label.habit : 'negative';
}

function predicted(r: ReplayResult): Col[] {
  const confirmed = HABITS.filter((h) => r.byHabit[h].occurrences.length > 0);
  if (confirmed.length > 0) return confirmed;
  return HABITS.some((h) => r.byHabit[h].ambiguousFrames > 0) ? ['uncertainOnly'] : ['negative'];
}

interface Metrics {
  matrix: Record<Row, Record<Col, number>>;
  perHabit: Record<Habit, { tp: number; fp: number; fn: number; knownFp: number; knownFn: number; precision: number | null; recall: number | null }>;
  negativesAs: Record<Habit, number>;
}

function evaluate(results: ReplayResult[]): Metrics {
  const matrix = Object.fromEntries(ROWS.map((r) => [r, Object.fromEntries(COLS.map((c) => [c, 0]))])) as Metrics['matrix'];
  const negativesAs = Object.fromEntries(HABITS.map((h) => [h, 0])) as Record<Habit, number>;
  const perHabit = {} as Metrics['perHabit'];
  for (const h of HABITS) perHabit[h] = { tp: 0, fp: 0, fn: 0, knownFp: 0, knownFn: 0, precision: null, recall: null };
  for (const r of results) {
    const row = expectedRow(r.fixture);
    const cols = predicted(r);
    for (const c of cols) matrix[row][c] += 1;
    for (const h of HABITS) {
      const hit = r.byHabit[h].occurrences.length > 0;
      if (hit && row === h) perHabit[h].tp += 1;
      // 알려진 오탐(DEC-057)은 정밀도 집계에서 빼고 따로 보고한다 (혼동 행렬 칸에는 그대로 센다)
      if (hit && row !== h && !isKnownFalsePositive(r.fixture.name, h)) perHabit[h].fp += 1;
      if (hit && row !== h && isKnownFalsePositive(r.fixture.name, h)) perHabit[h].knownFp += 1;
      // 알려진 미검출(DEC-059)은 재현율 집계에서 빼고 따로 보고한다 (혼동 행렬 칸에는 그대로 센다)
      if (!hit && row === h && !isKnownMiss(r.fixture.name, h)) perHabit[h].fn += 1;
      if (!hit && row === h && isKnownMiss(r.fixture.name, h)) perHabit[h].knownFn += 1;
      if (hit && row === 'negative') negativesAs[h] += 1;
    }
  }
  for (const h of HABITS) {
    const m = perHabit[h];
    m.precision = m.tp + m.fp > 0 ? m.tp / (m.tp + m.fp) : null;
    m.recall = m.tp + m.fn > 0 ? m.tp / (m.tp + m.fn) : null;
  }
  return { matrix, perHabit, negativesAs };
}

const pct = (v: number | null) => (v === null ? '-' : `${Math.round(v * 100)}%`);
const sec = (ms: number) => (ms / MS_PER_SECOND).toFixed(1);

/** 알려진 오탐 줄: 목록의 쌍과 지금 결과 */
function printKnownFalsePositives(results: ReplayResult[]): string {
  const items = KNOWN_FALSE_POSITIVES.map((k) => {
    const r = results.find((x) => x.fixture.name === k.fixture);
    const o = r?.byHabit[k.habit].occurrences[0];
    const now = !r ? '녹화 없음' : o ? `확정 ${sec(o.confirmedAt)}s (최대 머무름 ${sec(r.byHabit[k.habit].maxDwellMs)}s)` : '확정 없음(목록에서 지울 것)';
    return `${k.fixture.replace(/^\w+\//, '')} → ${k.habit} [${k.dec}] ${now}`;
  });
  return `알려진 오탐 (정밀도·교차 오판 집계 제외, 혼동 행렬 칸에는 포함) ${items.length}개: ${items.join(', ') || '없음'}`;
}

/** 알려진 미검출 줄: 목록의 쌍과 지금 결과 */
function printKnownMisses(results: ReplayResult[]): string {
  const items = KNOWN_MISSES.map((k) => {
    const r = results.find((x) => x.fixture.name === k.fixture);
    const o = r?.byHabit[k.habit].occurrences[0];
    const now = !r ? '녹화 없음' : o ? `확정 ${sec(o.confirmedAt)}s(목록에서 지울 것)` : `확정 없음 (최대 머무름 ${sec(r.byHabit[k.habit].maxDwellMs)}s, 예측 ${predicted(r).join(',')})`;
    return `${k.fixture.replace(/^\w+\//, '')} → ${k.habit} [${k.dec}] ${now}`;
  });
  return `알려진 미검출 (재현율·DEC-039 양성 확정 단언 제외, 혼동 행렬 칸에는 포함) ${items.length}개: ${items.join(', ') || '없음'}`;
}

function printMatrix(title: string, m: Metrics): string {
  const w = 14;
  const lines = [`\n${title}`, `${'기대 \\ 예측'.padEnd(w)}${COLS.map((c) => c.padStart(w)).join('')}`];
  for (const r of ROWS) lines.push(`${r.padEnd(w)}${COLS.map((c) => String(m.matrix[r][c]).padStart(w)).join('')}`);
  for (const h of HABITS) {
    const p = m.perHabit[h];
    // 알려진 오탐(DEC-057)이 있으면 그것까지 센 원시 정밀도도 같은 줄에 적는다 (정밀도 줄만 옮겨 적어도 오탐이 가려지지 않게)
    const raw = p.knownFp > 0 ? ` [알려진 오탐 제외. 포함하면 ${pct(p.tp / (p.tp + p.fp + p.knownFp))}, 알려진 오탐 ${p.knownFp}]` : '';
    // 알려진 미검출(DEC-059)이 있으면 그것까지 센 원시 재현율도 같은 줄에 적는다
    const rawRecall = p.knownFn > 0 ? ` [알려진 미검출 제외. 포함하면 ${pct(p.tp / (p.tp + p.fn + p.knownFn))}, 알려진 미검출 ${p.knownFn}]` : '';
    lines.push(`${h}: 정밀도 ${pct(p.precision)}${raw} 재현율 ${pct(p.recall)}${rawRecall} (TP ${p.tp}, FP ${p.fp}, FN ${p.fn}), 부정 → ${h} ${m.negativesAs[h]}회`);
  }
  return lines.join('\n');
}

function printFixtures(results: ReplayResult[]): string {
  const lines = [
    '\n픽스처별 결과 (습관마다): 발생 수, 첫 발생[candidate 시작~끝(초), 확정 시각, 확정 시점 확신도/발생 최대 확신도], 프레임 최대 확신도, 최대 머무름, 점수 보류/입력 없음 프레임',
  ];
  for (const r of results) {
    lines.push(`${r.fixture.name.padEnd(30)} ${expectedRow(r.fixture).padEnd(10)} → ${predicted(r).join(',')}  ambiguous_mouth ${r.ambiguousMouth.frames}프레임/${r.ambiguousMouth.episodes}구간`);
    for (const h of HABITS) {
      const c = r.byHabit[h];
      const o = c.occurrences[0];
      const occ = o
        ? `[${sec(o.startedAt)}~${o.endedAt === null ? '끝' : sec(o.endedAt)}s, 확정 ${sec(o.confirmedAt)}s, conf ${o.confidenceAtConfirm.toFixed(2)}/${o.maxConfidence.toFixed(2)}]`
        : '-';
      lines.push(
        `    ${h.padEnd(11)} 발생 ${c.occurrences.length} ${occ} 최대 확신도 ${c.maxConfidence.toFixed(2)} 최대 머무름 ${sec(c.maxDwellMs)}s, 보류 ${c.ambiguousFrames}/${c.noInputFrames}`,
      );
    }
  }
  return lines.join('\n');
}

const isOutOfScope = (r: ReplayResult) => OUT_OF_SCOPE.includes(r.fixture.name);

function printOutOfScope(results: ReplayResult[]): string {
  const items = results.filter(isOutOfScope).map((r) => `${r.fixture.name.replace(/^\w+\//, '')}(${expectedRow(r.fixture)}) → ${predicted(r).join(',')}`);
  return `범위 밖 양성 (DEC-038, 집계 제외) ${items.length}개: ${items.join(', ')}`;
}

// ---- 녹화·합성 픽스처는 이 파일에서 한 번만 로드·재생한다 ----
const loadStart = performance.now();
const recorded = loadAllRecorded();
const loadMs = performance.now() - loadStart;
const synthetic = Object.values(SYNTHETIC).map((make) => make());
const replayStart = performance.now();
const recordedResults = recorded.map((f) => replayFixture(f));
const syntheticResults = synthetic.map((f) => replayFixture(f));
const replayMs = performance.now() - replayStart;

describe('혼동 행렬: 합성 + 녹화 픽스처', () => {
  const all = evaluate([...syntheticResults, ...recordedResults].filter((r) => !isOutOfScope(r)));
  const rec = evaluate(recordedResults.filter((r) => !isOutOfScope(r)));

  it('혼동 행렬·정밀도·재현율을 출력한다', () => {
    const frames = recorded.reduce((n, f) => n + f.frames.length, 0);
    console.log(
      [
        `녹화 픽스처 ${recorded.length}개(${frames}프레임) 로드 ${Math.round(loadMs)}ms, 합성 ${synthetic.length}개 + 녹화 재생 ${Math.round(replayMs)}ms`,
        printMatrix('[녹화 픽스처]', rec),
        printOutOfScope(recordedResults),
        printKnownFalsePositives(recordedResults),
        printKnownMisses(recordedResults),
        printMatrix('[합성 + 녹화 픽스처]', all),
        printOutOfScope([...syntheticResults, ...recordedResults]),
        printFixtures([...syntheticResults, ...recordedResults]),
      ].join('\n'),
    );
    expect(recorded.length + synthetic.length).toBeGreaterThan(0);
  });

  it('범위 밖 양성(DEC-038): 목록의 픽스처가 모두 있고, 어떤 습관으로도 확정되지 않는다', () => {
    const results = [...syntheticResults, ...recordedResults];
    for (const name of OUT_OF_SCOPE) {
      const r = results.find((x) => x.fixture.name === name);
      expect(r, `${name} 픽스처가 없음`).toBeDefined();
      for (const h of HABITS) expect(r!.byHabit[h].occurrences.length, `${name} → ${h}`).toBe(0);
    }
  });

  it('부정 픽스처(합성·녹화)를 습관으로 판정한 횟수 0', () => {
    for (const h of EVALUATED) expect(all.negativesAs[h], h).toBe(0);
  });

  it('합성: 양성은 그 습관만 확정, 부정은 확정 없음 (범위 밖 양성 제외)', () => {
    for (const r of syntheticResults.filter((x) => !isOutOfScope(x))) {
      for (const h of EVALUATED) {
        const hit = r.byHabit[h].occurrences.length > 0;
        expect(hit, `${r.fixture.name} → ${h}`).toBe(expectedRow(r.fixture) === h);
      }
    }
  });

  it('습관 사이 교차 오판 0 (합성·녹화): 양성 픽스처가 다른 습관으로 확정되지 않는다', () => {
    for (const r of [...syntheticResults, ...recordedResults]) {
      const row = expectedRow(r.fixture);
      if (row === 'negative') continue;
      for (const h of EVALUATED) {
        if (h === row || isKnownFalsePositive(r.fixture.name, h)) continue;
        expect(r.byHabit[h].occurrences.length, `${r.fixture.name} → ${h}`).toBe(0);
      }
    }
  });

  it('알려진 오탐 (DEC-057, DEC-059 뒤로 비어 있음): 목록의 쌍은 양성 녹화이고 지금도 그 습관으로 잘못 확정된다 (사라지면 목록에서 지울 것)', () => {
    console.log(printKnownFalsePositives(recordedResults));
    for (const k of KNOWN_FALSE_POSITIVES) {
      const r = recordedResults.find((x) => x.fixture.name === k.fixture);
      expect(r, `${k.fixture} 녹화가 없음`).toBeDefined();
      const row = expectedRow(r!.fixture);
      expect(row, `${k.fixture}: 부정 녹화는 알려진 오탐으로 둘 수 없다`).not.toBe('negative');
      expect(row, `${k.fixture}: 기대 습관과 같은 습관은 오탐이 아니다`).not.toBe(k.habit);
      expect(
        r!.byHabit[k.habit].occurrences.length,
        `${k.fixture} → ${k.habit}이 더 이상 확정되지 않는다. KNOWN_FALSE_POSITIVES에서 지우고 ${k.dec}를 갱신할 것`,
      ).toBeGreaterThan(0);
    }
  });

  it('알려진 미검출 (DEC-059): 목록의 쌍은 그 습관의 양성 녹화이고 지금도 확정되지 않으며, 다른 습관으로도 확정되지 않는다 (확정되면 목록에서 지울 것)', () => {
    console.log(printKnownMisses(recordedResults));
    for (const k of KNOWN_MISSES) {
      const r = recordedResults.find((x) => x.fixture.name === k.fixture);
      expect(r, `${k.fixture} 녹화가 없음`).toBeDefined();
      expect(expectedRow(r!.fixture), `${k.fixture}: 기대 습관이 ${k.habit}인 양성 녹화만 알려진 미검출로 둘 수 있다`).toBe(k.habit);
      expect(
        r!.byHabit[k.habit].occurrences.length,
        `${k.fixture} → ${k.habit}이 확정된다. KNOWN_MISSES에서 지우고 ${k.dec}를 갱신할 것`,
      ).toBe(0);
      for (const h of HABITS) expect(r!.byHabit[h].occurrences.length, `${k.fixture} → ${h}`).toBe(0);
    }
  });

  it('녹화: 정밀도 ≥ 90% (습관 3종, 픽스처 단위)', () => {
    for (const h of EVALUATED) {
      const p = rec.perHabit[h];
      if (p.tp + p.fp === 0) continue; // 확정이 하나도 없으면 정밀도 없음 (오판 0)
      expect(p.precision!, `${h} 정밀도`).toBeGreaterThanOrEqual(MIN_PRECISION);
    }
  });

  it('녹화: 재현율 ≥ 70% (픽스처 단위, 범위 밖 양성·알려진 미검출 제외. 포함 값은 출력 줄에)', () => {
    for (const h of EVALUATED) {
      const p = rec.perHabit[h];
      expect(p.tp + p.fn, `${h} 양성 녹화 수`).toBeGreaterThan(0);
      expect(p.recall!, `${h} 재현율`).toBeGreaterThanOrEqual(MIN_RECALL);
    }
  });

  it('알려진 미검출(DEC-059)까지 포함한 재현율도 ≥ 70% (녹화, 합성 + 녹화. 범위 밖 양성 제외)', () => {
    for (const [name, m] of [['녹화', rec], ['합성 + 녹화', all]] as const) {
      for (const h of EVALUATED) {
        const p = m.perHabit[h];
        const total = p.tp + p.fn + p.knownFn;
        expect(total, `${name} ${h} 양성 수`).toBeGreaterThan(0);
        expect(p.tp / total, `${name} ${h} 재현율(알려진 미검출 포함)`).toBeGreaterThanOrEqual(MIN_RECALL);
      }
    }
  });
});

// ---- lesson 001 (휴대폰 오탐, DEC-036/037) 재발 방지 ----

/** lesson 001에서 추가한 녹화: 혼동 행렬에 반드시 들어 있어야 한다 */
const LESSON_001_RECORDINGS: Record<string, Row> = {
  'recorded/neg-phone-tilt': 'negative',
  'recorded/neg-phone-tilt-02': 'negative',
  'recorded/chinrest-04': 'chinRest',
};
/** 휴대폰 부정 녹화 (받침 거리 여유를 재는 대상) */
const PHONE_PREFIX = 'recorded/neg-phone';
/** 부정 녹화의 최대 머무름은 확정 머무름의 이 비율 미만이어야 한다 (여유 확인) */
const NEGATIVE_DWELL_MAX_RATIO = 0.5;
/** 양성 녹화 받침 거리의 이 분위수가 sideBand 안 */
const POSITIVE_QUANTILE = 0.9;
/** 휴대폰 부정 녹화 받침 거리 최소값은 sideBand의 이 배수 넘게 */
const PHONE_MIN_BAND_RATIO = 2;

function quantile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]!;
}

/**
 * 프레임별 받침 거리: 손목·MCP 중 광대선 아래 점에서 얼굴 옆선까지의 최소 거리(손이 여럿이면 가장 가까운 손).
 * 손이 없거나 광대선 아래 점이 없으면 프레임을 건너뛴다.
 */
function supportDistances(f: Fixture, th: Thresholds): number[] {
  const history = createFeatureHistory(th);
  const out: number[] = [];
  for (const frame of f.frames) {
    const feat = computeFeatures(frame, history);
    if (!feat || feat.hands.length === 0) continue;
    let best = Infinity;
    for (const h of feat.hands) {
      for (const p of [h.wrist, ...h.mcps]) if (p[1] >= feat.zones.cheekLineY) best = Math.min(best, distanceToSideOutline(p, feat.zones));
    }
    if (Number.isFinite(best)) out.push(best);
  }
  return out;
}

describe('lesson 001 재발 방지: 휴대폰 오탐과 광대 받침 (녹화)', () => {
  const results = recordedResults;
  const th = timing(false);

  it('새 녹화 3개(neg-phone-tilt, neg-phone-tilt-02, chinrest-04)가 혼동 행렬에 들어 있고 기대대로 판정된다', () => {
    for (const [name, row] of Object.entries(LESSON_001_RECORDINGS)) {
      const r = results.find((x) => x.fixture.name === name);
      expect(r, `${name} 녹화가 없음`).toBeDefined();
      expect(expectedRow(r!.fixture), `${name} 라벨`).toBe(row);
      expect(predicted(r!).includes('chinRest'), name).toBe(row === 'chinRest');
    }
  });

  it(`부정 녹화의 최대 머무름 < 확정 머무름 × ${NEGATIVE_DWELL_MAX_RATIO} (확정 기준과의 여유)`, () => {
    const limit = th.dwellMs.chinRest * NEGATIVE_DWELL_MAX_RATIO;
    for (const r of results.filter((x) => expectedRow(x.fixture) === 'negative')) {
      expect(r.byHabit.chinRest.maxDwellMs, r.fixture.name).toBeLessThan(limit);
    }
  });

  it('받침 거리 여유: 양성 p90 < sideBand, 휴대폰 부정 최소 > 2 × sideBand', () => {
    const band = th.zones.sideBand;
    const lines: string[] = [];
    for (const f of recorded) {
      const row = expectedRow(f);
      const isPhone = f.name.startsWith(PHONE_PREFIX);
      if (row !== 'chinRest' && !isPhone) continue;
      const d = supportDistances(f, th);
      expect(d.length, `${f.name} 받침 거리 표본`).toBeGreaterThan(0);
      const p90 = quantile(d, POSITIVE_QUANTILE);
      const min = Math.min(...d);
      lines.push(`${f.name.padEnd(30)} 받침 거리 최소 ${min.toFixed(3)} p90 ${p90.toFixed(3)} (sideBand ${band})`);
      if (row === 'chinRest') expect(p90, f.name).toBeLessThan(band);
      if (isPhone) expect(min, f.name).toBeGreaterThan(PHONE_MIN_BAND_RATIO * band);
    }
    console.log(lines.join('\n'));
  });
});

// ---- task-04 (손톱·입술) 여유 확인: 확정만 안 되면 통과가 아니라, 확정까지 여유가 있어야 한다 (lesson 001 Prevention 2·6) ----

/** task-04에서 추가한 녹화: 혼동 행렬에 반드시 들어 있어야 한다 */
const TASK_04_RECORDINGS: Record<string, Row> = {
  'recorded/nail-01': 'nailBiting',
  'recorded/nail-02': 'nailBiting',
  'recorded/nail-03': 'nailBiting',
  'recorded/lip-01': 'lipBiting',
  'recorded/lip-02': 'lipBiting',
  'recorded/lip-03': 'lipBiting',
  'recorded/neg-lip-touch': 'negative',
  'recorded/neg-snack': 'negative',
};
/** 손끝을 입술에 대기만 하는 부정 녹화 (손끝-innerMouth 거리 여유를 재는 대상) */
const TIP_TOUCH_NEGATIVES = ['recorded/neg-lip-touch', 'recorded/neg-fingertip'];
/** 손으로 음식을 입에 넣는 부정 녹화 (움직임 크기 여유를 재는 대상) */
const SNACK = 'recorded/neg-snack';
/** 손끝-innerMouth 최소 거리는 boundaryMargin의 이 배수 넘게, 음식 먹기 손끝 움직임 최소값은 motionMax의 이 배수 넘게 */
const TIP_GAP_MARGIN_RATIO = 2;
const SNACK_MOTION_RATIO = 2;
/**
 * 참고 단언 "양성 확정 시점 최소 > 부정 프레임 최대"를 거는 습관 (DEC-039). 턱 괴기는 제외한다: 확신도가 프레임마다 점수 비율
 * ((점수 − 3) / 3)이라 확정되지 않은 부정 녹화의 한 프레임 순간값(neg-scratching 1.00)이 튈 수 있고, 확신도는 확정된 습관끼리
 * 정렬할 때만 쓰므로(DEC-030) 프레임 순간값 비교는 의미가 없다.
 */
const CONFIDENCE_FRAME_CHECKED: Habit[] = ['nailBiting', 'lipBiting'];

interface MouthMargins {
  /** 손끝이 모두 innerMouth 밖인 프레임에서 innerMouth 경계까지 최소 거리 */
  tipGapMin: number;
  /** innerMouth 안 손끝이 정확히 하나인 프레임에서 그 손끝 흩어짐 최소값 */
  oneTipMotionMin: number;
  /** 집기 자세(엄지-검지 ≤ pinchMax, 중점이 lipOutline 띠 안) 프레임에서 중점 흩어짐 최소값 */
  pinchMotionMin: number;
}

function mouthMargins(f: Fixture, th: Thresholds): MouthMargins {
  const history = createFeatureHistory(th);
  const m: MouthMargins = { tipGapMin: Infinity, oneTipMotionMin: Infinity, pinchMotionMin: Infinity };
  for (const frame of f.frames) {
    const feat = computeFeatures(frame, history);
    if (!feat) continue;
    const z = feat.zones;
    const inside: number[] = [];
    let gap = Infinity;
    for (const h of feat.hands) {
      h.tips.forEach((p, i) => {
        if (inInnerMouth(p, z)) inside.push(h.tipMotion[i]!.std ?? Infinity);
        else gap = Math.min(gap, distanceToPolyline(p, z.innerMouth, true));
      });
      if (h.pinch <= th.lip.pinchMax && distanceToLips(h.pinchMid, z) <= th.zones.lipBand) {
        m.pinchMotionMin = Math.min(m.pinchMotionMin, h.pinchMotion.std ?? Infinity);
      }
    }
    if (inside.length === 0) m.tipGapMin = Math.min(m.tipGapMin, gap);
    if (inside.length === 1) m.oneTipMotionMin = Math.min(m.oneTipMotionMin, inside[0]!);
  }
  return m;
}

describe('task-04 여유: 손톱·입술 (녹화)', () => {
  const results = recordedResults;
  const th = timing(false);
  const byName = (name: string) => results.find((x) => x.fixture.name === name);

  it('새 녹화 8개가 혼동 행렬에 들어 있고 라벨이 맞다', () => {
    for (const [name, row] of Object.entries(TASK_04_RECORDINGS)) {
      const r = byName(name);
      expect(r, `${name} 녹화가 없음`).toBeDefined();
      expect(expectedRow(r!.fixture), `${name} 라벨`).toBe(row);
    }
  });

  it(`부정 녹화와 다른 습관 양성 녹화의 최대 머무름 < 확정 머무름 × ${NEGATIVE_DWELL_MAX_RATIO} (습관 3종)`, () => {
    const lines: string[] = [];
    for (const r of results) {
      const row = expectedRow(r.fixture);
      for (const h of HABITS) {
        if (h === row) continue;
        const dwell = r.byHabit[h].maxDwellMs;
        if (isKnownFalsePositive(r.fixture.name, h)) {
          lines.push(`${r.fixture.name.padEnd(30)} → ${h.padEnd(11)} 최대 머무름 ${sec(dwell)}s (알려진 오탐, 단언 제외)`);
          continue;
        }
        expect(dwell, `${r.fixture.name} → ${h}`).toBeLessThan(th.dwellMs[h] * NEGATIVE_DWELL_MAX_RATIO);
        if (dwell > 0) lines.push(`${r.fixture.name.padEnd(30)} → ${h.padEnd(11)} 최대 머무름 ${sec(dwell)}s (한도 ${sec(th.dwellMs[h] * NEGATIVE_DWELL_MAX_RATIO)}s)`);
      }
    }
    console.log(['\n다른 습관으로 쌓인 머무름 (0 초과만)', ...lines].join('\n'));
  });

  it('신호 여유: 손끝 대기 부정의 손끝-innerMouth 거리 > 2 × boundaryMargin, 음식 먹기의 입 안 손끝 움직임 > 2 × nail.motionMax', () => {
    const lines: string[] = [];
    for (const name of TIP_TOUCH_NEGATIVES) {
      const m = mouthMargins(byName(name)!.fixture, th);
      lines.push(`${name.padEnd(30)} 손끝-innerMouth 최소 거리 ${m.tipGapMin.toFixed(3)} (boundaryMargin ${th.zones.boundaryMargin})`);
      expect(m.tipGapMin, name).toBeGreaterThan(TIP_GAP_MARGIN_RATIO * th.zones.boundaryMargin);
    }
    const snack = mouthMargins(byName(SNACK)!.fixture, th);
    lines.push(
      `${SNACK.padEnd(30)} 입 안 손끝 하나 움직임 최소 ${snack.oneTipMotionMin.toFixed(3)} (nail.motionMax ${th.nail.motionMax}), 집기 자세 중점 움직임 최소 ${snack.pinchMotionMin.toFixed(3)} (lip.motionMax ${th.lip.motionMax})`,
    );
    expect(snack.oneTipMotionMin).toBeGreaterThan(SNACK_MOTION_RATIO * th.nail.motionMax);
    console.log(lines.join('\n'));
  });

  function confidenceGap(h: Habit) {
    const positives = results.filter((r) => expectedRow(r.fixture) === h).flatMap((r) => r.byHabit[h].occurrences.map((o) => o.confidenceAtConfirm));
    const negativeMax = Math.max(...results.filter((r) => expectedRow(r.fixture) === 'negative').map((r) => r.byHabit[h].maxConfidence));
    return { positiveMin: Math.min(...positives), negativeMax };
  }

  it('확신도 (DEC-039, 확정된 순간끼리): 양성 픽스처(합성·녹화, 범위 밖 제외)의 확정 시점 확신도는 모두 0 < c ≤ 1', () => {
    // 부정 픽스처의 확정 0은 위 '부정 픽스처(합성·녹화)를 습관으로 판정한 횟수 0'이 단언한다
    // 알려진 미검출(DEC-059)은 확정이 없는 것이 결정이라 뺀다 (따로 '알려진 미검출' 단언이 확인한다)
    const positives = [...syntheticResults, ...recordedResults].filter(
      (r) => !isOutOfScope(r) && expectedRow(r.fixture) !== 'negative' && !isKnownMiss(r.fixture.name, expectedRow(r.fixture) as Habit),
    );
    expect(positives.length).toBeGreaterThan(0);
    for (const r of positives) {
      const h = expectedRow(r.fixture) as Habit;
      const occ = r.byHabit[h].occurrences;
      expect(occ.length, `${r.fixture.name} 확정 없음`).toBeGreaterThan(0);
      for (const o of occ) {
        expect(o.confidenceAtConfirm, r.fixture.name).toBeGreaterThan(0);
        expect(o.confidenceAtConfirm, r.fixture.name).toBeLessThanOrEqual(1);
      }
    }
  });

  it('확신도 참고 단언 (DEC-039): 손톱·입술은 양성 녹화의 확정 시점 최소 > 부정 녹화 프레임 최대 (턱 괴기 제외)', () => {
    const lines: string[] = [];
    for (const h of HABITS) {
      const g = confidenceGap(h);
      const note = CONFIDENCE_FRAME_CHECKED.includes(h) ? '' : ' (참고 단언 제외, DEC-039)';
      lines.push(`${h.padEnd(11)} 양성 확정 시점 최소 ${g.positiveMin.toFixed(2)} / 부정 프레임 최대 ${g.negativeMax.toFixed(2)}${note}`);
    }
    console.log(['\n확신도 비교 (녹화)', ...lines].join('\n'));
    for (const h of CONFIDENCE_FRAME_CHECKED) {
      const g = confidenceGap(h);
      expect(g.positiveMin, h).toBeGreaterThan(g.negativeMax);
    }
  });
});

// ---- lesson 002 (입술 집기가 손톱과 헷갈려 보류됨, DEC-040) 재발 방지 ----

/**
 * lesson 002에서 추가한 녹화: 혼동 행렬에 반드시 들어 있어야 하고 입술로 확정되어야 한다.
 * lip-05는 DEC-059(lesson 008)부터 알려진 미검출이다(집는 검지 끝이 안쪽 입술선 근처라 손톱·입술 둘 다 보류). 다른 습관으로
 * 확정되지 않는 것만 확인한다.
 */
const LESSON_002_RECORDINGS: Record<string, Row> = {
  'recorded/lip-04': 'lipBiting',
  'recorded/lip-05': 'lipBiting',
};
/** 기준값 흔들기: zones.innerLineBand에 이 배수를 곱해도 녹화의 확정 결과가 같아야 한다 (한 녹화에 맞춘 값이 아님을 확인) */
// lesson 007(DEC-040 Note): nail-04를 넣으면 통과 범위가 0.005~0.013으로 좁아져 위쪽 배수를 1.5 → 1.25로 낮춤 (사용자 결정)
const INNER_LINE_SHAKE_FACTORS = [0.5, 1.25];
/**
 * 기준값 흔들기 (DEC-059, lesson 008): zones.boundaryMargin(집는 검지 끝 근처 보류)에 이 배수를 곱해도 녹화의 확정 결과가 같아야 한다.
 * 통과 범위 0.015~0.03 (아래 nail-04: 0.01이면 입술 머무름 2.2s로 margin 실패, 위 lip-08: 0.04면 놓침)
 */
const BOUNDARY_MARGIN_SHAKE_FACTORS = [0.75, 1.5];
const MEDIAN = 0.5;

/** 픽스처별 확정된 습관 목록 (예측 열과 같은 기준, 확정이 없으면 빈 목록) */
function confirmedOf(results: ReplayResult[]): Record<string, Habit[]> {
  return Object.fromEntries(results.map((r) => [r.fixture.name, HABITS.filter((h) => r.byHabit[h].occurrences.length > 0)]));
}

/** 알려진 오탐 쌍(DEC-057)을 뺀 확정 목록 (흔들기 비교용) */
function withoutKnown(confirmed: Record<string, Habit[]>): Record<string, Habit[]> {
  return Object.fromEntries(Object.entries(confirmed).map(([name, hs]) => [name, hs.filter((h) => !isKnownFalsePositive(name, h))]));
}

/** 알려진 오탐 쌍이 확정됐는지 (출력만) */
function knownLine(confirmed: Record<string, Habit[]>): string {
  return KNOWN_FALSE_POSITIVES.map((k) => `${k.fixture} → ${k.habit} ${confirmed[k.fixture]?.includes(k.habit) ? '확정' : '확정 없음'}`).join(', ') || '없음';
}

describe('lesson 002 재발 방지: 안쪽 입술선 띠 (DEC-040, 녹화)', () => {
  const th = timing(false);
  const inScope = recorded.filter((f) => !OUT_OF_SCOPE.includes(f.name));

  it('새 녹화(lip-04, lip-05)가 혼동 행렬에 들어 있고 입술로만 확정된다 (lip-05는 알려진 미검출: 어떤 습관으로도 확정 없음, DEC-059)', () => {
    for (const [name, row] of Object.entries(LESSON_002_RECORDINGS)) {
      const r = recordedResults.find((x) => x.fixture.name === name);
      expect(r, `${name} 녹화가 없음`).toBeDefined();
      expect(expectedRow(r!.fixture), `${name} 라벨`).toBe(row);
      if (isKnownMiss(name, row as Habit)) {
        expect(predicted(r!).filter((c) => HABITS.includes(c as Habit)), name).toEqual([]);
        continue;
      }
      expect(predicted(r!), name).toEqual([row]);
    }
  });

  it(`기준값 흔들기: innerLineBand × ${INNER_LINE_SHAKE_FACTORS.join(', ')}에서도 녹화의 확정 결과가 같다`, () => {
    const base = confirmedOf(recordedResults.filter((r) => !isOutOfScope(r)));
    const lines: string[] = [];
    for (const k of INNER_LINE_SHAKE_FACTORS) {
      const shaken: Thresholds = { ...th, zones: { ...th.zones, innerLineBand: th.zones.innerLineBand * k } };
      const got = confirmedOf(inScope.map((f) => replayFixture(f, { thresholds: shaken })));
      lines.push(`innerLineBand ${shaken.zones.innerLineBand}: ${evaluateLine(got)} | 알려진 오탐: ${knownLine(got)}`);
      expect(withoutKnown(got), `innerLineBand × ${k}`).toEqual(withoutKnown(base));
    }
    console.log(['\n기준값 흔들기 (DEC-040)', `innerLineBand ${th.zones.innerLineBand}: ${evaluateLine(base)} | 알려진 오탐: ${knownLine(base)}`, ...lines].join('\n'));
  }, 30_000); // 녹화 전체를 기준값별로 다시 재생 (노트북에서 약 6.5s)

  it(`기준값 흔들기: boundaryMargin(집는 검지 끝 근처 보류, DEC-059) × ${BOUNDARY_MARGIN_SHAKE_FACTORS.join(', ')}에서도 녹화의 확정 결과가 같다`, () => {
    const base = confirmedOf(recordedResults.filter((r) => !isOutOfScope(r)));
    const lines: string[] = [];
    for (const k of BOUNDARY_MARGIN_SHAKE_FACTORS) {
      const shaken: Thresholds = { ...th, zones: { ...th.zones, boundaryMargin: th.zones.boundaryMargin * k } };
      const got = confirmedOf(inScope.map((f) => replayFixture(f, { thresholds: shaken })));
      lines.push(`boundaryMargin ${shaken.zones.boundaryMargin}: ${evaluateLine(got)}`);
      expect(withoutKnown(got), `boundaryMargin × ${k}`).toEqual(withoutKnown(base));
    }
    console.log(['\n기준값 흔들기 (DEC-059)', `boundaryMargin ${th.zones.boundaryMargin}: ${evaluateLine(base)}`, ...lines].join('\n'));
  }, 30_000);

  it('신호 표 (단언 없음): 손톱·입술 양성 녹화에서 입 안 손끝 하나인 프레임의 깊이·다른 손끝 거리 중앙값', () => {
    const band = th.zones.innerLineBand;
    const lines = ['\n입 안 손끝 하나(깊이 ≥ 띠)인 프레임: 그 손끝 깊이 p50, 다른 손끝 중 선에 가장 가까운 것의 선 바깥 거리 p50'];
    for (const f of inScope) {
      const row = expectedRow(f);
      if (row !== 'nailBiting' && row !== 'lipBiting') continue;
      const history = createFeatureHistory(th);
      const depths: number[] = [];
      const others: number[] = [];
      for (const frame of f.frames) {
        const feat = computeFeatures(frame, history);
        if (!feat) continue;
        const all = feat.hands.flatMap((h) => h.tips.map((p) => innerMouthDepth(p, feat.zones)));
        const inMouth = all.filter((d) => d >= band);
        if (inMouth.length !== 1) continue;
        depths.push(inMouth[0]!);
        const rest = all.filter((d) => d < band);
        if (rest.length > 0) others.push(-Math.max(...rest));
      }
      const q = (v: number[]) => (v.length === 0 ? '-' : quantile(v, MEDIAN).toFixed(3));
      lines.push(`${f.name.padEnd(30)} ${row.padEnd(10)} 프레임 ${String(depths.length).padStart(4)} 깊이 p50 ${q(depths)} 다른 손끝 p50 ${q(others)} (띠 ${band})`);
    }
    console.log(lines.join('\n'));
    expect(lines.length).toBeGreaterThan(1);
  });
});

function evaluateLine(confirmed: Record<string, Habit[]>): string {
  const count = (h: Habit) => Object.values(confirmed).filter((v) => v.includes(h)).length;
  return HABITS.map((h) => `${h} 확정 ${count(h)}개`).join(', ');
}

// ---- lesson 005 (입술을 집어 뜯는 손이 턱 괴기 받침으로 잡힘, DEC-053) 재발 방지 ----

/** lesson 005에서 추가한 녹화: 혼동 행렬에 반드시 들어 있어야 한다 */
const LESSON_005_RECORDING = 'recorded/lip-06';
/** lip-06의 턱 괴기 최대 머무름은 확정 머무름의 이 비율 미만이어야 한다 (NEGATIVE_DWELL_MAX_RATIO보다 엄격하게) */
const LESSON_005_DWELL_MAX_RATIO = 0.25;

/** 프레임마다 "받침 구역 안에 손목·MCP가 있으면서 입술 집기 자세인 손"이 있는 프레임 수 (규칙이 받침을 지우는 프레임) */
function pinchOnSupportFrames(f: Fixture, th: Thresholds): number {
  const history = createFeatureHistory(th);
  let n = 0;
  for (const frame of f.frames) {
    const feat = computeFeatures(frame, history);
    if (!feat) continue;
    const hit = feat.hands.some((h) => isLipPinchPosture(feat, h, th) && [h.wrist, ...h.mcps].some((p) => inSupportZone(p, feat.zones, th)));
    if (hit) n += 1;
  }
  return n;
}

describe('lesson 005 재발 방지: 입술 집기 손은 턱 괴기 받침이 아님 (DEC-053, 녹화)', () => {
  const th = timing(false);

  it('lip-06이 혼동 행렬에 들어 있고 턱 괴기로 확정되지 않는다', () => {
    const r = recordedResults.find((x) => x.fixture.name === LESSON_005_RECORDING);
    expect(r, `${LESSON_005_RECORDING} 녹화가 없음`).toBeDefined();
    expect(expectedRow(r!.fixture)).toBe('lipBiting');
    expect(predicted(r!).includes('chinRest')).toBe(false);
  });

  it(`lip-06 → 턱 괴기 최대 머무름 < 확정 머무름 × ${LESSON_005_DWELL_MAX_RATIO}`, () => {
    const r = recordedResults.find((x) => x.fixture.name === LESSON_005_RECORDING)!;
    const dwell = r.byHabit.chinRest.maxDwellMs;
    console.log(`\n${LESSON_005_RECORDING} → chinRest 최대 머무름 ${sec(dwell)}s (한도 ${sec(th.dwellMs.chinRest * LESSON_005_DWELL_MAX_RATIO)}s)`);
    expect(dwell).toBeLessThan(th.dwellMs.chinRest * LESSON_005_DWELL_MAX_RATIO);
  });

  it('턱 괴기 양성 녹화에는 받침 구역의 손이 입술 집기 자세인 프레임이 없다 (규칙이 재현율을 해치지 않음)', () => {
    const lines = ['\n받침 구역 안 + 입술 집기 자세인 손이 있는 프레임 수'];
    for (const f of recorded) {
      const row = expectedRow(f);
      const n = pinchOnSupportFrames(f, th);
      if (row === 'chinRest' || f.name === LESSON_005_RECORDING) lines.push(`${f.name.padEnd(30)} ${row.padEnd(10)} ${n}`);
      if (row === 'chinRest') expect(n, f.name).toBe(0);
    }
    console.log(lines.join('\n'));
  }, 30_000); // 녹화 전체의 특징을 다시 계산 (lesson 008: 노트북 부하 중 6.4s로 기본 5s를 넘음)
});

// ---- lesson 006 (얼굴이 옆을 향하면 턱 괴기를 놓침, 받침 손과 머리가 함께 움직임) 재발 방지 ----

/** lesson 006에서 추가한 녹화: 혼동 행렬에 반드시 들어 있어야 하고 턱 괴기로 확정되어야 한다 */
const LESSON_006_RECORDINGS = ['recorded/chinrest-05', 'recorded/chinrest-06'];
/** 머리 정지 조건을 넓힌 규칙이 풀어 주면 안 되는 부정 녹화 (lesson 006 확인 대상) */
const LESSON_006_NEGATIVES = ['recorded/neg-scratching', 'recorded/neg-fingertip', 'recorded/neg-snack', 'recorded/neg-drinking'];

describe('lesson 006 재발 방지: 받침 손과 함께 움직이는 머리 (녹화)', () => {
  const th = timing(false);
  const limit = th.dwellMs.chinRest * NEGATIVE_DWELL_MAX_RATIO;

  it('chinrest-05, chinrest-06이 혼동 행렬에 들어 있고 턱 괴기로만 확정된다', () => {
    for (const name of LESSON_006_RECORDINGS) {
      const r = recordedResults.find((x) => x.fixture.name === name);
      expect(r, `${name} 녹화가 없음`).toBeDefined();
      expect(expectedRow(r!.fixture), `${name} 라벨`).toBe('chinRest');
      expect(predicted(r!), name).toEqual(['chinRest']);
    }
  });

  it(`부정 녹화(휴대폰 포함)의 턱 괴기 최대 머무름 < 확정 머무름 × ${NEGATIVE_DWELL_MAX_RATIO}`, () => {
    const negatives = recordedResults.filter((r) => expectedRow(r.fixture) === 'negative');
    const names = negatives.map((r) => r.fixture.name);
    for (const name of LESSON_006_NEGATIVES) expect(names, `${name} 녹화가 없음`).toContain(name);
    expect(names.some((n) => n.startsWith(PHONE_PREFIX))).toBe(true);
    const lines = ['\nlesson 006: 부정 녹화 → chinRest 최대 머무름'];
    for (const r of negatives) {
      const dwell = r.byHabit.chinRest.maxDwellMs;
      lines.push(`${r.fixture.name.padEnd(30)} ${sec(dwell)}s (한도 ${sec(limit)}s)`);
      expect(dwell, r.fixture.name).toBeLessThan(limit);
    }
    console.log(lines.join('\n'));
  });
});

// ---- lesson 007 (노트북 화면 젖힘·저fps, DEC-055·056·057) 재발 방지 ----

/** 녹화 파일 이름의 습관 접두사 → 라벨 (이름과 라벨이 다르면 확인 후 투입, lesson 007: lip-07 → nail-04) */
const NAME_PREFIX_ROW: Record<string, Row> = { chinrest: 'chinRest', nail: 'nailBiting', lip: 'lipBiting', neg: 'negative' };
const RECORDED_NAME = /^recorded\/([a-z]+)-/;
/** lesson 007에서 추가한 녹화 (DEC-055 이전에 감지 세션과 동시에 돌아 저fps·손 재사용으로 찍힘). 다시 줄이지 않는다 */
const LESSON_007_RECORDINGS: Record<string, Row> = {
  'recorded/chinrest-07': 'chinRest',
  'recorded/chinrest-08': 'chinRest',
  'recorded/nail-04': 'nailBiting',
};
/** 저fps 재생 (SPEC 9.2): 이 fps로 줄이고 손 격프레임 재사용 + 표시 */
const LOW_FPS = 13;

describe('lesson 007 재발 방지: 녹화 이름·라벨, 저fps 녹화, 알려진 오탐 (녹화)', () => {
  const th = timing(false);

  it('녹화 파일 이름의 습관(chinrest-/nail-/lip-/neg-)과 라벨이 같다 (다르면 사용자 확인 후 이름이나 라벨을 고친다)', () => {
    for (const f of recorded) {
      const m = RECORDED_NAME.exec(f.name);
      if (!m) continue; // false-positives/ 스냅샷은 이름 규칙이 다르다
      const row = NAME_PREFIX_ROW[m[1]!];
      expect(row, `${f.name}: 알 수 없는 이름 접두사 ${m[1]}`).toBeDefined();
      expect(expectedRow(f), `${f.name}: 이름은 ${row}인데 라벨은 ${expectedRow(f)}. 실제 행동을 확인하고 이름이나 라벨을 고칠 것`).toBe(row);
    }
  });

  it('새 녹화 3개(chinrest-07, chinrest-08, nail-04)가 혼동 행렬에 있고, 기대 습관으로 확정되며 알려진 오탐 말고는 다른 습관 확정 0', () => {
    for (const [name, row] of Object.entries(LESSON_007_RECORDINGS)) {
      const r = recordedResults.find((x) => x.fixture.name === name);
      expect(r, `${name} 녹화가 없음`).toBeDefined();
      expect(expectedRow(r!.fixture), `${name} 라벨`).toBe(row);
      const unexpected = predicted(r!).filter((c) => c !== row && !isKnownFalsePositive(name, c as Habit));
      expect(predicted(r!), name).toContain(row);
      expect(unexpected, name).toEqual([]);
    }
  });

  it(`저fps 재생: 기존 녹화를 ${LOW_FPS}fps 손 격프레임 재사용(표시 포함)으로 줄여도 부정 → 습관 0, 교차 오판 0, 부정의 턱 괴기 머무름 < 확정 × ${NEGATIVE_DWELL_MAX_RATIO} (재현율은 표만)`, () => {
    const sources = recorded.filter((f) => !OUT_OF_SCOPE.includes(f.name) && !(f.name in LESSON_007_RECORDINGS));
    const lines = [`\n저fps 재생 (${LOW_FPS}fps, 손 격프레임 재사용 + 표시, DEC-056): 원본 → 저fps 첫 확정 시각 / 최대 머무름`];
    const limit = th.dwellMs.chinRest * NEGATIVE_DWELL_MAX_RATIO;
    let positives = 0;
    let hits = 0;
    for (const f of sources) {
      const low = replayFixture(downsampleFixture(f, { fps: LOW_FPS, handsEveryOther: true }));
      const orig = recordedResults.find((x) => x.fixture.name === f.name)!;
      const row = expectedRow(f);
      const cell = (r: ReplayResult, h: Habit) => {
        const o = r.byHabit[h].occurrences[0];
        return `${o ? `${sec(o.confirmedAt)}s` : '-'}/${sec(r.byHabit[h].maxDwellMs)}s`;
      };
      const shown = row === 'negative' ? HABITS : [row];
      const missMark = row !== 'negative' && isKnownMiss(f.name, row) ? ` [알려진 미검출 ${KNOWN_MISSES.find((k) => k.fixture === f.name)!.dec}]` : '';
      lines.push(`${f.name.padEnd(30)} ${row.padEnd(10)} ${shown.map((h) => `${h} ${cell(orig, h)} → ${cell(low, h)}`).join(', ')}${missMark}`);
      if (row === 'negative') {
        for (const h of HABITS) expect(low.byHabit[h].occurrences.length, `${low.fixture.name} → ${h}`).toBe(0);
        expect(low.byHabit.chinRest.maxDwellMs, `${low.fixture.name} 턱 괴기 머무름`).toBeLessThan(limit);
      } else {
        positives += 1;
        if (low.byHabit[row].occurrences.length > 0) hits += 1;
        for (const h of HABITS) {
          if (h === row || isKnownFalsePositive(f.name, h)) continue;
          expect(low.byHabit[h].occurrences.length, `${low.fixture.name} → ${h} (교차 오판)`).toBe(0);
        }
      }
    }
    lines.push(`저fps 재현율 (참고, 단언 없음): ${hits}/${positives}`);
    console.log(lines.join('\n'));
    expect(sources.length).toBeGreaterThan(0);
  });
});

// ---- lesson 008 (유령 손·손톱 잘게 물어뜯기, DEC-058·059) 재발 방지 ----

/** lesson 008에서 추가한 녹화 (DEC-055 이후 감지를 끄고 녹화, 7.1~13.8s에 같은 쪽 손이 둘로 잡힘) */
const LESSON_008_RECORDING = 'recorded/nail-05';

describe('lesson 008 재발 방지: 같은 쪽 손 중복(DEC-058), 집는 검지 끝 근처 보류(DEC-059) (녹화)', () => {
  it('nail-05가 혼동 행렬에 있고 손톱으로만 확정된다', () => {
    const r = recordedResults.find((x) => x.fixture.name === LESSON_008_RECORDING);
    expect(r, `${LESSON_008_RECORDING} 녹화가 없음`).toBeDefined();
    expect(expectedRow(r!.fixture)).toBe('nailBiting');
    expect(predicted(r!)).toEqual(['nailBiting']);
  });

  it('같은 handedness 손 둘인 프레임 수 (단언 없음, 새 녹화를 받을 때 비교)', () => {
    const lines = ['\n같은 handedness 손 둘인 프레임 (DEC-058: 첫 번째 손만 씀)'];
    for (const f of recorded) {
      const n = f.frames.filter((fr) => fr.hands.length > new Set(fr.hands.map((h) => h.handedness)).size).length;
      if (n > 0) lines.push(`${f.name.padEnd(30)} ${n}프레임 / ${f.frames.length}`);
    }
    console.log(lines.join('\n'));
    expect(lines.length).toBeGreaterThan(1);
  });
});
