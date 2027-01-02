import { prepareEntryLocation } from '../entries/boot';
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@hh-jianpu/score-view/colors.css';
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/700.css';
import '@fontsource/jetbrains-mono/700.css';
import 'material-symbols/outlined.css';
import './m.css';
import { initializeExampleScores } from '../services/exampleScores';
import { initMInstallPrompt } from './pwa';

async function mountMobileApp(): Promise<void> {
  if (!prepareEntryLocation('m')) return;
  initMInstallPrompt();
  await initializeExampleScores();
  const { MApp } = await import('./MApp');
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <MApp />
    </React.StrictMode>,
  );
}

void mountMobileApp();
