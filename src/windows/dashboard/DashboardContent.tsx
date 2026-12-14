// 대시보드 본문 (SPEC 8.3 1~6번, 8.3.1, task-06·07·08). 대시보드 창과 브라우저 하네스가 같이 쓴다.
// 위에서 아래: 상태 바(+ 얼굴 미인식 안내) → 감지 모드 · 오늘 현황(한 줄) → 리포트 → 해결 방법 제안 + 면책(task-07) → 기록 전체 삭제.
// task-08: 맨 바깥 루트 div.dash[data-testid=dashboard-root][data-theme][data-theme-pref][data-motion]에 테마 CSS 변수(인라인)와
//   color-scheme을 넣는다. 헤더(선택 title → h1, 테마 세그먼트), 카드 그리드, 기록 관리 줄 옆 선택 footer(대시보드 창의 녹화 도구 버튼).
//   하네스는 title·footer를 넘기지 않는다(h1이 둘 생기지 않게). 토큰·모션은 DashboardThemeContext로 하위에 전달.
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { ReportRange } from '../../report/index';
import type { Api } from '../../shared/api';
import { AdvicePanel } from './AdvicePanel';
import { ClearRecords } from './ClearRecords';
import { ReportPanel } from './ReportPanel';
import { SessionControls } from './SessionControls';
import { dashboardMotion, themeStyle } from './theme';
import { ThemeControl } from './ThemeControl';
import { TodayCards } from './TodayCards';
import { useRefreshTick, useSessions } from './useReport';
import { DashboardThemeContext, useTheme } from './useTheme';

export function DashboardContent({ api, title, footer }: { api: Api; title?: string; footer?: ReactNode }) {
  const [range, setRange] = useState<ReportRange>('today');
  const [tick, refresh] = useRefreshTick(api);
  const today = useSessions(api, 'today', tick);
  const week = useSessions(api, '7d', tick);
  const { pref, setPref, theme, tokens, reducedMotion, motion } = useTheme(api);
  const themeValue = useMemo(() => ({ tokens, motion }), [tokens, motion]);
  const style = useMemo(
    () => ({ ...themeStyle(tokens, dashboardMotion, reducedMotion), colorScheme: theme }) as CSSProperties,
    [tokens, reducedMotion, theme],
  );
  return (
    <div className="dash" data-testid="dashboard-root" data-theme={theme} data-theme-pref={pref} data-motion={reducedMotion ? 'reduce' : 'full'} style={style}>
      <DashboardThemeContext.Provider value={themeValue}>
        <header className="dash-header">
          {title && <h1>{title}</h1>}
          <ThemeControl pref={pref} theme={theme} onChange={setPref} />
        </header>
        <div className="dash-grid">
          <SessionControls api={api} />
          <TodayCards api={api} data={today} />
          <ReportPanel range={range} onRange={setRange} rangeData={range === 'today' ? today : week} todayData={today} />
          <AdvicePanel range={range} data={range === 'today' ? today : week} />
          <div className="dash-actions">
            <ClearRecords api={api} onCleared={refresh} />
            {footer}
          </div>
        </div>
      </DashboardThemeContext.Provider>
    </div>
  );
}
