// 기록 전체 삭제 (SPEC 8.3 6번, FR-19, DEC-047, task-06). 확인은 앱 안 인라인 확인(브라우저 confirm 사용 안 함).
// DOM: data-testid="records-clear" → "records-clear-confirm" / "records-clear-cancel", 끝나면 data-cleared="true".
import { useState } from 'react';
import { reportText } from '../../content/advice';
import type { Api } from '../../shared/api';

export function ClearRecords({ api, onCleared }: { api: Api; onCleared(): void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const clear = () => {
    setBusy(true);
    api.records.clear().then(
      () => {
        setBusy(false);
        setAsking(false);
        setDone(true);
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
      {asking ? (
        <div className="clear-confirm" role="alertdialog" aria-label={reportText.clear}>
          <span>{reportText.clearConfirm}</span>
          <button type="button" className="danger" data-testid="records-clear-confirm" disabled={busy} onClick={clear}>
            {reportText.clearYes}
          </button>
          <button type="button" data-testid="records-clear-cancel" disabled={busy} onClick={() => setAsking(false)}>
            {reportText.clearNo}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="clear-button"
          data-testid="records-clear"
          onClick={() => {
            setDone(false);
            setAsking(true);
          }}
        >
          {reportText.clear}
        </button>
      )}
      {done && !asking && <span className="clear-done">{reportText.cleared}</span>}
    </section>
  );
}
