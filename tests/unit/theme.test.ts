// 대시보드 테마 (SPEC 8.3.1, 11.4, FR-22, NFR-22, DEC-061, task-08): resolveTheme, WCAG 대비, CSS 변수.
import { describe, expect, it } from 'vitest';
import { chartColors, contrastRatio, dashboardHome, dashboardMotion, dashboardShape, dashboardSpacing, fluidDip, motionFor, resolveTheme, themeStyle, themeTokens, type ThemeName, type ThemeTokens } from '../../src/windows/dashboard/theme';
import type { ThemePreference } from '../../src/shared/types';

const THEMES: ThemeName[] = ['dark', 'light'];
const AA_TEXT = 4.5;
const AA_UI = 3;

type ColorKey = Exclude<keyof ThemeTokens, 'habit'>;

const MIN_HUE_GAP = 45;
/** '#RRGGBB' → HSL 색상각(0~360) */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const hueDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** SPEC 8.3.1 대비 표 */
const TEXT_PAIRS: [ColorKey, ColorKey][] = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['text', 'surface2'],
  ['textMuted', 'surface'],
  ['textMuted', 'bg'],
  ['textMuted2', 'surface'],
  ['textMuted2', 'surface2'],
  // 기본 화면 칸(card) 위 글자: 칸 라벨·감지 모드 문구·오늘 횟수·감지 안 함
  ['text', 'card'],
  ['textMuted', 'card'],
  ['textMuted2', 'card'],
  ['accentText', 'card'],
  ['text', 'surface2'],
  ['accentText', 'bg'],
  ['accentText', 'surface'],
  ['accentText', 'surface2'],
  ['onAccent', 'accent'],
  ['onDanger', 'danger'],
  ['dangerText', 'surface'],
  ['warnText', 'warnBg'],
];
const UI_PAIRS: [ColorKey, ColorKey][] = [
  ['accentBorder', 'bg'],
  ['accentBorder', 'surface'],
];

describe('다크 = 키트 실측값 (docs/design/dashboard-reference.md)', () => {
  it('bg·카드·카드 안 요소·line·lime·ink·text·sub', () => {
    const t = themeTokens.dark;
    expect(t).toMatchObject({
      bg: '#111113',
      surface: '#232327',
      card: '#1C1C1F',
      surface2: '#3A3A42',
      border: '#4C4C55',
      accent: '#CCF074',
      onAccent: '#15210A',
      text: '#FAFAFA',
      textMuted: '#A1A1AA',
      overlay: 'rgba(0, 0, 0, 0.55)',
    });
  });
});

describe('라이트: 키트의 연두·ink 중심', () => {
  it('연두 면은 다크와 같은 #CCF074, 그 위 글자와 본문은 ink #15210A, 카드는 흰색', () => {
    const t = themeTokens.light;
    expect(t.accent).toBe(themeTokens.dark.accent);
    expect(t.onAccent).toBe('#15210A');
    expect(t.text).toBe('#15210A');
    expect(t.surface).toBe('#FFFFFF');
  });
});

describe('resolveTheme (system = 아직 고르지 않음 → OS를 따름)', () => {
  const cases: [ThemePreference, boolean, ThemeName][] = [
    ['system', true, 'dark'],
    ['system', false, 'light'],
    ['dark', true, 'dark'],
    ['dark', false, 'dark'],
    ['light', true, 'light'],
    ['light', false, 'light'],
  ];
  it.each(cases)('pref=%s, systemDark=%s → %s', (pref, systemDark, want) => {
    expect(resolveTheme(pref, systemDark)).toBe(want);
  });
});

describe('contrastRatio', () => {
  it('검정/흰색 = 21, 같은 색 = 1, 순서 무관', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#C8F06A', '#C8F06A')).toBe(1);
  });
  it('#RRGGBB가 아니면 오류', () => {
    expect(() => contrastRatio('rgba(0, 0, 0, 0.6)', '#FFFFFF')).toThrow();
  });
});

describe.each(THEMES)('대비 (NFR-22): %s', (name) => {
  const t = themeTokens[name];
  it.each(TEXT_PAIRS)('%s / %s ≥ 4.5', (a, b) => {
    expect(contrastRatio(t[a], t[b])).toBeGreaterThanOrEqual(AA_TEXT);
  });
  it.each(UI_PAIRS)('%s / %s ≥ 3', (a, b) => {
    expect(contrastRatio(t[a], t[b])).toBeGreaterThanOrEqual(AA_UI);
  });
  it('습관 색 3개 각각 / surface(리포트 카드)·card(기본 화면 칸) ≥ 3', () => {
    for (const color of Object.values(t.habit)) {
      expect(contrastRatio(color, t.surface)).toBeGreaterThanOrEqual(AA_UI);
      expect(contrastRatio(color, t.card)).toBeGreaterThanOrEqual(AA_UI);
    }
  });
  it('습관 색 3개는 서로 구분된다: 색상각 45° 이상 차이, 연두(accent)와도 45° 이상', () => {
    const hues = Object.values(t.habit).map(hue);
    for (let i = 0; i < hues.length; i++) {
      expect(hueDistance(hues[i]!, hue(t.accent))).toBeGreaterThanOrEqual(MIN_HUE_GAP);
      for (let j = i + 1; j < hues.length; j++) expect(hueDistance(hues[i]!, hues[j]!)).toBeGreaterThanOrEqual(MIN_HUE_GAP);
    }
  });
});

describe('라이트: 연두는 면으로만', () => {
  const t = themeTokens.light;
  it('accentText ≠ accent, accent는 흰 카드 위 글자로 못 쓴다(대비 < 3)', () => {
    expect(t.accentText).not.toBe(t.accent);
    expect(contrastRatio(t.accent, t.surface)).toBeLessThan(AA_UI);
  });
});

describe('themeStyle', () => {
  const colorKeys = (t: ThemeTokens) => Object.keys(t).filter((k) => k !== 'habit');
  const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

  it.each(THEMES)('%s: 모든 토큰이 -- 변수로 나온다', (name) => {
    const t = themeTokens[name];
    const style = themeStyle(t, dashboardMotion, false);
    for (const k of colorKeys(t)) expect(style[`--${kebab(k)}`]).toBe(t[k as ColorKey]);
    for (const [habit, color] of Object.entries(t.habit)) expect(style[`--habit-${kebab(habit)}`]).toBe(color);
    expect(style['--motion-segment']).toBe(`${dashboardMotion.segmentMs}ms`);
  });

  it('토스트 거리·차트 막대 모서리도 theme.ts 값에서 나온다', () => {
    const style = themeStyle(themeTokens.dark, dashboardMotion, true);
    expect(style['--toast-bottom']).toBe(`${dashboardShape.toastBottomDip}px`);
    expect(style['--toast-rise']).toBe(`${dashboardMotion.toastRiseDip}px`);
    expect(style['--modal-rise']).toBe(`${dashboardMotion.modalRiseDip}px`);
    const r = dashboardShape.barRadiusDip;
    expect(chartColors(themeTokens.light).barRadius).toEqual([r, r, 0, 0]);
  });

  it('간격은 dashboardSpacing에서 --space-* 변수로 나오고, 세그먼트 트랙은 thumb + 안쪽×2 (키트 34 = 28 + 3×2)', () => {
    const style = themeStyle(themeTokens.dark, dashboardMotion, false);
    for (const [k, v] of Object.entries(dashboardSpacing)) expect(style[`--space-${kebab(k)}`]).toBe(`${v}px`);
    expect(dashboardSpacing.segmentItem + 2 * dashboardSpacing.segmentPad).toBe(34);
  });

  it('기본 화면: Cover 값 × 0.5 (패딩 60/50, 열 간격 40, 요소 간격 14, 제목 46/행간 1.18), 창이 좁아지면 비율대로 줄어드는 clamp', () => {
    expect(dashboardSpacing).toMatchObject({ homePadLeft: 60, homePadRight: 50, homeColumnGap: 40, homeCopyGap: 14 });
    expect(dashboardHome.titleSizeDip).toBe(46);
    expect(fluidDip(60)).toBe('clamp(30px, 6.25vw, 60px)');
    const style = themeStyle(themeTokens.light, dashboardMotion, false);
    expect(style['--fluid-home-pad-left']).toBe(fluidDip(dashboardSpacing.homePadLeft));
    expect(style['--fluid-home-pad-right']).toBe(fluidDip(dashboardSpacing.homePadRight));
    expect(style['--fluid-home-column-gap']).toBe(fluidDip(dashboardSpacing.homeColumnGap));
    expect(style['--home-title-size']).toBe(fluidDip(dashboardHome.titleSizeDip));
    expect(style['--home-title-line-height']).toBe('1.18');
    expect(style['--card']).toBe(themeTokens.light.card);
  });

  it('reduce면 --motion-* 가 모두 0ms (full이면 0이 아님)', () => {
    const full = themeStyle(themeTokens.dark, dashboardMotion, false);
    const reduce = themeStyle(themeTokens.dark, dashboardMotion, true);
    const motionKeys = Object.keys(reduce).filter((k) => k.startsWith('--motion-'));
    expect(motionKeys.length).toBeGreaterThan(0);
    for (const k of motionKeys) {
      expect(reduce[k]).toBe('0ms');
      expect(full[k]).not.toBe('0ms');
    }
  });

  it('motionFor(reduce): 토스트 유지 시간은 그대로(보였다가 사라짐)', () => {
    expect(motionFor(true).toastHoldMs).toBe(dashboardMotion.toastHoldMs);
    expect(motionFor(true).toastInMs).toBe(0);
    expect(motionFor(false)).toBe(dashboardMotion);
  });
});
