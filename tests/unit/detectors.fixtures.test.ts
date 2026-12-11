// 혼동 행렬 (SPEC 9.2, WORKFLOW 14): 합성 + 녹화(+ 오탐 스냅샷) 픽스처를 모두 재생하고
// 행(기대: chinRest/nailBiting/lipBiting/negative) × 열(예측: 같은 4개 + uncertain만) 표와 습관별 정밀도·재현율(픽스처 단위)을 출력한다.
// - 예측: 픽스처에서 confirmed가 1번이라도 나온 습관(여러 개면 각각 센다). 없으면, 점수가 애매해서 판단 보류한 프레임이
//   있었으면 "uncertain만", 아니면 negative. 얼굴·손이 없어서 보류한 것은 "uncertain만"으로 세지 않는다.
// - task-03: 판정기는 chinRest만 있다. 손톱·입술은 task-04에서 같은 표에 들어온다.
// 기준값을 조정할 때만 실행한다(WORKFLOW 1장). 표를 보려면 --silent=false (vitest 5는 통과한 테스트의 콘솔 출력을 숨긴다):
//   npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false
import { describe, expect, it } from 'vitest';
import { timing, type Thresholds } from '../../src/config/thresholds';
import { HABITS } from '../../src/detectors/index';
import { distanceToSideOutline } from '../../src/features/faceZones';
import { computeFeatures, createFeatureHistory } from '../../src/features/index';
import type { Fixture, Habit } from '../../src/shared/types';
import { loadAllRecorded } from '../fixtures/load';
import { replayFixture, type ReplayResult } from '../fixtures/replay';
import { SYNTHETIC } from '../fixtures/synthetic/build';

type Row = Habit | 'negative';
type Col = Habit | 'negative' | 'uncertainOnly';
const ROWS: Row[] = [...HABITS, 'negative'];
const COLS: Col[] = [...HABITS, 'negative', 'uncertainOnly'];
/** task-03에서 판정기가 있는 습관 */
const EVALUATED: Habit[] = ['chinRest'];
/** 완료 조건 (task-03, DEC-019) */
const MIN_PRECISION = 0.9;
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
  perHabit: Record<Habit, { tp: number; fp: number; fn: number; precision: number | null; recall: number | null }>;
  negativesAs: Record<Habit, number>;
}

function evaluate(results: ReplayResult[]): Metrics {
  const matrix = Object.fromEntries(ROWS.map((r) => [r, Object.fromEntries(COLS.map((c) => [c, 0]))])) as Metrics['matrix'];
  const negativesAs = Object.fromEntries(HABITS.map((h) => [h, 0])) as Record<Habit, number>;
  const perHabit = {} as Metrics['perHabit'];
  for (const h of HABITS) perHabit[h] = { tp: 0, fp: 0, fn: 0, precision: null, recall: null };
  for (const r of results) {
    const row = expectedRow(r.fixture);
    const cols = predicted(r);
    for (const c of cols) matrix[row][c] += 1;
    for (const h of HABITS) {
      const hit = r.byHabit[h].occurrences.length > 0;
      if (hit && row === h) perHabit[h].tp += 1;
      if (hit && row !== h) perHabit[h].fp += 1;
      if (!hit && row === h) perHabit[h].fn += 1;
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

function printMatrix(title: string, m: Metrics): string {
  const w = 14;
  const lines = [`\n${title}`, `${'기대 \\ 예측'.padEnd(w)}${COLS.map((c) => c.padStart(w)).join('')}`];
  for (const r of ROWS) lines.push(`${r.padEnd(w)}${COLS.map((c) => String(m.matrix[r][c]).padStart(w)).join('')}`);
  for (const h of HABITS) {
    const p = m.perHabit[h];
    const note = EVALUATED.includes(h) ? '' : ' (판정기 없음: task-04)';
    lines.push(`${h}: 정밀도 ${pct(p.precision)} 재현율 ${pct(p.recall)} (TP ${p.tp}, FP ${p.fp}, FN ${p.fn}), 부정 → ${h} ${m.negativesAs[h]}회${note}`);
  }
  return lines.join('\n');
}

function printFixtures(results: ReplayResult[]): string {
  const lines = ['\n픽스처별 결과 (chinRest): 발생 수, 발생[candidate 시작~끝(초), 확정 시각, 최대 확신도], 최대 머무름, 점수 보류/입력 없음 프레임'];
  for (const r of results) {
    const c = r.byHabit.chinRest;
    const occ = c.occurrences
      .map((o) => `[${sec(o.startedAt)}~${o.endedAt === null ? '끝' : sec(o.endedAt)}s, 확정 ${sec(o.confirmedAt)}s, conf ${o.maxConfidence.toFixed(2)}]`)
      .join(' ');
    lines.push(
      `${r.fixture.name.padEnd(30)} ${expectedRow(r.fixture).padEnd(9)} → ${predicted(r).join(',').padEnd(14)} 발생 ${c.occurrences.length} ${occ} 최대 머무름 ${sec(c.maxDwellMs)}s, 보류 ${c.ambiguousFrames}/${c.noInputFrames}`,
    );
  }
  return lines.join('\n');
}

describe('혼동 행렬: 합성 + 녹화 픽스처', () => {
  const loadStart = performance.now();
  const recorded = loadAllRecorded();
  const loadMs = performance.now() - loadStart;
  const synthetic = Object.values(SYNTHETIC).map((make) => make());

  const replayStart = performance.now();
  const recordedResults = recorded.map((f) => replayFixture(f));
  const syntheticResults = synthetic.map((f) => replayFixture(f));
  const replayMs = performance.now() - replayStart;

  const all = evaluate([...syntheticResults, ...recordedResults]);
  const rec = evaluate(recordedResults);

  it('혼동 행렬·정밀도·재현율을 출력한다', () => {
    const frames = recorded.reduce((n, f) => n + f.frames.length, 0);
    console.log(
      [
        `녹화 픽스처 ${recorded.length}개(${frames}프레임) 로드 ${Math.round(loadMs)}ms, 합성 ${synthetic.length}개 + 녹화 재생 ${Math.round(replayMs)}ms`,
        printMatrix('[녹화 픽스처]', rec),
        printMatrix('[합성 + 녹화 픽스처]', all),
        printFixtures([...syntheticResults, ...recordedResults]),
      ].join('\n'),
    );
    expect(recorded.length + synthetic.length).toBeGreaterThan(0);
  });

  it('부정 픽스처(합성·녹화)를 습관으로 판정한 횟수 0', () => {
    for (const h of EVALUATED) expect(all.negativesAs[h], h).toBe(0);
  });

  it('합성: 양성은 모두 확정, 부정은 확정 없음', () => {
    for (const r of syntheticResults) {
      const hit = r.byHabit.chinRest.occurrences.length > 0;
      expect(hit, r.fixture.name).toBe(expectedRow(r.fixture) === 'chinRest');
    }
  });

  it('녹화: chinRest 정밀도 ≥ 90%, 재현율 ≥ 70% (픽스처 단위)', () => {
    for (const h of EVALUATED) {
      const p = rec.perHabit[h];
      if (p.tp + p.fn === 0) continue; // 그 습관의 양성 녹화가 아직 없음
      expect(p.recall!, `${h} 재현율`).toBeGreaterThanOrEqual(MIN_RECALL);
      expect(p.precision ?? 0, `${h} 정밀도`).toBeGreaterThanOrEqual(MIN_PRECISION);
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
  const recorded = loadAllRecorded();
  const results = recorded.map((f) => replayFixture(f));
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
