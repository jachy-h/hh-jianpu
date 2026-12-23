import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { legacyHashRouteTarget } from './services/legacyHashRoute';
import '@hh-jianpu/score-view/colors.css';
import './index.css';

// 在挂载路由前把旧 `/#/...` 地址原地改写为真实路径，避免刷新或分享旧链接失效。
const legacyTarget = legacyHashRouteTarget(window.location);
if (legacyTarget) window.history.replaceState(null, '', legacyTarget);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
