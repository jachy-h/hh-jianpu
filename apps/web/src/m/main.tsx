import React from 'react';
import ReactDOM from 'react-dom/client';
import '@hh-jianpu/score-view/colors.css';
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/700.css';
import '@fontsource/jetbrains-mono/700.css';
import 'material-symbols/outlined.css';
import './m.css';
import { prepareEntryLocation } from '../entries/boot';
import { MApp } from './MApp';

if (prepareEntryLocation('m')) {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <MApp />
    </React.StrictMode>,
  );
}
