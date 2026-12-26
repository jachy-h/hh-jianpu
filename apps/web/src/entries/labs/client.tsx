import React from 'react';
import ReactDOM from 'react-dom/client';
import LabsApp from './LabsApp';
import { prepareEntryLocation } from '../boot';
import '@hh-jianpu/score-view/colors.css';
import '../../index.css';
import '../../pages/labs.css';

prepareEntryLocation();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <LabsApp />
  </React.StrictMode>
);
