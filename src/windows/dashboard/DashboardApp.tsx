// 대시보드 창. task-01: 제목만 (SPEC 8.3). 내용은 task-05~07.
import { appTitle } from '../../content/advice';

export function DashboardApp() {
  return (
    <main data-testid="dashboard">
      <h1>{appTitle}</h1>
    </main>
  );
}
