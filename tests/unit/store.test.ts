// 설정·세션 파일 저장 (SPEC 7장): OS 임시 폴더에서 쓰기·읽기, 임시 파일 → rename, 30일 정리, 미종료 세션 닫기, 전체 삭제.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { thresholds } from '../../src/config/thresholds';
import { createSessionController } from '../../src/session/sessionController.pure';
import { createSession, upsertEvent } from '../../src/session/sessionRecord.pure';
import { defaultSettings } from '../../src/session/settings.pure';
import type { Session, Settings } from '../../src/shared/types';
import { createStore, localDateKey, SESSIONS_DIR, SETTINGS_FILE } from '../../electron/main/store';

const DAY = 24 * 60 * 60 * 1000;
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bhd-store-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function noonOf(year: number, month: number, day: number): number {
  return new Date(year, month - 1, day, 12, 0, 0).getTime();
}

describe('store', () => {
  it('설정: 파일이 없으면 기본값, 쓰면 다시 읽힌다(재실행 후 유지). 임시 파일은 남지 않는다', () => {
    const store = createStore(dir);
    expect(store.readSettings()).toEqual(defaultSettings());
    const s = { ...defaultSettings(), detectionMode: 'selected' as const, selectedHabits: ['nailBiting' as const], firstRunDone: true };
    store.writeSettings(s);
    expect(createStore(dir).readSettings()).toEqual(s);
    expect(readdirSync(dir)).toEqual([SETTINGS_FILE]);
  });

  it('설정 theme (task-08, DEC-061): dark를 쓰면 새 store에서도 dark, theme 없는 이전 파일은 system', () => {
    createStore(dir).writeSettings({ ...defaultSettings(), theme: 'dark' });
    expect(createStore(dir).readSettings().theme).toBe('dark');
    const old: Partial<Settings> = { ...defaultSettings(), firstRunDone: true };
    delete old.theme;
    writeFileSync(join(dir, SETTINGS_FILE), JSON.stringify(old), 'utf8');
    expect(createStore(dir).readSettings()).toEqual({ ...defaultSettings(), firstRunDone: true, theme: 'system' });
  });

  it('설정 파일이 깨졌으면 기본값', () => {
    writeFileSync(join(dir, SETTINGS_FILE), '{not json', 'utf8');
    expect(createStore(dir).readSettings()).toEqual(defaultSettings());
  });

  it('세션: 시작 날짜(로컬) 파일에 저장하고 같은 id는 덮어쓴다', () => {
    const store = createStore(dir);
    const t = noonOf(2026, 12, 11);
    let s = createSession('a', t, 'all', []);
    store.saveSession(s);
    s = upsertEvent(s, { id: 'e1', habit: 'chinRest', startedAt: t + 1, endedAt: t + 2, durationMs: 1, confidence: 0.5, alerted: true });
    store.saveSession(s);
    store.saveSession(createSession('b', t + 60_000, 'selected', ['lipBiting']));
    expect(localDateKey(t)).toBe('2026-12-11');
    const list = store.readSessionsOn('2026-12-11');
    expect(list.map((x) => x.id)).toEqual(['a', 'b']);
    expect(list[0]!.events).toHaveLength(1);
    expect(readdirSync(join(dir, SESSIONS_DIR))).toEqual(['2026-12-11.json']);
    // 저장 내용: 이벤트 메타데이터와 구간만 (좌표·영상 없음)
    const raw = JSON.parse(readFileSync(join(dir, SESSIONS_DIR, '2026-12-11.json'), 'utf8')) as Session[];
    expect(Object.keys(raw[0]!).sort()).toEqual(['endedAt', 'events', 'id', 'segments', 'startedAt']);
  });

  it('시작 정리: 오늘을 포함해 retentionDays(30)개 날짜만 남기고 더 오래된 파일은 삭제한다', () => {
    const store = createStore(dir);
    const now = noonOf(2026, 12, 11);
    const keep = noonOf(2026, 12, 11) - (thresholds.report.retentionDays - 1) * DAY; // 29일 전 = 남는 가장 오래된 날짜(30번째)
    const old = keep - DAY; // 30일 전 = 31번째 날짜, 삭제
    for (const t of [now, keep, old]) {
      const s = createSession(`s${t}`, t, 'all', []);
      store.saveSession({ ...s, endedAt: t + 1 });
    }
    mkdirSync(join(dir, SESSIONS_DIR), { recursive: true });
    writeFileSync(join(dir, SESSIONS_DIR, 'notes.txt'), 'x');
    const r = store.startup(now);
    expect(r.removed).toEqual([`${localDateKey(old)}.json`]);
    expect(readdirSync(join(dir, SESSIONS_DIR)).sort()).toEqual([`${localDateKey(keep)}.json`, `${localDateKey(now)}.json`, 'notes.txt'].sort());
  });

  it('시작 정리: endedAt=null 세션을 마지막 기록 시각으로 닫는다(앱이 비정상 종료된 경우)', () => {
    const store = createStore(dir);
    const t = noonOf(2026, 12, 10);
    let open = createSession('open', t, 'all', []);
    open = upsertEvent(open, { id: 'e1', habit: 'nailBiting', startedAt: t + 5_000, endedAt: null, durationMs: 4_000, confidence: 0.7, alerted: true });
    store.saveSession(open);
    store.saveSession({ ...createSession('done', t + 100_000, 'all', []), endedAt: t + 200_000 });
    writeFileSync(join(dir, SESSIONS_DIR, `${localDateKey(t)}.json.tmp`), 'partial');
    const r = createStore(dir).startup(noonOf(2026, 12, 11));
    expect(r.closed).toEqual(['open']);
    const list = store.readSessionsOn(localDateKey(t));
    expect(list[0]).toMatchObject({ id: 'open', endedAt: t + 9_000 });
    expect(list[0]!.events[0]).toMatchObject({ endedAt: t + 9_000, durationMs: 4_000 });
    expect(list[0]!.segments[0]!.endedAt).toBe(t + 9_000);
    expect(list[1]).toMatchObject({ id: 'done', endedAt: t + 200_000 });
    expect(existsSync(join(dir, SESSIONS_DIR, `${localDateKey(t)}.json.tmp`))).toBe(false);
  });

  it('records:clear: 세션 파일만 지우고 설정은 둔다', () => {
    const store = createStore(dir);
    store.writeSettings({ ...defaultSettings(), firstRunDone: true });
    store.saveSession(createSession('a', noonOf(2026, 12, 11), 'all', []));
    store.saveSession(createSession('b', noonOf(2026, 12, 9), 'all', []));
    store.clearSessions();
    expect(store.readAllSessions()).toEqual([]);
    expect(store.readSettings().firstRunDone).toBe(true);
  });

  it('세션 흐름 + 파일: 세션 중 모드 변경 → 같은 세션에 구간 2개, 정지하면 endedAt 저장, 재실행 후 모드·선택 유지', () => {
    const store = createStore(dir);
    let clock = noonOf(2026, 12, 11);
    const c = createSessionController({
      now: () => clock,
      newId: () => 'sess-1',
      settings: store.readSettings(),
      saveSettings: (s) => store.writeSettings(s),
      saveSession: (s) => store.saveSession(s),
      emitState: () => {},
      emitSettings: () => {},
      control: () => {},
      petAlert: () => {},
    });
    expect(c.start()).toBe(true);
    clock += 10_000;
    c.setSettings({ detectionMode: 'selected', selectedHabits: ['chinRest', 'lipBiting'] });
    clock += 10_000;
    c.stop();
    const list = store.readAllSessions();
    expect(list).toHaveLength(1);
    expect(list[0]!.endedAt).toBe(clock);
    expect(list[0]!.segments.map((s) => [s.mode, s.habits])).toEqual([
      ['all', ['chinRest', 'nailBiting', 'lipBiting']],
      ['selected', ['chinRest', 'lipBiting']],
    ]);
    const reopened = createStore(dir).readSettings();
    expect(reopened.detectionMode).toBe('selected');
    expect(reopened.selectedHabits).toEqual(['chinRest', 'lipBiting']);
  });
});
