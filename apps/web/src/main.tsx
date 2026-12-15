import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Google Sans Flex, self-hosted (CSP allows fonts from 'self' only; works offline).
// wght: the weight axis only (no roundness, no italics).
import '@fontsource-variable/google-sans-flex/wght.css';
import './styles/index.css';
import { App } from './App';
import { registerServiceWorker } from './lib/pwa';

// `?font=Name` tries any Google Font while developing (see devFontPreview.ts).
if (import.meta.env.DEV) void import('./devFontPreview');

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void registerServiceWorker();
