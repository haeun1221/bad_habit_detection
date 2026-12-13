import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './pet.css';
import './petView.css';
import { windowTitle } from '../../content/advice';
import { PetApp } from './PetApp';

document.title = windowTitle.pet;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PetApp />
  </StrictMode>,
);
