/**
 * Web 模块与已知顶层路由清单。
 * 构建时按模块入口生成对应的静态 HTML，避免 GitHub Pages 首请求落到 404。
 * 主应用与实验室使用各自的 HTML/入口脚本；动态曲谱 ID 路径由 404.html 回退加载对应模块。
 */
export type WebModuleId = 'app' | 'labs';

/** 主应用模块路由（列表、播放/编辑、帮助、更新日志）。 */
export const APP_MODULE_ROUTES: readonly string[] = [
  '/score',
  '/edit',
  '/help',
  '/changelog',
];

/** 实验室模块路由。 */
export const LAB_MODULE_ROUTES: readonly string[] = [
  '/labs',
  '/labs/accompaniment',
  '/labs/staff',
  '/labs/recording-enhancement',
  '/labs/video',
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
];

/** 所有需要生成静态壳的已知路由。 */
export const APP_SHELL_ROUTES: readonly string[] = [
  ...APP_MODULE_ROUTES,
  ...LAB_MODULE_ROUTES,
];

/** 兼容跳转路径的规范目标；用于生成壳页面的 canonical。 */
export function appShellCanonicalPath(pathname: string): string {
  if (pathname === '/edit' || pathname.startsWith('/edit/')) return '/score';
  if (pathname === '/lab/beat-visualizer') return '/labs/beat-visualizer';
  if (pathname === '/labs/harmonica') return '/labs/instruments';
  return pathname;
}

export function appShellOutputPath(pathname: string): string {
  const trimmed = pathname.replace(/^\/+|\/+$/g, '');
  return trimmed ? `${trimmed}/index.html` : 'index.html';
}

/**
 * 判断运行时路径属于哪个 Web 模块。
 * 开发服务器、404 分发与静态壳生成共用同一套前缀规则。
 */
export function moduleForPathname(pathname: string): WebModuleId {
  const path = pathname || '/';
  if (path === '/lab' || path.startsWith('/lab/') || path === '/labs' || path.startsWith('/labs/')) {
    return 'labs';
  }
  return 'app';
}

/** 已知路由对应的模块；未知路径返回 null。 */
export function moduleForShellRoute(pathname: string): WebModuleId | null {
  if (pathname === '/' || APP_MODULE_ROUTES.includes(pathname)) return 'app';
  if (LAB_MODULE_ROUTES.includes(pathname)) return 'labs';
  return null;
}
