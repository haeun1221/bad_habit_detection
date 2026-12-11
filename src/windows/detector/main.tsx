import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { windowTitle } from '../../content/advice';
import { DetectorApp } from './DetectorApp';

document.title = windowTitle.detector;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DetectorApp />
  </StrictMode>,
);
