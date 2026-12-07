import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ScoreLibraryRequestError,
  createCategoryId,
  createScoreFileStem,
  createScoreLibraryMiddleware,
  planScoreSave,
  writeScoreSave,
} from './api.mjs';

const categories = [
  { id: 'examples', name: '示例曲谱', order: 10, enabled: true },
  { id: 'bamboo', name: '竹笛入门', order: 20, enabled: true },
];
const fixedNow = new Date(2026, 11, 7, 9, 5, 3).getTime();
const fixedRandom = () => 0.5;
const temporaryDirectories = [];

async function makeRoot() {
  const directory = await mkdtemp(join(tmpdir(), 'hh-jianpu-library-'));
  temporaryDirectories.push(directory);
  return directory;
}

async function makeResourcesRoot() {
  const root = await makeRoot();
  for (const category of categories) {
    await mkdir(join(root, category.id), { recursive: true });
    await writeFile(join(root, category.id, 'category.jsonc'), JSON.stringify(category));
  }
  return root;
}

function makeRequest({ method = 'POST', url, body, headers = {}, remoteAddress = '127.0.0.1' }) {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  stream.method = method;
  stream.url = url;
  stream.socket = { remoteAddress };
  stream.headers = {
    host: '127.0.0.1:4000',
    'content-type': 'application/json',
    'sec-fetch-site': 'same-origin',
    origin: 'http://127.0.0.1:4000',
    ...headers,
  };
  return stream;
}

function makeResponse() {
  return {
    status: 0,
    payload: undefined,
    writeHead(status) { this.status = status; },
    end(text) { this.payload = JSON.parse(text); },
  };
}

async function callMiddleware(middleware, request) {
  const response = makeResponse();
  await middleware(request, response, () => { throw new Error('不应进入 next'); });
  return response;
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

describe('createScoreFileStem', () => {
  it('保留中文标题并追加秒级时间戳', () => {
    expect(createScoreFileStem('送别', new Date(2026, 10, 5, 8, 33, 32))).toBe('送别-20261105-083332');
  });

  it('清理路径分隔符和空白，避免写出目录外文件', () => {
    expect(createScoreFileStem('../等等/我 要', new Date(2026, 0, 2, 3, 4, 5))).toBe('等等_我-要-20260102-030405');
  });

  it('标题为空时使用占位名', () => {
    expect(createScoreFileStem('   ', new Date(2026, 0, 2, 3, 4, 5))).toBe('未命名曲谱-20260102-030405');
  });
});

describe('planScoreSave', () => {
  it('保存到已有分类并生成稳定 ID', () => {
    const plan = planScoreSave(
      { categoryId: 'bamboo', name: ' 练习曲 ', source: '1 2 3\r\n4 5 6' },
      categories,
      { now: fixedNow, random: fixedRandom },
    );
    expect(plan.categoryId).toBe('bamboo');
    expect(plan.categoryName).toBe('竹笛入门');
    expect(plan.newCategory).toBeNull();
    expect(plan.fileName).toBe('练习曲-20261207-090503.jsonc');
    expect(plan.scoreId).toMatch(/^score-\d+-[a-z0-9]{6}$/);
    const content = JSON.parse(plan.content);
    expect(content.name).toBe('练习曲');
    expect(content.source).toEqual(['1 2 3', '4 5 6']);
  });

  it('拒绝空标题、空内容和未知分类', () => {
    expect(() => planScoreSave({ categoryId: 'examples', name: ' ', source: '1' }, categories)).toThrow(ScoreLibraryRequestError);
    expect(() => planScoreSave({ categoryId: 'examples', name: 'x', source: '  ' }, categories)).toThrow('曲谱内容不能为空');
    expect(() => planScoreSave({ categoryId: 'missing', name: 'x', source: '1' }, categories)).toThrow('请选择一个有效的曲谱分类');
  });

  it('新分类默认排在现有分类之后并自动启用', () => {
    const plan = planScoreSave(
      { newCategory: { name: ' 我的收藏 ' }, name: '新歌', source: '1 2 3' },
      categories,
      { now: fixedNow, random: fixedRandom },
    );
    expect(plan.categoryId).toMatch(/^category-[a-z0-9]+$/);
    expect(plan.categoryName).toBe('我的收藏');
    expect(plan.newCategory).toMatchObject({ name: '我的收藏', order: 30, enabled: true });
  });

  it('拒绝非法或重复的分类 ID', () => {
    expect(() => planScoreSave(
      { newCategory: { name: '新分类', id: 'Bad ID' }, name: 'x', source: '1' },
      categories,
      { now: fixedNow },
    )).toThrow('分类 ID 只能包含');
    expect(() => planScoreSave(
      { newCategory: { name: '新分类', id: 'examples' }, name: 'x', source: '1' },
      categories,
      { now: fixedNow },
    )).toThrow('分类 ID 已存在');
    expect(() => planScoreSave(
      { newCategory: { name: '示例曲谱' }, name: 'x', source: '1' },
      categories,
      { now: fixedNow },
    )).toThrow('已存在同名分类');
  });
});

describe('createCategoryId', () => {
  it('冲突时追加序号', () => {
    const now = 1765000000000;
    const base = `category-${now.toString(36)}`;
    expect(createCategoryId(now, new Set([base]))).toBe(`${base}-2`);
  });
});

describe('writeScoreSave', () => {
  it('写入曲谱文件并可被现有 loader 读取', async () => {
    const root = await makeRoot();
    const plan = planScoreSave(
      { newCategory: { name: '我的收藏' }, name: '新歌', source: '1 2 3\n4 5 6' },
      categories,
      { now: fixedNow, random: fixedRandom },
    );
    const relative = await writeScoreSave(plan, root);
    expect(relative).toBe(`category-${fixedNow.toString(36)}/新歌-20261207-090503.jsonc`);

    const categoryDirectory = join(root, plan.categoryId);
    const files = await readdir(categoryDirectory);
    expect(files.sort()).toEqual(['category.jsonc', '新歌-20261207-090503.jsonc']);
    const config = JSON.parse(await readFile(join(categoryDirectory, 'category.jsonc'), 'utf8'));
    expect(config).toEqual({ id: plan.categoryId, name: '我的收藏', order: 30, enabled: true });
    const score = JSON.parse(await readFile(join(categoryDirectory, '新歌-20261207-090503.jsonc'), 'utf8'));
    expect(score.source).toEqual(['1 2 3', '4 5 6']);
  });

  it('同名文件不覆盖，追加序号', async () => {
    const root = await makeRoot();
    await mkdir(join(root, 'examples'), { recursive: true });
    const plan = planScoreSave(
      { categoryId: 'examples', name: '练习', source: '1' },
      categories,
      { now: fixedNow, random: fixedRandom },
    );
    await writeScoreSave(plan, root);
    const second = await writeScoreSave({ ...plan, content: plan.content.replace('"1"', '"2"') }, root);
    expect(second).toBe('examples/练习-20261207-090503-2.jsonc');
  });

  it('新分类目录已存在时拒绝写入', async () => {
    const root = await makeRoot();
    const plan = planScoreSave(
      { newCategory: { name: '我的收藏' }, name: '新歌', source: '1' },
      categories,
      { now: fixedNow, random: fixedRandom },
    );
    await expect(writeScoreSave(plan, root)).resolves.toBeTruthy();
    await expect(writeScoreSave(plan, root)).rejects.toThrow('分类目录已存在');
  });
});

describe('createScoreLibraryMiddleware', () => {
  it('返回现有分类', async () => {
    const root = await makeResourcesRoot();
    const middleware = createScoreLibraryMiddleware({ resourcesRoot: root, rebuildTimeout: 0 });
    const response = await callMiddleware(middleware, makeRequest({ method: 'GET', url: '/api/score-library/categories' }));
    expect(response.status).toBe(200);
    expect(response.payload.categories).toEqual(categories);
  });

  it('校验请求后写入文件并返回路径', async () => {
    const root = await makeResourcesRoot();
    let updated = 0;
    const middleware = createScoreLibraryMiddleware({
      resourcesRoot: root,
      rebuildTimeout: 0,
      onLibraryUpdated: () => { updated += 1; },
    });
    const response = await callMiddleware(middleware, makeRequest({
      url: '/api/score-library/save',
      body: { categoryId: 'bamboo', name: '新练习', source: '1 2 3' },
    }));
    expect(response.status).toBe(200);
    expect(response.payload.ready).toBe(false);
    expect(response.payload.category).toEqual({ id: 'bamboo', name: '竹笛入门' });
    expect(response.payload.path).toMatch(/^resources\/scores\/bamboo\/新练习-\d{8}-\d{6}\.jsonc$/);
    expect(updated).toBe(1);
    const files = await readdir(join(root, 'bamboo'));
    expect(files).toHaveLength(2);
  });

  it('拒绝跨站和非本机请求', async () => {
    const root = await makeResourcesRoot();
    const middleware = createScoreLibraryMiddleware({ resourcesRoot: root, rebuildTimeout: 0 });
    const crossSite = await callMiddleware(middleware, makeRequest({
      url: '/api/score-library/save',
      body: { categoryId: 'bamboo', name: 'x', source: '1' },
      headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
    }));
    expect(crossSite.status).toBe(403);
    const remote = await callMiddleware(middleware, makeRequest({
      url: '/api/score-library/save',
      body: { categoryId: 'bamboo', name: 'x', source: '1' },
      remoteAddress: '203.0.113.10',
    }));
    expect(remote.status).toBe(403);
  });

  it('校验失败时返回 422 和可读错误', async () => {
    const root = await makeResourcesRoot();
    const middleware = createScoreLibraryMiddleware({ resourcesRoot: root, rebuildTimeout: 0 });
    const response = await callMiddleware(middleware, makeRequest({
      url: '/api/score-library/save',
      body: { categoryId: 'missing', name: 'x', source: '1' },
    }));
    expect(response.status).toBe(422);
    expect(response.payload.error).toContain('有效的曲谱分类');
  });
});
