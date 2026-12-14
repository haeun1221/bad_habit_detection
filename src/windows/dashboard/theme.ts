// 대시보드 테마 토큰·모션 값 (SPEC 8.3.1, FR-22, NFR-22, DEC-061, DEC-062, task-08).
// 대시보드의 색과 모션 시간은 이 파일에만 둔다(판정·동작값이 아니므로 thresholds.ts가 아님, SPEC 5장 예외).
// DOM·React를 import하지 않는 데이터와 순수 함수다(unit 테스트, 메인 프로세스에서도 읽을 수 있게).
// 다크는 참고 키트 실측값(docs/design/dashboard-reference.md "실측값" 절) 그대로, 라이트는 키트의 연두 #CCF074·ink #15210A를
// 중심으로 만든 밝은 버전(연두는 면으로만, 글자 강조는 진한 올리브).
import type { Habit, ThemePreference } from '../../shared/types';

export type ThemeName = 'dark' | 'light';

export interface ThemeTokens {
  /** 페이지 배경 */
  bg: string;
  /** 카드 */
  surface: string;
  /** 기본 화면 칸(Cell) 배경 (Figma Cover color/card). 칸에는 테두리가 없다 */
  card: string;
  /** 카드 안 요소(표 머리, 세그먼트 트랙, 칩, 세션 칩, 모달 카드) */
  surface2: string;
  /** 카드 테두리(2.5px), 모달 카드 테두리, 차트 축 (카드 안 요소에는 테두리를 쓰지 않는다) */
  border: string;
  /** 본문·제목 */
  text: string;
  /** 보조 문구, 축 글자 (카드·배경 위) */
  textMuted: string;
  /** surface2 위 보조 글자(비선택 세그먼트 라벨, 표 머리, 오늘 현황 이름). 다크의 실측 sub(#A1A1AA)는 surface2 위 4.4라 조금 밝힌다 */
  textMuted2: string;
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
    surface: '#232327',
    card: '#1C1C1F',
    surface2: '#3A3A42',
    border: '#4C4C55',
    text: '#FAFAFA',
    textMuted: '#A1A1AA',
    textMuted2: '#A8A8B0',
    accent: '#CCF074',
    onAccent: '#15210A',
    accentText: '#CCF074',
    accentBorder: '#CCF074',
    danger: '#FF6B5A',
    onDanger: '#111113',
    dangerText: '#FF8A7A',
    warnBg: '#3A3016',
    warnText: '#F5D48A',
    overlay: 'rgba(0, 0, 0, 0.55)',
    chartGrid: '#4C4C55',
    // 연두(#CCF074, 색상각 약 78°)와 어울리게 초록 쪽에서 파랑·보라로 이어지는 민트(158°)·하늘(209°)·라일락(259°).
    // 연두는 선택·활성 표시라 습관 색으로 쓰지 않는다. 세 색은 색상각이 45° 넘게 떨어지고 밝기도 다르다(민트 > 라일락 > 하늘)
    habit: { chinRest: '#86E5C2', nailBiting: '#4A9BE6', lipBiting: '#C3A8FF' },
  },
  light: {
    bg: '#F4F6EC',
    surface: '#FFFFFF',
    card: '#FFFFFF',
    surface2: '#EDF1E0',
    border: '#DDE2CF',
    text: '#15210A',
    textMuted: '#5B6150',
    textMuted2: '#5B6150',
    accent: '#CCF074',
    onAccent: '#15210A',
    accentText: '#4A6A12',
    accentBorder: '#4A6A12',
    danger: '#B3412F',
    onDanger: '#FFFFFF',
    dangerText: '#B3412F',
    warnBg: '#FBF0D2',
    warnText: '#6E4A00',
    overlay: 'rgba(21, 33, 10, 0.55)',
    chartGrid: '#D3D9C2',
    // 다크와 같은 색상 계열을 흰 카드 위 3:1 이상이 되게 어둡게
    habit: { chinRest: '#1A7F60', nailBiting: '#2563B0', lipBiting: '#A06CE0' },
  },
};

/** 모양 값 (DIP). 모서리 반지름 등 나머지는 dashboard.css. 차트 막대는 SVG 속성이라 여기서 Recharts에 넘긴다 */
export const dashboardShape = {
  /** 차트 막대 위쪽 모서리 반지름 (키트 실측 4) */
  barRadiusDip: 4,
  /** 토스트: 화면 아래에서 떨어진 거리 */
  toastBottomDip: 24,
} as const;

/**
 * 간격 값 (DIP). 키트 실측(카드 안 패딩 24, 요소 간격 24, 세그먼트 트랙 안쪽 3·thumb 28, 모달 14~16,
 * 페이지 80·카드 사이 64는 문서 페이지 기준이라 960 DIP 창에 맞게 축소)을 4의 배수 단위로 정리했다.
 * themeStyle이 `--space-<kebab>` CSS 변수로 내보내고 dashboard.css는 이 변수만 쓴다.
 */
export const dashboardSpacing = {
  /** 페이지(창) 안쪽 여백 */
  page: 32,
  /** 카드 사이 */
  cardGap: 24,
  /** 카드 안 패딩 (키트 24) */
  cardPad: 24,
  /** 카드 안 큰 덩어리 사이(표 → 차트 → 세션 목록) (키트 요소 간격 24) */
  section: 24,
  /** 카드 제목 → 내용 */
  heading: 16,
  /** 같은 종류 항목 사이(오늘 현황 칸, 해결 방법 항목, 상태 줄) */
  item: 12,
  /** 작은 항목 사이(칩, 세션 목록, 버튼 묶음), 소제목 → 목록 */
  tight: 8,
  /** 이름 ↔ 숫자 같은 아주 가까운 줄 */
  micro: 4,
  /** 칸 안쪽 패딩(오늘 현황 칸, 해결 방법 항목, 표 칸 가로) */
  inset: 16,
  /** 세그먼트 트랙 안쪽 (키트 3, 트랙 34 = thumb 28 + 3×2) */
  segmentPad: 3,
  /** 세그먼트 thumb·칸 높이 (키트 28) */
  segmentItem: 28,
  /** 버튼 높이 (모서리 8에 맞춘 일반 버튼) */
  control: 32,
  /** 버튼 가로 패딩 */
  controlPadX: 16,
  /** 작은 알약(칩, 세션 목록, 상태 알약) 높이 */
  pill: 28,
  /** 작은 알약 가로 패딩 */
  pillPadX: 12,
  /** 모달 카드 안 패딩·요소 간격 (키트 14~16) */
  modal: 16,
  // ---- 기본 화면 (Figma Cover 실측 × 약 0.5, docs/design/dashboard-reference.md "Cover 레이아웃 실측") ----
  /** 페이지 왼쪽 패딩 (Cover 120) */
  homePadLeft: 60,
  /** 페이지 오른쪽 패딩 (Cover 100) */
  homePadRight: 50,
  /** 두 열 사이 (Cover 80) */
  homeColumnGap: 40,
  /** 왼쪽 열 요소 사이 (Cover 28) */
  homeCopyGap: 14,
  /** 왼쪽 열이 이보다 좁아지면 두 열이 세로로 쌓인다 */
  homeCopyMin: 240,
  /** 오른쪽 칸 그리드가 이보다 좁아지면 두 열이 세로로 쌓인다 */
  homeGridMin: 320,
  /** 연두 태그 패딩 상하 / 좌우 (Cover 8 / 18 비율, 글자 12에 맞춤) */
  tagPadY: 5,
  tagPadX: 11,
  /** 칸 사이 (Cover 14 × 0.5 → 4 단위) */
  cellGap: 8,
  /** 칸 안 세로 간격 (Cover 10) */
  cellInner: 10,
  /** 칸 안쪽 패딩 */
  cellPad: 16,
  /** 칸 라벨 안 간격 (Cover 6) */
  labelGap: 6,
  // ---- 개발 모드 토글 스위치 (트랙 + 손잡이, 모서리 999). 색: 꺼짐 트랙 surface2·손잡이 textMuted2, 켜짐 트랙 accent·손잡이 onAccent ----
  /** 트랙 너비 */
  switchWidth: 36,
  /** 트랙 높이 */
  switchHeight: 20,
  /** 손잡이 지름 */
  switchKnob: 14,
  /** 트랙 안쪽 (손잡이와 트랙 가장자리 사이, (20 - 14) / 2) */
  switchPad: 3,
} as const;

/**
 * 기본 화면에서 창 폭을 따라 비율대로 줄어드는 값. 앱 창 기준 폭(960 DIP)에서 최대값이고,
 * 좁아지면 같은 비율(vw)로 줄다가 minScale에서 멈춘다. themeStyle이 `--fluid-<kebab>`으로 내보낸다.
 */
export const dashboardHome = {
  /** 앱 대시보드 창 기준 폭 (DIP) */
  designWidthDip: 960,
  /** 가장 작게 줄었을 때 비율 */
  minScale: 0.5,
  /** 큰 제목 글자 크기 (Cover 92 × 0.5, 굵기 800) */
  titleSizeDip: 46,
  /** 큰 제목 행간 (Cover 118%) */
  titleLineHeight: 1.18,
  /** 창 폭을 따라 줄어드는 dashboardSpacing 키 */
  fluidSpacing: ['homePadLeft', 'homePadRight', 'homeColumnGap'] as const,
} as const;

const PERCENT = 100;
const VW_DIGITS = 4;
/** 창 폭을 따라 줄어드는 길이: clamp(최소, vw, 최대) */
export function fluidDip(value: number, home: typeof dashboardHome = dashboardHome): string {
  const vw = Number(((value / home.designWidthDip) * PERCENT).toFixed(VW_DIGITS));
  return `clamp(${value * home.minScale}px, ${vw}vw, ${value}px)`;
}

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
  /** 토스트가 올라오는 거리 (DIP) */
  toastRiseDip: 16,
  /** 기본 화면 ↔ 리포트 화면 전환: 새 화면이 아래에서 올라오며 페이드인 */
  viewMs: 200,
  viewRiseDip: 8,
  /** 개발 모드 토글 스위치 손잡이 이동 */
  switchMs: 200,
} as const;

export type DashboardMotion = { readonly [K in keyof typeof dashboardMotion]: number };

/** 실제로 쓰는 모션 값. reduce면 움직임 시간만 0이고, 토스트 유지 시간과 거리는 그대로(보였다가 사라지는 것은 같다) */
export function motionFor(reduced: boolean, motion: DashboardMotion = dashboardMotion): DashboardMotion {
  if (!reduced) return motion;
  return { ...motion, segmentMs: 0, modalMs: 0, toastInMs: 0, toastOutMs: 0, viewMs: 0, switchMs: 0 };
}

/** 'system'(아직 고르지 않음)이면 OS 다크 여부를 따르고, 고른 값('dark'/'light')이면 그대로 */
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
 * 모션 시간은 `--motion-*`(ms, reduce면 모두 0ms), 거리는 `--modal-rise`·`--toast-rise`·`--toast-bottom`,
 * 간격은 `--space-<kebab>`(dashboardSpacing), 기본 화면에서 창 폭을 따라 줄어드는 값은 `--fluid-<kebab>`·`--home-title-*`,
 * 화면 전환은 `--motion-view`·`--view-rise`.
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
  style['--motion-view'] = ms(m.viewMs);
  style['--motion-switch'] = ms(m.switchMs);
  style['--view-rise'] = dip(m.viewRiseDip);
  style['--modal-rise'] = dip(m.modalRiseDip);
  style['--toast-rise'] = dip(m.toastRiseDip);
  style['--toast-bottom'] = dip(dashboardShape.toastBottomDip);
  for (const [name, value] of Object.entries(dashboardSpacing)) style[`--space-${kebab(name)}`] = dip(value);
  for (const name of dashboardHome.fluidSpacing) style[`--fluid-${kebab(name)}`] = fluidDip(dashboardSpacing[name]);
  style['--home-title-size'] = fluidDip(dashboardHome.titleSizeDip);
  style['--home-title-line-height'] = String(dashboardHome.titleLineHeight);
  return style;
}

/** Recharts용 색 props (SVG 속성에는 var()를 쓸 수 없어 토큰 값을 직접 넘긴다, SPEC 8.3.1) */
export function chartColors(tokens: ThemeTokens) {
  return {
    grid: tokens.chartGrid,
    axis: tokens.border,
    tick: { fill: tokens.textMuted },
    tooltip: {
      contentStyle: { backgroundColor: tokens.surface2, border: 'none', color: tokens.text },
      labelStyle: { color: tokens.text },
      itemStyle: { color: tokens.text },
      cursor: { fill: tokens.surface2 },
    },
    legendLabel: { color: tokens.text },
    /** 막대 위쪽 두 모서리만 둥글게 (왼쪽 위, 오른쪽 위, 오른쪽 아래, 왼쪽 아래) */
    barRadius: [dashboardShape.barRadiusDip, dashboardShape.barRadiusDip, 0, 0] as [number, number, number, number],
  };
}
