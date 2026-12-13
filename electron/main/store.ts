// 설정·세션 파일 저장 (SPEC 7장, DEC-026, DEC-027). electron을 import하지 않아서 unit 테스트에서 OS 임시 폴더로 검증한다.
// 위치: <dir>/settings.json, <dir>/sessions/YYYY-MM-DD.json(그날(로컬 날짜) 시작한 세션 배열). dir은 메인이 app.getPath('userData')로 준다.
// 쓰기: *.tmp에 쓴 뒤 rename (쓰기 중 종료 대비). 파일이 작아서 동기 API로 쓴다(앱 종료(before-quit) 때도 바로 끝난다).
// 앱 시작: retentionDays보다 오래된 세션 파일 삭제, endedAt=null 세션을 마지막 기록 시각으로 닫기.
// 저장 내용: 이벤트 메타데이터와 모드 구간뿐. 영상·좌표는 저장하지 않는다.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { thresholds } from '../../src/config/thresholds';
import { closeUnfinished } from '../../src/session/sessionRecord.pure';
import { parseSettings } from '../../src/session/settings.pure';
import type { Session, Settings } from '../../src/shared/types';

export const SETTINGS_FILE = 'settings.json';
export const SESSIONS_DIR = 'sessions';
const SESSION_FILE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})\.json$/;
const JSON_INDENT = 2;
const PAD = 2;

/** epoch ms → 로컬 날짜 'YYYY-MM-DD' */
export function localDateKey(epochMs: number): string {
  const d = new Date(epochMs);
  const mm = String(d.getMonth() + 1).padStart(PAD, '0');
  const dd = String(d.getDate()).padStart(PAD, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** 파일 이름의 날짜(로컬 자정, epoch ms). 형식이 아니면 null */
function fileDate(name: string): number | null {
  const m = SESSION_FILE_PATTERN.exec(name);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}

function writeAtomic(file: string, value: unknown): void {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, JSON_INDENT), 'utf8');
  renameSync(tmp, file);
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

function isSession(v: unknown): v is Session {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Partial<Session>;
  return typeof s.id === 'string' && typeof s.startedAt === 'number' && Array.isArray(s.segments) && Array.isArray(s.events);
}

export interface Store {
  readonly dir: string;
  readSettings(): Settings;
  writeSettings(settings: Settings): void;
  /** 세션 시작 날짜 파일에 같은 id는 바꾸고 없으면 붙인다 */
  saveSession(session: Session): void;
  /** 한 날짜 파일의 세션 (없거나 깨졌으면 빈 배열) */
  readSessionsOn(dateKey: string): Session[];
  /** 모든 세션 파일의 세션 (날짜순) */
  readAllSessions(): Session[];
  /** 오래된 파일 삭제 + 미종료 세션 닫기. 지운 파일 이름과 닫은 세션 id */
  startup(now: number): { removed: string[]; closed: string[] };
  /** records:clear: 세션 파일 전부 삭제 (설정은 남긴다) */
  clearSessions(): void;
}

export function createStore(dir: string, retentionDays: number = thresholds.report.retentionDays): Store {
  const sessionsDir = join(dir, SESSIONS_DIR);
  const ensure = () => mkdirSync(sessionsDir, { recursive: true });
  const sessionFile = (dateKey: string) => join(sessionsDir, `${dateKey}.json`);

  const readSessionsOn = (dateKey: string): Session[] => {
    const raw = readJson(sessionFile(dateKey));
    return Array.isArray(raw) ? raw.filter(isSession) : [];
  };

  const sessionFiles = (): string[] => {
    if (!existsSync(sessionsDir)) return [];
    return readdirSync(sessionsDir)
      .filter((n) => SESSION_FILE_PATTERN.test(n))
      .sort();
  };

  return {
    dir,
    readSettings() {
      return parseSettings(readJson(join(dir, SETTINGS_FILE)));
    },
    writeSettings(settings) {
      mkdirSync(dir, { recursive: true });
      writeAtomic(join(dir, SETTINGS_FILE), settings);
    },
    saveSession(session) {
      ensure();
      const key = localDateKey(session.startedAt);
      const list = readSessionsOn(key);
      const i = list.findIndex((s) => s.id === session.id);
      if (i < 0) list.push(session);
      else list[i] = session;
      writeAtomic(sessionFile(key), list);
    },
    readSessionsOn,
    readAllSessions() {
      return sessionFiles().flatMap((n) => readSessionsOn(n.slice(0, -'.json'.length)));
    },
    startup(now) {
      const removed: string[] = [];
      const closed: string[] = [];
      // 보관: 오늘을 포함해 retentionDays개 날짜 (오늘 − (retentionDays − 1)일의 자정보다 앞 날짜 파일 삭제)
      const today = new Date(now);
      const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (retentionDays - 1)).getTime();
      for (const name of sessionFiles()) {
        const date = fileDate(name);
        if (date !== null && date < cutoff) {
          rmSync(join(sessionsDir, name), { force: true });
          removed.push(name);
          continue;
        }
        const key = name.slice(0, -'.json'.length);
        const list = readSessionsOn(key);
        let changed = false;
        const next = list.map((s) => {
          const c = closeUnfinished(s);
          if (c !== s) {
            changed = true;
            closed.push(s.id);
          }
          return c;
        });
        if (changed) writeAtomic(sessionFile(key), next);
      }
      // 이전 실행이 남긴 임시 파일 정리
      if (existsSync(sessionsDir)) {
        for (const n of readdirSync(sessionsDir)) if (n.endsWith('.tmp')) rmSync(join(sessionsDir, n), { force: true });
      }
      return { removed, closed };
    },
    clearSessions() {
      for (const name of sessionFiles()) rmSync(join(sessionsDir, name), { force: true });
    },
  };
}
