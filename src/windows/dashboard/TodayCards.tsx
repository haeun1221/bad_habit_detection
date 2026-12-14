// 오늘 현황 (SPEC 8.3 3번, FR-10): 습관별 오늘 횟수 카드 3개. 지금 감지 모드에서 감지하지 않는 습관은 "감지 안 함".
// DOM: 카드마다 data-testid="today-<habit>", data-count, data-detecting.
// 기본 화면: 칸 그리드의 한 줄. 습관마다 칸(cell) 하나 = 큰 횟수 + 라벨(색 점, 이름)(Figma Cover의 Cell = 미리보기 + 라벨).
import { useEffect, useState } from 'react';
import { habitName, reportText } from '../../content/advice';
import { HABITS } from '../../detectors/index';
import { summary } from '../../report/index';
import { effectiveHabits } from '../../session/segments.pure';
import type { Api } from '../../shared/api';
import type { Settings } from '../../shared/types';
import type { ReportData } from './useReport';
import { useDashboardTheme } from './useTheme';

export function TodayCards({ api, data }: { api: Api; data: ReportData | null }) {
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

  return (
    <section className="today" data-testid="today" aria-label={reportText.todayHeading}>
      <h2 className="today-heading">{reportText.todayHeading}</h2>
      <div className="today-cards">
        {HABITS.map((h) => {
          const on = detecting.includes(h);
          const count = today?.habits[h].count ?? 0;
          return (
            <div
              key={h}
              className={`cell today-card${on ? '' : ' off'}`}
              data-testid={`today-${h}`}
              data-count={count}
              data-detecting={String(on)}
            >
              <span className="today-count">{reportText.todayCount(count)}</span>
              <span className="cell-label today-name">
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
