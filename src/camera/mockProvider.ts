// Mock 공급자 (SPEC 1.2, 4.1): ?mock=<픽스처>의 프레임을 픽스처 fps로 차례로 재생한다.
// - detect를 부를 때마다 다음 프레임을 돌려주고, t는 첫 detect 시각 + 픽스처의 t(재생 시각이 흔들려도 픽스처 시간 간격을 지킨다).
// - 마지막 프레임 이후에는 얼굴·손이 없는 프레임을 돌려준다.
// - ?fast=1은 재생 속도를 바꾸지 않는다. fast는 thresholds.timing()의 머무름·쿨다운·말풍선·얼굴 안내 시간에만 적용된다(DEC-033).
import type { Fixture, Frame, ProviderStatus } from '../shared/types';
import { emptyFrame, type LandmarkProvider } from './provider';

const MS_PER_SECOND = 1000;

export type FixtureLoader = () => Promise<Fixture>;

export interface MockProvider extends LandmarkProvider {
  /** 재생한 프레임 수 (픽스처 길이를 넘으면 더 늘지 않는다) */
  readonly played: number;
  readonly finished: boolean;
  readonly fixture: Fixture | null;
}

export function createMockProvider(loadFixture: FixtureLoader): MockProvider {
  let fixture: Fixture | null = null;
  let index = 0;
  let startT: number | null = null;
  let lastT = -Infinity;

  return {
    needsCamera: false,
    get frameIntervalMs() {
      return fixture ? MS_PER_SECOND / fixture.fps : undefined;
    },
    get played() {
      return index;
    },
    get finished() {
      return fixture !== null && index >= fixture.frames.length;
    },
    get fixture() {
      return fixture;
    },

    async load(onStatus: (s: ProviderStatus) => void) {
      onStatus('loading');
      try {
        fixture = await loadFixture();
      } catch (error) {
        onStatus('error');
        throw error;
      }
      index = 0;
      startT = null;
      lastT = -Infinity;
      onStatus('ready');
    },

    detect(_video: HTMLVideoElement | null, t: number): Frame {
      if (!fixture) return emptyFrame(t);
      startT ??= t;
      const source = fixture.frames[index];
      // 끝난 뒤: 얼굴 없음. t는 앞 프레임보다 작아지지 않게 한다
      lastT = source ? startT + source.t : Math.max(t, lastT);
      if (!source) return emptyFrame(lastT);
      index += 1;
      return { ...source, t: lastT };
    },

    close() {
      fixture = null;
      index = 0;
      startT = null;
    },
  };
}
