import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { UnlockPage } from './components/UnlockPage';
import { registerServiceWorker } from './lib/pwa';

registerServiceWorker();

const root = document.getElementById('unlock-root');

if (!root) {
  throw new Error('Unlock root element was not found.');
}

createRoot(root).render(
  <StrictMode>
    <UnlockPage />
  </StrictMode>,
);
