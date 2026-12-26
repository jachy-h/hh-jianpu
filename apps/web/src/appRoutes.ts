/**
 * 主应用已知顶层路由；构建时生成对应的静态 HTML 壳，避免 GitHub Pages 首请求落到 404。
 * 与 App.tsx 中的 Route 定义保持一致，动态曲谱 ID 路径由 404.html 回退加载主应用。
 */
export const APP_SHELL_ROUTES: readonly string[] = [
  '/score',
  '/edit',
  '/labs',
  '/labs/accompaniment',
  '/labs/staff',
  '/labs/reading',
  '/labs/solfege',
  '/labs/sing-score',
  '/labs/conflicts',
  '/labs/folk',
  '/labs/timbres',
  '/labs/recognition',
  '/labs/harmonica',
  '/labs/instruments',
  '/labs/transpose',
  '/labs/recording-result',
  '/labs/artwork-studio',
  '/labs/layout',
  '/labs/beat-visualizer',
  '/lab/beat-visualizer',
  '/labs/music-symbol',
  '/labs/components',
  '/help',
  '/changelog',
];

/** 兼容跳转路径的规范目标；用于生成壳页面的 canonical。 */
export function appShellCanonicalPath(pathname: string): string {
  if (pathname === '/edit' || pathname.startsWith('/edit/')) return '/score';
  if (pathname === '/lab/beat-visualizer') return '/labs/beat-visualizer';
  if (pathname === '/labs/harmonica') return '/labs/instruments';
  return pathname;
}

export function appShellOutputPath(pathname: string): string {
  return `${pathname.replace(/^\/+|\/+$/g, '')}/index.html`;
}
