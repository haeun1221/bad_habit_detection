// 해결 방법 제안 (SPEC 8.3 5번, SPEC 10장, FR-17, FR-18, DEC-013, DEC-025, task-07).
// 리포트 아래. 기간 탭(오늘/최근 7일)과 같은 기간의 세션으로 상위 습관(최대 2개)의 제안을 보인다. 면책 문구는 항상 표시.
// DOM: data-testid="advice" data-range, data-state="loading|empty|ready", data-count(제안 습관 수).
//      습관마다 data-testid="advice-<habit>" data-personalized="true|false". 면책 data-testid="disclaimer".
import { adviceText, disclaimer, habitName } from '../../content/advice';
import { buildAdvice, type ReportRange } from '../../report/index';
import type { ReportData } from './useReport';
import { useDashboardTheme } from './useTheme';

export function AdvicePanel({ range, data }: { range: ReportRange; data: ReportData | null }) {
  const { tokens } = useDashboardTheme();
  const items = data ? buildAdvice(data.sessions, range, data.now) : [];
  const state = data === null ? 'loading' : items.length === 0 ? 'empty' : 'ready';
  return (
    <section className="advice" data-testid="advice" data-range={range} data-state={state} data-count={items.length} aria-label={adviceText.heading}>
      <h2>{adviceText.heading}</h2>
      {state === 'empty' && <p className="advice-empty">{adviceText.noHabits}</p>}
      {items.map((item) => (
        <article key={item.habit} className="advice-item" data-testid={`advice-${item.habit}`} data-personalized={item.personalized}>
          <h3>
            <span className="habit-dot" style={{ background: tokens.habit[item.habit] }} />
            {habitName[item.habit]}
          </h3>
          {item.personalized && (
            <>
              <h4>{adviceText.customHeading}</h4>
              <ul className="advice-custom" data-testid="advice-custom">
                {item.custom.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          )}
          <h4>{adviceText.generalHeading}</h4>
          <ul className="advice-general" data-testid="advice-general">
            {item.general.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {item.moreData && (
            <p className="advice-more" data-testid="advice-more">
              {item.moreData}
            </p>
          )}
        </article>
      ))}
      <p className="disclaimer" data-testid="disclaimer">
        {disclaimer}
      </p>
    </section>
  );
}
