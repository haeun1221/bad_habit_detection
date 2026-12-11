import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { windowTitle } from '../../content/advice';
import { RecorderApp } from './RecorderApp';
import './recorder.css';

document.title = windowTitle.recorder;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RecorderApp />
  </StrictMode>,
);
