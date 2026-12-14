// 대시보드 톤 (SPEC 8.3.1, 11.4, NFR-22, task-08 검수 반영: 마리모 톤 목업 하나, 다크/라이트 없음):
// 목업 값, WCAG 대비, CSS 변수, 창 맞춤 배율, 대시보드 창 크기.
import { describe, expect, it } from 'vitest';
import { dashboardWindowOptions } from '../../electron/main/windowOptions';
import {
  chartColors,
  contrastRatio,
  dashboardDesign,
  dashboardFont,
  dashboardMotion,
  dashboardShape,
  dashboardSpacing,
  dashboardWindowSize,
  fitScale,
  motionFor,
  themeStyle,
  tokens,
  type ThemeTokens,
} from '../../src/windows/dashboard/theme';

const AA_TEXT = 4.5;
const AA_UI = 3;

type ColorKey = Exclude<keyof ThemeTokens, 'habit' | 'chartBar' | 'overlay'>;

/** 글자 / 바탕 (글자 4.5:1) */
const TEXT_PAIRS: [ColorKey, ColorKey][] = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['text', 'cell'],
  ['text', 'pill'],
  ['text', 'tag'],
  ['textDescription', 'bg'],
  ['textMuted', 'bg'],
  ['textMuted', 'surface'],
  ['textMuted', 'cell'],
  ['textSubtle', 'bg'],
  ['textSubtle', 'surface'],
  ['textSubtle', 'cell'],
  ['textSoft', 'pill'],
  ['textSoft', 'surface'],
  ['textPill', 'pill'],
  ['tagText', 'tag'],
  ['accent', 'bg'],
  ['accent', 'cell'],
  ['onAccent', 'accent'],
  ['onDanger', 'danger'],
  ['danger', 'pill'],
  ['danger', 'surface'],
  ['warnText', 'warnBg'],
  ['chartTick', 'cell'],
];
/** UI 요소 / 바탕 (3:1): 라디오 테두리, 상태 점, 포인트 */
const UI_PAIRS: [ColorKey, ColorKey][] = [
  ['radioOff', 'surface'],
  ['accent', 'surface'],
  ['accent', 'tag'],
  ['statusIdle', 'pill'],
  ['danger', 'pill'],
];

describe('목업 값 (docs/design/marimo-tone/Dashboard.dc.html)', () => {
  it('배경·글자·카드·칸·포인트·보조 글자·태그·알약·선택 칩', () => {
    expect(tokens).toMatchObject({
      bg: '#121613',
      text: '#EEF2EC',
      surface: '#1A201B',
      border: '#263027',
      cell: '#222A22',
      cellBorder: '#2E392E',
      accent: '#A6D785',
      onAccent: '#17230F',
      textMuted: '#A3ADA2',
      textSubtle: '#8E988D',
      textSoft: '#C9D2C6',
      textDescription: '#D6DED3',
      textPill: '#DDE5DA',
      tag: '#22301F',
      tagBorder: '#3A5233',
      tagText: '#BFE3A6',
      pill: '#1C231D',
      pillBorder: '#2A342B',
      chipSelectedBorder: '#4E6E43',
      statusIdle: '#7E877D',
      halo: '#1E2A1E',
      shadow: '#0B0E0B',
      chartGrid: '#2A342B',
      chartTick: '#8E988D',
    });
    expect(tokens.habit).toEqual({ chinRest: '#8FCB7A', nailBiting: '#E8C07D', lipBiting: '#F2A6A6' });
  });

  it('간격·모양·글자: 페이지 48/56, 카드 28·26/28, 칸 20·20/22, 알약 52, 제목 76·자간 -2, 횟수 40', () => {
    expect(dashboardSpacing).toMatchObject({ pageY: 48, pageX: 56, pageGap: 24, columnGap: 40, columnStack: 22, cardPadY: 26, cardPadX: 28, cellPadY: 20, cellPadX: 22 });
    expect(dashboardShape).toMatchObject({ cardRadius: 28, cellRadius: 20, buttonHeight: 52, leftColumn: 520, columns: 1249 });
    expect(dashboardFont).toMatchObject({ title: 76, titleTracking: -2, description: 19, button: 18, cardTitle: 18, hint: 15, small: 14, label: 16, count: 40 });
    expect(dashboardDesign).toMatchObject({ widthDip: 1400, heightDip: 960 });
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

describe('대비 (NFR-22): 단일 팔레트', () => {
  it.each(TEXT_PAIRS)('%s / %s ≥ 4.5', (a, b) => {
    expect(contrastRatio(tokens[a], tokens[b])).toBeGreaterThanOrEqual(AA_TEXT);
  });
  it.each(UI_PAIRS)('%s / %s ≥ 3', (a, b) => {
    expect(contrastRatio(tokens[a], tokens[b])).toBeGreaterThanOrEqual(AA_UI);
  });
  it('습관 색 3개 각각 / 카드·칸 ≥ 3', () => {
    for (const color of Object.values(tokens.habit)) {
      expect(contrastRatio(color, tokens.surface)).toBeGreaterThanOrEqual(AA_UI);
      expect(contrastRatio(color, tokens.cell)).toBeGreaterThanOrEqual(AA_UI);
    }
  });
  it('차트 막대 색: 흑백 계열(R=G=B 근처), 카드·칸 대비 ≥ 3, 서로 다름', () => {
    for (const color of Object.values(tokens.chartBar)) {
      const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
      expect(Math.max(...rgb) - Math.min(...rgb)).toBeLessThanOrEqual(16);
      expect(contrastRatio(color, tokens.surface)).toBeGreaterThanOrEqual(AA_UI);
      expect(contrastRatio(color, tokens.cell)).toBeGreaterThanOrEqual(AA_UI);
    }
    expect(new Set(Object.values(tokens.chartBar)).size).toBe(3);
  });
  it('습관 색 3개는 서로 다르다', () => {
    expect(new Set(Object.values(tokens.habit)).size).toBe(3);
  });
});

describe('fitScale (1400×960 디자인을 창에 통째로 맞춤)', () => {
  it('같은 비율이면 그 배율, 다르면 작은 쪽', () => {
    expect(fitScale(1400, 960)).toBe(1);
    expect(fitScale(700, 480)).toBe(0.5);
    expect(fitScale(1400, 480)).toBe(0.5);
    expect(fitScale(2800, 960)).toBe(1);
    expect(fitScale(2800, 1920)).toBe(2);
  });
  it('0이면 1 (아직 크기가 없을 때)', () => {
    expect(fitScale(0, 0)).toBe(1);
  });
});

describe('대시보드 창 크기 (workArea의 workAreaRatio 안, 1400:960)', () => {
  it('1536×816 작업 영역 → 높이 기준 약 694, 비율 1400:960', () => {
    const s = dashboardWindowSize({ width: 1536, height: 816 });
    expect(s.height).toBe(Math.round(816 * dashboardDesign.workAreaRatio));
    expect(s.width / s.height).toBeCloseTo(1400 / 960, 2);
    expect(s.width).toBeLessThanOrEqual(1536 * dashboardDesign.workAreaRatio);
  });
  it('넓은 화면(2560×1400) → 1400:960 비율로 workAreaRatio 안', () => {
    const s = dashboardWindowSize({ width: 2560, height: 1400 });
    expect(s.height).toBe(Math.round(1400 * dashboardDesign.workAreaRatio));
    expect(s.width / s.height).toBeCloseTo(1400 / 960, 2);
  });
  it('최소 크기 = 디자인 × 0.5, 창 옵션은 내용 크기 기준', () => {
    const s = dashboardWindowSize({ width: 600, height: 400 });
    expect(s).toMatchObject({ width: 700, height: 480, minWidth: 700, minHeight: 480 });
    const o = dashboardWindowOptions('preload.js', false, { width: 1536, height: 816 });
    expect(o).toMatchObject({ useContentSize: true, minWidth: 700, minHeight: 480, backgroundColor: tokens.bg });
  });
});

describe('themeStyle', () => {
  const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

  it('모든 색 토큰이 -- 변수로, 습관은 --habit-*', () => {
    const style = themeStyle(tokens, dashboardMotion, false);
    for (const [k, v] of Object.entries(tokens)) if (typeof v === 'string') expect(style[`--${kebab(k)}`]).toBe(v);
    for (const [habit, color] of Object.entries(tokens.habit)) expect(style[`--habit-${kebab(habit)}`]).toBe(color);
    expect(style['--motion-segment']).toBe(`${dashboardMotion.segmentMs}ms`);
  });

  it('간격 --space-*, 크기 --size-*, 글자 --font-*, 디자인 크기', () => {
    const style = themeStyle(tokens, dashboardMotion, false);
    for (const [k, v] of Object.entries(dashboardSpacing)) expect(style[`--space-${kebab(k)}`]).toBe(`${v}px`);
    for (const [k, v] of Object.entries(dashboardShape)) expect(style[`--size-${kebab(k)}`]).toBe(`${v}px`);
    for (const [k, v] of Object.entries(dashboardFont)) expect(style[`--font-${kebab(k)}`]).toBe(`${v}px`);
    expect(style['--design-width']).toBe('1400px');
    expect(style['--design-height']).toBe('960px');
  });

  it('차트: 격자·축 #2A342B, 축 글자 #8E988D, 막대 위 모서리', () => {
    const c = chartColors(tokens);
    expect(c.grid).toBe('#2A342B');
    expect(c.tick.fill).toBe('#8E988D');
    const r = dashboardShape.barRadius;
    expect(c.barRadius).toEqual([r, r, 0, 0]);
  });

  it('reduce면 --motion-* 가 모두 0ms (full이면 0이 아님)', () => {
    const full = themeStyle(tokens, dashboardMotion, false);
    const reduce = themeStyle(tokens, dashboardMotion, true);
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

describe('대시보드 기본 창 크기 (사용자 검수 스크린샷 기준)', () => {
  it('작업 영역 1707×1019 DIP → 내용 약 930×640', () => {
    const s = dashboardWindowSize({ width: 1707, height: 1019 });
    expect(s.width).toBeGreaterThanOrEqual(900);
    expect(s.width).toBeLessThanOrEqual(960);
    expect(s.height).toBeGreaterThanOrEqual(610);
    expect(s.height).toBeLessThanOrEqual(660);
  });
});
