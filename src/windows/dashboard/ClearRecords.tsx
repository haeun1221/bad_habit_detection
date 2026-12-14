// 기록 전체 삭제 (SPEC 8.3 6번, 8.3.1 B2·B3, FR-19, DEC-047, DEC-062, task-06·08). 브라우저 confirm은 쓰지 않는다.
// task-08 B2: 확인은 네이티브 <dialog>를 showModal()로 연다(포커스 가두기·Esc·딤). 처음 포커스는 취소(안전한 쪽).
//   Esc(cancel 이벤트)와 취소는 닫고 아무것도 지우지 않는다. 배경 클릭으로는 닫지 않는다. 처리 중에는 두 버튼 비활성.
// task-08 B3: 삭제 완료 알림은 토스트(인라인 문구 대신).
// DOM: data-testid="records-clear" → "records-clear-dialog" 안 "records-clear-confirm" / "records-clear-cancel", 끝나면 data-cleared="true".
import { useEffect, useRef, useState } from 'react';
import { reportText } from '../../content/advice';
import type { Api } from '../../shared/api';
import { Toast, useToast } from './Toast';

export function ClearRecords({ api, onCleared }: { api: Api; onCleared(): void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [toast, showToast, dismissToast] = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // asking 상태 → 모달 열기·닫기 (닫힘은 모션 없이 바로)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (asking && !dialog.open) {
      dialog.showModal();
      cancelRef.current?.focus();
    } else if (!asking && dialog.open) {
      dialog.close();
    }
  }, [asking]);

  const clear = () => {
    setBusy(true);
    api.records.clear().then(
      () => {
        setBusy(false);
        setAsking(false);
        setDone(true);
        showToast(reportText.cleared);
        onCleared();
      },
      (error: unknown) => {
        setBusy(false);
        console.error('[dashboard] records:clear', error);
      },
    );
  };

  return (
    <section className="clear-records" data-testid="clear-records" data-cleared={String(done)}>
      <button
        type="button"
        className="small-pill clear-button"
        data-testid="records-clear"
        onClick={() => {
          setDone(false);
          setAsking(true);
        }}
      >
        {reportText.clear}
      </button>
      <dialog
        ref={dialogRef}
        className="modal"
        data-testid="records-clear-dialog"
        aria-labelledby="records-clear-title"
        aria-describedby="records-clear-desc"
        onCancel={(e) => {
          // Esc: 처리 중에는 닫지 않는다. 그 밖에는 상태로 닫는다
          e.preventDefault();
          if (!busy) setAsking(false);
        }}
        onClose={() => setAsking(false)}
      >
        <h2 id="records-clear-title">{reportText.clear}</h2>
        <p id="records-clear-desc">{reportText.clearConfirm}</p>
        <div className="modal-actions">
          <button ref={cancelRef} type="button" className="pill-button modal-cancel" data-testid="records-clear-cancel" disabled={busy} onClick={() => setAsking(false)}>
            {reportText.clearNo}
          </button>
          <button type="button" className="pill-button modal-confirm" data-testid="records-clear-confirm" disabled={busy} onClick={clear}>
            {reportText.clearYes}
          </button>
        </div>
      </dialog>
      <Toast toast={toast} onDone={dismissToast} />
    </section>
  );
}
