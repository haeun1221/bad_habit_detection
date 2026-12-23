// 대시보드 본문 (SPEC 8.3 1~6번, 8.3.1, task-06·07·08). 대시보드 창과 브라우저 하네스가 같이 쓴다.
// task-08 검수 반영(마리모 톤 목업 docs/design/marimo-tone/Dashboard.dc.html): 다크/라이트 테마 선택을 없애고 한 톤만 쓴다.
//   루트 div.dash[data-testid=dashboard-root][data-motion][data-dashboard-view][data-scale]에 토큰 CSS 변수(인라인).
//   안쪽 .dash-stage는 디자인 크기(1400×960)로 그리고, fit이면 창 크기에 맞춰 CSS zoom으로 통째로 줄이거나 키운다
//   (zoom은 다시 배치·래스터라 글자가 흐려지지 않는다). 리포트 화면은 같은 배율로 세로 스크롤.
// 두 화면 (React 상태, 라우터 없음):
//   - 기본 화면(home): 오른쪽 위 개발 모드 알약(개발 실행만) / 왼쪽 열 = 태그 → 제목 + 마리모 → 설명 → [감지 시작] + 모델 상태 알약 → 안내
//     (task-09: 위 줄 왼쪽에 펫 배경 효과 칩 3개)
//     → (개발 모드) 녹화 도구 버튼 footer / 오른쪽 열 = 감지 모드 카드, 오늘 현황 카드, [리포트 보기 →].
//   - 리포트 화면(report): [← 기본 화면] + 제목 ··· 개발 모드 알약 → 리포트 → 해결 방법 + 면책 → 기록 전체 삭제.
//   화면이 바뀌면 새 화면이 --motion-view 동안 올라오며 나타나고(reduce면 0), 포커스는 새 화면의 이동 버튼으로 간다.
// pageHeading: 대시보드 창은 기본 화면 큰 제목을 h1로 그린다. 하네스는 자기 h1이 있어 h2로 그린다(h1이 둘 생기지 않게).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { homeText } from '../../content/advice';
import type { ReportRange } from '../../report/index';
import type { Api } from '../../shared/api';
import marimoSrc from '../pet/images/marimo-idle.png';
import { AdvicePanel } from './AdvicePanel';
import { ClearRecords } from './ClearRecords';
import { ReportPanel } from './ReportPanel';
import { PetSettings } from './PetSettings';
import { DevModeSwitch, ModeCell, StatusBlock, useSessionControls } from './SessionControls';
import { dashboardMotion, themeStyle, tokens } from './theme';
import { TodayCards } from './TodayCards';
import { useRefreshTick, useSessions } from './useReport';
import { DashboardThemeContext, useFitScale, useReducedMotion } from './useTheme';

export type DashboardView = 'home' | 'report';

/** 태그 앞 새싹 아이콘 (목업 SVG 그대로, 16×16 viewBox) */
function SproutIcon() {
  return (
    <svg className="home-tag-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 14 V7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <path d="M8 8 Q4.5 2.5 2 4 Q3 8.5 8 8 Z M8 7 Q11.5 1.5 14 3 Q13 7.5 8 7 Z" fill="currentColor" />
    </svg>
  );
}

export function DashboardContent({ api, pageHeading = false, footer, fit = false }: { api: Api; pageHeading?: boolean; footer?: ReactNode; fit?: boolean }) {
  const [view, setView] = useState<DashboardView>('home');
  const [range, setRange] = useState<ReportRange>('today');
  const [tick, refresh] = useRefreshTick(api);
  const today = useSessions(api, 'today', tick);
  const week = useSessions(api, '7d', tick);
  const ctl = useSessionControls(api);
  const { reducedMotion, motion } = useReducedMotion();
  const scale = useFitScale(fit);
  const themeValue = useMemo(() => ({ tokens, motion }), [motion]);
  const style = useMemo(() => ({ ...themeStyle(tokens, dashboardMotion, reducedMotion), colorScheme: 'dark' }) as CSSProperties, [reducedMotion]);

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
  const devSwitch = api.devBuild && <DevModeSwitch api={api} />;

  return (
    <div
      ref={rootRef}
      className={`dash${fit ? ' dash-fit' : ''}`}
      data-testid="dashboard-root"
      data-motion={reducedMotion ? 'reduce' : 'full'}
      data-dashboard-view={view}
      data-scale={scale.toFixed(3)}
      style={style}
    >
      <DashboardThemeContext.Provider value={themeValue}>
        <div className="dash-stage" style={{ zoom: scale }}>
          {view === 'home' ? (
            <div key="home" className="dash-view home-view" data-testid="home-view">
              <header className="dash-topbar">
                <PetSettings ctl={ctl} />
                {devSwitch}
              </header>
              <div className="home">
                <div className="home-copy">
                  <div className="home-hero">
                    <div className="home-hero-text">
                      <span className="home-tag">
                        <SproutIcon />
                        {homeText.tag}
                      </span>
                      <Heading className="home-title">
                        <span className="home-title-line">{homeText.titleLead}</span>{' '}
                        <span className="home-title-line home-title-accent">{homeText.titleAccent}</span>
                      </Heading>
                    </div>
                    <div className="home-mark">
                      <span className="home-mark-halo" aria-hidden="true" />
                      <span className="home-mark-shadow" aria-hidden="true" />
                      <img className="home-mark-image" src={marimoSrc} alt={homeText.petAlt} />
                    </div>
                  </div>
                  <p className="home-description">{homeText.description.join(' ')}</p>
                  <StatusBlock ctl={ctl} />
                  {footer && <div className="home-actions">{footer}</div>}
                </div>
                <div className="home-grid">
                  <ModeCell ctl={ctl} />
                  <TodayCards api={api} data={today} week={week} />
                  <div className="home-grid-actions">
                    <button ref={openReportRef} type="button" className="pill-button primary open-report" data-testid="open-report" onClick={() => go('report')}>
                      {homeText.openReport}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div key="report" className="dash-view report-view" data-testid="report-view">
              <header className="dash-topbar">
                <button ref={backRef} type="button" className="small-pill back-home" data-testid="back-home" onClick={() => go('home')}>
                  {homeText.backHome}
                </button>
                <h2 className="report-view-title">{homeText.reportTitle}</h2>
                {devSwitch}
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
        </div>
      </DashboardThemeContext.Provider>
    </div>
  );
}
