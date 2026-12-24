import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useOffice } from '../client';
import { App } from './App';
import './base.css';
import { modeOfAddress } from './mode';

useOffice.getState().connect(modeOfAddress());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
