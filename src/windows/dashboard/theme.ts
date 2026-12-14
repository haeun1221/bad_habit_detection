// 대시보드 테마 토큰·모션 값 (SPEC 8.3.1, FR-22, NFR-22, DEC-061, DEC-062, task-08).
// 대시보드의 색과 모션 시간은 이 파일에만 둔다(판정·동작값이 아니므로 thresholds.ts가 아님, SPEC 5장 예외).
// DOM·React를 import하지 않는 데이터와 순수 함수다(unit 테스트, 메인 프로세스에서도 읽을 수 있게).
// 다크는 참고 키트(docs/design/dashboard-reference.md)의 근사값, 라이트는 연두를 면으로만 쓰고 글자 강조는 올리브.
import type { Habit, ThemePreference } from '../../shared/types';

export type ThemeName = 'dark' | 'light';

export interface ThemeTokens {
  /** 페이지 배경 */
  bg: string;
  /** 카드 */
  surface: string;
  /** 카드 안 요소(표 머리, 세그먼트 바탕, 칩, 세션 칩) */
  surface2: string;
  /** 필요한 곳의 1px 선(표 줄, 모달 카드) */
  border: string;
  /** 본문·제목 */
  text: string;
  /** 보조 문구, 표 머리, 축 글자 */
  textMuted: string;
  /** 연두 면(선택 세그먼트, 칩 채움, running 알약, 시작 버튼). 글자색으로 쓰지 않는다 */
  accent: string;
  /** accent 면 위 글자 */
  onAccent: string;
  /** 글자 강조(오늘 현황 숫자 등) */
  accentText: string;
  /** 선택 상태 테두리, 포커스 링 */
  accentBorder: string;
  /** 정지·삭제 확인 버튼 면 */
  danger: string;
  /** danger 면 위 글자 */
  onDanger: string;
  /** "기록 전체 삭제" 같은 글자 버튼, 경고 글자 */
  dangerText: string;
  /** 얼굴 미인식·녹화 안내 바탕 / 글자 */
  warnBg: string;
  warnText: string;
  /** 모달 딤 */
  overlay: string;
  /** 차트 격자선 */
  chartGrid: string;
  /** 습관 색(차트 막대, 점) */
  habit: Record<Habit, string>;
}

/** 유일한 색 정의 (SPEC 8.3.1 토큰 표) */
export const themeTokens: Record<ThemeName, ThemeTokens> = {
  dark: {
    bg: '#111113',
    surface: '#1C1C1F',
    surface2: '#2A2A2E',
    border: '#3A3A3F',
    text: '#F2F2F2',
    textMuted: '#A0A0A6',
    accent: '#C8F06A',
    onAccent: '#111113',
    accentText: '#C8F06A',
    accentBorder: '#C8F06A',
    danger: '#FF6B5A',
    onDanger: '#111113',
    dangerText: '#FF8A7A',
    warnBg: '#3A3016',
    warnText: '#F5D48A',
    overlay: 'rgba(0, 0, 0, 0.6)',
    chartGrid: '#3A3A3F',
    habit: { chinRest: '#F2B84B', nailBiting: '#6FA0F0', lipBiting: '#F07A93' },
  },
  light: {
    bg: '#F5F6F2',
    surface: '#FFFFFF',
    surface2: '#ECEEE8',
    border: '#D9DCD3',
    text: '#16161A',
    textMuted: '#5C5F57',
    accent: '#C8F06A',
    onAccent: '#16161A',
    accentText: '#4F6B00',
    accentBorder: '#4F6B00',
    danger: '#B3412F',
    onDanger: '#FFFFFF',
    dangerText: '#B3412F',
    warnBg: '#FFF3D6',
    warnText: '#7A4B00',
    overlay: 'rgba(22, 22, 26, 0.4)',
    chartGrid: '#D9DCD3',
    habit: { chinRest: '#B7791F', nailBiting: '#3D6DB8', lipBiting: '#B8475F' },
  },
};

/** 모션 값 (SPEC 8.3.1 모션 표, B1~B3만. ms, 거리는 DIP) */
export const dashboardMotion = {
  /** B1 세그먼트 선택 배경(thumb) 이동 */
  segmentMs: 350,
  /** B2 모달: 딤 페이드 + 카드가 아래에서 올라오며 페이드인 */
  modalMs: 300,
  modalRiseDip: 12,
  /** B3 토스트: 올라옴 → 유지 → 페이드아웃 후 제거 */
  toastInMs: 350,
  toastHoldMs: 2000,
  toastOutMs: 250,
} as const;

export type DashboardMotion = { readonly [K in keyof typeof dashboardMotion]: number };

/** 실제로 쓰는 모션 값. reduce면 움직임 시간만 0이고, 토스트 유지 시간과 거리는 그대로(보였다가 사라지는 것은 같다) */
export function motionFor(reduced: boolean, motion: DashboardMotion = dashboardMotion): DashboardMotion {
  if (!reduced) return motion;
  return { ...motion, segmentMs: 0, modalMs: 0, toastInMs: 0, toastOutMs: 0 };
}

/** 'system'이면 OS 다크 여부, 아니면 고른 값 그대로 */
export function resolveTheme(pref: ThemePreference, systemDark: boolean): ThemeName {
  if (pref === 'system') return systemDark ? 'dark' : 'light';
  return pref;
}

const HEX_COLOR = /^#([0-9a-f]{6})$/i;
const CHANNEL_MAX = 255;
const RGB_CHANNELS = 3;
const HEX_PER_CHANNEL = 2;
const HEX_RADIX = 16;
// WCAG 2.x 상대 휘도 (https://www.w3.org/TR/WCAG21/#dfn-relative-luminance)
const SRGB_LINEAR_LIMIT = 0.03928;
const SRGB_LINEAR_DIVISOR = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_SCALE = 1.055;
const SRGB_GAMMA = 2.4;
const LUMA = [0.2126, 0.7152, 0.0722] as const;
const CONTRAST_FLARE = 0.05;

function relativeLuminance(hex: string): number {
  const m = HEX_COLOR.exec(hex);
  if (!m) throw new Error(`contrastRatio: #RRGGBB만 받는다 (${hex})`);
  const digits = m[1]!;
  let sum = 0;
  for (let i = 0; i < RGB_CHANNELS; i++) {
    const c = parseInt(digits.slice(i * HEX_PER_CHANNEL, (i + 1) * HEX_PER_CHANNEL), HEX_RADIX) / CHANNEL_MAX;
    const lin = c <= SRGB_LINEAR_LIMIT ? c / SRGB_LINEAR_DIVISOR : ((c + SRGB_OFFSET) / SRGB_SCALE) ** SRGB_GAMMA;
    sum += LUMA[i]! * lin;
  }
  return sum;
}

/** WCAG 대비 비율 (1~21). `#RRGGBB`만 */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + CONTRAST_FLARE) / (Math.min(la, lb) + CONTRAST_FLARE);
}

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const ms = (v: number) => `${v}ms`;
const dip = (v: number) => `${v}px`;

/**
 * 토큰·모션 → 루트 인라인 style의 CSS 변수. 색은 `--<kebab 이름>`(습관은 `--habit-<kebab>`),
 * 모션 시간은 `--motion-*`(ms, reduce면 모두 0ms), 거리는 `--modal-rise`.
 */
export function themeStyle(tokens: ThemeTokens, motion: DashboardMotion, reduced: boolean): Record<string, string> {
  const style: Record<string, string> = {};
  for (const [name, value] of Object.entries(tokens)) {
    if (typeof value === 'string') style[`--${kebab(name)}`] = value;
  }
  for (const [habit, value] of Object.entries(tokens.habit)) style[`--habit-${kebab(habit)}`] = value;
  const m = motionFor(reduced, motion);
  style['--motion-segment'] = ms(m.segmentMs);
  style['--motion-modal'] = ms(m.modalMs);
  style['--motion-toast-in'] = ms(m.toastInMs);
  style['--motion-toast-out'] = ms(m.toastOutMs);
  style['--modal-rise'] = dip(m.modalRiseDip);
  return style;
}

/** Recharts용 색 props (SVG 속성에는 var()를 쓸 수 없어 토큰 값을 직접 넘긴다, SPEC 8.3.1) */
export function chartColors(tokens: ThemeTokens) {
  return {
    grid: tokens.chartGrid,
    axis: tokens.border,
    tick: { fill: tokens.textMuted },
    tooltip: {
      contentStyle: { backgroundColor: tokens.surface2, borderColor: tokens.border, color: tokens.text },
      labelStyle: { color: tokens.text },
      itemStyle: { color: tokens.text },
      cursor: { fill: tokens.surface2 },
    },
    legendLabel: { color: tokens.text },
  };
}
