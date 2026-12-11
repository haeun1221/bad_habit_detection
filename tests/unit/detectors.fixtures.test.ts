// 혼동 행렬 (SPEC 9.2, WORKFLOW 14): 합성 + 녹화(+ 오탐 스냅샷) 픽스처를 모두 재생하고
// 행(기대: chinRest/nailBiting/lipBiting/negative) × 열(예측: 같은 4개 + uncertain만) 표와 습관별 정밀도·재현율(픽스처 단위)을 출력한다.
// - 예측: 픽스처에서 confirmed가 1번이라도 나온 습관(여러 개면 각각 센다). 없으면, 점수가 애매해서 판단 보류한 프레임이
//   있었으면 "uncertain만", 아니면 negative. 얼굴·손이 없어서 보류한 것은 "uncertain만"으로 세지 않는다.
// - task-03: 판정기는 chinRest만 있다. 손톱·입술은 task-04에서 같은 표에 들어온다.
// 기준값을 조정할 때만 실행한다(WORKFLOW 1장). 표를 보려면 --silent=false (vitest 5는 통과한 테스트의 콘솔 출력을 숨긴다):
//   npx vitest run tests/unit/detectors.fixtures.test.ts --silent=false
import { describe, expect, it } from 'vitest';
import { HABITS } from '../../src/detectors/index';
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
