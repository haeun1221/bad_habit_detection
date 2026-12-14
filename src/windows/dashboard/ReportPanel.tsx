// 리포트 (SPEC 8.3 4번, SPEC 10장, FR-12, FR-13, DEC-025, task-06).
// 기간 탭(오늘/최근 7일) → 습관별 횟수·총 지속·1회 평균 막대 차트와 표(시간당 횟수 포함, 분모 = 습관별 감지 시간).
// 오늘 시간대 타임라인(0~23시, 습관별 색 쌓기 막대), 오늘 세션 목록 → 고르면 세션 5분 단위 타임라인.
// DOM: data-testid="report" data-range, 표 행마다 data-testid="report-<habit>" data-count·data-total-ms·data-avg-ms.
// 마리모 톤 목업: 카드·칸·알약 세그먼트, 차트는 칸 안 고정 크기(디자인 1400 기준, 창 맞춤은 루트 zoom). 습관 색·격자 #2A342B·축 글자 #8E988D.
// task-08: 기간 탭은 세그먼트 모양(role=tablist 그대로), 선택 배경 report-range-thumb가 옆으로 이동(B1). 차트 색은 테마 토큰(8.3.1).
import { useState, type CSSProperties } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Tooltip, XAxis, YAxis } from 'recharts';
import { thresholds } from '../../config/thresholds';
import { formatClock, formatDuration, habitName, reportText } from '../../content/advice';
import { HABITS } from '../../detectors/index';
import { hourlyTimeline, MS_PER_MINUTE, sessionsOnDay, sessionTimeline, summary, type ReportRange } from '../../report/index';
import type { Habit, Session } from '../../shared/types';
import { chartColors, dashboardShape } from './theme';
import type { ReportData } from './useReport';
import { useDashboardTheme } from './useTheme';

const MS_PER_SECOND = 1000;
const VALUE_DIGITS = 1;
/** 차트 바깥 여백 (Recharts margin, DIP). 왼쪽 음수는 Y축 글자 자리만큼 당긴다 */
const CHART_MARGIN = { top: 8, right: 8, bottom: 0, left: -16 };

/** 세그먼트 선택 배경(thumb) 위치: 칸 번호·칸 수 → CSS 변수 */
export function segmentThumbStyle(index: number, count: number): CSSProperties {
  return { '--segment-index': index, '--segment-count': count } as CSSProperties;
}

const round = (v: number) => Number(v.toFixed(VALUE_DIGITS));

function countEvents(s: Session): number {
  return s.events.filter((e) => e.falsePositive !== true).length;
}

const RANGES = ['today', '7d'] as const;

function MetricChart({ title, testId, data }: { title: string; testId: string; data: { habit: Habit; value: number }[] }) {
  const { tokens } = useDashboardTheme();
  const c = chartColors(tokens);
  return (
    <figure className="cell metric-chart" data-testid={testId}>
      <figcaption>{title}</figcaption>
      <BarChart width={dashboardShape.metricChartWidth} height={dashboardShape.metricChartHeight} data={data} margin={CHART_MARGIN}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={c.grid} />
        <XAxis dataKey="habit" tickFormatter={(h: Habit) => habitName[h]} interval={0} fontSize={c.fontSize} stroke={c.axis} tick={c.tick} />
        <YAxis allowDecimals={false} fontSize={c.fontSize} stroke={c.axis} tick={c.tick} />
        <Tooltip labelFormatter={(h) => habitName[h as Habit] ?? String(h)} {...c.tooltip} />
        <Bar dataKey="value" name={title} radius={c.barRadius} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.habit} fill={tokens.chartBar[d.habit]} />
          ))}
        </Bar>
      </BarChart>
    </figure>
  );
}

function StackedTimeline({ data, xKey, tick, testId }: { data: object[]; xKey: string; tick: (v: number) => string; testId: string }) {
  const { tokens } = useDashboardTheme();
  const c = chartColors(tokens);
  return (
    <div className="cell timeline-chart" data-testid={testId}>
      <BarChart width={dashboardShape.timelineWidth} height={dashboardShape.timelineHeight} data={data} margin={CHART_MARGIN}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={c.grid} />
        <XAxis dataKey={xKey} tickFormatter={tick} fontSize={c.fontSize} stroke={c.axis} tick={c.tick} />
        <YAxis allowDecimals={false} fontSize={c.fontSize} stroke={c.axis} tick={c.tick} />
        <Tooltip labelFormatter={(v) => (typeof v === 'number' ? tick(v) : String(v))} {...c.tooltip} />
        <Legend labelStyle={c.legendLabel} />
        {/* 둥근 모서리는 쌓기의 맨 위 습관에만 (아래 칸까지 둥글면 막대가 끊겨 보인다) */}
        {HABITS.map((h, i) => (
          <Bar key={h} dataKey={h} name={habitName[h]} stackId="habits" fill={tokens.chartBar[h]} radius={i === HABITS.length - 1 ? c.barRadius : undefined} isAnimationActive={false} />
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

  const { tokens } = useDashboardTheme();
  const metric = (pick: (h: Habit) => number) => HABITS.map((h) => ({ habit: h, value: report ? round(pick(h)) : 0 }));

  return (
    <section className="card report" data-testid="report" data-range={range} data-total={total} aria-label={reportText.heading}>
      <div className="card-head">
        <h2 className="card-title">{reportText.heading}</h2>
        <div className="segment report-tabs" role="tablist">
          <span className="segment-thumb" data-testid="report-range-thumb" aria-hidden="true" style={segmentThumbStyle(RANGES.indexOf(range), RANGES.length)} />
          {RANGES.map((r) => (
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
                  <span className="habit-dot" style={{ background: tokens.habit[h] }} />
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
