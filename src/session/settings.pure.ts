// 설정 기본값·검증 (SPEC 3장 Settings, FR-03). 순수 로직: Electron·DOM·MediaPipe를 쓰지 않는다.
// 메인 store(settings.json)와 하네스 메모리 api가 같이 쓴다. 잘못된 값은 기본값으로 되돌린다.
import { HABITS } from '../detectors/index';
import { thresholds } from '../config/thresholds';
import { isPetMotion, normalizePetScale } from '../shared/petGeometry';
import type { Habit, PetEffectPreference, Settings, ThemePreference } from '../shared/types';

/** 기본: 전체 감지 모드, 선택 감지로 바꾸면 3개 모두 골라진 상태에서 시작. 테마는 시스템 따름(DEC-061) */
export function defaultSettings(): Settings {
  return { version: 1, detectionMode: 'all', selectedHabits: [...HABITS], petPosition: null, firstRunDone: false, theme: 'system' };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'dark', 'light'];

function isThemePreference(v: unknown): v is ThemePreference {
  return THEME_PREFERENCES.includes(v as ThemePreference);
}

const PET_EFFECT_PREFERENCES: readonly PetEffectPreference[] = ['auto', 'light', 'dark'];

function isPetEffectPreference(v: unknown): v is PetEffectPreference {
  return PET_EFFECT_PREFERENCES.includes(v as PetEffectPreference);
}

function sanitizeHabits(v: unknown, fallback: readonly Habit[]): Habit[] {
  if (!Array.isArray(v)) return [...fallback];
  return HABITS.filter((h) => v.includes(h));
}

function sanitizePetPosition(v: unknown, fallback: Settings['petPosition']): Settings['petPosition'] {
  if (v === null) return null;
  if (!isRecord(v)) return fallback;
  const { x, y, displayId } = v;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof displayId !== 'number') return fallback;
  if (![x, y, displayId].every(Number.isFinite)) return fallback;
  return { x, y, displayId };
}

/** base 위에 patch의 올바른 필드만 덮어쓴다 (모르는 키·잘못된 값은 무시) */
export function mergeSettings(base: Settings, patch: unknown): Settings {
  if (!isRecord(patch)) return { ...base, selectedHabits: [...base.selectedHabits] };
  const next: Settings = { ...base, selectedHabits: [...base.selectedHabits] };
  if (patch['detectionMode'] === 'all' || patch['detectionMode'] === 'selected') next.detectionMode = patch['detectionMode'];
  if ('selectedHabits' in patch) next.selectedHabits = sanitizeHabits(patch['selectedHabits'], base.selectedHabits);
  if ('petPosition' in patch) next.petPosition = sanitizePetPosition(patch['petPosition'], base.petPosition);
  if (typeof patch['firstRunDone'] === 'boolean') next.firstRunDone = patch['firstRunDone'];
  if (isThemePreference(patch['theme'])) next.theme = patch['theme'];
  // 펫 배경 효과 (task-09). 없는 이전 파일은 그대로 없음(= 'auto')
  if (isPetEffectPreference(patch['petEffect'])) next.petEffect = patch['petEffect'];
  // 펫 설정 (task-11, DEC-069). 배율은 범위·단위로 맞추고, 알림 간격은 선택지에 있을 때만, 움직임은 still|wander만
  if (typeof patch['petScale'] === 'number' && Number.isFinite(patch['petScale'])) next.petScale = normalizePetScale(patch['petScale']);
  const interval = patch['alertIntervalMs'];
  if (typeof interval === 'number' && (thresholds.alert.intervalOptionsMs as readonly number[]).includes(interval)) next.alertIntervalMs = interval;
  if (isPetMotion(patch['petMotion'])) next.petMotion = patch['petMotion'];
  return next;
}

/** 파일에서 읽은 값 → Settings. 버전이 다르거나 객체가 아니면 기본값. theme가 없는 이전 파일은 'system'(마이그레이션 없음) */
export function parseSettings(raw: unknown): Settings {
  if (!isRecord(raw) || raw['version'] !== 1) return defaultSettings();
  return mergeSettings(defaultSettings(), raw);
}

/** 감지를 시작할 수 있는지: 선택 감지에서 하나도 고르지 않았으면 false (FR-03, DEC-023) */
export function canStart(settings: Pick<Settings, 'detectionMode' | 'selectedHabits'>): boolean {
  return settings.detectionMode === 'all' || settings.selectedHabits.length > 0;
}
