import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { categories, LAB_EXPERIMENTS } from './features/labs/gallery';
import { LABS_BETA_LABEL, LABS_EXPERIMENT_NOTE } from './features/labs/config';
import { ProductFaqSection, ProductIntroCard } from './components/Help/ProductFaq';
import type { WebModuleId } from './appRoutes';

/** 静态壳与 404 页面需要的 HTML 转义。 */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]!));
}

/** 通用启动壳：JS 加载前给用户一个稳定的占位，不渲染任何用户本地数据。 */
export function createBootShell(): string {
  return [
    '<div class="static-boot-shell" style="box-sizing:border-box;min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#303848;background:#eff1f5">',
    '<div role="status" aria-live="polite" style="display:grid;justify-items:center;gap:12px;min-width:96px;padding:20px 24px;border:1px solid #dce2ec;border-radius:16px;background:white;box-shadow:0 1px 2px #0001">',
    '<style>@keyframes boot-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:no-preference){.boot-ring{animation:boot-spin 1s linear infinite}}</style>',
    '<span aria-hidden="true" style="position:relative;display:grid;place-items:center;width:40px;height:40px;color:#295cff"><span class="boot-ring" style="position:absolute;inset:0;border:2px solid #dce2ec;border-top-color:currentColor;border-radius:50%"></span>♪</span>',
    '<p style="margin:0;font-size:14px;font-weight:500">加载中</p>',
    '</div>',
    '</div>',
  ].join('');
}

/** 实验室画廊的构建期真实内容，来源与 LabsPage 共用 LAB_EXPERIMENTS。 */
export function renderLabsGalleryShell(): string {
  const items = LAB_EXPERIMENTS.map(experiment => {
    return [
      `<a class="labs-item" href="${escapeHtml(experiment.path)}">`,
      `<div class="labs-cover labs-cover--${escapeHtml(experiment.cover)}" data-cover="${escapeHtml(experiment.cover)}" aria-hidden="true"></div>`,
      '<span class="labs-item-body">',
      `<span class="labs-item-meta"><span class="labs-tag">${escapeHtml(categories[experiment.tag])}</span></span>`,
      `<span class="labs-title">${escapeHtml(experiment.title)}</span>`,
      `<span class="labs-description">${escapeHtml(experiment.description)}</span>`,
      '<span class="labs-item-footer"><span>进入实验</span><span class="labs-arrow" aria-hidden="true">↗</span></span>',
      '</span>',
      '</a>',
    ].join('');
  }).join('');

  return [
    '<main class="lab-shell labs-page labs-gallery-page">',
    '<header class="lab-page-heading">',
    '<nav aria-label="面包屑" class="lab-breadcrumb"><ol><li><a href="/">首页</a></li><li aria-current="page">实验室</li></ol></nav>',
    '<div class="lab-page-heading-row"><div><h1>实验室</h1><p>探索曲谱、音色和练习工具。</p></div></div>',
    '</header>',
    '<section class="labs-content lab-body">',
    `<p class="labs-experiment-note"><span class="labs-experiment-badge">${escapeHtml(LABS_BETA_LABEL)}</span><span>${escapeHtml(LABS_EXPERIMENT_NOTE)}</span></p>`,
    `<div class="labs-list labs-gallery" aria-label="实验项目">${items}</div>`,
    '</section>',
    '</main>',
  ].join('');
}

/** 帮助页构建期静态内容：把产品定义与常见问题放进文档页，供不执行 JS 的爬虫读取。 */
export function renderHelpStaticContent(): string {
  return renderToStaticMarkup(
    React.createElement(
      'div',
      { className: 'min-h-screen bg-canvas px-4 py-6' },
      React.createElement(
        'div',
        { className: 'mx-auto max-w-3xl space-y-6' },
        React.createElement(ProductIntroCard),
        React.createElement(ProductFaqSection),
      ),
    ),
  );
}

/** 按模块和路径生成构建期静态内容。 */
export function createRouteStaticContent(pathname: string, moduleId: WebModuleId): string {
  if (moduleId === 'labs' && (pathname === '/labs' || pathname === '/labs/' || pathname === '/labs/index.html')) {
    return renderLabsGalleryShell();
  }
  if (moduleId === 'app' && (pathname === '/help' || pathname === '/help/' || pathname === '/help/index.html')) {
    return renderHelpStaticContent();
  }
  return createBootShell();
}

const ROOT_PLACEHOLDER = '<div id="root"></div>';

/** 将静态内容写入 Vite 生成的入口 HTML 的 #root 容器。 */
export function applyStaticShellContent(html: string, content: string): string {
  if (!html.includes(ROOT_PLACEHOLDER)) return html;
  return html.replace(ROOT_PLACEHOLDER, `<div id="root">${content}</div>`);
}

/**
 * GitHub Pages 只有一个 404.html：按路径前缀把动态深链送回对应模块，
 * 原路径放在 __hh_fallback 参数里，由模块入口启动时还原。
 */
export function createModuleFallbackHtml(): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <title>页面不存在 | 哈哈简谱</title>
  </head>
  <body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#3f3a34;background:#faf8f4">
    <main style="text-align:center;max-width:28rem">
      <h1 style="margin:0 0 12px;font-size:1.25rem">页面不存在</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6">这个地址没有对应的页面，可能已经移动或被删除。</p>
      <p style="margin:0;font-size:14px"><a href="/">返回首页</a> · <a href="/labs/">进入实验室</a></p>
    </main>
    <script>
      (function () {
        var path = window.location.pathname;
        var target = null;
        if (/^\\/score(?:\\/|$)/.test(path) || /^\\/edit(?:\\/|$)/.test(path)) target = '/';
        else if (/^\\/labs?(?:\\/|$)/.test(path)) target = '/labs/';
        else if (/^\\/m(?:\\/|$)/.test(path)) target = '/m/';
        if (!target) return;
        var original = window.location.pathname + window.location.search + window.location.hash;
        window.location.replace(target + '?__hh_fallback=' + encodeURIComponent(original));
      })();
    </script>
  </body>
</html>
`;
}
