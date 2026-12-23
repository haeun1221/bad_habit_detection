// 펫 + 말풍선 (SPEC 8.2, DEC-011, DEC-016, DEC-020, DEC-022, DEC-030, task-06). 펫 창과 브라우저 하네스가 같이 쓴다.
// - 말풍선 상태는 balloonModel(순수). 일반 실행은 한 말풍선에 줄 추가, 개발 모드는 습관마다 말풍선을 쌓고 "아니에요" 버튼.
// - 클릭 통과: 포인터가 펫·말풍선([data-interactive]) 위에 있으면 pet:mouseRegion interactive=true, 아니면 false.
//   hit 영역은 마리모 몸에 맞춘 투명 SVG 타원·원이다(이미지·버튼 박스가 아님, lesson 003, petPose.ts petHitShapes, PetFigure).
// - 포즈(사용자 검수): 마리모 PNG 3장. alert(말풍선이 떠 있음) > greet(누르고 있거나 뗀 뒤 petMotion.greetHoldMs) > idle.
//   DEC-070: 돌아다니기면 누르고 있을 때 stand, 걷는 중 walk(부위 레이어 모션), 멈춘 동안 stand. data-pet-facing="left|right".
//   루트와 펫 버튼에 data-pet-pose="idle|greet|alert|stand|walk".
// - 드래그/클릭: pointerdown 위치에서 clickMaxMoveDip(5 DIP) 미만으로 떼면 클릭(대시보드 열기), 넘으면 드래그(pet:drag).
// - 방향(DEC-050): 메인이 pet:layout으로 정한 placement. above는 말풍선이 펫 위, below는 펫 아래. 꼬리는 펫에 가장 가까운 말풍선에.
// - 개발 모드(DEC-051): devMode:get/changed 값. 바뀌면 떠 있는 말풍선을 모두 지운다. 켜져 있으면 펫에 "DEV" 표시.
// - 배치 handshake(lesson 004): 첫 렌더는 api.pet.initialPlacement(메인이 넘긴 복원 방향). pet:layout { placement, seq }를 받아 그린 뒤
//   (커밋 후 requestAnimationFrame 2번) pet:layoutApplied { seq, placement: 루트의 data-placement }로 답한다. 메인은 그때 창을 다시 보인다.
// - 펫 설정(task-11, DEC-069): pet:geometry로 펫 영역·이미지·그림자 크기, 말풍선 0 ↔ 1+ 바뀔 때 pet:busy(돌아다니기 멈춤).
// DOM: data-pet-scale="0.8"~"1.6", data-pet-motion="still|wander"(task-11), data-pet-effect="light|dark"(task-09, 펫 배경 효과), data-pet-pose, data-balloon-count, data-placement, data-initial-placement(첫 렌더 방향), data-dev(devMode), 말풍선마다 data-habit(일반 실행은 줄의 습관을 쉼표로), data-confidence,
//      꼬리 말풍선의 data-tail="down|up". DEV 표시는 data-testid="dev-badge".
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { thresholds, timing } from '../../config/thresholds';
import { balloonText, devText, falsePositiveButton, petAriaLabel } from '../../content/advice';
import type { Api } from '../../shared/api';
import { DEFAULT_PET_MOTION, petGeometry, petScaleLabel } from '../../shared/petGeometry';
import type { PetEffect, PetMotion, PetPlacement } from '../../shared/types';
import { useDevMode } from '../useDevMode';
import { addAlert, dismiss, emptyBalloons, expire, nearestToPet, nextExpiry, setHover, type Balloon, type BalloonOptions } from './balloonModel';
import { PetFigure } from './PetFigure';
import { petMotion, petMotionStyle, petPose } from './petPose';

const CONFIDENCE_DIGITS = 2;

interface DragState {
  startX: number;
  startY: number;
  dragging: boolean;
}

const PET_MOTION_STYLE = petMotionStyle();

export function PetView({ api, fast }: { api: Api; fast: boolean }) {
  const [devMode] = useDevMode(api);
  const opts = useMemo<BalloonOptions>(() => {
    const th = timing(fast);
    return { dev: devMode, balloonMs: th.alert.balloonMs, maxStacked: th.alert.maxStacked };
  }, [devMode, fast]);
  const [balloons, setBalloons] = useState(emptyBalloons);
  // 첫 렌더부터 저장된 방향 (lesson 004). seq는 메인의 pet:layout을 받기 전에는 null(답하지 않음)
  const [initialPlacement] = useState<PetPlacement>(() => api.pet.initialPlacement);
  const [layout, setLayout] = useState<{ placement: PetPlacement; seq: number | null }>(() => ({ placement: initialPlacement, seq: null }));
  const placement = layout.placement;
  const rootRef = useRef<HTMLDivElement>(null);

  // 개발 모드가 바뀌면 떠 있는 말풍선을 모두 지운다 (일반 ↔ 개발 모양이 섞이지 않게). 렌더 중 이전 값과 비교하는 React 권장 방식
  const [balloonsDev, setBalloonsDev] = useState(devMode);
  if (balloonsDev !== devMode) {
    setBalloonsDev(devMode);
    setBalloons(emptyBalloons());
  }

  // 펫 배경 효과 (task-09): 메인이 pet:effect로 정한다. 받기 전에는 light
  const [effect, setEffect] = useState<PetEffect>('light');
  useEffect(() => api.pet.onEffect((e) => setEffect(e === 'dark' ? 'dark' : 'light')), [api]);

  // 펫 배율 (task-11, DEC-069): 메인이 pet:geometry로 정한다(로드 때 pet:layout보다 먼저). 받기 전에는 배율 1
  const [geometry, setGeometry] = useState<{ scale: number; petAreaDip: number }>(() => ({ scale: thresholds.pet.scale.default, petAreaDip: petGeometry(thresholds.pet.scale.default).petAreaDip }));
  useEffect(() => api.pet.onGeometry((g) => setGeometry({ scale: g.scale, petAreaDip: g.petAreaDip })), [api]);
  const petSize = useMemo(() => ({ width: geometry.petAreaDip, height: geometry.petAreaDip }), [geometry.petAreaDip]);
  const petArea = useMemo(() => ({ height: geometry.petAreaDip }), [geometry.petAreaDip]);

  // 펫 움직임 (task-11): DOM 노출용. 실제 걷기는 메인 타이머
  const [motion, setMotion] = useState<PetMotion>(DEFAULT_PET_MOTION);
  useEffect(() => {
    let alive = true;
    let changed = false;
    const apply = (m: unknown) => setMotion(m === 'wander' ? 'wander' : 'still');
    const off = api.settings.onChanged((s) => {
      changed = true;
      apply(s.petMotion);
    });
    void api.settings.get().then((s) => alive && !changed && apply(s.petMotion));
    return () => {
      alive = false;
      off();
    };
  }, [api]);

  // 말풍선 방향 (메인이 정한다)
  useEffect(() => api.pet.onLayout((l) => setLayout({ placement: l.placement === 'below' ? 'below' : 'above', seq: l.seq })), [api]);

  // 받은 배치가 화면에 그려진 뒤 메인에 답한다: 커밋 후 rAF 1번은 다음 페인트 직전, 2번째는 그 페인트 뒤 (lesson 004).
  // 더 새 pet:layout이 오면 이전 답은 취소한다(메인도 오래된 seq는 무시한다)
  useEffect(() => {
    const seq = layout.seq;
    if (seq === null) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const drawn = rootRef.current?.dataset['placement'] === 'below' ? 'below' : 'above';
        api.pet.layoutApplied({ seq, placement: drawn });
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [api, layout]);

  // 알림 → 말풍선
  useEffect(() => api.pet.onAlert((a) => setBalloons((s) => addAlert(s, a, performance.now(), opts))), [api, opts]);

  // 말풍선이 떠 있는 동안 돌아다니기를 멈춘다 (task-11): 0 ↔ 1+ 바뀔 때만 알린다
  const hasBalloon = balloons.balloons.length > 0;
  const sentBusy = useRef(false);
  useEffect(() => {
    if (sentBusy.current === hasBalloon) return;
    sentBusy.current = hasBalloon;
    api.pet.busy({ balloon: hasBalloon });
  }, [api, hasBalloon]);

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

  // ---- 포즈: 누르는 동안과 뗀 뒤 greetHoldMs 동안 greet ----
  const [greeting, setGreeting] = useState(false);
  const greetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearGreetTimer = () => {
    if (greetTimer.current !== null) clearTimeout(greetTimer.current);
    greetTimer.current = null;
  };
  const startGreet = () => {
    clearGreetTimer();
    setGreeting(true);
  };
  const endGreet = () => {
    clearGreetTimer();
    setGreeting(true);
    greetTimer.current = setTimeout(() => {
      greetTimer.current = null;
      setGreeting(false);
    }, petMotion.greetHoldMs);
  };
  useEffect(() => clearGreetTimer, []);
  // DEC-070: 돌아다니기 걷는 중·방향 (메인 pet:walk). 가만히면 쓰지 않는다
  const [walk, setWalk] = useState<{ walking: boolean; dir: -1 | 1 }>({ walking: false, dir: -1 });
  useEffect(() => api.pet.onWalk((w) => setWalk({ walking: w.walking === true, dir: w.dir === 1 ? 1 : -1 })), [api]);
  const pose = petPose({ balloonCount: balloons.balloons.length, greeting, motion, walking: walk.walking });
  const facing = walk.dir === 1 ? 'right' : 'left';

  // ---- 드래그 / 클릭 ----
  const suppressClick = useRef(false);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    suppressClick.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startX: e.screenX, startY: e.screenY, dragging: false };
    startGreet();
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
    if (d) endGreet();
    if (!d?.dragging) return;
    api.pet.drag({ phase: 'end', screenX: e.screenX, screenY: e.screenY });
    // 드래그 뒤 따라오는 click은 대시보드를 열지 않는다
    suppressClick.current = true;
  };
  const onClick = () => {
    // 키보드(Enter/Space)로 누른 경우도 잠깐 greet (포인터로 누른 경우는 이미 greet, 타이머만 다시 시작)
    endGreet();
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
    if (!line || !api.dev || !devMode) return;
    void api.dev.falsePositive({ eventId: line.eventId, habit: line.habit }).then(
      (r) => console.info(devText.falsePositiveSaved, r),
      (error: unknown) => console.error(devText.falsePositiveFailed, error),
    );
  };

  const tailKey = nearestToPet(balloons.balloons, placement)?.key ?? null;
  const tail = placement === 'above' ? 'down' : 'up';

  return (
    <div
      ref={rootRef}
      className="pet-view"
      data-testid="pet-view"
      data-balloon-count={balloons.balloons.length}
      data-placement={placement}
      data-initial-placement={initialPlacement}
      data-dev={String(opts.dev)}
      data-pet-pose={pose}
      data-pet-effect={effect}
      data-pet-scale={petScaleLabel(geometry.scale)}
      data-pet-motion={motion}
      data-pet-facing={facing}
      style={PET_MOTION_STYLE}
    >
      <div className="balloons" data-testid="balloons" style={{ gap: thresholds.alert.stackGapDip }}>
        {balloons.balloons.map((b) => (
          <div
            key={b.key}
            className="balloon"
            data-testid="balloon"
            data-interactive=""
            data-tail={b.key === tailKey ? tail : undefined}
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
      <div className="pet-area" data-testid="pet-area" style={petArea}>
        <button
          type="button"
          className="pet"
          data-testid="pet"
          data-interactive=""
          data-pet-pose={pose}
          aria-label={petAriaLabel}
          style={petSize}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onClick={onClick}
        >
          <PetFigure pose={pose} effect={effect} scale={geometry.scale} facing={facing} />
        </button>
        {devMode && (
          <span className="dev-badge" data-testid="dev-badge" aria-hidden="true">
            {devText.devBadge}
          </span>
        )}
      </div>
    </div>
  );
}
