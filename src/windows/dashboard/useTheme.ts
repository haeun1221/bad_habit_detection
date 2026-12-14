// 대시보드 톤 훅 (SPEC 8.3.1, NFR-22, task-08 검수 반영: 마리모 톤 하나만 — 다크/라이트 선택 없음).
// reduced motion(prefers-reduced-motion)과 창 맞춤 배율(1400×960 디자인 → 창 크기)을 구독한다.
// 루트(DashboardContent)가 한 번만 부르고, 하위 컴포넌트는 DashboardThemeContext로 토큰·모션을 받는다.
// settings.theme는 저장 형식 하위 호환 때문에 타입·저장에 남아 있지만 화면은 읽지 않는다.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { fitScale, motionFor, tokens, type DashboardMotion, type ThemeTokens } from './theme';

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** matchMedia 값과 change 구독 */
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export function useReducedMotion(): { reducedMotion: boolean; motion: DashboardMotion } {
  const reducedMotion = useMediaQuery(REDUCE_QUERY);
  const motion = useMemo(() => motionFor(reducedMotion), [reducedMotion]);
  return { reducedMotion, motion };
}

/** 창 안쪽 크기에 맞춘 배율. enabled가 아니면 1 (하네스는 디자인 크기 그대로) */
export function useFitScale(enabled: boolean): number {
  const read = () => (enabled ? fitScale(window.innerWidth, window.innerHeight) : 1);
  const [scale, setScale] = useState(read);
  useEffect(() => {
    if (!enabled) return;
    const onResize = () => setScale(fitScale(window.innerWidth, window.innerHeight));
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [enabled]);
  return scale;
}

/** 하위 컴포넌트가 받는 값: 토큰과 모션 */
export const DashboardThemeContext = createContext<{ tokens: ThemeTokens; motion: DashboardMotion }>({
  tokens,
  motion: motionFor(false),
});

export function useDashboardTheme() {
  return useContext(DashboardThemeContext);
}
