import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { windowTitle } from '../../content/advice';
import { HarnessApp } from './HarnessApp';

document.title = windowTitle.harness;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HarnessApp />
  </StrictMode>,
);
