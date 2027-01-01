import { prepareEntryLocation } from '../boot';
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@hh-jianpu/score-view/colors.css';
import '../../index.css';
import { initializeExampleScores } from '../../services/exampleScores';

async function mountApp(): Promise<void> {
  if (!prepareEntryLocation('app')) return;
  // 必须在加载 App 模块前应用远端示例曲谱配置，保证页面模块读取到最新列表。
  await initializeExampleScores();
  const { default: App } = await import('../../App');
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

void mountApp();
