// 테마 선택 세그먼트 [시스템 | 다크 | 라이트] (SPEC 8.3.1, FR-22, DEC-061, DEC-062, task-08).
// DOM: role="radiogroup" data-testid="theme-control" data-theme-pref, 버튼 role="radio" aria-checked data-testid="theme-option-<pref>".
// 선택 배경(thumb)은 칸 번호만큼 옆으로 이동한다(B1, --motion-segment). 방향키로 옆 칸을 고를 수 있다(radiogroup 관례).
import type { CSSProperties, KeyboardEvent } from 'react';
import { useRef } from 'react';
import { themeText } from '../../content/advice';
import type { ThemePreference } from '../../shared/types';

const OPTIONS: readonly ThemePreference[] = ['system', 'dark', 'light'];
const NEXT_KEYS = ['ArrowRight', 'ArrowDown'];
const PREV_KEYS = ['ArrowLeft', 'ArrowUp'];

export function segmentThumbStyle(index: number, count: number): CSSProperties {
  return { '--segment-index': index, '--segment-count': count } as CSSProperties;
}

export function ThemeControl({ pref, onChange }: { pref: ThemePreference; onChange(pref: ThemePreference): void }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const index = OPTIONS.indexOf(pref);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = NEXT_KEYS.includes(e.key) ? 1 : PREV_KEYS.includes(e.key) ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (index + step + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[next]!);
    buttons.current[next]?.focus();
  };

  return (
    <div className="segment theme-control" role="radiogroup" aria-label={themeText.label} data-testid="theme-control" data-theme-pref={pref} onKeyDown={onKeyDown}>
      <span className="segment-thumb" aria-hidden="true" style={segmentThumbStyle(index, OPTIONS.length)} />
      {OPTIONS.map((option, i) => (
        <button
          key={option}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={pref === option}
          tabIndex={pref === option ? 0 : -1}
          className={pref === option ? 'active' : ''}
          data-testid={`theme-option-${option}`}
          onClick={() => onChange(option)}
        >
          {themeText[option]}
        </button>
      ))}
    </div>
  );
}
