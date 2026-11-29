import './legacyRuntime';
import React from 'react';
import ReactDOM from 'react-dom/client';
import './lab.css';
import StandaloneBeatVisualizer3D from './StandaloneBeatVisualizer3D';

/**
 * Chrome 61 的 Flexbox 不支持 gap，检测的是实际布局行为而不是语法。
 * 只在缺少该能力时启用 margin 兜底，避免新内核出现双倍间距。
 */
const detectFlexGap = (): boolean => {
  const flex = document.createElement('div');
  flex.style.position = 'absolute';
  flex.style.visibility = 'hidden';
  flex.style.display = 'flex';
  flex.style.flexDirection = 'column';
  flex.style.rowGap = '1px';
  flex.appendChild(document.createElement('div'));
  flex.appendChild(document.createElement('div'));
  document.body.appendChild(flex);
  const supported = flex.scrollHeight === 1;
  flex.parentNode?.removeChild(flex);
  return supported;
};

if (document.body && !detectFlexGap()) {
  document.documentElement.classList.add('no-flex-gap');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <StandaloneBeatVisualizer3D />
  </React.StrictMode>,
);
