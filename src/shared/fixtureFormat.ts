// 픽스처 JSON 검증과 직렬화 (SPEC 9장). 순수 함수: 메인 프로세스(녹화 저장)와 tests/fixtures/load.ts가 같이 쓴다.
import { FACE_LANDMARK_COUNT, FACE_MATRIX_SIZE, HAND_LANDMARK_COUNT, MAX_HANDS } from './mediapipe';
import { FIXTURE_VERSION, type Fixture } from './types';

const KINDS = ['synthetic', 'recorded', 'false-positive'];
const HABITS = ['chinRest', 'nailBiting', 'lipBiting'];
const EXPECTED = ['positive', 'negative'];
const HANDEDNESS = ['Left', 'Right'];

export type FixtureCheck = { ok: true; fixture: Fixture } | { ok: false; errors: string[] };

/** 한 번에 보고하는 오류 수 상한 (프레임마다 같은 오류가 반복될 때) */
const MAX_ERRORS = 20;

function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isVec3(v: unknown): boolean {
  return Array.isArray(v) && v.length === 3 && v.every(isFiniteNumber);
}

function checkLandmarks(v: unknown, count: number, where: string, errors: string[]): void {
  if (!Array.isArray(v)) {
    errors.push(`${where}: landmarks가 배열이 아님`);
    return;
  }
  if (v.length !== count) errors.push(`${where}: landmarks ${v.length}점 (기대 ${count}점)`);
  const bad = v.findIndex((p) => !isVec3(p));
  if (bad >= 0) errors.push(`${where}: landmarks[${bad}]가 [x, y, z] 숫자가 아님`);
}

function checkFrame(frame: unknown, i: number, prevT: number, errors: string[]): number {
  const where = `frames[${i}]`;
  if (!isObject(frame)) {
    errors.push(`${where}: 객체가 아님`);
    return prevT;
  }
  const t = frame['t'];
  if (!isFiniteNumber(t) || t < 0) errors.push(`${where}.t: 0 이상 숫자가 아님`);
  else if (t < prevT) errors.push(`${where}.t: 앞 프레임보다 작음 (${t} < ${prevT})`);

  const face = frame['face'];
  if (face !== null) {
    if (!isObject(face)) errors.push(`${where}.face: null 또는 객체가 아님`);
    else {
      checkLandmarks(face['landmarks'], FACE_LANDMARK_COUNT, `${where}.face`, errors);
      const bs = face['blendshapes'];
      if (!isObject(bs) || !Object.values(bs).every(isFiniteNumber)) errors.push(`${where}.face.blendshapes: 이름 → 숫자 객체가 아님`);
      const m = face['matrix'];
      if (m !== null && !(Array.isArray(m) && m.length === FACE_MATRIX_SIZE && m.every(isFiniteNumber))) {
        errors.push(`${where}.face.matrix: null 또는 숫자 ${FACE_MATRIX_SIZE}개가 아님`);
      }
    }
  }

  const hands = frame['hands'];
  if (!Array.isArray(hands)) errors.push(`${where}.hands: 배열이 아님`);
  else {
    if (hands.length > MAX_HANDS) errors.push(`${where}.hands: ${hands.length}개 (최대 ${MAX_HANDS})`);
    hands.forEach((h: unknown, j) => {
      if (!isObject(h)) {
        errors.push(`${where}.hands[${j}]: 객체가 아님`);
        return;
      }
      if (!HANDEDNESS.includes(h['handedness'] as string)) errors.push(`${where}.hands[${j}].handedness: Left/Right가 아님`);
      checkLandmarks(h['landmarks'], HAND_LANDMARK_COUNT, `${where}.hands[${j}]`, errors);
    });
  }

  const meta = frame['meta'];
  if (meta !== undefined) {
    if (!isObject(meta)) errors.push(`${where}.meta: 객체가 아님`);
    else {
      if (meta['brightness'] !== undefined && !isFiniteNumber(meta['brightness'])) errors.push(`${where}.meta.brightness: 숫자가 아님`);
      if (meta['cameraError'] !== undefined && typeof meta['cameraError'] !== 'string') errors.push(`${where}.meta.cameraError: 문자열이 아님`);
      if (meta['handsReused'] !== undefined && typeof meta['handsReused'] !== 'boolean') errors.push(`${where}.meta.handsReused: 참/거짓이 아님`);
    }
  }
  return isFiniteNumber(t) ? t : prevT;
}

/** 픽스처 형식 검사: version, 필수 필드, 얼굴 478점 / 손 21점, t 0부터 단조 증가 */
export function validateFixture(value: unknown): FixtureCheck {
  const errors: string[] = [];
  if (!isObject(value)) return { ok: false, errors: ['픽스처가 객체가 아님'] };

  if (value['version'] !== FIXTURE_VERSION) errors.push(`version: ${String(value['version'])} (기대 ${FIXTURE_VERSION})`);
  if (typeof value['name'] !== 'string' || value['name'] === '') errors.push('name: 빈 문자열이 아닌 문자열이어야 함');
  if (!KINDS.includes(value['kind'] as string)) errors.push(`kind: ${KINDS.join(' | ')} 중 하나여야 함`);

  const label = value['label'];
  if (!isObject(label)) errors.push('label: 객체가 아님');
  else {
    if (label['habit'] !== null && !HABITS.includes(label['habit'] as string)) errors.push(`label.habit: ${HABITS.join(' | ')} | null 중 하나여야 함`);
    if (!EXPECTED.includes(label['expected'] as string)) errors.push('label.expected: positive | negative 중 하나여야 함');
    if (label['expected'] === 'positive' && label['habit'] === null) errors.push('label: positive인데 habit이 null');
  }
  if (typeof value['note'] !== 'string') errors.push('note: 문자열이 아님');
  if (!isFiniteNumber(value['fps']) || value['fps'] <= 0) errors.push('fps: 0보다 큰 숫자가 아님');

  const frames = value['frames'];
  if (!Array.isArray(frames) || frames.length === 0) errors.push('frames: 비어 있지 않은 배열이어야 함');
  else {
    if (isObject(frames[0]) && frames[0]['t'] !== 0) errors.push(`frames[0].t: ${String(frames[0]['t'])} (기대 0)`);
    let prevT = 0;
    for (let i = 0; i < frames.length && errors.length < MAX_ERRORS; i++) prevT = checkFrame(frames[i], i, prevT, errors);
  }

  return errors.length === 0 ? { ok: true, fixture: value as unknown as Fixture } : { ok: false, errors: errors.slice(0, MAX_ERRORS) };
}

/** 저장 형식: 머리 필드는 들여쓰기, 프레임은 한 줄에 하나 (git diff를 읽기 쉽게) */
export function serializeFixture(fixture: Fixture): string {
  const { frames, ...head } = fixture;
  const headJson = JSON.stringify(head, null, 2);
  const framesJson = frames.map((f) => `    ${JSON.stringify(f)}`).join(',\n');
  return `${headJson.slice(0, -2)},\n  "frames": [\n${framesJson}\n  ]\n}\n`;
}

/** 녹화 픽스처 이름 규칙: 소문자·숫자·하이픈 (파일 이름이 된다) */
export const RECORDED_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const RECORDED_PREFIX = 'recorded/';
