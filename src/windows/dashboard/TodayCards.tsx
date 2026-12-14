// 오늘 현황 (SPEC 8.3 3번, FR-10): 습관별 오늘 횟수 칸 3개. 지금 감지 모드에서 감지하지 않는 습관은 "감지 안 함".
// DOM: 칸마다 data-testid="today-<habit>", data-count, data-detecting.
// 마리모 톤 목업: 카드(제목 + 오른쪽 "어제보다 N회 줄었어요/늘었어요", 어제 기록이 없으면 숨김) 안에 칸 3개(큰 횟수 + 점·이름).
//   "어제보다"는 최근 7일 세션으로 compareWithYesterday(로컬 날짜) 계산. data-testid="today-vs-yesterday" data-diff.
import { useEffect, useState } from 'react';
import { habitName, reportText } from '../../content/advice';
import { HABITS } from '../../detectors/index';
import { compareWithYesterday, summary } from '../../report/index';
import { effectiveHabits } from '../../session/segments.pure';
import type { Api } from '../../shared/api';
import type { Settings } from '../../shared/types';
import type { ReportData } from './useReport';
import { useDashboardTheme } from './useTheme';

export function TodayCards({ api, data, week }: { api: Api; data: ReportData | null; week?: ReportData | null }) {
  const { tokens } = useDashboardTheme();
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    let alive = true;
    const off = api.settings.onChanged(setSettings);
    void api.settings.get().then((s) => alive && setSettings((cur) => cur ?? s));
    return () => {
      alive = false;
      off();
    };
  }, [api]);

  const detecting = settings ? effectiveHabits(settings.detectionMode, settings.selectedHabits) : [...HABITS];
  const today = data ? summary(data.sessions, 'today', data.now) : null;
  const compare = week ? compareWithYesterday(week.sessions, week.now) : null;

  return (
    <section className="card today" data-testid="today" aria-label={reportText.todayHeading}>
      <div className="today-head">
        <h2 className="card-title">{reportText.todayHeading}</h2>
        {compare && (
          <span className="today-compare" data-testid="today-vs-yesterday" data-diff={compare.diff}>
            {reportText.vsYesterday(compare.diff)}
          </span>
        )}
      </div>
      <div className="today-cards">
        {HABITS.map((h) => {
          const on = detecting.includes(h);
          const count = today?.habits[h].count ?? 0;
          return (
            <div key={h} className={`cell today-card${on ? '' : ' off'}`} data-testid={`today-${h}`} data-count={count} data-detecting={String(on)}>
              <span className="today-count">{reportText.todayCount(count)}</span>
              <span className="today-name">
                <span className="habit-dot" style={{ background: tokens.habit[h] }} />
                {habitName[h]}
              </span>
              {!on && <span className="today-off">{reportText.notDetecting}</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
