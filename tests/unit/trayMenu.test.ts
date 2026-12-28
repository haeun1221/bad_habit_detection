// 시스템 트레이 메뉴 모델·툴팁·회색조 (task-12, SPEC 14.2, FR-25)
import { describe, expect, it } from 'vitest';
import { appTitle, sessionStateText, trayText } from '../../src/content/advice';
import { toGrayscaleBgra, trayMenuModel, trayStateKey, trayTooltip } from '../../src/shared/trayMenu';
import type { SessionStateName } from '../../src/shared/types';

const STATES: SessionStateName[] = ['idle', 'loading', 'running', 'error'];

describe('trayMenuModel', () => {
  for (const session of STATES) {
    for (const canStart of [true, false]) {
      for (const petVisible of [true, false]) {
        it(`${session} canStart=${canStart} petVisible=${petVisible}`, () => {
          const items = trayMenuModel({ session, canStart, petVisible });
          expect(items.map((i) => (i.type === 'separator' ? 'separator' : i.id))).toEqual([
            'toggleSession',
            'openDashboard',
            'togglePet',
            'separator',
            'quit',
          ]);
          const [toggle, dash, pet, , quit] = items;
          const active = session === 'running' || session === 'loading';
          expect(toggle).toMatchObject({ label: active ? trayText.stop : trayText.start, enabled: active ? true : canStart });
          expect(dash).toMatchObject({ label: trayText.openDashboard, enabled: true });
          expect(pet).toMatchObject({ type: 'checkbox', label: trayText.petVisible, checked: petVisible, enabled: true });
          expect(quit).toMatchObject({ label: trayText.quit, enabled: true });
        });
      }
    }
  }

  it('녹화 도구가 카메라를 쓰는 중이면 감지 시작이 비활성', () => {
    const [toggle] = trayMenuModel({ session: 'idle', canStart: false, petVisible: true });
    expect(toggle).toMatchObject({ label: trayText.start, enabled: false });
  });

  it('같은 입력이면 같은 키, 다르면 다른 키', () => {
    const a = { session: 'idle' as const, canStart: true, petVisible: true };
    expect(trayStateKey(a)).toBe(trayStateKey({ ...a }));
    expect(trayStateKey(a)).not.toBe(trayStateKey({ ...a, petVisible: false }));
    expect(trayStateKey(a)).not.toBe(trayStateKey({ ...a, canStart: false }));
    expect(trayStateKey(a)).not.toBe(trayStateKey({ ...a, session: 'running' }));
  });
});

describe('trayTooltip', () => {
  it('앱 이름 - 상태', () => {
    expect(trayTooltip('idle')).toBe('Mo’ Steady - 정지');
    expect(trayTooltip('running')).toBe('Mo’ Steady - 감지 중');
    for (const s of STATES) expect(trayTooltip(s)).toBe(`${appTitle} - ${sessionStateText[s]}`);
  });
});

describe('toGrayscaleBgra', () => {
  it('R=G=B, 알파 유지, 길이 같음, 원본 그대로', () => {
    // BGRA: 파랑, 초록, 빨강, 반투명 흰색
    const src = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 10, 255, 255, 255, 77]);
    const copy = new Uint8Array(src);
    const out = toGrayscaleBgra(src);
    expect(out.length).toBe(src.length);
    expect(src).toEqual(copy);
    for (let i = 0; i < out.length; i += 4) {
      expect(out[i]).toBe(out[i + 1]);
      expect(out[i + 1]).toBe(out[i + 2]);
      expect(out[i + 3]).toBe(src[i + 3]);
    }
    // 휘도 0.299R + 0.587G + 0.114B
    expect(out[0]).toBe(Math.round(0.114 * 255));
    expect(out[4]).toBe(Math.round(0.587 * 255));
    expect(out[8]).toBe(Math.round(0.299 * 255));
    expect(out[12]).toBe(255);
  });
});
