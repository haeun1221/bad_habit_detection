// 대시보드 테마 훅 (SPEC 8.3.1, FR-22, NFR-22, DEC-061, task-08).
// 테마 선택(settings.theme) + 시스템 다크 여부(prefers-color-scheme) + reduced motion(prefers-reduced-motion)을 구독한다.
// settings.theme 'system'은 "아직 고르지 않음"이다: OS 설정을 따르고, OS 모드가 바뀌면 따라간다. 사용자가 고르면 'dark'/'light'를 저장한다.
// 루트(DashboardContent)가 한 번만 부르고, 하위 컴포넌트는 DashboardThemeContext로 토큰·모션을 받는다(구독을 늘리지 않는다).
// 저장은 기존 settings:set. 화면 값은 SessionControls의 update와 같은 규칙: 낙관 반영 → 응답·settings:changed로 확정,
// 요청 번호로 늦게 온 이전 응답 무시, 실패하면 settings:get으로 되돌린다. 설정을 읽기 전 첫 그림은 'system' 기준.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Api } from '../../shared/api';
import type { ThemePreference } from '../../shared/types';
import { motionFor, resolveTheme, themeTokens, type DashboardMotion, type ThemeName, type ThemeTokens } from './theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';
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

export interface DashboardTheme {
  pref: ThemePreference;
  setPref(pref: ThemePreference): void;
  theme: ThemeName;
  tokens: ThemeTokens;
  reducedMotion: boolean;
  /** reduce면 움직임 시간이 0인 모션 값 (토스트 타이머 등 JS가 읽는다) */
  motion: DashboardMotion;
}

export function useTheme(api: Api): DashboardTheme {
  const [pref, setPrefState] = useState<ThemePreference>('system');
  const systemDark = useMediaQuery(DARK_QUERY);
  const reducedMotion = useMediaQuery(REDUCE_QUERY);
  // settings:changed가 get 응답보다 먼저 왔으면 get 응답으로 덮지 않는다
  const changedSeen = useRef(false);
  // 마지막으로 보낸 settings:set 번호
  const requestSeq = useRef(0);

  useEffect(() => {
    let alive = true;
    const off = api.settings.onChanged((s) => {
      changedSeen.current = true;
      setPrefState(s.theme);
    });
    void api.settings.get().then((s) => {
      if (alive && !changedSeen.current) setPrefState(s.theme);
    });
    return () => {
      alive = false;
      off();
    };
  }, [api]);

  const setPref = useCallback(
    (next: ThemePreference) => {
      const seq = ++requestSeq.current;
      setPrefState(next);
      api.settings.set({ theme: next }).then(
        (s) => {
          if (seq === requestSeq.current) setPrefState(s.theme);
        },
        () => {
          if (seq === requestSeq.current) void api.settings.get().then((s) => setPrefState(s.theme));
        },
      );
    },
    [api],
  );

  const theme = resolveTheme(pref, systemDark);
  const motion = useMemo(() => motionFor(reducedMotion), [reducedMotion]);
  return { pref, setPref, theme, tokens: themeTokens[theme], reducedMotion, motion };
}

/** 하위 컴포넌트가 받는 값: 지금 테마의 토큰과 모션 */
export const DashboardThemeContext = createContext<{ tokens: ThemeTokens; motion: DashboardMotion }>({
  tokens: themeTokens.light,
  motion: motionFor(false),
});

export function useDashboardTheme() {
  return useContext(DashboardThemeContext);
}
