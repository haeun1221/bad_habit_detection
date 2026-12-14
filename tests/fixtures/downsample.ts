// 저fps 재현 (lesson 007 Prevention 1, SPEC 9.2): 녹화를 목표 fps로 줄이고, 감지 루프의 손 격프레임(HandSkipPolicy) 순서
// (손 추론 → 재사용 → 추론 …)대로 재사용 프레임에 직전 손 결과와 손 재사용 표시(meta.handsReused, DEC-056)를 단다.
// 테스트 보조 코드다. 제품 코드는 좌표로 재사용을 추측하지 않고 공급자가 단 표시만 본다.
import type { Fixture, Frame } from '../../src/shared/types';
import { HandSkipPolicy } from '../../src/windows/detector/loop';

const MS_PER_SECOND = 1000;
/** HandSkipPolicy를 늘 격프레임으로 켜 두는 fps (minFps 미만이면 아무 값이나 된다) */
const ALWAYS_SKIP_FPS = 0;

export interface DownsampleOptions {
  fps: number;
  /** 손 격프레임 재사용 (fps < minFps에서 루프가 하는 것) */
  handsEveryOther: boolean;
}

/** 목표 간격마다 그 시각 이후 첫 프레임을 고른다. 이름은 '<원래 이름>@<fps>fps[-reuse]' */
export function downsampleFixture(fixture: Fixture, options: DownsampleOptions): Fixture {
  const step = MS_PER_SECOND / options.fps;
  const skip = new HandSkipPolicy();
  if (options.handsEveryOther) skip.update(ALWAYS_SKIP_FPS);
  const frames: Frame[] = [];
  let next = fixture.frames[0]?.t ?? 0;
  let lastHands: Frame['hands'] = [];
  for (const frame of fixture.frames) {
    if (frame.t < next) continue;
    next += step;
    // 녹화에 빈 구간이 있으면 그 프레임부터 다시 센다
    if (frame.t >= next) next = frame.t + step;
    if (skip.nextReuseHands()) {
      frames.push({ ...frame, hands: lastHands, meta: { ...frame.meta, handsReused: true } });
    } else {
      lastHands = frame.hands;
      frames.push(frame);
    }
  }
  const suffix = options.handsEveryOther ? '-reuse' : '';
  return { ...fixture, name: `${fixture.name}@${options.fps}fps${suffix}`, fps: options.fps, frames };
}
