import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { windowTitle } from '../../content/advice';
import { DashboardApp } from './DashboardApp';

document.title = windowTitle.dashboard;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DashboardApp />
  </StrictMode>,
);
