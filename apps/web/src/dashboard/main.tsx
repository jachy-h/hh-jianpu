import React from 'react';
import { createRoot } from 'react-dom/client';
import '@hh-jianpu/score-view/colors.css';
import '../index.css';
import './dashboard.css';
import DashboardApp from './DashboardApp';

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <React.StrictMode>
      <DashboardApp />
    </React.StrictMode>,
  );
}
