// 리포트 (SPEC 8.3 4번, SPEC 10장, FR-12, FR-13, DEC-025, task-06).
// 기간 탭(오늘/최근 7일) → 습관별 횟수·총 지속·1회 평균 막대 차트와 표(시간당 횟수 포함, 분모 = 습관별 감지 시간).
// 오늘 시간대 타임라인(0~23시, 습관별 색 쌓기 막대), 오늘 세션 목록 → 고르면 세션 5분 단위 타임라인.
// DOM: data-testid="report" data-range, 표 행마다 data-testid="report-<habit>" data-count·data-total-ms·data-avg-ms.
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Tooltip, XAxis, YAxis } from 'recharts';
import { thresholds } from '../../config/thresholds';
import { formatClock, formatDuration, habitName, reportText } from '../../content/advice';
import { HABITS } from '../../detectors/index';
import { hourlyTimeline, MS_PER_MINUTE, sessionsOnDay, sessionTimeline, summary, type ReportRange } from '../../report/index';
import type { Habit, Session } from '../../shared/types';
import { habitColor } from './habitColors';
import type { ReportData } from './useReport';

const MS_PER_SECOND = 1000;
const VALUE_DIGITS = 1;
/** 차트 크기 (DIP) */
const METRIC_CHART = { width: 270, height: 180 };
const TIMELINE_CHART = { width: 860, height: 200 };
const CHART_MARGIN = { top: 8, right: 8, bottom: 0, left: -16 };

const round = (v: number) => Number(v.toFixed(VALUE_DIGITS));

function countEvents(s: Session): number {
  return s.events.filter((e) => e.falsePositive !== true).length;
}

function MetricChart({ title, testId, data }: { title: string; testId: string; data: { habit: Habit; value: number }[] }) {
  return (
    <figure className="metric-chart" data-testid={testId}>
      <figcaption>{title}</figcaption>
      <BarChart width={METRIC_CHART.width} height={METRIC_CHART.height} data={data} margin={CHART_MARGIN}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="habit" tickFormatter={(h: Habit) => habitName[h]} interval={0} fontSize={11} />
        <YAxis allowDecimals={false} fontSize={11} />
        <Tooltip labelFormatter={(h) => habitName[h as Habit] ?? String(h)} />
        <Bar dataKey="value" name={title} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.habit} fill={habitColor[d.habit]} />
          ))}
        </Bar>
      </BarChart>
    </figure>
  );
}

function StackedTimeline({ data, xKey, tick, testId }: { data: object[]; xKey: string; tick: (v: number) => string; testId: string }) {
  return (
    <div className="timeline-chart" data-testid={testId}>
      <BarChart width={TIMELINE_CHART.width} height={TIMELINE_CHART.height} data={data} margin={CHART_MARGIN}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={tick} fontSize={11} />
        <YAxis allowDecimals={false} fontSize={11} />
        <Tooltip labelFormatter={(v) => (typeof v === 'number' ? tick(v) : String(v))} />
        <Legend />
        {HABITS.map((h) => (
          <Bar key={h} dataKey={h} name={habitName[h]} stackId="habits" fill={habitColor[h]} isAnimationActive={false} />
        ))}
      </BarChart>
    </div>
  );
}

export function ReportPanel({
  range,
  onRange,
  rangeData,
  todayData,
}: {
  range: ReportRange;
  onRange(range: ReportRange): void;
  /** 고른 기간의 세션 */
  rangeData: ReportData | null;
  /** 오늘 세션 (시간대 타임라인, 세션 목록) */
  todayData: ReportData | null;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const report = rangeData ? summary(rangeData.sessions, range, rangeData.now) : null;
  const today = todayData ? sessionsOnDay(todayData.sessions, todayData.now) : [];
  const hourly = todayData ? hourlyTimeline(todayData.sessions, todayData.now) : [];
  const chosen = today.find((s) => s.id === selected) ?? null;
  const total = report ? HABITS.reduce((n, h) => n + report.habits[h].count, 0) : 0;

  const metric = (pick: (h: Habit) => number) => HABITS.map((h) => ({ habit: h, value: report ? round(pick(h)) : 0 }));

  return (
    <section className="report" data-testid="report" data-range={range} data-total={total} aria-label={reportText.heading}>
      <h2>{reportText.heading}</h2>
      <div className="report-tabs" role="tablist">
        {(['today', '7d'] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="tab"
            aria-selected={range === r}
            className={range === r ? 'active' : ''}
            data-testid={`report-tab-${r}`}
            onClick={() => onRange(r)}
          >
            {r === 'today' ? reportText.rangeToday : reportText.range7d}
          </button>
        ))}
      </div>

      <table className="report-table">
        <thead>
          <tr>
            <th>{reportText.tableHabit}</th>
            <th>{reportText.tableCount}</th>
            <th>{reportText.tableTotal}</th>
            <th>{reportText.tableAvg}</th>
            <th>{reportText.tablePerHour}</th>
          </tr>
        </thead>
        <tbody>
          {HABITS.map((h) => {
            const v = report?.habits[h];
            return (
              <tr key={h} data-testid={`report-${h}`} data-count={v?.count ?? 0} data-total-ms={Math.round(v?.totalMs ?? 0)} data-avg-ms={Math.round(v?.avgMs ?? 0)}>
                <th scope="row">
                  <span className="habit-dot" style={{ background: habitColor[h] }} />
                  {habitName[h]}
                </th>
                <td>{reportText.countValue(v?.count ?? 0)}</td>
                <td>{formatDuration(v?.totalMs ?? 0)}</td>
                <td>{formatDuration(v?.avgMs ?? 0)}</td>
                <td>{reportText.perHour(v?.perHour ?? null)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="metric-charts">
        <MetricChart title={reportText.metricCount} testId="chart-count" data={metric((h) => report!.habits[h].count)} />
        <MetricChart title={reportText.metricTotal} testId="chart-total" data={metric((h) => report!.habits[h].totalMs / MS_PER_MINUTE)} />
        <MetricChart title={reportText.metricAvg} testId="chart-avg" data={metric((h) => report!.habits[h].avgMs / MS_PER_SECOND)} />
      </div>

      <h3>{reportText.hourlyHeading}</h3>
      <StackedTimeline data={hourly} xKey="hour" tick={reportText.hourLabel} testId="chart-hourly" />

      <h3>{reportText.sessionsHeading}</h3>
      {today.length === 0 ? (
        <p className="report-empty">{reportText.noSessions}</p>
      ) : (
        <ul className="session-list" data-testid="session-list">
          {today.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className={s.id === selected ? 'active' : ''}
                data-testid="session-item"
                data-count={countEvents(s)}
                onClick={() => setSelected(s.id === selected ? null : s.id)}
              >
                {reportText.sessionItem(s.startedAt, s.endedAt, countEvents(s))}
              </button>
            </li>
          ))}
        </ul>
      )}
      {chosen && todayData && (
        <>
          <h4>{reportText.sessionDetailHeading(chosen.startedAt, thresholds.report.sessionBucketMinutes)}</h4>
          <StackedTimeline data={sessionTimeline(chosen, todayData.now)} xKey="startAt" tick={formatClock} testId="chart-session" />
        </>
      )}
    </section>
  );
}
