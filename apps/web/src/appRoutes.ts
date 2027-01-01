/**
 * Web 模块与已知顶层路由清单。
 * 构建时按模块入口生成对应的静态 HTML，避免 GitHub Pages 首请求落到 404。
 * 主应用与实验室使用各自的 HTML/入口脚本；动态曲谱 ID 路径由 404.html 回退加载对应模块。
 */
export type WebModuleId = 'app' | 'labs' | 'm';

/** 主应用模块路由（列表、播放/编辑、帮助、更新日志、个人中心）。 */
export const APP_MODULE_ROUTES: readonly string[] = [
  '/score',
  '/edit',
  '/help',
  '/changelog',
  '/me',
];

/** 私有页面：需要静态壳以便直接刷新，但不进入站点地图，并标记 noindex。 */
export const APP_PRIVATE_ROUTES: readonly string[] = ['/me'];

export function isPrivateAppRoute(pathname: string): boolean {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return APP_PRIVATE_ROUTES.includes(normalized);
}

/** 实验室模块路由。 */
export const LAB_MODULE_ROUTES: readonly string[] = [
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
  '/labs/melody',
  '/labs/harmonica',
  '/labs/instruments',
  '/labs/transpose',
  '/labs/recording-result',
  '/labs/artwork-studio',
  '/labs/layout',
  '/labs/beat-visualizer',
  '/lab/beat-visualizer',
  '/labs/music-symbol',
];

/** 移动端 M 站模块路由；动态曲谱深链由 404.html 回退到 /m/ 入口。 */
export const M_MODULE_ROUTES: readonly string[] = [
  '/m',
  '/m/practice',
  '/m/tools',
  '/m/tools/ocr',
  '/m/tools/metronome',
  '/m/tools/tuner',
  '/m/library',
  '/m/editor',
  '/m/profile',
];

/** 所有需要生成静态壳的已知路由。 */
export const APP_SHELL_ROUTES: readonly string[] = [
  ...APP_MODULE_ROUTES,
  ...LAB_MODULE_ROUTES,
];

/** 包含 M 站在内的全部静态壳路由。 */
export const ALL_SHELL_ROUTES: readonly string[] = [
  ...APP_SHELL_ROUTES,
  ...M_MODULE_ROUTES,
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
  if (path === '/m' || path.startsWith('/m/')) return 'm';
  return 'app';
}

/** 已知路由对应的模块；未知路径返回 null。 */
export function moduleForShellRoute(pathname: string): WebModuleId | null {
  if (M_MODULE_ROUTES.includes(pathname)) return 'm';
  if (pathname === '/' || APP_MODULE_ROUTES.includes(pathname)) return 'app';
  if (LAB_MODULE_ROUTES.includes(pathname)) return 'labs';
  return null;
}
