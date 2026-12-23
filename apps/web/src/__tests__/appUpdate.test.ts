import { describe, expect, it, vi } from 'vitest';
import {
  buildReloadUrl,
  fetchLatestVersion,
  isAppVersionInfo,
  isRemoteBuildDifferent,
  readCurrentVersionInfo,
} from '../services/appUpdate';

function responseWith(body: unknown): Response {
  return {
    ok: true,
    json: async () => body,
  } as Response;
}

function documentWithMeta(meta: Record<string, string | null>): Document {
  return {
    querySelector: (selector: string) => {
      const name = /meta\[name="(.+)"\]/.exec(selector)?.[1];
      const content = name ? meta[name] : null;
      return content === null || content === undefined
        ? null
        : { getAttribute: () => content };
    },
  } as unknown as Document;
}

describe('Web 版本更新检测', () => {
  it('buildId 不同时判定为有更新', () => {
    expect(isRemoteBuildDifferent(
      { version: 'v0.9.1', buildId: 'new' },
      { version: 'v0.9.1', buildId: 'old' },
    )).toBe(true);
  });

  it('buildId 相同时不提示，即使版本号文本不同', () => {
    expect(isRemoteBuildDifferent(
      { version: 'v0.9.1', buildId: 'same' },
      { version: 'v0.9.0', buildId: 'same' },
    )).toBe(false);
  });

  it('缺少 buildId 时回退比较版本号', () => {
    expect(isRemoteBuildDifferent(
      { version: 'v0.9.1', buildId: '' },
      { version: 'v0.9.0', buildId: '' },
    )).toBe(true);
    expect(isRemoteBuildDifferent(
      { version: 'v0.9.1', buildId: '' },
      { version: 'v0.9.1', buildId: '' },
    )).toBe(false);
  });
});

describe('请求线上 version.json', () => {
  it('使用 no-store 和时间戳绕过浏览器与 CDN 缓存', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      responseWith({ version: 'v0.9.1', buildId: 'next' }),
    );

    const result = await fetchLatestVersion({
      baseUrl: 'https://example.com/',
      fetchImpl,
      now: () => 123,
    });

    expect(result).toEqual({ version: 'v0.9.1', buildId: 'next' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url.toString()).toBe('https://example.com/version.json?t=3f');
    expect(init).toMatchObject({ cache: 'no-store' });
  });

  it('非 2xx、非 JSON 和网络异常都静默返回 null', async () => {
    const notOk = vi.fn<typeof fetch>().mockResolvedValue({ ok: false } as Response);
    const badJson = vi.fn<typeof fetch>().mockResolvedValue({
      ok: true,
      json: async () => { throw new Error('not json'); },
    } as unknown as Response);
    const offline = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'));

    await expect(fetchLatestVersion({ fetchImpl: notOk, baseUrl: 'https://example.com/' })).resolves.toBeNull();
    await expect(fetchLatestVersion({ fetchImpl: badJson, baseUrl: 'https://example.com/' })).resolves.toBeNull();
    await expect(fetchLatestVersion({ fetchImpl: offline, baseUrl: 'https://example.com/' })).resolves.toBeNull();
  });

  it('结构不完整的响应不会被当成版本信息', async () => {
    expect(isAppVersionInfo({ version: 'v0.9.1' })).toBe(false);
    expect(isAppVersionInfo({ version: 'v0.9.1', buildId: 42 })).toBe(false);
    expect(isAppVersionInfo(null)).toBe(false);
  });
});

describe('强制刷新地址', () => {
  it('保留真实路径、已有查询参数和片段，并覆盖旧的 __v', () => {
    expect(buildReloadUrl(
      'https://example.com/score/score-1?foo=1&__v=old#section',
      'next',
    )).toBe('https://example.com/score/score-1?foo=1&__v=next#section');
  });

  it('无查询参数时只增加版本参数并保留路径', () => {
    expect(buildReloadUrl('https://example.com/help#symbols', 'next'))
      .toBe('https://example.com/help?__v=next#symbols');
  });

  it('旧 Hash 地址在迁移前刷新时仍可保留完整片段', () => {
    expect(buildReloadUrl('https://example.com/?__v=old#/labs', 'next'))
      .toBe('https://example.com/?__v=next#/labs');
  });
});

describe('读取当前页面版本', () => {
  it('从 meta 读取版本号和构建指纹', () => {
    const doc = documentWithMeta({
      'app-version': 'v0.9.1',
      'app-build-id': 'build-1',
    });
    expect(readCurrentVersionInfo(doc)).toEqual({ version: 'v0.9.1', buildId: 'build-1' });
  });

  it('没有版本 meta 时返回 null', () => {
    expect(readCurrentVersionInfo(documentWithMeta({}))).toBeNull();
  });
});
