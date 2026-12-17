import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ArtworkStudioRequestError,
  buildIdeationPrompt,
  composePreviewPrompt,
  createArtworkStudioMiddleware,
  parseIdeationIdeas,
  parseManifestHistory,
  registerXiaoArtwork,
} from './api.mjs';

const temporaryDirectories = [];
const fixedNow = () => new Date('2026-12-17T08:00:00.000Z');

const manifestFixture = `import xiaoInk from './artworks/xiao-01-ink.jpg';
import xiaoDunhuang from './artworks/xiao-07-dunhuang.jpg';
// __ARTWORK_STUDIO_IMPORTS__

export interface XiaoArtwork { id: string }

export const XIAO_ARTWORKS: readonly XiaoArtwork[] = [
  { id: 'xiao-01-ink', label: '水墨写意', source: xiaoInk, edgeColors: ['#b4a797', '#0f131b'], layout: 'gallery', prompt: '历史水墨提示词' },
  { id: 'xiao-07-dunhuang', label: '敦煌岩彩', source: xiaoDunhuang, edgeColors: ['#645136', '#0e1015'], layout: 'gallery' },
  // __ARTWORK_STUDIO_ENTRIES__
  {
    id: 'xiao-08-moonlit-roof',
    label: '月下箫声',
    source: moonlitRoof,
    edgeColors: ['#a6a6be', '#d6d5dd'],
    layout: 'classic',
  },
];
`;

async function makeWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'hh-artwork-studio-'));
  temporaryDirectories.push(root);
  const batchRoot = join(root, 'docs', '宣传', 'result-artwork');
  const artworksDir = join(root, 'artworks');
  const manifestPath = join(root, 'xiaoArtworks.ts');
  await mkdir(artworksDir, { recursive: true });
  await writeFile(manifestPath, manifestFixture, 'utf8');
  return { root, batchRoot, artworksDir, manifestPath };
}

function jsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return data; },
    async text() { return JSON.stringify(data); },
  };
}

function binaryResponse(buffer) {
  return {
    ok: true,
    status: 200,
    async arrayBuffer() { return Uint8Array.from(buffer).buffer; },
  };
}

function createGatewayMock(overrides = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const target = String(url);
    calls.push({ url: target, init });
    if (overrides.fetch) {
      const overridden = await overrides.fetch(target, init, calls);
      if (overridden) return overridden;
    }
    if (target.endsWith('/api/generate/image')) {
      const body = JSON.parse(init.body);
      return jsonResponse({ ok: true, path: `out-${body.filename}.png`, width: 864, height: 1152 });
    }
    if (target.endsWith('/api/edit/enhance-image')) {
      return jsonResponse({ ok: true, path: 'out-enhanced.png', width: 2160, height: 2880 });
    }
    if (target.endsWith('/api/v1/credit/wallet')) {
      return jsonResponse({ wallets: [{ plan_name: 'Design Starter 年会员', total_credit: '7260' }] });
    }
    if (target.includes('/files/')) {
      return binaryResponse(Buffer.from(target.includes('-enhanced') ? 'master-bytes' : 'preview-bytes'));
    }
    return jsonResponse({ error: `unexpected ${target}` }, 404);
  };
  return { fetchImpl, calls };
}

function makeRequest({ method = 'GET', url, body, headers = {}, remoteAddress = '127.0.0.1' }) {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]);
  stream.method = method;
  stream.url = url;
  stream.socket = { remoteAddress };
  stream.headers = {
    host: '127.0.0.1:4000',
    'sec-fetch-site': 'same-origin',
    origin: 'http://127.0.0.1:4000',
    ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    ...headers,
  };
  return stream;
}

function makeResponse() {
  return {
    status: 0,
    headers: {},
    payload: undefined,
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
    },
    end(data) {
      this.payload = Buffer.isBuffer(data) ? data : data;
    },
  };
}

async function callMiddleware(middleware, options) {
  const response = makeResponse();
  await middleware(makeRequest(options), response, () => { throw new Error('不应进入 next'); });
  const text = Buffer.isBuffer(response.payload) ? response.payload.toString('utf8') : String(response.payload ?? '');
  let json;
  try { json = JSON.parse(text); } catch { json = undefined; }
  return { status: response.status, headers: response.headers, payload: response.payload, text, json };
}

function jsonRequest(method, url, body) {
  return { method, url, body };
}

function makeMiddleware(options) {
  return createArtworkStudioMiddleware({
    probePi: async () => ({ available: true, version: '1.10.0' }),
    ...options,
  });
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

describe('composePreviewPrompt', () => {
  it('把统一题材追加到风格提示词末尾并清理首尾空白', () => {
    expect(composePreviewPrompt('  月夜竖吹竹箫\n', ' 水墨写意 ')).toBe('水墨写意\n月夜竖吹竹箫');
  });
});

describe('registerXiaoArtwork', () => {
  it('在插入标记前添加 import 与画廊清单项，并保留原有条目顺序', () => {
    const updated = registerXiaoArtwork(manifestFixture, {
      id: 'xiao-09-night-rain',
      label: "夜雨'test",
      edgeColors: ['#AABBCC', '#112233'],
    });
    expect(updated).toContain("import xiao09NightRain from './artworks/xiao-09-night-rain.jpg';\n// __ARTWORK_STUDIO_IMPORTS__");
    expect(updated).toContain("{ id: 'xiao-09-night-rain', label: '夜雨\\'test', source: xiao09NightRain, edgeColors: ['#aabbcc', '#112233'], layout: 'gallery' },");
    expect(updated.indexOf("id: 'xiao-09-night-rain'")).toBeLessThan(updated.indexOf("id: 'xiao-08-moonlit-roof'"));
    expect(updated).toContain('// __ARTWORK_STUDIO_ENTRIES__');
  });

  it('拒绝重复 ID、非法颜色与缺少插入标记的清单', () => {
    expect(() => registerXiaoArtwork(manifestFixture, {
      id: 'xiao-01-ink', label: '重复', edgeColors: ['#000000', '#ffffff'],
    })).toThrow('资源 ID 已存在');
    expect(() => registerXiaoArtwork(manifestFixture, {
      id: 'xiao-09-ink', label: '新图', edgeColors: ['red', '#ffffff'],
    })).toThrow(ArtworkStudioRequestError);
    expect(() => registerXiaoArtwork('export const X = [];', {
      id: 'xiao-09-ink', label: '新图', edgeColors: ['#000000', '#ffffff'],
    })).toThrow('缺少插画工坊插入标记');
  });

  it('登记时写入提示词并转义换行与单引号', () => {
    const updated = registerXiaoArtwork(manifestFixture, {
      id: 'xiao-09-rain',
      label: '雨夜',
      edgeColors: ['#000000', '#ffffff'],
      prompt: "第一行\n含'引号'与\\反斜杠",
    });
    expect(updated).toContain("prompt: '第一行\\n含\\'引号\\'与\\\\反斜杠' },");
    const parsed = parseManifestHistory(updated);
    expect(parsed.find(entry => entry.id === 'xiao-09-rain')).toEqual({
      id: 'xiao-09-rain',
      label: '雨夜',
      prompt: "第一行\n含'引号'与\\反斜杠",
    });
  });
});

describe('历史解析与 Pi 构思解析', () => {
  it('解析清单中带提示词的条目并生成 Pi 构思提示', () => {
    const history = parseManifestHistory(manifestFixture);
    expect(history).toEqual([{ id: 'xiao-01-ink', label: '水墨写意', prompt: '历史水墨提示词' }]);
    const prompt = buildIdeationPrompt(history, '春日空灵', 4);
    expect(prompt).toContain('水墨写意');
    expect(prompt).toContain('历史水墨提示词');
    expect(prompt).toContain('构思 4 个');
    expect(prompt).toContain('春日空灵');
    expect(prompt).toContain('JSON 数组');
  });

  it('解析纯 JSON 或代码块建议，过滤重复与历史重名', () => {
    const history = [{ id: 'xiao-01-ink', label: '水墨写意', prompt: '历史' }];
    const raw = '```json\n[\n' +
      '{"slug":"Glass-Bloom","name":"玻璃花影","prompt":"晶莹玻璃质感，冷暖光折射。","rationale":"通透梦幻"},\n' +
      '{"slug":"glass-bloom","name":"重复标识","prompt":"重复","rationale":"重复"},\n' +
      '{"slug":"ink","name":"水墨写意","prompt":"重复历史名称","rationale":"重复"}\n' +
      ']\n```\n以上是建议。';
    const ideas = parseIdeationIdeas(raw, { count: 6, history });
    expect(ideas).toEqual([
      { slug: 'glass-bloom', name: '玻璃花影', prompt: '晶莹玻璃质感，冷暖光折射。', rationale: '通透梦幻' },
    ]);
    expect(() => parseIdeationIdeas('无法解析', { count: 6, history })).toThrow('不是有效 JSON');
    expect(() => parseIdeationIdeas('[]', { count: 6, history })).toThrow('未返回可用的新风格建议');
  });
});

describe('插画工坊开发中间件', () => {
  it('status 返回网关余额、最新批次与下一个建议编号', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock();
    const middleware = makeMiddleware({ workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl, now: fixedNow });
    const result = await callMiddleware(middleware, { url: '/__artwork-studio/status' });
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({
      gateway: { available: true, credits: 7260, planName: 'Design Starter 年会员' },
      pi: { available: true, version: '1.10.0' },
      latestBatchId: null,
      nextArtworkNumber: 9,
    });
  });

  it('网关不可用时 status 仍返回 200 与明确错误', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const middleware = makeMiddleware({
      workspaceRoot: root, batchRoot, artworksDir, manifestPath,
      fetchImpl: async () => { throw new Error('connect ECONNREFUSED'); },
      now: fixedNow,
    });
    const result = await callMiddleware(middleware, { url: '/__artwork-studio/status' });
    expect(result.status).toBe(200);
    expect(result.json.gateway.available).toBe(false);
    expect(result.json.gateway.error).toContain('MiniMax Design');
    expect(result.json.nextArtworkNumber).toBe(9);
  });

  it('pi 不可用时 status 标记未就绪，ideate 返回清晰错误', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock();
    const unavailable = makeMiddleware({
      workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl,
      probePi: async () => ({ available: false, error: '未找到本地 pi 命令' }),
      now: fixedNow,
    });
    const status = await callMiddleware(unavailable, { url: '/__artwork-studio/status' });
    expect(status.json.pi).toEqual({ available: false, error: '未找到本地 pi 命令' });

    const noPi = createArtworkStudioMiddleware({
      workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl,
      piBin: '/definitely-missing-pi-binary', now: fixedNow,
    });
    const failed = await callMiddleware(noPi, jsonRequest('POST', '/__artwork-studio/ideate', { count: 3 }));
    expect(failed.status).toBe(503);
    expect(failed.json.error).toContain('pi');
  });

  it('ideate 调用本地 Pi 并返回过滤后的风格建议，不写文件', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock();
    const piPrompts = [];
    const middleware = makeMiddleware({
      workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl,
      runPi: async (prompt, options) => {
        piPrompts.push({ prompt, options });
        return '```json\n[\n' +
          '{"slug":"glass-bloom","name":"玻璃花影","prompt":"晶莹玻璃质感，冷暖光折射。","rationale":"通透梦幻"},\n' +
          '{"slug":"ink","name":"水墨写意","prompt":"与历史重复","rationale":"应过滤"}\n' +
          ']\n```';
      },
      now: fixedNow,
    });
    const result = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/ideate', { brief: '春日空灵', count: 5 }));
    expect(result.status).toBe(200);
    expect(result.json).toEqual({
      ideas: [{ slug: 'glass-bloom', name: '玻璃花影', prompt: '晶莹玻璃质感，冷暖光折射。', rationale: '通透梦幻' }],
      historyCount: 1,
    });
    expect(piPrompts[0].options).toEqual({ piBin: 'pi' });
    expect(piPrompts[0].prompt).toContain('春日空灵');
    expect(piPrompts[0].prompt).toContain('水墨写意');
    expect(piPrompts[0].prompt).toContain('构思 5 个');

    const badCount = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/ideate', { count: 12 }));
    expect(badCount.status).toBe(422);
    const longBrief = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/ideate', { brief: 'x'.repeat(1001) }));
    expect(longBrief.status).toBe(422);
  });

  it('ideate 透传 Pi 超时或失败错误', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock();
    const middleware = makeMiddleware({
      workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl,
      runPi: async () => { throw new ArtworkStudioRequestError('本地 Pi 构思超时，请稍后重试。', 504); },
      now: fixedNow,
    });
    const result = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/ideate', { count: 2 }));
    expect(result.status).toBe(504);
    expect(result.json.error).toContain('超时');
  });

  it('history 读取全部批次并按更新时间倒序，跳过损坏记录', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock();
    const middleware = makeMiddleware({ workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl, now: fixedNow });
    await mkdir(join(batchRoot, '2026-12-16'), { recursive: true });
    await writeFile(join(batchRoot, '2026-12-16', 'batch.json'), JSON.stringify({
      batchId: '2026-12-16', createdAt: '2026-12-16T08:00:00.000Z', updatedAt: '2026-12-16T08:00:00.000Z',
      basePrompt: '旧题材', items: [{ slug: 'old', name: '旧风格', prompt: '旧提示词', confirmed: false, preview: null, master: null, imported: null }],
    }));
    await mkdir(join(batchRoot, '2026-12-17'), { recursive: true });
    await writeFile(join(batchRoot, '2026-12-17', 'batch.json'), JSON.stringify({
      batchId: '2026-12-17', createdAt: '2026-12-17T08:00:00.000Z', updatedAt: '2026-12-17T09:00:00.000Z',
      basePrompt: '新题材', items: [{ slug: 'new', name: '新风格', prompt: '新提示词', confirmed: true, preview: { file: 'new.png', width: 864, height: 1152, generatedAt: '2026-12-17T09:00:00.000Z' }, master: null, imported: null }],
    }));
    await mkdir(join(batchRoot, 'broken'), { recursive: true });
    await writeFile(join(batchRoot, 'broken', 'batch.json'), '{not json');
    const result = await callMiddleware(middleware, { url: '/__artwork-studio/history' });
    expect(result.status).toBe(200);
    expect(result.json.batches.map(batch => batch.batchId)).toEqual(['2026-12-17', '2026-12-16']);
    expect(result.json.batches[0].basePrompt).toBe('新题材');
    expect(result.json.batches[1].items[0].prompt).toBe('旧提示词');
  });

  it('preview 生成预览、保存批次记录，并保留失败项供单独重试', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock({
      fetch: async (target, init) => {
        if (!target.endsWith('/api/generate/image')) return undefined;
        const body = JSON.parse(init.body);
        if (body.prompt.includes('会失败')) return jsonResponse({ error: '模拟生成失败' }, 502);
        return undefined;
      },
    });
    const middleware = makeMiddleware({ workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl, now: fixedNow });
    const result = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/preview', {
      batchId: '2026-12-17',
      basePrompt: '竖吹竹箫',
      styles: [
        { slug: 'ink', name: '水墨写意', prompt: '水墨' },
        { slug: 'bad', name: '失败风格', prompt: '会失败' },
      ],
    }));
    expect(result.status).toBe(200);
    expect(result.json.ok).toBe(true);
    expect(result.json.results.map(item => [item.slug, item.ok])).toEqual([['ink', true], ['bad', false]]);
    expect(result.json.batch.items).toHaveLength(2);
    const ink = result.json.batch.items.find(item => item.slug === 'ink');
    expect(ink.preview).toMatchObject({ file: 'ink.png', width: 864, height: 1152 });
    expect(ink.confirmed).toBe(false);
    const bad = result.json.batch.items.find(item => item.slug === 'bad');
    expect(bad.preview).toBeNull();
    expect(bad.previewError).toContain('模拟生成失败');
    const previewBytes = await readFile(join(batchRoot, '2026-12-17', 'preview', 'ink.png'), 'utf8');
    expect(previewBytes).toBe('preview-bytes');
    const batchJson = JSON.parse(await readFile(join(batchRoot, '2026-12-17', 'batch.json'), 'utf8'));
    expect(batchJson).toMatchObject({ batchId: '2026-12-17', basePrompt: '竖吹竹箫' });
    const generateCall = gateway.calls.find(call => call.url.endsWith('/api/generate/image'));
    const body = JSON.parse(generateCall.init.body);
    expect(body).toMatchObject({
      backend: 'openai',
      model_id: 'gpt-image-2',
      params: { model_name: 'gpt-image-2', aspect_ratio: '3:4', resolution: '1k', quality: 'low' },
    });
    expect(body.prompt).toBe('水墨\n竖吹竹箫');
  });

  it('confirm 与 enhance 写入确认状态并生成 2160×2880 放大稿', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock();
    const middleware = makeMiddleware({ workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl, now: fixedNow });
    await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/preview', {
      batchId: '2026-12-17', basePrompt: '竖吹竹箫',
      styles: [{ slug: 'ink', name: '水墨写意', prompt: '水墨' }],
    }));
    const unconfirmed = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/enhance', {
      batchId: '2026-12-17', slugs: ['ink'],
    }));
    expect(unconfirmed.status).toBe(422);
    expect(unconfirmed.json.error).toContain('请先确认采用');

    const confirmed = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/confirm', {
      batchId: '2026-12-17', confirmedSlugs: ['ink'],
    }));
    expect(confirmed.status).toBe(200);
    expect(confirmed.json.batch.items[0].confirmed).toBe(true);

    const enhanced = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/enhance', {
      batchId: '2026-12-17', slugs: ['ink'],
    }));
    expect(enhanced.status).toBe(200);
    expect(enhanced.json.results[0].ok).toBe(true);
    expect(enhanced.json.batch.items[0].master).toMatchObject({ file: 'ink.png', width: 2160, height: 2880 });
    expect(await readFile(join(batchRoot, '2026-12-17', 'masters', 'ink.png'), 'utf8')).toBe('master-bytes');
    const enhanceCall = gateway.calls.find(call => call.url.endsWith('/api/edit/enhance-image'));
    const body = JSON.parse(enhanceCall.init.body);
    expect(body).toMatchObject({ tool_version: 'professional', target_width: 2160, target_height: 2880 });
    expect(body.image_path).toContain(join(batchRoot, '2026-12-17', 'preview', 'ink.png'));
  });

  it('import 调用转换脚本、登记清单并更新批次记录', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock();
    const importedCallbacks = [];
    const importCalls = [];
    const runImport = async (options) => {
      importCalls.push(options);
      await writeFile(join(options.outputDir, `${options.id}.jpg`), 'converted-jpeg');
      return { stdout: '', stderr: '' };
    };
    const middleware = makeMiddleware({
      workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl,
      runImport, onArtworkImported: payload => importedCallbacks.push(payload), now: fixedNow,
    });
    await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/preview', {
      batchId: '2026-12-17', basePrompt: '竖吹竹箫',
      styles: [{ slug: 'ink', name: '水墨写意', prompt: '水墨' }],
    }));
    await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/confirm', {
      batchId: '2026-12-17', confirmedSlugs: ['ink'],
    }));
    await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/enhance', {
      batchId: '2026-12-17', slugs: ['ink'],
    }));

    const duplicate = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/import', {
      batchId: '2026-12-17',
      items: [{ slug: 'ink', artworkId: 'xiao-01-ink', label: '水墨写意', edgeColors: ['#aabbcc', '#112233'] }],
    }));
    expect(duplicate.status).toBe(422);
    expect(duplicate.json.error).toContain('资源 ID 已存在');

    const result = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/import', {
      batchId: '2026-12-17',
      items: [{ slug: 'ink', artworkId: 'xiao-09-ink', label: '水墨写意', edgeColors: ['#AABBCC', '#112233'] }],
    }));
    expect(result.status).toBe(200);
    expect(result.json.results[0]).toMatchObject({ slug: 'ink', ok: true });
    expect(importCalls[0]).toMatchObject({ id: 'xiao-09-ink' });
    expect(importCalls[0].source).toContain(join(batchRoot, '2026-12-17', 'masters', 'ink.png'));
    expect(await readFile(join(artworksDir, 'xiao-09-ink.jpg'), 'utf8')).toBe('converted-jpeg');
    const manifest = await readFile(manifestPath, 'utf8');
    expect(manifest).toContain("import xiao09Ink from './artworks/xiao-09-ink.jpg';");
    expect(manifest).toContain("{ id: 'xiao-09-ink', label: '水墨写意', source: xiao09Ink, edgeColors: ['#aabbcc', '#112233'], layout: 'gallery', prompt: '水墨\\n竖吹竹箫' },");
    expect(importedCallbacks).toEqual([{ batchId: '2026-12-17', ids: ['xiao-09-ink'] }]);
    const batchJson = JSON.parse(await readFile(join(batchRoot, '2026-12-17', 'batch.json'), 'utf8'));
    expect(batchJson.items[0].imported).toMatchObject({ artworkId: 'xiao-09-ink', label: '水墨写意', edgeColors: ['#aabbcc', '#112233'] });

    const again = await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/import', {
      batchId: '2026-12-17',
      items: [{ slug: 'ink', artworkId: 'xiao-10-ink', label: '水墨写意', edgeColors: ['#aabbcc', '#112233'] }],
    }));
    expect(again.status).toBe(422);
    expect(again.json.error).toContain('已导入');
  });

  it('拒绝非本机、跨站请求与路径穿越，并安全提供预览文件', async () => {
    const { root, batchRoot, artworksDir, manifestPath } = await makeWorkspace();
    const gateway = createGatewayMock();
    const middleware = makeMiddleware({ workspaceRoot: root, batchRoot, artworksDir, manifestPath, fetchImpl: gateway.fetchImpl, now: fixedNow });
    await callMiddleware(middleware, jsonRequest('POST', '/__artwork-studio/preview', {
      batchId: '2026-12-17', basePrompt: '竖吹竹箫',
      styles: [{ slug: 'ink', name: '水墨写意', prompt: '水墨' }],
    }));
    const file = await callMiddleware(middleware, { url: '/__artwork-studio/file/2026-12-17/preview/ink.png' });
    expect(file.status).toBe(200);
    expect(file.headers['Content-Type']).toBe('image/png');
    expect(file.payload.toString('utf8')).toBe('preview-bytes');
    const traversal = await callMiddleware(middleware, { url: '/__artwork-studio/file/2026-12-17/preview/..%2Fbatch.json' });
    expect(traversal.status).toBe(404);
    const remote = await callMiddleware(middleware, { url: '/__artwork-studio/status', remoteAddress: '192.168.1.9' });
    expect(remote.status).toBe(403);
    const crossSite = await callMiddleware(middleware, { url: '/__artwork-studio/status', headers: { 'sec-fetch-site': 'cross-site' } });
    expect(crossSite.status).toBe(403);
    const badBatch = await callMiddleware(middleware, { url: '/__artwork-studio/batch?batchId=../etc' });
    expect(badBatch.status).toBe(422);
    const missing = await callMiddleware(middleware, { url: '/__artwork-studio/file/2026-12-17/preview/missing.png' });
    expect(missing.status).toBe(404);
  });
});
