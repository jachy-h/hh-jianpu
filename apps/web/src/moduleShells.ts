import { LAB_EXPERIMENTS } from './features/labs/gallery';
import { LABS_BETA_LABEL, LABS_EXPERIMENT_NOTE } from './features/labs/config';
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
    '<div class="static-boot-shell" style="min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#3f3a34;background:#faf8f4">',
    '<div role="status" aria-live="polite" style="text-align:center">',
    '<p style="margin:0;font-size:14px">正在加载…</p>',
    '</div>',
    '</div>',
  ].join('');
}

/** 实验室画廊的构建期真实内容，来源与 LabsPage 共用 LAB_EXPERIMENTS。 */
export function renderLabsGalleryShell(): string {
  const items = LAB_EXPERIMENTS.map(experiment => {
    const externalAttrs = experiment.external
      ? ' target="_blank" rel="noopener noreferrer"'
      : '';
    const ariaLabel = experiment.external
      ? ` aria-label="${escapeHtml(experiment.title)}（在新标签页打开）"`
      : '';
    const footer = experiment.external ? '打开外部实验' : '进入实验';
    return [
      `<a class="labs-item" href="${escapeHtml(experiment.path)}"${externalAttrs}${ariaLabel}>`,
      `<div class="labs-cover labs-cover--${escapeHtml(experiment.cover)}" data-cover="${escapeHtml(experiment.cover)}" aria-hidden="true"></div>`,
      '<span class="labs-item-body">',
      `<span class="labs-item-meta"><span>${escapeHtml(experiment.tag)}</span></span>`,
      `<span class="labs-title">${escapeHtml(experiment.title)}</span>`,
      `<span class="labs-description">${escapeHtml(experiment.description)}</span>`,
      `<span class="labs-item-footer"><span>${footer}</span><span class="labs-arrow" aria-hidden="true">↗</span></span>`,
      '</span>',
      '</a>',
    ].join('');
  }).join('');

  return [
    '<main class="lab-shell labs-page labs-gallery-page">',
    '<header class="lab-page-heading">',
    '<a class="lab-page-back" href="/">← 返回首页</a>',
    '<div class="lab-page-heading-row"><div><h1>实验室</h1><p>探索曲谱、音色和练习工具。</p></div></div>',
    '</header>',
    '<section class="labs-content lab-body">',
    `<p class="labs-experiment-note"><span class="labs-experiment-badge">${escapeHtml(LABS_BETA_LABEL)}</span><span>${escapeHtml(LABS_EXPERIMENT_NOTE)}</span></p>`,
    `<div class="labs-list labs-gallery" aria-label="实验项目">${items}</div>`,
    '</section>',
    '</main>',
  ].join('');
}

/** 按模块和路径生成构建期静态内容。 */
export function createRouteStaticContent(pathname: string, moduleId: WebModuleId): string {
  if (moduleId === 'labs' && (pathname === '/labs' || pathname === '/labs/' || pathname === '/labs/index.html')) {
    return renderLabsGalleryShell();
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
        if (!target) return;
        var original = window.location.pathname + window.location.search + window.location.hash;
        window.location.replace(target + '?__hh_fallback=' + encodeURIComponent(original));
      })();
    </script>
  </body>
</html>
`;
}
