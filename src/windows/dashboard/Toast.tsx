// 토스트 (SPEC 8.3.1 B3, DEC-062, task-08): 짧은 결과 알림. 지금은 기록 삭제 완료 하나.
// 아래에서 올라옴(toastInMs) → 유지(toastHoldMs) → 페이드아웃(toastOutMs) 후 요소 제거.
// 열림·닫힘은 React 상태와 타이머로 정한다(animationend에 기대지 않는다, 0ms면 이벤트가 오지 않을 수 있다).
// 떠 있는 동안 새 토스트가 오면 내용을 바꾸고 유지 시간을 다시 센다. pointer-events: none(CSS)이라 아래 버튼 클릭을 막지 않는다.
// DOM: data-testid="toast" role="status" data-phase="in|out".
import { useCallback, useEffect, useState } from 'react';
import { useDashboardTheme } from './useTheme';

export interface ToastMessage {
  /** 보낼 때마다 새 번호 (같은 글자여도 유지 시간을 다시 센다) */
  id: number;
  text: string;
}

/** 토스트 상태: [지금 메시지, 보이기, 지우기] */
export function useToast(): [ToastMessage | null, (text: string) => void, () => void] {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const show = useCallback((text: string) => setToast((cur) => ({ id: (cur?.id ?? 0) + 1, text })), []);
  const dismiss = useCallback(() => setToast(null), []);
  return [toast, show, dismiss];
}

export function Toast({ toast, onDone }: { toast: ToastMessage | null; onDone(): void }) {
  const { motion } = useDashboardTheme();
  // 사라지기 시작한 토스트 번호 (같은 번호면 data-phase="out")
  const [leavingId, setLeavingId] = useState<number | null>(null);
  const id = toast?.id ?? null;
  const { toastInMs, toastHoldMs, toastOutMs } = motion;

  useEffect(() => {
    if (id === null) return;
    const shownMs = toastInMs + toastHoldMs;
    const leave = window.setTimeout(() => setLeavingId(id), shownMs);
    const done = window.setTimeout(onDone, shownMs + toastOutMs);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(done);
    };
  }, [id, toastInMs, toastHoldMs, toastOutMs, onDone]);

  if (!toast) return null;
  return (
    <div key={toast.id} className="toast" data-testid="toast" role="status" data-phase={leavingId === toast.id ? 'out' : 'in'}>
      {toast.text}
    </div>
  );
}
