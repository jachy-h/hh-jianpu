import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '../../App';
import { prepareEntryLocation } from '../boot';
import '@hh-jianpu/score-view/colors.css';
import '../../index.css';

prepareEntryLocation();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
