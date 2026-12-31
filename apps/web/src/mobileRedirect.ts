import { MELODY_LAB_ENTRY } from './features/melody-lab/editorEntry';
import { MOBILE_LAYOUT_QUERY } from './hooks/mobileLayout';

/** 构建时在 apps/web/index.html 中替换为首次进入跳转脚本。 */
export const MOBILE_REDIRECT_SCRIPT_MARKER = '<!-- hh-mobile-redirect -->';

export const MOBILE_REDIRECT_DESKTOP_STORAGE_KEY = 'hh-jianpu:desktop-mode';
export const MOBILE_REDIRECT_DESKTOP_QUERY_PARAM = 'desktop';
export const MOBILE_REDIRECT_FALLBACK_PARAM = '__hh_fallback';

/** M 站当前收录的 7 首精选内置曲谱 ID，与 m/catalog.ts 的 BUILTIN_SCORES 保持一致。 */
export const M_BUILTIN_SCORE_IDS: readonly string[] = [
  'l_nrsry0000005',
  'l_mxpsrp0s4c7f',
  'l_mxpsrp0u4n19',
  'l_mxpsrp0uetfg',
  'l_mxpsrp0r9hl2',
  'l_mxpsrp0t5e5c',
  'l_mxpsrp0uow3a',
];

export interface MobileRedirectRuntimeConfig {
  readonly builtinScoreIds: readonly string[];
  readonly desktopStorageKey: string;
  readonly desktopParam: string;
  readonly mobileLayoutQuery: string;
  readonly fallbackParam: string;
  readonly melodyLabEntry: string;
}

export interface MobileRedirectHost {
  readonly location: {
    readonly pathname: string;
    readonly search: string;
    readonly hash: string;
    readonly origin?: string;
    readonly replace: (url: string) => void;
  };
  readonly navigator?: { readonly userAgent?: string };
  readonly matchMedia?: (query: string) => { readonly matches: boolean };
  readonly sessionStorage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  };
}

/**
 * 首次进入主应用时的移动端跳转。
 * 该函数会被 toString() 后直接内联进 HTML，函数体内不能引用模块作用域变量。
 */
export function mobileRedirectRuntime(
  config: MobileRedirectRuntimeConfig,
  host?: MobileRedirectHost,
): void {
  try {
    const w = host || (typeof window !== 'undefined' ? (window as unknown as MobileRedirectHost) : null);
    if (!w || !w.location) return;
    const loc = w.location;
    let storage = null;
    try {
      storage = w.sessionStorage || null;
    } catch {
      storage = null;
    }
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(loc.search || '');
    } catch {
      return;
    }

    if (params.get(config.desktopParam) === '1') {
      try {
        if (storage) storage.setItem(config.desktopStorageKey, '1');
      } catch {
        // 隐私模式可能禁用 sessionStorage，不影响本次留在桌面版。
      }
      return;
    }
    try {
      if (storage && storage.getItem(config.desktopStorageKey) === '1') return;
    } catch {
      // 读取失败按普通移动端访问处理。
    }

    const ua = (w.navigator && w.navigator.userAgent) || '';
    if (/bot|crawler|spider|slurp|bingpreview/i.test(ua)) return;
    if (typeof w.matchMedia !== 'function') return;

    let layoutMatches = false;
    let coarsePointer = false;
    try {
      layoutMatches = w.matchMedia(config.mobileLayoutQuery).matches;
      coarsePointer = w.matchMedia('(pointer: coarse)').matches;
    } catch {
      return;
    }
    if (!layoutMatches) return;
    const mobileUserAgent = /Android|iPhone|iPod|Windows Phone|HarmonyOS|Mobile/i.test(ua);
    if (!mobileUserAgent && !coarsePointer) return;

    let pathname = loc.pathname || '/';
    let search = loc.search || '';
    let hash = loc.hash || '';

    const fallbackValue = params.get(config.fallbackParam);
    if (fallbackValue !== null) {
      if (fallbackValue.charAt(0) !== '/' || fallbackValue.charAt(1) === '/') return;
      try {
        const base = loc.origin || 'https://same-origin.invalid';
        const fallbackUrl = new URL(fallbackValue, base);
        if (loc.origin && fallbackUrl.origin !== loc.origin) return;
        pathname = fallbackUrl.pathname;
        search = fallbackUrl.search;
        hash = fallbackUrl.hash;
      } catch {
        return;
      }
    }

    // 兼容旧 HashRouter 书签：/#/score/xxx 与 /#/edit/xxx。
    if ((pathname === '/' || pathname === '/index.html') && hash.indexOf('#/') === 0) {
      try {
        const legacy = new URL(hash.slice(1), 'https://legacy.invalid');
        const merged = new URLSearchParams(search);
        legacy.searchParams.forEach(function (value: string, key: string) {
          merged.set(key, value);
        });
        const mergedSearch = merged.toString();
        pathname = legacy.pathname === '/index.html' ? '/' : legacy.pathname;
        search = mergedSearch ? '?' + mergedSearch : '';
        hash = legacy.hash;
      } catch {
        // 解析失败时继续按原始路径处理。
      }
    }

    let normalized = pathname;
    if (normalized.length > 1) normalized = normalized.replace(/\/+$/, '');
    const suffix = search + hash;
    let target: string | null = null;

    if (normalized === '/' || normalized === '/index.html') {
      target = '/m/' + suffix;
    } else if (normalized === '/score' || normalized === '/edit') {
      target = '/m/editor' + suffix;
    } else {
      const editMatch = /^\/edit\/([^/]+)$/.exec(normalized);
      const localScoreMatch = /^\/score\/([^/]+)$/.exec(normalized);
      const libraryMatch = /^\/score\/library\/([^/]+)\/([^/]+)$/.exec(normalized);
      if (editMatch) {
        target = '/m/editor/' + editMatch[1] + suffix;
      } else if (localScoreMatch && localScoreMatch[1] !== 'library' && localScoreMatch[1] !== 'community') {
        // 听音扒谱的待校验面板属于主应用编辑器，窄屏也沿用该入口。
        if (new URLSearchParams(search).get('from') === config.melodyLabEntry) return;
        target = '/m/score/' + localScoreMatch[1] + suffix;
      } else if (libraryMatch) {
        const scoreId = libraryMatch[2];
        let decoded = scoreId;
        try {
          decoded = decodeURIComponent(scoreId);
        } catch {
          decoded = scoreId;
        }
        if (config.builtinScoreIds.indexOf(decoded) !== -1) {
          target = '/m/score/' + scoreId + suffix;
        }
      }
    }

    if (target) loc.replace(target);
  } catch {
    // 跳转脚本失败时静默继续主应用启动。
  }
}

export const MOBILE_REDIRECT_CONFIG: MobileRedirectRuntimeConfig = {
  builtinScoreIds: M_BUILTIN_SCORE_IDS,
  desktopStorageKey: MOBILE_REDIRECT_DESKTOP_STORAGE_KEY,
  desktopParam: MOBILE_REDIRECT_DESKTOP_QUERY_PARAM,
  mobileLayoutQuery: MOBILE_LAYOUT_QUERY,
  fallbackParam: MOBILE_REDIRECT_FALLBACK_PARAM,
  melodyLabEntry: MELODY_LAB_ENTRY,
};

/** 生成可同步内联到主应用 <head> 的脚本，页面首次解析时立即执行。 */
export function buildMobileRedirectScript(config: MobileRedirectRuntimeConfig = MOBILE_REDIRECT_CONFIG): string {
  return `(${mobileRedirectRuntime.toString()})(${JSON.stringify(config)});`;
}
