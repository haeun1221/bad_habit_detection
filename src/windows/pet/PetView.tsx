// 펫 + 말풍선 (SPEC 8.2, DEC-011, DEC-016, DEC-020, DEC-022, DEC-030, task-06). 펫 창과 브라우저 하네스가 같이 쓴다.
// - 말풍선 상태는 balloonModel(순수). 일반 실행은 한 말풍선에 줄 추가, 개발 모드는 습관마다 말풍선을 위로 쌓고 "아니에요" 버튼.
// - 클릭 통과: 포인터가 펫·말풍선([data-interactive]) 위에 있으면 pet:mouseRegion interactive=true, 아니면 false.
// - 드래그/클릭: pointerdown 위치에서 clickMaxMoveDip(5 DIP) 미만으로 떼면 클릭(대시보드 열기), 넘으면 드래그(pet:drag).
// DOM: data-balloon-count, 말풍선마다 data-habit(일반 실행은 줄의 습관을 쉼표로), data-confidence.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { thresholds, timing } from '../../config/thresholds';
import { balloonText, devText, falsePositiveButton, petAriaLabel } from '../../content/advice';
import type { Api } from '../../shared/api';
import { addAlert, dismiss, emptyBalloons, expire, nextExpiry, setHover, type Balloon, type BalloonOptions } from './balloonModel';
import { PetSvg } from './PetSvg';

const CONFIDENCE_DIGITS = 2;

interface DragState {
  startX: number;
  startY: number;
  dragging: boolean;
}

export function PetView({ api, fast }: { api: Api; fast: boolean }) {
  const opts = useMemo<BalloonOptions>(() => {
    const th = timing(fast);
    return { dev: api.isDev, balloonMs: th.alert.balloonMs, maxStacked: th.alert.maxStacked };
  }, [api, fast]);
  const [balloons, setBalloons] = useState(emptyBalloons);

  // 알림 → 말풍선
  useEffect(() => api.pet.onAlert((a) => setBalloons((s) => addAlert(s, a, performance.now(), opts))), [api, opts]);

  // 다음으로 사라질 말풍선에 맞춰 타이머 하나
  useEffect(() => {
    const next = nextExpiry(balloons);
    if (next === null) return;
    const id = setTimeout(() => setBalloons((s) => expire(s, Math.max(performance.now(), next))), Math.max(0, next - performance.now()));
    return () => clearTimeout(id);
  }, [balloons]);

  // ---- 클릭 통과 ----
  const drag = useRef<DragState | null>(null);
  const interactive = useRef(false);
  const setInteractive = useCallback(
    (value: boolean) => {
      if (interactive.current === value) return;
      interactive.current = value;
      api.pet.mouseRegion({ interactive: value });
    },
    [api],
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (drag.current) return;
      const el = e.target instanceof Element ? e.target : null;
      setInteractive(el?.closest('[data-interactive]') != null);
    };
    const onLeave = () => {
      if (!drag.current) setInteractive(false);
    };
    const root = document.documentElement;
    document.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', onLeave);
    return () => {
      document.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
    };
  }, [setInteractive]);

  // ---- 드래그 / 클릭 ----
  const suppressClick = useRef(false);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    suppressClick.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startX: e.screenX, startY: e.screenY, dragging: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.dragging && Math.hypot(e.screenX - d.startX, e.screenY - d.startY) >= thresholds.pet.clickMaxMoveDip) {
      d.dragging = true;
      api.pet.drag({ phase: 'start', screenX: d.startX, screenY: d.startY });
    }
    if (d.dragging) api.pet.drag({ phase: 'move', screenX: e.screenX, screenY: e.screenY });
  };
  const finishDrag = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.dragging) return;
    api.pet.drag({ phase: 'end', screenX: e.screenX, screenY: e.screenY });
    // 드래그 뒤 따라오는 click은 대시보드를 열지 않는다
    suppressClick.current = true;
  };
  const onClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    api.pet.click();
  };

  // ---- 말풍선 ----
  const hover = (b: Balloon, on: boolean) => setBalloons((s) => setHover(s, b.key, on, performance.now(), opts));
  const notMine = (b: Balloon) => {
    const line = b.lines[0];
    setBalloons((s) => dismiss(s, b.key));
    if (!line || !api.dev) return;
    void api.dev.falsePositive({ eventId: line.eventId, habit: line.habit }).then(
      (r) => console.info(devText.falsePositiveSaved, r),
      (error: unknown) => console.error(devText.falsePositiveFailed, error),
    );
  };

  return (
    <div className="pet-view" data-testid="pet-view" data-balloon-count={balloons.balloons.length} data-dev={String(opts.dev)}>
      <div className="balloons" data-testid="balloons" style={{ gap: thresholds.alert.stackGapDip }}>
        {balloons.balloons.map((b) => (
          <div
            key={b.key}
            className="balloon"
            data-testid="balloon"
            data-interactive=""
            data-habit={b.lines.map((l) => l.habit).join(',')}
            data-confidence={b.confidence.toFixed(CONFIDENCE_DIGITS)}
            data-hovered={String(b.hovered)}
            role="status"
            onPointerEnter={() => hover(b, true)}
            onPointerLeave={() => hover(b, false)}
          >
            {b.lines.map((l) => (
              <p key={l.habit} className="balloon-line">
                {balloonText[l.habit]}
              </p>
            ))}
            {opts.dev && (
              <div className="balloon-dev">
                <span className="balloon-confidence">{devText.balloonConfidence(b.confidence)}</span>
                <button type="button" className="balloon-not-mine" data-testid="false-positive" onClick={() => notMine(b)}>
                  {falsePositiveButton}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <button
        type="button"
        className="pet"
        data-testid="pet"
        data-interactive=""
        aria-label={petAriaLabel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClick={onClick}
      >
        <PetSvg />
      </button>
    </div>
  );
}
