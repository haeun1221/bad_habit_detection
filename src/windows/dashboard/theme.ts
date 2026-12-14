// 대시보드 디자인 토큰·크기·모션 값 (SPEC 8.3.1, NFR-22, DEC-062, task-08 검수 반영: 마리모 톤 목업).
// 기준 목업: docs/design/marimo-tone/Dashboard.dc.html (아트보드 1400×960 DIP). 다크/라이트 테마는 없애고 이 한 톤만 쓴다.
// 대시보드의 색·간격·크기·모션 시간은 이 파일에만 둔다(판정·동작값이 아니므로 thresholds.ts가 아님, SPEC 5장 예외).
// DOM·React를 import하지 않는 데이터와 순수 함수다(unit 테스트, 메인 프로세스 창 크기 계산에서도 읽는다).
import type { Habit } from '../../shared/types';

export interface ThemeTokens {
  /** 페이지 배경 */
  bg: string;
  /** 본문·제목 */
  text: string;
  /** 카드(감지 모드, 오늘 현황, 리포트, 해결 방법, 모달) 면 / 테두리 */
  surface: string;
  border: string;
  /** 카드 안 칸(오늘 현황 칸, 표 머리, 차트 칸, 해결 방법 항목) 면 / 테두리 */
  cell: string;
  cellBorder: string;
  /** 알약(개발 모드, 모델 상태, 보조 버튼, 세그먼트 트랙, 토스트) 면 / 테두리 */
  pill: string;
  pillBorder: string;
  /** 포인트 연두: 시작·리포트 보기 버튼 면, 제목 둘째 줄, 오늘 횟수, 라디오 점, 실행 중 점 */
  accent: string;
  /** 포인트 위 글자 */
  onAccent: string;
  /** 링크 hover (목업 a:hover) */
  accentHover: string;
  /** 보조 글자: 안내·카드 설명 (#A3ADA2) */
  textMuted: string;
  /** 더 옅은 보조 글자: 작은 힌트, "어제보다", 축 글자 (#8E988D) */
  textSubtle: string;
  /** 알약·비선택 칩 글자 (#C9D2C6) */
  textSoft: string;
  /** 큰 설명 글자 (#D6DED3) */
  textDescription: string;
  /** 개발 모드 알약 글자 (#DDE5DA) */
  textPill: string;
  /** 태그 면 / 테두리 / 글자 (선택 칩 면도 같은 색) */
  tag: string;
  tagBorder: string;
  tagText: string;
  /** 선택 칩 테두리 */
  chipSelectedBorder: string;
  /** 비선택 라디오 테두리 (목업 #5F695E는 카드 위 2.9:1이라 3:1이 되게 조금 밝힘) */
  radioOff: string;
  /** 모델 상태 점: 정지·로딩 */
  statusIdle: string;
  /** 정지 버튼 테두리·글자, 오류 점, 삭제 확인 버튼 면 */
  danger: string;
  /** danger 면 위 글자 */
  onDanger: string;
  /** 경고(얼굴 미인식·녹화 안내) 면 / 글자 */
  warnBg: string;
  warnText: string;
  /** 마리모 뒤 원형 후광 / 발밑 그림자 */
  halo: string;
  shadow: string;
  /** 모달 딤 */
  overlay: string;
  /** 차트 격자·축 선 / 축 글자 */
  chartGrid: string;
  chartTick: string;
  /** 습관 색(점) */
  habit: Record<Habit, string>;
  /** 차트 막대 색: 흑백 계열 (2026-12-14 검수). 습관마다 밝기만 다르게 */
  chartBar: Record<Habit, string>;
}

/** 유일한 색 정의 (목업 인라인 style 값) */
export const tokens: ThemeTokens = {
  bg: '#121613',
  text: '#EEF2EC',
  surface: '#1A201B',
  border: '#263027',
  cell: '#222A22',
  cellBorder: '#2E392E',
  pill: '#1C231D',
  pillBorder: '#2A342B',
  accent: '#A6D785',
  onAccent: '#17230F',
  accentHover: '#C3E6A9',
  textMuted: '#A3ADA2',
  textSubtle: '#8E988D',
  textSoft: '#C9D2C6',
  textDescription: '#D6DED3',
  textPill: '#DDE5DA',
  tag: '#22301F',
  tagBorder: '#3A5233',
  tagText: '#BFE3A6',
  chipSelectedBorder: '#4E6E43',
  radioOff: '#626C61',
  statusIdle: '#7E877D',
  danger: '#F28B82',
  onDanger: '#17230F',
  warnBg: '#2B2817',
  warnText: '#E8C07D',
  halo: '#1E2A1E',
  shadow: '#0B0E0B',
  overlay: 'rgba(5, 7, 5, 0.6)',
  chartGrid: '#2A342B',
  chartTick: '#8E988D',
  habit: { chinRest: '#8FCB7A', nailBiting: '#E8C07D', lipBiting: '#F2A6A6' },
  chartBar: { chinRest: '#EEF2EC', nailBiting: '#B4BAB2', lipBiting: '#7C837B' },
};

/** 목업 아트보드 크기 (DIP). 창이 다르면 이 크기로 그린 뒤 같은 비율로 통째로 줄이거나 키운다 */
export const dashboardDesign = {
  widthDip: 1400,
  heightDip: 960,
  /** 대시보드 창 기본 크기: 화면 작업 영역의 이 비율 안에 1400:960으로 맞춘다.
      사용자 검수(2026-12-14 스크린샷): 작업 영역 1707×1019 DIP 노트북에서 내용 약 930×640 DIP가 알맞음 → 0.625 */
  workAreaRatio: 0.625,
  /** 대시보드 창 최소 크기 = 디자인 크기 × 이 비율 */
  minScale: 0.5,
} as const;

/** 창 안쪽 크기 → 디자인(1400×960)을 통째로 맞출 배율 */
export function fitScale(viewportWidth: number, viewportHeight: number, design: typeof dashboardDesign = dashboardDesign): number {
  const s = Math.min(viewportWidth / design.widthDip, viewportHeight / design.heightDip);
  return s > 0 && Number.isFinite(s) ? s : 1;
}

/** 대시보드 창 기본 내용 크기(DIP): 작업 영역 × workAreaRatio 안에 1400:960 비율로 가장 크게. 최소 크기도 함께 */
export function dashboardWindowSize(workArea: { width: number; height: number }, design: typeof dashboardDesign = dashboardDesign) {
  const s = Math.min((workArea.width * design.workAreaRatio) / design.widthDip, (workArea.height * design.workAreaRatio) / design.heightDip);
  const min = { width: Math.round(design.widthDip * design.minScale), height: Math.round(design.heightDip * design.minScale) };
  return {
    width: Math.max(min.width, Math.round(design.widthDip * s)),
    height: Math.max(min.height, Math.round(design.heightDip * s)),
    minWidth: min.width,
    minHeight: min.height,
  };
}

/** 간격 (DIP, 목업 값). themeStyle이 `--space-<kebab>`으로 내보낸다 */
export const dashboardSpacing = {
  /** 페이지 안쪽 여백 위아래 / 좌우, 위 줄 → 본문 */
  pageY: 48,
  pageX: 56,
  pageGap: 24,
  /** 위 줄 알약 사이 */
  topbarGap: 12,
  /** 두 열 사이, 열 안 요소 사이 */
  columnGap: 40,
  columnStack: 22,
  /** 제목 줄(글자 묶음 ↔ 마리모), 태그 ↔ 제목 */
  heroGap: 24,
  heroTextGap: 18,
  /** 태그 안쪽 (위아래 / 오른쪽 / 왼쪽), 아이콘 ↔ 글자 */
  tagPadY: 6,
  tagPadRight: 14,
  tagPadLeft: 10,
  tagGap: 6,
  /** 시작 버튼 ↔ 모델 상태 알약 */
  actionGap: 16,
  /** 큰 알약(52) 좌우 패딩, 점 ↔ 글자 */
  buttonPadX: 26,
  dotGap: 8,
  /** 작은 알약(개발 모드, 돌아가기) 패딩 */
  smallPillPadY: 12,
  smallPillPadX: 20,
  /** 카드 안쪽 위아래 / 좌우, 감지 모드 카드 요소 사이, 오늘 현황 카드 요소 사이 */
  cardPadY: 26,
  cardPadX: 28,
  modeGap: 14,
  todayGap: 16,
  /** 칩 사이, 칩 안쪽 위아래 / 좌우, 라디오 ↔ 글자 */
  chipGap: 12,
  chipPadY: 10,
  chipPadX: 18,
  chipInner: 10,
  /** 칸 사이, 칸 안쪽 위아래 / 좌우, 칸 안 요소 사이 */
  cellGap: 12,
  cellPadY: 20,
  cellPadX: 22,
  cellInner: 10,
  /** 리포트 보기 버튼 위 여백 */
  reportButtonTop: 10,
  /** 리포트 화면: 카드 사이, 카드 안 큰 덩어리 사이, 소제목 → 내용, 표 칸 안쪽 위아래 / 좌우, 세그먼트 트랙 안쪽 */
  section: 24,
  heading: 12,
  tableCellY: 12,
  tableCellX: 18,
  segmentPad: 4,
  /** 차트 칸 안쪽 (칸 너비 402 = 차트 362 + 16×2 + 테두리) */
  chartPad: 16,
  /** 경고 안내 안쪽 위아래 / 좌우 */
  noticePadY: 10,
  noticePadX: 16,
  /** 아주 가까운 줄 */
  micro: 4,
} as const;

/** 크기·모양 (DIP). themeStyle이 `--size-<kebab>`으로 내보낸다. 차트 크기·막대 모서리는 Recharts에 직접 넘긴다 */
export const dashboardShape = {
  cardRadius: 28,
  cellRadius: 20,
  /** 표 머리·경고 안내 모서리 */
  smallRadius: 12,
  pillRadius: 999,
  border: 1,
  /** 큰 알약 버튼 높이(감지 시작, 모델 상태, 리포트 보기) */
  buttonHeight: 52,
  /** 모달 버튼, 세그먼트 칸 높이 */
  controlHeight: 40,
  /** 왼쪽 열 너비, 두 열 묶음 너비 */
  leftColumn: 520,
  columns: 1249,
  /** 태그 새싹 아이콘 */
  tagIcon: 16,
  /** 라디오 바깥 / 안 점 / 테두리 */
  radio: 16,
  radioDot: 8,
  radioBorder: 2,
  /** 모델 상태 점, 습관 점 */
  statusDot: 8,
  habitDot: 10,
  /** 마리모 영역 너비·높이, 후광 지름·위치, 그림자 크기·위치, 이미지 크기 */
  markWidth: 190,
  markHeight: 210,
  haloSize: 160,
  haloLeft: 15,
  haloTop: 20,
  shadowWidth: 100,
  shadowHeight: 14,
  shadowLeft: 45,
  shadowBottom: 6,
  imageWidth: 170,
  imageHeight: 200,
  /** 세그먼트 칸 최소 너비, 모달 너비 */
  segmentMin: 96,
  modalWidth: 480,
  /** 토스트: 화면 아래에서 떨어진 거리 */
  toastBottom: 32,
  /** 차트 막대 위쪽 모서리 */
  barRadius: 4,
  /** 리포트 차트: 막대 차트 3개(한 줄), 시간대·세션 차트 (카드 안 칸 너비에 맞춘 고정 크기) */
  metricChartWidth: 362,
  metricChartHeight: 200,
  timelineWidth: 1190,
  timelineHeight: 220,
} as const;

/** 글자 크기 (DIP, 목업 값). themeStyle이 `--font-<kebab>`으로 내보낸다 */
export const dashboardFont = {
  /** 기본 본문 */
  body: 16,
  /** 큰 제목 / 글자 간격 */
  title: 76,
  titleTracking: -2,
  /** 리포트 화면 제목 */
  pageTitle: 32,
  /** 제목 아래 설명 */
  description: 19,
  /** 큰 알약 버튼·모델 상태 */
  button: 18,
  /** 카드 제목 */
  cardTitle: 18,
  /** 안내·카드 설명 */
  hint: 15,
  /** 해결 방법 제안 본문 / 소제목 (2026-12-14 검수: 15·14 → 17·16) */
  adviceBody: 17,
  adviceHeading: 16,
  /** 작은 힌트·태그 */
  small: 14,
  /** 알약·칩·습관 이름 */
  label: 16,
  /** 오늘 횟수 */
  count: 40,
  /** 리포트 소제목 */
  subTitle: 16,
  /** 차트 축 글자 */
  axis: 13,
} as const;

/** 모션 값 (SPEC 8.3.1 모션 표, ms, 거리는 DIP) */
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
  /** 버튼·칩·개발 모드 알약 색 전환 */
  switchMs: 200,
} as const;

export type DashboardMotion = { readonly [K in keyof typeof dashboardMotion]: number };

/** 실제로 쓰는 모션 값. reduce면 움직임 시간만 0이고, 토스트 유지 시간과 거리는 그대로(보였다가 사라지는 것은 같다) */
export function motionFor(reduced: boolean, motion: DashboardMotion = dashboardMotion): DashboardMotion {
  if (!reduced) return motion;
  return { ...motion, segmentMs: 0, modalMs: 0, toastInMs: 0, toastOutMs: 0, viewMs: 0, switchMs: 0 };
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
 * 토큰·크기·모션 → 루트 인라인 style의 CSS 변수. 색은 `--<kebab 이름>`(습관은 `--habit-<kebab>`),
 * 간격 `--space-*`, 크기·모양 `--size-*`, 글자 크기 `--font-*`, 모션 시간 `--motion-*`(reduce면 모두 0ms),
 * 거리 `--view-rise`·`--modal-rise`·`--toast-rise`, 디자인 크기 `--design-width`·`--design-height`.
 */
export function themeStyle(t: ThemeTokens, motion: DashboardMotion, reduced: boolean): Record<string, string> {
  const style: Record<string, string> = {};
  for (const [name, value] of Object.entries(t)) {
    if (typeof value === 'string') style[`--${kebab(name)}`] = value;
  }
  for (const [habit, value] of Object.entries(t.habit)) style[`--habit-${kebab(habit)}`] = value;
  for (const [habit, value] of Object.entries(t.chartBar)) style[`--chart-bar-${kebab(habit)}`] = value;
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
  for (const [name, value] of Object.entries(dashboardSpacing)) style[`--space-${kebab(name)}`] = dip(value);
  for (const [name, value] of Object.entries(dashboardShape)) style[`--size-${kebab(name)}`] = dip(value);
  for (const [name, value] of Object.entries(dashboardFont)) style[`--font-${kebab(name)}`] = dip(value);
  style['--design-width'] = dip(dashboardDesign.widthDip);
  style['--design-height'] = dip(dashboardDesign.heightDip);
  return style;
}

/** Recharts용 색·크기 props (SVG 속성에는 var()를 쓸 수 없어 토큰 값을 직접 넘긴다, SPEC 8.3.1) */
export function chartColors(t: ThemeTokens) {
  return {
    grid: t.chartGrid,
    axis: t.chartGrid,
    tick: { fill: t.chartTick },
    fontSize: dashboardFont.axis,
    tooltip: {
      contentStyle: { backgroundColor: t.pill, border: `${dashboardShape.border}px solid ${t.pillBorder}`, color: t.text },
      labelStyle: { color: t.text },
      itemStyle: { color: t.text },
      cursor: { fill: t.cell },
    },
    legendLabel: { color: t.textSoft },
    /** 막대 위쪽 두 모서리만 둥글게 (왼쪽 위, 오른쪽 위, 오른쪽 아래, 왼쪽 아래) */
    barRadius: [dashboardShape.barRadius, dashboardShape.barRadius, 0, 0] as [number, number, number, number],
  };
}
