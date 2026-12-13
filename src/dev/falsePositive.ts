// 개발 모드 "아니에요" 스냅샷 → 픽스처 (SPEC 7장, 9장, DEC-021, task-06). 순수 함수.
// 감지 창 링 버퍼의 최근 3초 프레임을 녹화 픽스처와 같은 방식(반올림, t를 0부터)으로 바꾸고
// kind 'false-positive', label { habit, expected: 'negative' }를 붙인다. 이름 = false-positives/<YYYYMMDD-HHmmss>-<habit>.
import { thresholds } from '../config/thresholds';
import { devText } from '../content/advice';
import type { Fixture, Frame, Habit } from '../shared/types';
import { buildRecordedFixture } from './recorder/fixture';

export const FALSE_POSITIVE_PREFIX = 'false-positives/';

const PAD = 2;
const MS_PER_SECOND = 1000;
const pad = (n: number) => String(n).padStart(PAD, '0');

/** 로컬 시각 'YYYYMMDD-HHmmss' */
export function snapshotStamp(epochMs: number): string {
  const d = new Date(epochMs);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export interface FalsePositiveInput {
  habit: Habit;
  eventId: string;
  /** 링 버퍼 프레임 (t는 performance.now 기준) */
  frames: Frame[];
  /** 저장 시각 (epoch ms, 파일 이름) */
  now: number;
}

export function buildFalsePositiveFixture(input: FalsePositiveInput): Fixture {
  const base = `${snapshotStamp(input.now)}-${input.habit}`;
  const recorded = buildRecordedFixture({
    name: base,
    label: { habit: input.habit, expected: 'negative' },
    note: devText.falsePositiveNote(input.habit, input.eventId, thresholds.dev.snapshotMs / MS_PER_SECOND),
    frames: input.frames,
  });
  return { ...recorded, name: `${FALSE_POSITIVE_PREFIX}${base}`, kind: 'false-positive' };
}
