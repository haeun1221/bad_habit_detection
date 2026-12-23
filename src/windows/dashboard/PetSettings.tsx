// 펫 설정 버튼 + 팝오버 (task-11, FR-24, SPEC 8.2.2, DEC-069). 기존 "펫 배경 효과" 드롭다운 자리.
// - 버튼: 개발 모드 알약과 같은 모양(data-testid=pet-settings-button, aria-expanded). 누르면 마리모 톤 카드(pet-settings-panel, role=dialog).
// - 바깥 클릭·Esc로 닫힘(Esc면 버튼으로 포커스를 돌린다).
// - 항목: 배경 효과(pet-effect-option-*), 크기 슬라이더(pet-scale-slider, input → pet:previewScale 미리보기 / change → petScale 저장),
//   알림 간격(alert-interval-option-<ms>), 움직임(pet-motion-option-still|wander). 저장은 settings:set, 펫 반영은 메인이 한다.
// - 색·간격은 대시보드 토큰(dashboard.css 변수), 문구는 advice.ts. reduced-motion은 dashboard.css 공통 규칙.
import { useEffect, useId, useRef, useState } from 'react';
import { DEFAULT_PET_EFFECT_PREFERENCE } from '../../config/petEffects';
import { thresholds } from '../../config/thresholds';
import { alertIntervalText, dashboardText, petScaleText } from '../../content/advice';
import { DEFAULT_PET_MOTION, normalizePetScale, petScaleLabel } from '../../shared/petGeometry';
import type { PetEffectPreference, PetMotion } from '../../shared/types';
import { segmentThumbStyle } from './ReportPanel';
import type { SessionControlsState } from './SessionControls';

const t = dashboardText;
const PET_EFFECT_OPTIONS: readonly PetEffectPreference[] = ['auto', 'light', 'dark'];
const PET_MOTION_OPTIONS: readonly PetMotion[] = ['still', 'wander'];
const INTERVAL_OPTIONS: readonly number[] = thresholds.alert.intervalOptionsMs;
/** 슬라이더는 정수 %로 다룬다 (80~160, 10 단위) */
const PERCENT = 100;
const SCALE = thresholds.pet.scale;
const toPercent = (scale: number) => Math.round(scale * PERCENT);

interface SegmentProps<T extends string | number> {
  label: string;
  options: readonly T[];
  value: T;
  disabled: boolean;
  testId: (v: T) => string;
  text: (v: T) => string;
  onSelect: (v: T) => void;
}

/** 세그먼트(리포트 기간과 같은 모양): 선택 배경이 칸 번호만큼 옆으로 이동 */
function Segment<T extends string | number>({ label, options, value, disabled, testId, text, onSelect }: SegmentProps<T>) {
  return (
    <div className="segment pet-settings-segment" role="radiogroup" aria-label={label}>
      <span className="segment-thumb" aria-hidden="true" style={segmentThumbStyle(Math.max(0, options.indexOf(value)), options.length)} />
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          role="radio"
          aria-checked={o === value}
          className={o === value ? 'active' : ''}
          data-testid={testId(o)}
          disabled={disabled}
          onClick={() => onSelect(o)}
        >
          {text(o)}
        </button>
      ))}
    </div>
  );
}

export function PetSettings({ ctl }: { ctl: SessionControlsState }) {
  const { api, settings, update } = ctl;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  const effect = settings?.petEffect ?? DEFAULT_PET_EFFECT_PREFERENCE;
  const savedScale = normalizePetScale(settings?.petScale);
  const interval = settings?.alertIntervalMs !== undefined && INTERVAL_OPTIONS.includes(settings.alertIntervalMs) ? settings.alertIntervalMs : thresholds.alert.cooldownMs;
  const motion = settings?.petMotion ?? DEFAULT_PET_MOTION;
  // 슬라이더를 끄는 동안의 값 (저장 전). null이면 저장된 값
  const [draft, setDraft] = useState<number | null>(null);
  const scale = draft ?? savedScale;
  const lastPreviewRef = useRef<number | null>(null);

  // 바깥 클릭·Esc로 닫기
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // 슬라이더를 놓을 때(change, React onChange는 input마다라 네이티브 이벤트) 한 번 저장한다
  useEffect(() => {
    const el = sliderRef.current;
    if (!el) return;
    const onCommit = () => {
      setDraft(null);
      lastPreviewRef.current = null;
      const next = normalizePetScale(Number(el.value) / PERCENT);
      // DEC-070: 저장된 값과 같으면 저장하지 않는다
      if (next !== savedScale) update({ petScale: next });
    };
    el.addEventListener('change', onCommit);
    return () => el.removeEventListener('change', onCommit);
  }, [open, update, savedScale]);

  // DEC-070: 슬라이더는 20% 구간 단위. 구간이 실제로 바뀔 때만 미리보기를 보낸다(같은 값 반복 전송 안 함)
  const onSlide = (percent: number) => {
    const next = normalizePetScale(percent / PERCENT);
    if (next === (lastPreviewRef.current ?? scale)) return;
    lastPreviewRef.current = next;
    setDraft(next);
    api.pet.previewScale(next);
  };

  return (
    <div className="pet-settings" ref={rootRef} data-testid="pet-settings" data-open={String(open)}>
      <button
        ref={buttonRef}
        type="button"
        className="dev-mode-pill pet-settings-button"
        data-testid="pet-settings-button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
      >
        {t.petSettingsButton}
        <span className="pet-effect-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div
          id={panelId}
          className="pet-settings-panel"
          data-testid="pet-settings-panel"
          role="dialog"
          aria-label={t.petSettingsTitle}
          data-pet-effect-pref={settings ? effect : ''}
          data-pet-scale={petScaleLabel(scale)}
          data-alert-interval={interval}
          data-pet-motion={motion}
        >
          <section className="pet-settings-item" data-testid="pet-effect">
            <h3 className="pet-settings-heading">{t.petEffectHeading}</h3>
            <Segment
              label={t.petEffectHeading}
              options={PET_EFFECT_OPTIONS}
              value={effect}
              disabled={!settings}
              testId={(o) => `pet-effect-option-${o}`}
              text={(o) => t.petEffectOptions[o]}
              onSelect={(o) => update({ petEffect: o })}
            />
            <p className="pet-settings-hint">{t.petEffectDescriptions[effect]}</p>
          </section>
          <section className="pet-settings-item">
            <h3 className="pet-settings-heading">
              {t.petScaleHeading}
              <span className="pet-settings-value" data-testid="pet-scale-value">
                {petScaleText(scale)}
              </span>
            </h3>
            <input
              ref={sliderRef}
              type="range"
              className="pet-scale-slider"
              data-testid="pet-scale-slider"
              aria-label={t.petScaleHeading}
              aria-valuetext={petScaleText(scale)}
              min={toPercent(SCALE.min)}
              max={toPercent(SCALE.max)}
              step={toPercent(SCALE.step)}
              value={toPercent(scale)}
              disabled={!settings}
              onChange={(e) => onSlide(Number(e.target.value))}
            />
            <p className="pet-settings-hint">{t.petScaleDescription}</p>
          </section>
          <section className="pet-settings-item">
            <h3 className="pet-settings-heading">{t.alertIntervalHeading}</h3>
            <Segment
              label={t.alertIntervalHeading}
              options={INTERVAL_OPTIONS}
              value={interval}
              disabled={!settings}
              testId={(o) => `alert-interval-option-${o}`}
              text={alertIntervalText}
              onSelect={(o) => update({ alertIntervalMs: o })}
            />
            <p className="pet-settings-hint">{t.alertIntervalDescription}</p>
          </section>
          <section className="pet-settings-item">
            <h3 className="pet-settings-heading">{t.petMotionHeading}</h3>
            <Segment
              label={t.petMotionHeading}
              options={PET_MOTION_OPTIONS}
              value={motion}
              disabled={!settings}
              testId={(o) => `pet-motion-option-${o}`}
              text={(o) => t.petMotionOptions[o]}
              onSelect={(o) => update({ petMotion: o })}
            />
            <p className="pet-settings-hint">{t.petMotionDescription}</p>
          </section>
        </div>
      )}
    </div>
  );
}
