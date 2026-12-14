// 대시보드 본문 (SPEC 8.3 1~6번, 8.3.1, task-06·07·08). 대시보드 창과 브라우저 하네스가 같이 쓴다.
// task-08: 맨 바깥 루트 div.dash[data-testid=dashboard-root][data-theme][data-theme-pref][data-motion]에 테마 CSS 변수(인라인)와
//   color-scheme을 넣는다. 토큰·모션은 DashboardThemeContext로 하위에 전달.
// 두 화면 (React 상태, 라우터 없음). 루트 data-dashboard-view="home"|"report". 테마 세그먼트는 두 화면 모두 오른쪽 위.
//   - 기본 화면(home, Figma Cover 레이아웃): 왼쪽 열 = 연두 태그 → 큰 제목 두 줄 → 설명 → 상태·감지 시작/정지
//     오른쪽 열 = 칸 그리드(감지 모드 칸, 오늘 현황 칸 3개). 두 열 아래 공통 하단 줄(.home-footer): 왼쪽 열 너비에
//     (개발 모드만) 녹화 도구 버튼 footer, 오른쪽 열 너비에 [리포트 보기](오른쪽 정렬) — 같은 가로선.
//     위 줄(테마·개발 모드)은 흐름에서 빠져 오른쪽 위에 겹쳐 뜨고, 두 열 + 하단 줄이 창 전체 높이 기준 세로 가운데.
//   - 리포트 화면(report): [← 기본 화면] + 제목 → 리포트 → 해결 방법 제안 + 면책(task-07) → 기록 전체 삭제.
//   화면이 바뀌면 새 화면이 --motion-view 동안 올라오며 나타나고(reduce면 0), 포커스는 새 화면의 이동 버튼으로 간다.
// 개발 모드 알약 토글(개발 실행에서만, DEC-051)은 두 화면 모두 테마 세그먼트 바로 아래 오른쪽 정렬(.topbar-controls).
// pageHeading: 대시보드 창은 기본 화면 큰 제목을 h1로 그린다. 하네스는 자기 h1이 있어 h2로 그린다(h1이 둘 생기지 않게).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { homeText } from '../../content/advice';
import type { ReportRange } from '../../report/index';
import type { Api } from '../../shared/api';
import { AdvicePanel } from './AdvicePanel';
import { ClearRecords } from './ClearRecords';
import { ReportPanel } from './ReportPanel';
import { DevModeSwitch, ModeCell, StatusBlock, useSessionControls } from './SessionControls';
import { dashboardMotion, themeStyle } from './theme';
import { ThemeControl } from './ThemeControl';
import { TodayCards } from './TodayCards';
import { useRefreshTick, useSessions } from './useReport';
import { DashboardThemeContext, useTheme } from './useTheme';

export type DashboardView = 'home' | 'report';

export function DashboardContent({ api, pageHeading = false, footer }: { api: Api; pageHeading?: boolean; footer?: ReactNode }) {
  const [view, setView] = useState<DashboardView>('home');
  const [range, setRange] = useState<ReportRange>('today');
  const [tick, refresh] = useRefreshTick(api);
  const today = useSessions(api, 'today', tick);
  const week = useSessions(api, '7d', tick);
  const ctl = useSessionControls(api);
  const { pref, setPref, theme, tokens, reducedMotion, motion } = useTheme(api);
  const themeValue = useMemo(() => ({ tokens, motion }), [tokens, motion]);
  const style = useMemo(
    () => ({ ...themeStyle(tokens, dashboardMotion, reducedMotion), colorScheme: theme }) as CSSProperties,
    [tokens, reducedMotion, theme],
  );

  // 화면 전환 후: 맨 위로 스크롤, 포커스는 새 화면의 이동 버튼(처음 그릴 때는 건드리지 않는다)
  const rootRef = useRef<HTMLDivElement>(null);
  const openReportRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const switched = useRef(false);
  useEffect(() => {
    if (!switched.current) return;
    rootRef.current?.scrollTo({ top: 0 });
    (view === 'report' ? backRef : openReportRef).current?.focus();
  }, [view]);
  const go = (next: DashboardView) => {
    switched.current = true;
    setView(next);
  };

  const Heading = pageHeading ? 'h1' : 'h2';
  const themeControl = (
    <div className="topbar-controls">
      <ThemeControl pref={pref} theme={theme} onChange={setPref} />
      {api.devBuild && <DevModeSwitch api={api} />}
    </div>
  );

  return (
    <div
      ref={rootRef}
      className="dash"
      data-testid="dashboard-root"
      data-theme={theme}
      data-theme-pref={pref}
      data-motion={reducedMotion ? 'reduce' : 'full'}
      data-dashboard-view={view}
      style={style}
    >
      <DashboardThemeContext.Provider value={themeValue}>
        {view === 'home' ? (
          <div key="home" className="dash-view home-view" data-testid="home-view">
            <header className="dash-topbar">{themeControl}</header>
            <div className="home">
              <div className="home-copy">
                <span className="home-tag">{homeText.tag}</span>
                <Heading className="home-title">
                  <span className="home-title-line">{homeText.titleLead}</span>{' '}
                  <span className="home-title-line home-title-accent">{homeText.titleAccent}</span>
                </Heading>
                <p className="home-description">
                  {homeText.description.map((line, i) => (
                    <span key={line} className="home-description-line">
                      {i > 0 && ' '}
                      {line}
                    </span>
                  ))}
                </p>
                <StatusBlock ctl={ctl} />
              </div>
              <div className="home-grid">
                <ModeCell ctl={ctl} />
                <TodayCards api={api} data={today} />
              </div>
              <div className="home-footer">
                <div className="home-actions">{footer}</div>
                <div className="home-grid-actions">
                  <button ref={openReportRef} type="button" className="secondary-button open-report" data-testid="open-report" onClick={() => go('report')}>
                    {homeText.openReport}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div key="report" className="dash-view report-view" data-testid="report-view">
            <header className="dash-topbar">
              <button ref={backRef} type="button" className="secondary-button back-home" data-testid="back-home" onClick={() => go('home')}>
                {homeText.backHome}
              </button>
              <h2 className="report-view-title">{homeText.reportTitle}</h2>
              {themeControl}
            </header>
            <div className="dash-grid">
              <ReportPanel range={range} onRange={setRange} rangeData={range === 'today' ? today : week} todayData={today} />
              <AdvicePanel range={range} data={range === 'today' ? today : week} />
              <div className="dash-actions">
                <ClearRecords api={api} onCleared={refresh} />
              </div>
            </div>
          </div>
        )}
      </DashboardThemeContext.Provider>
    </div>
  );
}
