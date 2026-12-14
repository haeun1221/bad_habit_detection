// 테마 선택 세그먼트 [다크 | 라이트] (SPEC 8.3.1, FR-22, DEC-061, DEC-062, task-08).
// 선택 칸은 지금 적용된 테마다. 아직 고르지 않았으면(pref 'system') OS 설정에 따른 칸이 선택된 상태로 보인다.
// DOM: role="radiogroup" data-testid="theme-control" data-theme-pref, 버튼 role="radio" aria-checked data-testid="theme-option-<theme>".
// 선택 배경(thumb)은 칸 번호만큼 옆으로 이동한다(B1, --motion-segment). 방향키로 옆 칸을 고를 수 있다(radiogroup 관례).
import type { CSSProperties, KeyboardEvent } from 'react';
import { useRef } from 'react';
import { themeText } from '../../content/advice';
import type { ThemePreference } from '../../shared/types';
import type { ThemeName } from './theme';

const OPTIONS: readonly ThemeName[] = ['dark', 'light'];
const NEXT_KEYS = ['ArrowRight', 'ArrowDown'];
const PREV_KEYS = ['ArrowLeft', 'ArrowUp'];

export function segmentThumbStyle(index: number, count: number): CSSProperties {
  return { '--segment-index': index, '--segment-count': count } as CSSProperties;
}

export function ThemeControl({ pref, theme, onChange }: { pref: ThemePreference; theme: ThemeName; onChange(theme: ThemeName): void }) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const index = OPTIONS.indexOf(theme);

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
          aria-checked={theme === option}
          tabIndex={theme === option ? 0 : -1}
          className={theme === option ? 'active' : ''}
          data-testid={`theme-option-${option}`}
          onClick={() => onChange(option)}
        >
          {themeText[option]}
        </button>
      ))}
    </div>
  );
}
