import { execFile as execFileCallback, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { access, copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 本机开发环境的插画工坊接口。
 *
 * 浏览器不能直接写仓库文件，也不能执行 sips，因此仅在 Vite dev server 中挂载：
 * 调用本机 MiniMax Design 网关生成预览/高清放大，保存批次文件，并调用现有导入脚本登记结算页资源。
 */

const here = dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = join(here, '..', '..', '..', '..');
export const DEFAULT_BATCH_ROOT = join(WORKSPACE_ROOT, 'docs', '宣传', 'result-artwork');
export const DEFAULT_ARTWORKS_DIR = join(WORKSPACE_ROOT, 'apps', 'web', 'src', 'components', 'Player', 'result-templates', 'artworks');
const DEFAULT_RESULT_TEMPLATES_DIR = join(WORKSPACE_ROOT, 'apps', 'web', 'src', 'components', 'Player', 'result-templates');
export const DEFAULT_MANIFEST_FILE = join(DEFAULT_RESULT_TEMPLATES_DIR, 'xiaoArtworks.ts');
export const DEFAULT_HARMONICA_MANIFEST_FILE = join(DEFAULT_RESULT_TEMPLATES_DIR, 'harmonicaArtworks.ts');
export const DEFAULT_PIANO_MANIFEST_FILE = join(DEFAULT_RESULT_TEMPLATES_DIR, 'pianoArtworks.ts');
export const DEFAULT_IMPORT_SCRIPT = join(WORKSPACE_ROOT, 'scripts', 'import-result-artwork.mjs');
export const DEFAULT_GATEWAY_URL = process.env.ARTWORK_STUDIO_GATEWAY_URL || 'http://127.0.0.1:8001';

const API_PREFIX = '/__artwork-studio';
const MAX_BODY = 1024 * 1024;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_UPLOAD_BODY = Math.ceil(MAX_UPLOAD_BYTES * 4 / 3) + 1024 * 1024;
const UPLOAD_DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const LOOPBACK_PEERS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;
const BATCH_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ARTWORK_ID_PATTERN = /^(?:xiao|harmonica|piano)-\d{2,}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ARTWORK_INSTRUMENT_LABELS = {
  xiao: '箫',
  harmonica: '口琴',
  piano: '钢琴',
};
const ARTWORK_INSTRUMENTS = Object.keys(ARTWORK_INSTRUMENT_LABELS);
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const FILE_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*\.png$/;
const IMPORT_MARKER = '// __ARTWORK_STUDIO_IMPORTS__';
const ENTRY_MARKER = '// __ARTWORK_STUDIO_ENTRIES__';
const MAX_STYLES = 9;
const TARGET_WIDTH = 2160;
const TARGET_HEIGHT = 2880;
const DEFAULT_PI_BIN = process.env.ARTWORK_STUDIO_PI_BIN || 'pi';
const PI_IDEATION_TIMEOUT_MS = 120_000;
const EXEC_FILE = promisify(execFileCallback);
const ANSI_PATTERN = /\u001b\[[0-?]*[ -/]*[@-~]/g;

/** 可返回给客户端的请求错误；默认按 422 处理。 */
export class ArtworkStudioRequestError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.name = 'ArtworkStudioRequestError';
    this.status = status;
  }
}

/** 组合风格提示词与统一题材提示词。 */
export function composePreviewPrompt(basePrompt, stylePrompt) {
  return `${stylePrompt.trim()}\n${basePrompt.trim()}`;
}

function escapeSingleQuoted(value) {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' ');
}

function escapePromptLiteral(value) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

function unescapeSingleQuoted(value) {
  return value.replace(/\\(n|r|t|'|\\)/g, (_, character) => {
    if (character === 'n') return '\n';
    if (character === 'r') return '\r';
    if (character === 't') return '\t';
    return character;
  });
}

function artworkVariableName(id) {
  return id.split('-').map((part, index) => index === 0 ? part : `${part[0].toUpperCase()}${part.slice(1)}`).join('');
}

/** 把一条新插画登记进 xiaoArtworks.ts 源码；纯函数，便于测试。 */
export function registerXiaoArtwork(source, entry) {
  const id = typeof entry?.id === 'string' ? entry.id.trim() : '';
  if (!ARTWORK_ID_PATTERN.test(id)) {
    throw new ArtworkStudioRequestError('资源 ID 需形如 乐器-09-style（乐器前缀 xiao / harmonica / piano，编号至少两位，小写字母、数字与短横线）。');
  }
  const label = typeof entry?.label === 'string' ? entry.label.trim() : '';
  if (!label || label.length > 40 || /[\r\n\t\x00-\x1f]/.test(label)) {
    throw new ArtworkStudioRequestError('展示名称不能为空，且不超过 40 个字符。');
  }
  const colors = normalizeEdgeColors(entry?.edgeColors);
  const prompt = typeof entry?.prompt === 'string' ? entry.prompt.trim() : '';
  if (prompt.length > 8000) throw new ArtworkStudioRequestError('提示词不能超过 8000 个字符。');
  if (!source.includes(IMPORT_MARKER) || !source.includes(ENTRY_MARKER)) {
    throw new ArtworkStudioRequestError('xiaoArtworks.ts 缺少插画工坊插入标记，无法自动登记。', 500);
  }
  if (source.includes(`id: '${escapeSingleQuoted(id)}'`)) {
    throw new ArtworkStudioRequestError(`资源 ID 已存在：${id}`);
  }
  const variable = artworkVariableName(id);
  if (new RegExp(`\\b${variable}\\b`).test(source)) {
    throw new ArtworkStudioRequestError(`资源标识重复：${variable}`);
  }
  const importLine = `import ${variable} from './artworks/${id}.jpg';`;
  const promptField = prompt ? `, prompt: '${escapePromptLiteral(prompt)}'` : '';
  const entryLine = `  { id: '${escapeSingleQuoted(id)}', label: '${escapeSingleQuoted(label)}', source: ${variable}, edgeColors: ['${colors[0]}', '${colors[1]}'], layout: 'gallery'${promptField} },`;
  return source
    .replace(IMPORT_MARKER, `${importLine}\n${IMPORT_MARKER}`)
    .replace(ENTRY_MARKER, `${entryLine}\n${ENTRY_MARKER}`);
}

function validateBatchId(value) {
  const batchId = typeof value === 'string' ? value.trim() : '';
  if (!BATCH_ID_PATTERN.test(batchId)) {
    throw new ArtworkStudioRequestError('批次 ID 只能包含小写字母、数字和短横线，且以字母或数字开头。');
  }
  return batchId;
}

function validateSlug(value) {
  const slug = typeof value === 'string' ? value.trim() : '';
  if (!SLUG_PATTERN.test(slug) || slug.length > 48) {
    throw new ArtworkStudioRequestError('风格标识只能包含小写字母、数字和短横线，例如 ink 或 night-rain。');
  }
  return slug;
}

function validateStyleName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 40 || /[\r\n\t\x00-\x1f]/.test(name)) {
    throw new ArtworkStudioRequestError('风格名称不能为空，且不超过 40 个字符。');
  }
  return name;
}

function validateText(value, field, maxLength) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > maxLength) {
    throw new ArtworkStudioRequestError(`${field}不能为空，且不超过 ${maxLength} 个字符。`);
  }
  return text;
}

function validatePrompt(value, field) {
  return validateText(value, field, 4000);
}

function validateArtworkPrompt(value, field = '提示词', { required = false } = {}) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && !text) throw new ArtworkStudioRequestError(`${field}不能为空。`);
  if (text.length > 8000) throw new ArtworkStudioRequestError(`${field}不能超过 8000 个字符。`);
  return text;
}

function normalizeEdgeColors(value) {
  if (!Array.isArray(value) || value.length !== 2) {
    throw new ArtworkStudioRequestError('明信片边缘色需要提供上、下两个十六进制颜色。');
  }
  return value.map(color => {
    const text = typeof color === 'string' ? color.trim() : '';
    if (!HEX_COLOR_PATTERN.test(text)) throw new ArtworkStudioRequestError('边缘色需为 #rrggbb 格式。');
    return text.toLowerCase();
  });
}

function validateInstrument(value) {
  if (value === undefined || value === null) return 'xiao';
  if (typeof value !== 'string' || !Object.hasOwn(ARTWORK_INSTRUMENT_LABELS, value)) {
    throw new ArtworkStudioRequestError('目标乐器只能是 xiao、harmonica 或 piano。');
  }
  return value;
}

function validateArtworkId(value, instrument = 'xiao') {
  const id = typeof value === 'string' ? value.trim() : '';
  const prefix = ARTWORK_INSTRUMENTS.includes(instrument) ? instrument : 'xiao';
  const pattern = new RegExp(`^${prefix}-\\d{2,}-[a-z0-9]+(?:-[a-z0-9]+)*$`);
  if (!pattern.test(id) || id.length > 80) {
    throw new ArtworkStudioRequestError(`资源 ID 需形如 ${prefix}-09-upload（${prefix}-两位以上数字-小写标识）。`);
  }
  return id;
}

function validateBatchStyles(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ArtworkStudioRequestError('请求格式有误。');
  }
  const batchId = validateBatchId(body.batchId);
  const basePrompt = validatePrompt(body.basePrompt, '统一题材提示词');
  if (!Array.isArray(body.styles) || body.styles.length === 0 || body.styles.length > MAX_STYLES) {
    throw new ArtworkStudioRequestError(`风格数量需为 1–${MAX_STYLES} 个。`);
  }
  const seen = new Set();
  const styles = body.styles.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new ArtworkStudioRequestError('风格配置格式有误。');
    const slug = validateSlug(item.slug);
    if (seen.has(slug)) throw new ArtworkStudioRequestError(`风格标识重复：${slug}`);
    seen.add(slug);
    return {
      slug,
      name: validateStyleName(item.name),
      prompt: validatePrompt(item.prompt, '风格提示词'),
    };
  });
  return { batchId, basePrompt, styles };
}

function assertLocalRequest(request) {
  const host = request.headers.host;
  if (!LOOPBACK_PEERS.has(request.socket.remoteAddress) || !LOOPBACK_HOST.test(host ?? '')) {
    throw new ArtworkStudioRequestError('仅可在本机开发环境使用插画工坊接口。', 403);
  }
  if (request.headers['sec-fetch-site'] === 'cross-site') {
    throw new ArtworkStudioRequestError('请从本机页面发起请求。', 403);
  }
  const origin = request.headers.origin;
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
    throw new ArtworkStudioRequestError('请从本机页面发起请求。', 403);
  }
}

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readJsonBody(request, maxBytes = MAX_BODY) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new ArtworkStudioRequestError('请求内容过大。', 413);
    chunks.push(chunk);
  }
  if (!size) throw new ArtworkStudioRequestError('请求内容为空。', 400);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ArtworkStudioRequestError('请求不是有效的 JSON。', 400);
  }
}

function isJsonRequest(request) {
  return request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() === 'application/json';
}

function encodeGatewayFilePath(path) {
  return String(path).split('/').filter(Boolean).map(encodeURIComponent).join('/');
}

function formatGatewayDetail(data, status) {
  if (data && typeof data === 'object') {
    if (Array.isArray(data.message)) return data.message.join('；');
    if (typeof data.message === 'string' && data.message) return data.message;
    if (typeof data.error === 'string' && data.error) return data.error;
  }
  return `HTTP ${status}`;
}

function gatewayUnavailableError() {
  return new ArtworkStudioRequestError('无法连接本机 MiniMax Design 网关，请先启动并登录 MiniMax Design。', 503);
}

async function requestGatewayJson(fetchImpl, url, options, label) {
  let response;
  try {
    response = await fetchImpl(url, options);
  } catch {
    throw gatewayUnavailableError();
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    // 下游不是 JSON 时使用状态码。
  }
  if (!response.ok) {
    throw new ArtworkStudioRequestError(`${label}失败：${formatGatewayDetail(data, response.status)}`, 502);
  }
  return data;
}

async function downloadGatewayFile(fetchImpl, gatewayUrl, path) {
  let response;
  try {
    response = await fetchImpl(`${gatewayUrl}/files/${encodeGatewayFilePath(path)}`);
  } catch {
    throw gatewayUnavailableError();
  }
  if (!response.ok) {
    throw new ArtworkStudioRequestError(`读取生成图片失败（HTTP ${response.status}）。`, 502);
  }
  return Buffer.from(await response.arrayBuffer());
}

function batchDirectory(batchRoot, batchId) {
  return join(batchRoot, validBatchIdForPath(batchId));
}

function validBatchIdForPath(batchId) {
  if (typeof batchId !== 'string' || !BATCH_ID_PATTERN.test(batchId)) {
    throw new ArtworkStudioRequestError('批次 ID 格式有误。');
  }
  return batchId;
}

function batchFile(batchRoot, batchId) {
  return join(batchDirectory(batchRoot, batchId), 'batch.json');
}

async function readBatch(batchRoot, batchId) {
  let text;
  try {
    text = await readFile(batchFile(batchRoot, batchId), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
      throw new Error('invalid batch');
    }
    return parsed;
  } catch {
    throw new ArtworkStudioRequestError(`批次记录损坏：${batchId}/batch.json`, 500);
  }
}

async function writeJsonAtomic(target, data) {
  await mkdir(dirname(target), { recursive: true });
  const temporary = `${target}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(temporary, target);
}

async function findLatestBatchId(batchRoot) {
  let entries;
  try {
    entries = await readdir(batchRoot, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
  const candidates = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !BATCH_ID_PATTERN.test(entry.name)) continue;
    try {
      const info = await stat(batchFile(batchRoot, entry.name));
      candidates.push({ batchId: entry.name, mtimeMs: info.mtimeMs });
    } catch {
      continue;
    }
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs || b.batchId.localeCompare(a.batchId));
  return candidates[0]?.batchId ?? null;
}

function parseExistingArtworkIds(source) {
  const ids = new Set();
  for (const match of source.matchAll(/\bid:\s*'([^']+)'/g)) ids.add(match[1]);
  return ids;
}

function nextArtworkNumberFromManifest(source, instrument = 'xiao') {
  const prefix = ARTWORK_INSTRUMENTS.includes(instrument) ? instrument : 'xiao';
  let max = 0;
  const pattern = new RegExp(`\\bid:\\s*'${prefix}-(\\d+)-`, 'g');
  for (const match of String(source).matchAll(pattern)) {
    const value = Number.parseInt(match[1], 10);
    if (Number.isSafeInteger(value) && value > max) max = value;
  }
  return max + 1;
}

async function readManifest(manifestPath) {
  try {
    return await readFile(manifestPath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') throw new ArtworkStudioRequestError('找不到插画清单文件。', 500);
    throw error;
  }
}

/** 从 xiaoArtworks.ts 解析已有带提示词的插画，供历史展示与 Pi 构思参考。 */
export function parseManifestHistory(source) {
  const entries = [];
  for (const line of String(source).split('\n')) {
    if (!line.includes('prompt:') || !line.includes("id: '")) continue;
    const idMap = /\bid:\s*'([^']+)'/.exec(line);
    const labelMatch = /\blabel:\s*'((?:\\.|[^'])*)'/.exec(line);
    const promptMatch = /\bprompt:\s*'((?:\\.|[^'])*)'/.exec(line);
    if (!idMap || !labelMatch || !promptMatch) continue;
    const prompt = unescapeSingleQuoted(promptMatch[1]);
    if (!prompt.trim()) continue;
    entries.push({
      id: idMap[1],
      label: unescapeSingleQuoted(labelMatch[1]),
      prompt,
    });
  }
  return entries;
}

/** 构造给本地 Pi CLI 的风格构思提示词。 */
export function buildIdeationPrompt(history, brief, count, instrument = 'xiao') {
  const instrumentKey = ARTWORK_INSTRUMENTS.includes(instrument) ? instrument : 'xiao';
  const instrumentLabel = ARTWORK_INSTRUMENT_LABELS[instrumentKey];
  const existing = history.length
    ? history.map(entry => {
      const excerpt = entry.prompt.replace(/\s+/g, ' ').slice(0, 110);
      return `- ${entry.label}（${entry.id}）：${excerpt}`;
    }).join('\n')
    : '- 暂无历史风格记录';
  const direction = brief.trim()
    || '没有特别指定。请覆盖不同绘画媒介、年代、情绪与文化意象，兼顾东方传统与现代表现，并适合作为竖版人物插画。';
  return `你是「哈哈简谱」插画工坊的创意策划。当前目标乐器是「${instrumentLabel}」，现有${instrumentLabel}主题历史插画风格如下（请避免与这些方向重复）：
${existing}

请围绕下面的创作方向，构思 ${count} 个全新的插画风格方向（适用于${instrumentLabel}插画）：
${direction}

只输出一个严格可解析的 JSON 数组，不要 Markdown 代码块、不要解释文字。数组中每个元素包含四个字段：
{"slug":"英文小写标识","name":"中文风格名","prompt":"完整中文风格提示词","rationale":"一句中文推荐理由"}
要求：
- slug 只能使用小写字母、数字和连字符，短小且互不相同，例如 moonlit-watercolor；
- name 为 2–6 个中文字符的风格名，简洁好认，不能与历史风格重名；
- prompt 为 80–180 字的中文风格提示词，描述绘画媒介、笔触质感、配色、光影和画面氛围；不要重复写「${instrumentLabel}」的演奏动作、角度或「不是横笛」，也不要写「3:4」「无文字」「无水印」「无边框」（系统会自动追加统一题材）；不要要求画面出现文字、水印或边框；
- rationale 用一句话说明为什么适合结算页插画，不超过 40 字。`;
}

/** 解析并校验本地 Pi 输出的风格建议；容忍纯 JSON、代码块或前后解释。 */
export function parseIdeationIdeas(text, { count, history = [] } = {}) {
  const cleaned = String(text ?? '').replace(ANSI_PATTERN, '').trim();
  if (!cleaned) throw new ArtworkStudioRequestError('本地 Pi 没有返回内容，请重试。', 502);
  const candidates = [cleaned];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fenced) candidates.push(fenced[1].trim());
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1));
  let parsed;
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate);
      if (Array.isArray(value)) {
        parsed = value;
        break;
      }
    } catch {
      // 尝试下一种提取方式。
    }
  }
  if (!parsed) throw new ArtworkStudioRequestError('本地 Pi 返回的风格建议不是有效 JSON，请重试。', 502);
  const existingLabels = new Set(history.map(entry => entry.label.trim()));
  const existingSlugs = new Set(history.map(entry => entry.id.replace(/^(?:xiao|harmonica|piano)-\d+-/, '')));
  const slugs = new Set();
  const names = new Set();
  const ideas = [];
  for (const raw of parsed) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const rawSlug = typeof raw.slug === 'string' ? raw.slug : '';
    const slug = rawSlug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!slug || slug.length > 32 || !SLUG_PATTERN.test(slug)) continue;
    if (slugs.has(slug) || existingSlugs.has(slug)) continue;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name || name.length > 40 || /[\r\n\t\x00-\x1f]/.test(name)) continue;
    if (names.has(name) || existingLabels.has(name)) continue;
    const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';
    if (!prompt || prompt.length > 4000) continue;
    const rationale = typeof raw.rationale === 'string' ? raw.rationale.trim().slice(0, 200) : '';
    slugs.add(slug);
    names.add(name);
    ideas.push({ slug, name, prompt, rationale });
    if (ideas.length >= count) break;
  }
  if (ideas.length === 0) {
    throw new ArtworkStudioRequestError('本地 Pi 未返回可用的新风格建议，请调整方向后重试。', 502);
  }
  return ideas;
}

async function defaultProbePi({ piBin = DEFAULT_PI_BIN } = {}) {
  try {
    const { stdout } = await EXEC_FILE(piBin, ['--version'], { timeout: 5_000 });
    return { available: true, version: stdout.trim() || undefined };
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return { available: false, error: '未找到本地 pi 命令，请确认 pi 已安装并在 PATH 中，或设置 ARTWORK_STUDIO_PI_BIN。' };
    }
    return { available: false, error: error instanceof Error ? error.message : '无法检查本地 Pi。' };
  }
}

function runCommand(command, args, { cwd, timeoutMs, maxBufferBytes = 2 * 1024 * 1024 }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let size = 0;
    let settled = false;
    let timedOut = false;
    let killTimer;
    const finish = action => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      action();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      killTimer = setTimeout(() => child.kill('SIGKILL'), 2_000);
      killTimer.unref?.();
    }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > maxBufferBytes) {
        child.kill('SIGTERM');
        finish(() => reject(Object.assign(new Error('本地 Pi 输出过长。'), { code: 'ENOBUFS' })));
        return;
      }
      stdout += chunk;
    });
    child.stderr.on('data', chunk => {
      stderr = `${stderr}${chunk}`.slice(0, 4_000);
    });
    child.on('error', error => finish(() => reject(error)));
    child.on('close', (code, signal) => finish(() => {
      if (timedOut) {
        reject(Object.assign(new Error('timeout'), { killed: true, signal }));
        return;
      }
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(Object.assign(new Error(`exit ${code ?? signal}`), { code, signal, stdout, stderr }));
    }));
  });
}

async function defaultRunPiIdeation(prompt, { piBin = DEFAULT_PI_BIN } = {}) {
  try {
    const { stdout } = await runCommand(piBin, [
      '--print',
      '--no-session',
      '--no-tools',
      '--no-extensions',
      '--no-mcp',
      '--no-skills',
      '--no-context-files',
      '--no-prompt-templates',
      '--no-themes',
      prompt,
    ], {
      cwd: WORKSPACE_ROOT,
      timeoutMs: PI_IDEATION_TIMEOUT_MS,
      maxBufferBytes: 2 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new ArtworkStudioRequestError('未找到本地 pi 命令，请确认 pi 已安装并在 PATH 中，或设置 ARTWORK_STUDIO_PI_BIN。', 503);
    }
    if (error?.killed) {
      throw new ArtworkStudioRequestError('本地 Pi 构思超时，请稍后重试。', 504);
    }
    if (error?.code === 'ENOBUFS') {
      throw new ArtworkStudioRequestError('本地 Pi 输出过长，请稍后重试。', 502);
    }
    const detail = [error?.stderr, error?.message].filter(Boolean).join('\n').trim().slice(0, 500);
    throw new ArtworkStudioRequestError(`本地 Pi 构思失败：${detail || '未知错误'}`, 502);
  }
}

async function writeTextAtomic(target, text) {
  const temporary = `${target}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  await writeFile(temporary, text, 'utf8');
  await rename(temporary, target);
}

function createPreviewFilename(batchId, slug) {
  return `studio-${batchId}-${slug}-${Date.now().toString(36)}`;
}

async function fileExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

function parseUploadDataUrl(dataUrl) {
  const text = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  const match = UPLOAD_DATA_URL_PATTERN.exec(text);
  if (!match) throw new ArtworkStudioRequestError('请选择有效的 PNG、JPEG 或 WebP 图片文件。');
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) throw new ArtworkStudioRequestError('图片内容为空，请重新选择文件。');
  if (buffer.length > MAX_UPLOAD_BYTES) throw new ArtworkStudioRequestError('图片不能超过 25 MB。', 413);
  return {
    buffer,
    extension: match[1] === 'jpeg' ? 'jpg' : match[1],
  };
}

async function generatePreview({ batchId, basePrompt, style, batchDir, gatewayUrl, fetchImpl, nowIso }) {
  const body = {
    backend: 'openai',
    model_id: 'gpt-image-2',
    prompt: composePreviewPrompt(basePrompt, style.prompt),
    filename: createPreviewFilename(batchId, style.slug),
    params: { model_name: 'gpt-image-2', aspect_ratio: '3:4', resolution: '1k', quality: 'low' },
  };
  const result = await requestGatewayJson(fetchImpl, `${gatewayUrl}/api/generate/image`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300_000),
  }, '生成风格预览');
  if (!result?.ok || typeof result.path !== 'string') {
    throw new ArtworkStudioRequestError('生成风格预览失败：网关未返回图片路径。', 502);
  }
  const bytes = await downloadGatewayFile(fetchImpl, gatewayUrl, result.path);
  const previewDir = join(batchDir, 'preview');
  await mkdir(previewDir, { recursive: true });
  await writeFile(join(previewDir, `${style.slug}.png`), bytes);
  return {
    file: `${style.slug}.png`,
    width: Number.isFinite(result.width) ? result.width : 864,
    height: Number.isFinite(result.height) ? result.height : 1152,
    generatedAt: nowIso,
  };
}

async function resolveGatewayWorkspaceDir(fetchImpl, gatewayUrl) {
  const result = await requestGatewayJson(fetchImpl, `${gatewayUrl}/api/workspace`, {
    method: 'GET',
    signal: AbortSignal.timeout(10_000),
  }, '读取 MediaKit 工作目录');
  const dir = typeof result?.dir === 'string' ? result.dir.trim() : '';
  if (!dir || !isAbsolute(dir)) {
    throw new ArtworkStudioRequestError('高清放大失败：无法确认 MediaKit 工作目录，请确认 MiniMax Design 已启动并登录。', 503);
  }
  return dir;
}

async function enhanceArtwork({ batchId, slug, batchDir, gatewayUrl, fetchImpl, nowIso }) {
  const previewPath = join(batchDir, 'preview', `${slug}.png`);
  try {
    await access(previewPath);
  } catch {
    throw new ArtworkStudioRequestError('找不到预览图，请先生成预览。');
  }
  // MediaKit 的 enhance-image 只接受其输出目录内的相对路径；先把预览复制进
  // 工作目录下的临时位置，调用结束后立即清理，避免 Path traversal 拒绝。
  const gatewayWorkspaceDir = await resolveGatewayWorkspaceDir(fetchImpl, gatewayUrl);
  const stagedDir = join(gatewayWorkspaceDir, '.artwork-studio');
  const stagedName = `enhance-${batchId}-${slug}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.png`;
  const stagedPath = join(stagedDir, stagedName);
  const stagedRelativePath = ['.artwork-studio', stagedName].join('/');
  try {
    await mkdir(stagedDir, { recursive: true });
    await copyFile(previewPath, stagedPath);
  } catch {
    await rm(stagedPath, { force: true }).catch(() => undefined);
    throw new ArtworkStudioRequestError('高清放大失败：无法写入 MediaKit 临时输入目录，请确认 MiniMax Design 的输出目录可写。', 503);
  }
  try {
    const body = {
      image_path: stagedRelativePath,
      filename: createPreviewFilename(batchId, slug),
      tool_version: 'professional',
      target_width: TARGET_WIDTH,
      target_height: TARGET_HEIGHT,
    };
    const result = await requestGatewayJson(fetchImpl, `${gatewayUrl}/api/edit/enhance-image`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(300_000),
    }, '高清放大');
    if (!result?.ok || typeof result.path !== 'string') {
      throw new ArtworkStudioRequestError('高清放大失败：网关未返回图片路径。', 502);
    }
    const bytes = await downloadGatewayFile(fetchImpl, gatewayUrl, result.path);
    const masterDir = join(batchDir, 'masters');
    await mkdir(masterDir, { recursive: true });
    await writeFile(join(masterDir, `${slug}.png`), bytes);
    return {
      file: `${slug}.png`,
      width: Number.isFinite(result.width) ? result.width : TARGET_WIDTH,
      height: Number.isFinite(result.height) ? result.height : TARGET_HEIGHT,
      generatedAt: nowIso,
    };
  } finally {
    await rm(stagedPath, { force: true }).catch(() => undefined);
  }
}

async function defaultRunImport({ importScript, source, id, outputDir, workspaceRoot }) {
  try {
    const { stdout, stderr } = await EXEC_FILE(process.execPath, [importScript, source, id, '--out', outputDir], {
      cwd: workspaceRoot,
      timeout: 120_000,
    });
    return { stdout, stderr };
  } catch (error) {
    const detail = [error?.stderr, error?.stdout, error?.message].filter(Boolean).join('\n').trim();
    throw new ArtworkStudioRequestError(`转换插画失败：${detail || '未知错误'}`, 502);
  }
}

async function readWalletStatus(fetchImpl, gatewayUrl) {
  try {
    const data = await requestGatewayJson(fetchImpl, `${gatewayUrl}/api/v1/credit/wallet`, {
      method: 'GET',
      signal: AbortSignal.timeout(5_000),
    }, '读取积分');
    const wallets = Array.isArray(data?.wallets) ? data.wallets : [];
    const credits = wallets.reduce((sum, wallet) => sum + (Number(wallet?.total_credit) || 0), 0);
    const planName = wallets.map(wallet => wallet?.plan_name).filter(Boolean).join(' · ');
    return { available: true, credits, planName };
  } catch (error) {
    return {
      available: false,
      error: error instanceof ArtworkStudioRequestError ? error.message : '无法读取 MiniMax Design 余额。',
    };
  }
}

export function createArtworkStudioMiddleware({
  batchRoot = DEFAULT_BATCH_ROOT,
  artworksDir = DEFAULT_ARTWORKS_DIR,
  manifestPath = DEFAULT_MANIFEST_FILE,
  harmonicaManifestPath = DEFAULT_HARMONICA_MANIFEST_FILE,
  pianoManifestPath = DEFAULT_PIANO_MANIFEST_FILE,
  importScript = DEFAULT_IMPORT_SCRIPT,
  workspaceRoot = WORKSPACE_ROOT,
  gatewayUrl = DEFAULT_GATEWAY_URL,
  fetchImpl = (...args) => fetch(...args),
  runImport = defaultRunImport,
  piBin = DEFAULT_PI_BIN,
  probePi = defaultProbePi,
  runPi = defaultRunPiIdeation,
  onArtworkImported,
  now = () => new Date(),
} = {}) {
  const manifestPaths = {
    xiao: manifestPath,
    harmonica: harmonicaManifestPath,
    piano: pianoManifestPath,
  };
  let mutationQueue = Promise.resolve();
  function serialize(task) {
    const next = mutationQueue.then(task, task);
    mutationQueue = next.catch(() => undefined);
    return next;
  }

  async function handleStatus() {
    const probe = async () => {
      try {
        const result = await probePi({ piBin });
        if (result && typeof result === 'object') return result;
        return { available: false, error: '本地 Pi 状态未知。' };
      } catch (error) {
        return { available: false, error: error instanceof Error ? error.message : '无法检查本地 Pi。' };
      }
    };
    const [gateway, manifests, latestBatchId, pi] = await Promise.all([
      readWalletStatus(fetchImpl, gatewayUrl),
      Promise.all(ARTWORK_INSTRUMENTS.map(async instrument => [
        instrument,
        await readManifest(manifestPaths[instrument]).catch(() => ''),
      ])),
      findLatestBatchId(batchRoot).catch(() => null),
      probe(),
    ]);
    const manifestByInstrument = Object.fromEntries(manifests);
    const nextArtworkNumbers = Object.fromEntries(ARTWORK_INSTRUMENTS.map(instrument => [
      instrument,
      nextArtworkNumberFromManifest(manifestByInstrument[instrument] ?? '', instrument),
    ]));
    return {
      gateway,
      pi,
      latestBatchId,
      nextArtworkNumber: nextArtworkNumbers.xiao,
      nextArtworkNumbers,
      batchRoot: 'docs/宣传/result-artwork',
    };
  }

  async function handleLatestBatch() {
    const batchId = await findLatestBatchId(batchRoot);
    if (!batchId) return { batchId: null, batch: null };
    return { batchId, batch: await readBatch(batchRoot, batchId) };
  }

  async function handleGetBatch(batchIdInput) {
    const batchId = validateBatchId(batchIdInput);
    const batch = await readBatch(batchRoot, batchId);
    return { batchId, batch };
  }

  async function handleHistory() {
    let entries;
    try {
      entries = await readdir(batchRoot, { withFileTypes: true });
    } catch (error) {
      if (error?.code === 'ENOENT') return { batches: [] };
      throw error;
    }
    const batches = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !BATCH_ID_PATTERN.test(entry.name)) continue;
      let batch;
      try {
        batch = await readBatch(batchRoot, entry.name);
      } catch {
        continue;
      }
      if (!batch) continue;
      batches.push({ ...batch, batchId: batch.batchId || entry.name });
    }
    batches.sort((left, right) => {
      const leftTime = Date.parse(left.updatedAt || left.createdAt || '') || 0;
      const rightTime = Date.parse(right.updatedAt || right.createdAt || '') || 0;
      return rightTime - leftTime || String(right.batchId).localeCompare(String(left.batchId));
    });
    return { batches };
  }

  async function handleIdeate(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new ArtworkStudioRequestError('请求格式有误。');
    }
    const count = body.count === undefined ? 6 : Number(body.count);
    if (!Number.isInteger(count) || count < 1 || count > MAX_STYLES) {
      throw new ArtworkStudioRequestError(`风格数量需为 1–${MAX_STYLES} 个。`);
    }
    if (body.brief !== undefined && typeof body.brief !== 'string') {
      throw new ArtworkStudioRequestError('创作方向格式有误。');
    }
    const brief = typeof body.brief === 'string' ? body.brief.trim() : '';
    if (brief.length > 1000) throw new ArtworkStudioRequestError('创作方向不能超过 1000 个字符。');
    const instrument = validateInstrument(body.instrument);
    const manifestSource = await readManifest(manifestPaths[instrument]).catch(() => '');
    const history = parseManifestHistory(manifestSource);
    const prompt = buildIdeationPrompt(history, brief, count, instrument);
    const raw = await runPi(prompt, { piBin });
    const ideas = parseIdeationIdeas(raw, { count, history });
    return { ideas, historyCount: history.length };
  }

  async function importArtworkAsset({ sourcePath, artworkId, label, edgeColors, prompt, nowIso, instrument = 'xiao' }) {
    const targetManifestPath = manifestPaths[instrument] ?? manifestPath;
    const currentManifest = await readManifest(targetManifestPath);
    const existingIds = parseExistingArtworkIds(currentManifest);
    if (existingIds.has(artworkId)) throw new ArtworkStudioRequestError(`资源 ID 已存在：${artworkId}`);
    const outputPath = join(artworksDir, `${artworkId}.jpg`);
    if (await fileExists(outputPath)) throw new ArtworkStudioRequestError(`目标插画文件已存在：${artworkId}.jpg`);
    await mkdir(artworksDir, { recursive: true });
    try {
      await runImport({ importScript, source: sourcePath, id: artworkId, outputDir: artworksDir, workspaceRoot });
      await access(outputPath);
      const nextManifest = registerXiaoArtwork(currentManifest, { id: artworkId, label, edgeColors, prompt });
      await writeTextAtomic(targetManifestPath, nextManifest);
      return {
        imported: {
          artworkId,
          label,
          edgeColors,
          file: `${artworkId}.jpg`,
          importedAt: nowIso,
        },
        manifestSource: nextManifest,
      };
    } catch (error) {
      await rm(outputPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  async function handleUpload(body) {
    return serialize(async () => {
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new ArtworkStudioRequestError('请求格式有误。');
      }
      const instrument = validateInstrument(body.instrument);
      const artworkId = validateArtworkId(body.artworkId, instrument);
      const label = validateStyleName(body.label);
      const prompt = validateArtworkPrompt(body.prompt, '提示词', { required: true });
      const edgeColors = normalizeEdgeColors(body.edgeColors);
      const { buffer, extension } = parseUploadDataUrl(body.dataUrl);
      const manifestSource = await readManifest(manifestPaths[instrument]);
      const existingIds = parseExistingArtworkIds(manifestSource);
      if (existingIds.has(artworkId)) throw new ArtworkStudioRequestError(`资源 ID 已存在：${artworkId}`);
      const outputPath = join(artworksDir, `${artworkId}.jpg`);
      if (await fileExists(outputPath)) throw new ArtworkStudioRequestError(`目标插画文件已存在：${artworkId}.jpg`);
      const uploadDir = join(batchRoot, 'uploads');
      await mkdir(uploadDir, { recursive: true });
      const timestamp = now().toISOString();
      const sourcePath = join(uploadDir, `${artworkId}-${Date.now()}.${extension}`);
      await writeFile(sourcePath, buffer);
      try {
        const result = await importArtworkAsset({ sourcePath, artworkId, label, edgeColors, prompt, nowIso: timestamp, instrument });
        onArtworkImported?.({ batchId: null, ids: [artworkId] });
        return {
          ok: true,
          instrument,
          imported: { ...result.imported, prompt },
          nextArtworkNumber: nextArtworkNumberFromManifest(result.manifestSource, instrument),
        };
      } catch (error) {
        await rm(sourcePath, { force: true }).catch(() => undefined);
        throw error;
      }
    });
  }

  async function handlePreview(body) {
    return serialize(async () => {
      const { batchId, basePrompt, styles } = validateBatchStyles(body);
      const instrument = validateInstrument(body.instrument);
      const existing = await readBatch(batchRoot, batchId);
      const existingInstrument = existing ? validateInstrument(existing.instrument) : instrument;
      if (existing && existingInstrument !== instrument) {
        throw new ArtworkStudioRequestError(
          `该批次已有${ARTWORK_INSTRUMENT_LABELS[existingInstrument]}内容，不能改为${ARTWORK_INSTRUMENT_LABELS[instrument]}；请新建批次后再切换乐器。`,
        );
      }
      const timestamp = now().toISOString();
      const batch = existing ?? {
        batchId,
        createdAt: timestamp,
        updatedAt: timestamp,
        basePrompt,
        instrument,
        items: [],
      };
      batch.instrument = instrument;
      batch.basePrompt = basePrompt;
      const bySlug = new Map(batch.items.map(item => [item.slug, item]));
      for (const style of styles) {
        const existingItem = bySlug.get(style.slug);
        if (existingItem?.imported) {
          throw new ArtworkStudioRequestError(`风格「${existingItem.name}」已导入结算页，不能覆盖生成；请换一个风格标识或新建批次。`);
        }
      }
      const batchDir = batchDirectory(batchRoot, batchId);
      const results = await Promise.all(styles.map(async style => {
        let item = bySlug.get(style.slug);
        if (!item) {
          item = {
            slug: style.slug,
            name: style.name,
            prompt: style.prompt,
            confirmed: false,
            preview: null,
            master: null,
            masterError: null,
            imported: null,
            previewError: null,
          };
          batch.items.push(item);
          bySlug.set(style.slug, item);
        }
        item.name = style.name;
        item.prompt = style.prompt;
        try {
          const preview = await generatePreview({
            batchId,
            basePrompt,
            style,
            batchDir,
            gatewayUrl,
            fetchImpl,
            nowIso: timestamp,
          });
          item.preview = preview;
          item.previewError = null;
          item.master = null;
          item.masterError = null;
          return { slug: style.slug, ok: true, preview };
        } catch (error) {
          const message = error instanceof ArtworkStudioRequestError ? error.message : '生成风格预览失败。';
          item.previewError = message;
          return { slug: style.slug, ok: false, error: message };
        }
      }));
      batch.updatedAt = timestamp;
      await writeJsonAtomic(batchFile(batchRoot, batchId), batch);
      return { ok: true, batch, results };
    });
  }

  async function handleConfirm(body) {
    return serialize(async () => {
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new ArtworkStudioRequestError('请求格式有误。');
      }
      const batchId = validateBatchId(body.batchId);
      if (!Array.isArray(body.confirmedSlugs) || body.confirmedSlugs.some(item => typeof item !== 'string')) {
        throw new ArtworkStudioRequestError('确认状态格式有误。');
      }
      const batch = await readBatch(batchRoot, batchId);
      if (!batch) throw new ArtworkStudioRequestError('找不到该批次，请先生成预览。', 404);
      const confirmed = new Set(body.confirmedSlugs.map(validateSlug));
      const knownSlugs = new Set(batch.items.map(item => item.slug));
      for (const slug of confirmed) {
        if (!knownSlugs.has(slug)) throw new ArtworkStudioRequestError(`找不到风格：${slug}`);
      }
      for (const item of batch.items) item.confirmed = confirmed.has(item.slug);
      batch.updatedAt = now().toISOString();
      await writeJsonAtomic(batchFile(batchRoot, batchId), batch);
      return { ok: true, batch };
    });
  }

  async function handleEnhance(body) {
    return serialize(async () => {
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new ArtworkStudioRequestError('请求格式有误。');
      }
      const batchId = validateBatchId(body.batchId);
      if (!Array.isArray(body.slugs) || body.slugs.length === 0 || body.slugs.length > MAX_STYLES || body.slugs.some(item => typeof item !== 'string')) {
        throw new ArtworkStudioRequestError('请选择需要高清放大的风格。');
      }
      const slugs = body.slugs.map(validateSlug);
      if (new Set(slugs).size !== slugs.length) throw new ArtworkStudioRequestError('放大风格列表存在重复。');
      const batch = await readBatch(batchRoot, batchId);
      if (!batch) throw new ArtworkStudioRequestError('找不到该批次，请先生成预览。', 404);
      const bySlug = new Map(batch.items.map(item => [item.slug, item]));
      for (const slug of slugs) {
        const item = bySlug.get(slug);
        if (!item) throw new ArtworkStudioRequestError(`找不到风格：${slug}`);
        if (!item.confirmed) throw new ArtworkStudioRequestError(`请先确认采用风格「${item.name}」。`);
        if (!item.preview) throw new ArtworkStudioRequestError(`风格「${item.name}」还没有可用预览。`);
      }
      const timestamp = now().toISOString();
      const batchDir = batchDirectory(batchRoot, batchId);
      const results = await Promise.all(slugs.map(async slug => {
        const item = bySlug.get(slug);
        try {
          const master = await enhanceArtwork({ batchId, slug, batchDir, gatewayUrl, fetchImpl, nowIso: timestamp });
          item.master = master;
          item.masterError = null;
          return { slug, ok: true, master };
        } catch (error) {
          const message = error instanceof ArtworkStudioRequestError ? error.message : '高清放大失败。';
          item.masterError = message;
          return { slug, ok: false, error: message };
        }
      }));
      batch.updatedAt = timestamp;
      await writeJsonAtomic(batchFile(batchRoot, batchId), batch);
      return { ok: true, batch, results };
    });
  }

  async function handleImport(body) {
    return serialize(async () => {
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new ArtworkStudioRequestError('请求格式有误。');
      }
      const batchId = validateBatchId(body.batchId);
      if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > MAX_STYLES) {
        throw new ArtworkStudioRequestError('请选择需要导入的插画。');
      }
      const batch = await readBatch(batchRoot, batchId);
      if (!batch) throw new ArtworkStudioRequestError('找不到该批次，请先生成并放大插画。', 404);
      const instrument = validateInstrument(batch.instrument);
      const bySlug = new Map(batch.items.map(item => [item.slug, item]));
      const manifestSource = await readManifest(manifestPaths[instrument]);
      const existingIds = parseExistingArtworkIds(manifestSource);
      const seenIds = new Set();
      const inputs = body.items.map(raw => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ArtworkStudioRequestError('导入项格式有误。');
        const slug = validateSlug(raw.slug);
        const item = bySlug.get(slug);
        if (!item) throw new ArtworkStudioRequestError(`找不到风格：${slug}`);
        if (!item.master) throw new ArtworkStudioRequestError(`风格「${item.name}」尚未完成高清放大。`);
        if (item.imported) throw new ArtworkStudioRequestError(`风格「${item.name}」已导入为 ${item.imported.artworkId}。`);
        const artworkId = validateArtworkId(raw.artworkId, instrument);
        if (existingIds.has(artworkId) || seenIds.has(artworkId)) throw new ArtworkStudioRequestError(`资源 ID 已存在：${artworkId}`);
        seenIds.add(artworkId);
        const label = validateStyleName(raw.label);
        const edgeColors = normalizeEdgeColors(raw.edgeColors);
        return { slug, item, artworkId, label, edgeColors };
      });
      const batchDir = batchDirectory(batchRoot, batchId);
      const timestamp = now().toISOString();
      const results = [];
      for (const input of inputs) {
        const { slug, item, artworkId, label, edgeColors } = input;
        const masterPath = join(batchDir, 'masters', `${slug}.png`);
        try {
          await access(masterPath);
          if (existingIds.has(artworkId)) throw new ArtworkStudioRequestError(`资源 ID 已存在：${artworkId}`);
          const effectivePrompt = batch.basePrompt?.trim()
            ? composePreviewPrompt(batch.basePrompt, item.prompt)
            : item.prompt;
          const { imported } = await importArtworkAsset({
            sourcePath: masterPath,
            artworkId,
            label,
            edgeColors,
            prompt: effectivePrompt,
            nowIso: timestamp,
            instrument,
          });
          existingIds.add(artworkId);
          item.imported = imported;
          results.push({ slug, ok: true, imported });
        } catch (error) {
          const message = error instanceof ArtworkStudioRequestError ? error.message : '导入插画失败。';
          results.push({ slug, ok: false, error: message });
        }
      }
      batch.updatedAt = timestamp;
      await writeJsonAtomic(batchFile(batchRoot, batchId), batch);
      const succeeded = results.filter(result => result.ok).map(result => result.imported.artworkId);
      if (succeeded.length) onArtworkImported?.({ batchId, ids: succeeded });
      return { ok: true, batch, results };
    });
  }

  async function serveFile(response, batchIdInput, kind, fileNameInput) {
    const batchId = validBatchIdForPath(batchIdInput);
    if (kind !== 'preview' && kind !== 'masters') throw new ArtworkStudioRequestError('文件类型不存在。', 404);
    let fileName;
    try {
      fileName = decodeURIComponent(fileNameInput);
    } catch {
      throw new ArtworkStudioRequestError('文件名格式有误。', 400);
    }
    if (!FILE_NAME_PATTERN.test(fileName)) throw new ArtworkStudioRequestError('文件名格式有误。', 404);
    const directory = resolve(batchRoot, batchId, kind);
    const filePath = resolve(directory, fileName);
    if (!filePath.startsWith(`${directory}${sep}`)) throw new ArtworkStudioRequestError('文件不存在。', 404);
    let content;
    try {
      content = await readFile(filePath);
    } catch (error) {
      if (error?.code === 'ENOENT') throw new ArtworkStudioRequestError('文件不存在。', 404);
      throw error;
    }
    response.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': content.length,
      'Cache-Control': 'no-store',
    });
    response.end(content);
  }

  return async (request, response, next) => {
    const url = new URL(request.url, 'http://localhost');
    const path = url.pathname;
    if (!path.startsWith(API_PREFIX)) return next();
    try {
      assertLocalRequest(request);
      if (request.method === 'POST' && !isJsonRequest(request)) {
        throw new ArtworkStudioRequestError('请求必须是 JSON。', 415);
      }
      if (request.method === 'GET' && path === `${API_PREFIX}/status`) {
        return sendJson(response, 200, await handleStatus());
      }
      if (request.method === 'GET' && path === `${API_PREFIX}/batches/latest`) {
        return sendJson(response, 200, await handleLatestBatch());
      }
      if (request.method === 'GET' && path === `${API_PREFIX}/batch`) {
        return sendJson(response, 200, await handleGetBatch(url.searchParams.get('batchId')));
      }
      if (request.method === 'GET' && path === `${API_PREFIX}/history`) {
        return sendJson(response, 200, await handleHistory());
      }
      const fileMatch = /^\/__artwork-studio\/file\/([^/]+)\/(preview|masters)\/([^/]+)$/.exec(path);
      if (request.method === 'GET' && fileMatch) {
        return await serveFile(response, fileMatch[1], fileMatch[2], fileMatch[3]);
      }
      if (request.method === 'POST' && path === `${API_PREFIX}/preview`) {
        if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
          throw new ArtworkStudioRequestError('请求必须是 JSON。', 415);
        }
        return sendJson(response, 200, await handlePreview(await readJsonBody(request)));
      }
      if (request.method === 'POST' && path === `${API_PREFIX}/confirm`) {
        return sendJson(response, 200, await handleConfirm(await readJsonBody(request)));
      }
      if (request.method === 'POST' && path === `${API_PREFIX}/enhance`) {
        return sendJson(response, 200, await handleEnhance(await readJsonBody(request)));
      }
      if (request.method === 'POST' && path === `${API_PREFIX}/import`) {
        return sendJson(response, 200, await handleImport(await readJsonBody(request)));
      }
      if (request.method === 'POST' && path === `${API_PREFIX}/ideate`) {
        return sendJson(response, 200, await handleIdeate(await readJsonBody(request)));
      }
      if (request.method === 'POST' && path === `${API_PREFIX}/upload`) {
        return sendJson(response, 200, await handleUpload(await readJsonBody(request, MAX_UPLOAD_BODY)));
      }
      return sendJson(response, 404, { error: '插画工坊接口不存在。' });
    } catch (error) {
      const status = error instanceof ArtworkStudioRequestError ? error.status : 500;
      const message = error instanceof ArtworkStudioRequestError ? error.message : '插画工坊本地服务处理请求失败。';
      return sendJson(response, status, { error: message });
    }
  };
}
