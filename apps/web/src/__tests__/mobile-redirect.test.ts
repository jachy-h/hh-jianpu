import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MOBILE_REDIRECT_CONFIG,
  MOBILE_REDIRECT_DESKTOP_STORAGE_KEY,
  MOBILE_REDIRECT_DESKTOP_QUERY_PARAM,
  MOBILE_REDIRECT_SCRIPT_MARKER,
  M_BUILTIN_SCORE_IDS,
  buildMobileRedirectScript,
  mobileRedirectRuntime,
  type MobileRedirectHost,
} from '../mobileRedirect';
import { MOBILE_LAYOUT_QUERY } from '../hooks/mobileLayout';
import { BUILTIN_SCORES } from '../m/catalog';

const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

interface HostState {
  readonly pathname?: string;
  readonly search?: string;
  readonly hash?: string;
  readonly userAgent?: string;
  readonly layoutMatches?: boolean;
  readonly coarsePointer?: boolean;
  readonly storage?: Readonly<Record<string, string>>;
}

function createHost(state: HostState = {}) {
  const replace = vi.fn();
  const store = new Map<string, string>(Object.entries(state.storage ?? {}));
  const layoutMatches = state.layoutMatches ?? true;
  const coarsePointer = state.coarsePointer ?? true;
  const host: MobileRedirectHost = {
    location: {
      pathname: state.pathname ?? '/',
      search: state.search ?? '',
      hash: state.hash ?? '',
      origin: 'https://hh-jianpu.jinyu.cool',
      replace,
    },
    navigator: { userAgent: state.userAgent ?? MOBILE_UA },
    matchMedia: query => ({
      matches: query === MOBILE_LAYOUT_QUERY ? layoutMatches : query === '(pointer: coarse)' ? coarsePointer : false,
    }),
    sessionStorage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => { store.set(key, value); },
    },
  };
  return { host, replace, store };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('首次进入 M 站跳转运行时', () => {
  it('手机从听音扒谱进入草稿时保留带待校验面板的完整编辑器', () => {
    const { host, replace } = createHost({ pathname: '/score/local-draft', search: '?from=melody-lab' });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, host);
    expect(replace).not.toHaveBeenCalled();
  });

  it('手机竖屏访问首页进入 /m/，保留查询与片段', () => {
    const { host, replace } = createHost({ pathname: '/', search: '?from=share', hash: '#top' });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, host);
    expect(replace).toHaveBeenCalledWith('/m/?from=share#top');
  });

  it('手机横屏矮屏触控设备按小屏布局跳转', () => {
    const { host, replace } = createHost({ pathname: '/', layoutMatches: true, coarsePointer: true });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, host);
    expect(replace).toHaveBeenCalledWith('/m/');
  });

  it('桌面宽屏、桌面窄窗口与平板不跳转', () => {
    for (const state of [
      { layoutMatches: false, coarsePointer: false, userAgent: DESKTOP_UA },
      { layoutMatches: true, coarsePointer: false, userAgent: DESKTOP_UA },
      { layoutMatches: false, coarsePointer: true, userAgent: MOBILE_UA },
    ] satisfies HostState[]) {
      const { host, replace } = createHost(state);
      mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, host);
      expect(replace, JSON.stringify(state)).not.toHaveBeenCalled();
    }
  });

  it('爬虫 UA 不跳转', () => {
    const { host, replace } = createHost({
      userAgent: 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, host);
    expect(replace).not.toHaveBeenCalled();
  });

  it('?desktop=1 留在桌面版并在本会话内保持', () => {
    const first = createHost({ pathname: '/', search: `?${MOBILE_REDIRECT_DESKTOP_QUERY_PARAM}=1` });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, first.host);
    expect(first.replace).not.toHaveBeenCalled();
    expect(first.store.get(MOBILE_REDIRECT_DESKTOP_STORAGE_KEY)).toBe('1');

    const second = createHost({
      pathname: '/',
      storage: { [MOBILE_REDIRECT_DESKTOP_STORAGE_KEY]: '1' },
    });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, second.host);
    expect(second.replace).not.toHaveBeenCalled();
  });

  it('映射主站曲谱与编辑入口并保留 query/hash', () => {
    const cases: Array<[string, string]> = [
      ['/score', '/m/editor'],
      ['/score/', '/m/editor'],
      ['/score/m_local_1?mode=listen#m2', '/m/score/m_local_1?mode=listen#m2'],
      ['/edit/m_local_1?x=1', '/m/editor/m_local_1?x=1'],
      ['/edit', '/m/editor'],
      ['/score/library/examples/l_mxpsrp0s4c7f?mode=practice', '/m/score/l_mxpsrp0s4c7f?mode=practice'],
    ];
    for (const [path, expected] of cases) {
      const url = new URL(path, 'https://hh-jianpu.jinyu.cool');
      const { host, replace } = createHost({ pathname: url.pathname, search: url.search, hash: url.hash });
      mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, host);
      expect(replace, path).toHaveBeenCalledWith(expected);
    }
  });

  it('M 站没有对应页面的路径不跳转', () => {
    for (const pathname of [
      '/m/',
      '/m/score/abc',
      '/labs',
      '/labs/melody',
      '/classroom/',
      '/help',
      '/changelog',
      '/score/community/c_1',
      '/score/library/examples/l_not_in_m',
      '/_/dashboard/',
      '/merry',
    ]) {
      const { host, replace } = createHost({ pathname });
      mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, host);
      expect(replace, pathname).not.toHaveBeenCalled();
    }
  });

  it('动态深链经 __hh_fallback 还原后映射到 M 站', () => {
    const score = createHost({
      pathname: '/',
      search: '?__hh_fallback=%2Fscore%2Fm_local_1%3Fmode%3Dpractice',
    });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, score.host);
    expect(score.replace).toHaveBeenCalledWith('/m/score/m_local_1?mode=practice');

    const unsupported = createHost({
      pathname: '/',
      search: '?__hh_fallback=%2Flabs%2Fmelody',
    });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, unsupported.host);
    expect(unsupported.replace).not.toHaveBeenCalled();

    const external = createHost({
      pathname: '/',
      search: '?__hh_fallback=%2F%2Fevil.example%2Fscore',
    });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, external.host);
    expect(external.replace).not.toHaveBeenCalled();
  });

  it('兼容旧 HashRouter 根路径书签', () => {
    const { host, replace } = createHost({
      pathname: '/',
      search: '?__v=old',
      hash: '#/score/m_local_1?mode=read',
    });
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG, host);
    expect(replace).toHaveBeenCalledWith('/m/score/m_local_1?__v=old&mode=read');
  });

  it('不监听 resize 或横竖屏变化，只在调用时判断一次', () => {
    const addEventListener = vi.fn();
    const { host, replace } = createHost({ pathname: '/' });
    const windowStub = {
      ...host,
      addEventListener,
    } as unknown as Window & typeof globalThis;
    vi.stubGlobal('window', windowStub);
    mobileRedirectRuntime(MOBILE_REDIRECT_CONFIG);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(addEventListener).not.toHaveBeenCalled();
  });

  it('内联脚本包含配置与入口占位标记', () => {
    const script = buildMobileRedirectScript(MOBILE_REDIRECT_CONFIG);
    expect(script).toContain('mobileRedirectRuntime');
    expect(script).toContain(MOBILE_REDIRECT_DESKTOP_STORAGE_KEY);
    expect(MOBILE_REDIRECT_SCRIPT_MARKER).toBe('<!-- hh-mobile-redirect -->');
    const readHtml = (relativePath: string) =>
      fs.readFileSync(fileURLToPath(new URL(`../../${relativePath}`, import.meta.url)), 'utf8');
    expect(readHtml('index.html')).toContain(MOBILE_REDIRECT_SCRIPT_MARKER);
    expect(readHtml('m/index.html')).not.toContain(MOBILE_REDIRECT_SCRIPT_MARKER);
    expect(readHtml('labs/index.html')).not.toContain(MOBILE_REDIRECT_SCRIPT_MARKER);
  });

  it('M 站精选曲谱 ID 与内置目录保持同步', () => {
    expect([...M_BUILTIN_SCORE_IDS].sort()).toEqual(BUILTIN_SCORES.map(score => score.id).sort());
  });
});
