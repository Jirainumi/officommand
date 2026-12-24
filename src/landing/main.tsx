import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useOffice } from '../client';
import '@fontsource-variable/archivo/wdth.css';
import '../ui/base.css';
import { Landing } from './Landing';

// The office on this page is always the demo; it never connects to the service.
useOffice.getState().connect('demo');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
