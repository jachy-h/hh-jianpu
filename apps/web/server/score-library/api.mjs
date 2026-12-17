import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseJsonc } from 'jsonc-parser';
import { createTimedScoreId } from '../../../../packages/score-library/src/scoreId.ts';

/**
 * 本机开发环境的公共曲谱写入接口。
 *
 * 公共曲谱是仓库资源（packages/score-library/resources/scores），
 * 浏览器无法直接写入磁盘，因此仅在 Vite dev server 中挂载该接口。
 * 写入后由根目录 `pnpm dev` 的资源监听与 tsc watch 完成重新生成。
 */

const here = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = join(here, '..', '..', '..', '..');
export const DEFAULT_RESOURCES_ROOT = join(WORKSPACE_ROOT, 'packages', 'score-library', 'resources', 'scores');
const GENERATED_DIST_FILE = join(WORKSPACE_ROOT, 'packages', 'score-library', 'dist', 'resources.generated.js');

const MAX_BODY = 2 * 1024 * 1024;
const MAX_NAME_LENGTH = 120;
const MAX_CATEGORY_NAME_LENGTH = 40;
const CATEGORY_ID_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
const LOOPBACK_PEERS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;

/** 可返回给客户端的请求错误；默认按 422 处理。 */
export class ScoreLibraryRequestError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.name = 'ScoreLibraryRequestError';
    this.status = status;
  }
}

function toCategorySummary(value) {
  return {
    id: value.id,
    name: value.name,
    order: value.order,
    enabled: value.enabled,
  };
}

/** 读取分类配置；损坏的分类直接跳过，避免拖垮整个接口。 */
async function readCategories(resourcesRoot) {
  let entries;
  try {
    entries = await readdir(resourcesRoot, { withFileTypes: true });
  } catch {
    throw new ScoreLibraryRequestError('找不到公共曲谱资源目录。', 500);
  }
  const categories = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const text = await readFile(join(resourcesRoot, entry.name, 'category.jsonc'), 'utf8');
      const data = parseJsonc(text, [], { allowTrailingComma: true });
      if (!data || typeof data !== 'object') continue;
      const { id, name, order, enabled } = data;
      if (typeof id !== 'string' || !id.trim()) continue;
      if (typeof name !== 'string' || !name.trim()) continue;
      if (typeof order !== 'number' || !Number.isFinite(order)) continue;
      if (typeof enabled !== 'boolean') continue;
      categories.push(toCategorySummary({ id, name, order, enabled }));
    } catch {
      continue;
    }
  }
  return categories.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id, 'en'));
}

function pad(value) {
  return String(value).padStart(2, '0');
}

/** 生成与现有资源一致的文件名主干：标题 + 秒级时间戳。 */
export function createScoreFileStem(title, date = new Date()) {
  const cleaned = (Array.from(title.trim(), character =>
    character.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(character) ? '_' : character
  ).join('') || '未命名曲谱')
    .replace(/\s+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 80) || '未命名曲谱';
  const timestamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
    + `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${cleaned}-${timestamp}`;
}

/** 新建分类的稳定 ID；使用 36 进制时间戳，避免中文名无法转写。 */
export function createCategoryId(now, existingIds) {
  const base = `category-${now.toString(36)}`;
  if (!existingIds.has(base)) return base;
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${base}-${index}`;
    if (!existingIds.has(candidate)) return candidate;
  }
  throw new ScoreLibraryRequestError('无法生成新的分类 ID，请重试。');
}

function createScoreId(now, random) {
  return createTimedScoreId('l', { now, random });
}

function normalizeSource(source) {
  return source.replace(/\r\n?/g, '\n');
}

/** 校验保存请求，返回写入计划；纯函数便于测试。 */
export function planScoreSave(input, categories, { now = Date.now(), random = Math.random } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ScoreLibraryRequestError('保存请求格式有误。');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) throw new ScoreLibraryRequestError('请填写曲谱名称。');
  if (name.length > MAX_NAME_LENGTH) throw new ScoreLibraryRequestError(`曲谱名称不能超过 ${MAX_NAME_LENGTH} 个字符。`);
  if (typeof input.source !== 'string' || !input.source.trim()) {
    throw new ScoreLibraryRequestError('曲谱内容不能为空。');
  }
  const source = normalizeSource(input.source);
  const existingIds = new Set(categories.map(category => category.id));

  let categoryId;
  let categoryName;
  let newCategory = null;
  if (input.newCategory) {
    const raw = input.newCategory;
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ScoreLibraryRequestError('新建分类参数格式有误。');
    }
    const categoryNameInput = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!categoryNameInput) throw new ScoreLibraryRequestError('请填写新分类名称。');
    if (categoryNameInput.length > MAX_CATEGORY_NAME_LENGTH) {
      throw new ScoreLibraryRequestError(`分类名称不能超过 ${MAX_CATEGORY_NAME_LENGTH} 个字符。`);
    }
    if (categories.some(category => category.name === categoryNameInput)) {
      throw new ScoreLibraryRequestError('已存在同名分类。');
    }
    categoryId = typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : createCategoryId(now, existingIds);
    if (!CATEGORY_ID_PATTERN.test(categoryId)) {
      throw new ScoreLibraryRequestError('分类 ID 只能包含小写字母、数字和短横线，且以字母开头。');
    }
    if (existingIds.has(categoryId)) throw new ScoreLibraryRequestError('分类 ID 已存在。');
    categoryName = categoryNameInput;
    const requestedOrder = typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : undefined;
    const order = requestedOrder ?? categories.reduce((max, category) => Math.max(max, category.order), 0) + 10;
    newCategory = { id: categoryId, name: categoryName, order, enabled: true };
  } else {
    const requestedCategoryId = typeof input.categoryId === 'string' ? input.categoryId.trim() : '';
    const category = categories.find(item => item.id === requestedCategoryId);
    if (!category) throw new ScoreLibraryRequestError('请选择一个有效的曲谱分类。');
    categoryId = category.id;
    categoryName = category.name;
  }

  const scoreId = createScoreId(now, random);
  const stem = createScoreFileStem(name, new Date(now));
  return {
    categoryId,
    categoryName,
    newCategory,
    scoreId,
    fileName: `${stem}.jsonc`,
    content: `${JSON.stringify({ id: scoreId, name, source: source.split('\n') }, null, 2)}\n`,
  };
}

async function uniqueTargetPath(directory, fileName) {
  const stem = fileName.replace(/\.jsonc$/, '');
  for (let index = 0; index < 100; index += 1) {
    const candidate = join(directory, index === 0 ? fileName : `${stem}-${index + 1}.jsonc`);
    if (!existsSync(candidate)) return candidate;
  }
  throw new ScoreLibraryRequestError('同名曲谱过多，请稍后重试。', 500);
}

/** 执行写入；返回相对资源目录的路径。 */
export async function writeScoreSave(plan, resourcesRoot = DEFAULT_RESOURCES_ROOT) {
  const categoryDirectory = join(resourcesRoot, plan.categoryId);
  if (plan.newCategory) {
    if (existsSync(categoryDirectory)) {
      throw new ScoreLibraryRequestError('分类目录已存在，请换一个分类 ID。');
    }
    await mkdir(categoryDirectory, { recursive: true });
    const config = {
      id: plan.newCategory.id,
      name: plan.newCategory.name,
      order: plan.newCategory.order,
      enabled: plan.newCategory.enabled,
    };
    await writeFile(join(categoryDirectory, 'category.jsonc'), `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  } else if (!existsSync(categoryDirectory)) {
    throw new ScoreLibraryRequestError('分类目录不存在，请刷新页面后重试。');
  }

  const target = await uniqueTargetPath(categoryDirectory, plan.fileName);
  const temporary = `${target}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(temporary, plan.content, 'utf8');
  await rename(temporary, target);
  return `${plan.categoryId}/${target.slice(categoryDirectory.length + 1)}`;
}

/** 等待 tsc watch 把新资源写进 dist；以曲谱 ID 出现为准，最多等待 timeout 毫秒。 */
async function waitForLibraryRebuild(distFile, marker, timeout = 4000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const text = await readFile(distFile, 'utf8');
      if (text.includes(marker)) return true;
    } catch {
      // 构建产物可能尚未生成，继续等待。
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return false;
}

function send(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new ScoreLibraryRequestError('曲谱内容过大。');
    chunks.push(chunk);
  }
  if (!size) throw new ScoreLibraryRequestError('保存请求为空。');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ScoreLibraryRequestError('保存请求不是有效的 JSON。');
  }
}

function assertLocalRequest(request) {
  const host = request.headers.host;
  if (!LOOPBACK_PEERS.has(request.socket.remoteAddress) || !LOOPBACK_HOST.test(host ?? '')) {
    throw new ScoreLibraryRequestError('仅可在本机开发环境保存公共曲谱。', 403);
  }
  if (request.headers['sec-fetch-site'] === 'cross-site') {
    throw new ScoreLibraryRequestError('请从本机页面发起保存请求。', 403);
  }
  const origin = request.headers.origin;
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
    throw new ScoreLibraryRequestError('请从本机页面发起保存请求。', 403);
  }
}

export function createScoreLibraryMiddleware({
  resourcesRoot = DEFAULT_RESOURCES_ROOT,
  distFile = GENERATED_DIST_FILE,
  rebuildTimeout = 4000,
  onLibraryUpdated,
} = {}) {
  const base = '/api/score-library/';
  return async (request, response, next) => {
    const path = request.url.split('?')[0];
    if (!path.startsWith(base)) return next();
    try {
      assertLocalRequest(request);
      if (request.method === 'GET' && path === `${base}categories`) {
        return send(response, 200, { categories: await readCategories(resourcesRoot) });
      }
      if (request.method === 'POST' && path === `${base}save`) {
        if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
          throw new ScoreLibraryRequestError('保存请求必须是 JSON。', 403);
        }
        const body = await readJson(request);
        const categories = await readCategories(resourcesRoot);
        const plan = planScoreSave(body, categories);
        const savedPath = await writeScoreSave(plan, resourcesRoot);
        const ready = await waitForLibraryRebuild(distFile, plan.scoreId, rebuildTimeout);
        onLibraryUpdated?.();
        return send(response, 200, {
          path: `resources/scores/${savedPath}`,
          category: { id: plan.categoryId, name: plan.categoryName },
          ready,
        });
      }
      return send(response, 404, { error: '曲谱库接口不存在。' });
    } catch (error) {
      const status = error instanceof ScoreLibraryRequestError ? error.status : 500;
      const message = error instanceof ScoreLibraryRequestError ? error.message : '保存到公共曲谱库失败。';
      return send(response, status, { error: message });
    }
  };
}
