/**
 * 示例曲谱远端配置：启动时读取后台维护的公开示例列表。
 *
 * 成功时在应用模块加载前替换内置「示例曲谱」分类；
 * 未配置、网络失败或列表为空时保留内置示例，不阻塞页面打开。
 */
import { TIMED_SCORE_ID_PATTERN, replaceLibraryCategoryScores, type ScoreTemplate } from './scoreLibrary';

export const PUBLIC_EXAMPLE_SCORES_RPC = 'get_public_example_scores';
const EXAMPLE_SCORES_CACHE_KEY = 'hh-jianpu:example-scores:v2';
const EXAMPLE_SCORES_CACHE_TTL_MS = 5 * 60 * 1000;
const EXAMPLE_SCORES_FETCH_TIMEOUT_MS = 1800;

export interface ExampleScoresConfig {
  readonly url: string;
  readonly key: string;
}

interface CachedExampleScores {
  readonly savedAt: number;
  readonly rows: readonly ScoreTemplate[];
}

function getExampleScoresConfig(): ExampleScoresConfig | null {
  const rawUrl = typeof import.meta.env.VITE_SUPABASE_URL === 'string' ? import.meta.env.VITE_SUPABASE_URL.trim() : '';
  const rawKey = typeof import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY === 'string'
    ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY.trim()
    : '';
  if (!rawUrl || !rawKey) return null;
  return { url: rawUrl.replace(/\/+$/, ''), key: rawKey };
}

function parseAttribution(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const attribution = value.trim();
  return attribution ? attribution : undefined;
}

/** 校验公开 RPC 返回值；只接受稳定 ID、非空曲名与非空谱文。 */
export function parseExampleScoreRows(data: unknown): ScoreTemplate[] {
  if (!Array.isArray(data)) throw new Error('示例曲谱返回值必须是数组');
  const seen = new Set<string>();
  return data.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`示例曲谱第 ${index + 1} 项格式无效`);
    }
    const row = item as Record<string, unknown>;
    const id = typeof row.score_id === 'string' ? row.score_id.trim() : '';
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    const source = typeof row.source === 'string' ? row.source : '';
    if (!TIMED_SCORE_ID_PATTERN.test(id) || !id.startsWith('l_')) {
      throw new Error(`示例曲谱第 ${index + 1} 项 ID 无效`);
    }
    if (!name || name.length > 120) throw new Error(`示例曲谱第 ${index + 1} 项曲名无效`);
    if (!source.trim() || source.length > 131072) throw new Error(`示例曲谱第 ${index + 1} 项谱文无效`);
    if (seen.has(id)) throw new Error(`示例曲谱包含重复 ID：${id}`);
    seen.add(id);
    const attribution = parseAttribution(row.attribution);
    return { id, name, source, ...(attribution ? { attribution } : {}) };
  });
}

export function applyRemoteExampleScores(rows: readonly ScoreTemplate[]): boolean {
  return replaceLibraryCategoryScores('examples', rows);
}

function readCache(): CachedExampleScores | null {
  try {
    const raw = localStorage.getItem(EXAMPLE_SCORES_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.savedAt !== 'number' || !Number.isFinite(record.savedAt)) return null;
    const rows = parseExampleScoreRows(record.rows);
    return rows.length > 0 ? { savedAt: record.savedAt, rows } : null;
  } catch {
    return null;
  }
}

function writeCache(rows: readonly ScoreTemplate[]): void {
  try {
    localStorage.setItem(EXAMPLE_SCORES_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), rows }));
  } catch {
    // 存储不可用时仅本次生效。
  }
}

function clearCache(): void {
  try {
    localStorage.removeItem(EXAMPLE_SCORES_CACHE_KEY);
  } catch {
    // 忽略存储异常。
  }
}

async function fetchRemoteExampleScores(config: ExampleScoresConfig): Promise<ScoreTemplate[]> {
  const response = await fetch(`${config.url}/rest/v1/rpc/${PUBLIC_EXAMPLE_SCORES_RPC}`, {
    method: 'POST',
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: '{}',
    signal: AbortSignal.timeout(EXAMPLE_SCORES_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`示例曲谱请求失败（HTTP ${response.status}）`);
  return parseExampleScoreRows(await response.json());
}

/** 在应用渲染前调用：读取并应用示例曲谱配置。 */
export async function initializeExampleScores(): Promise<void> {
  const cached = readCache();
  if (cached && Date.now() - cached.savedAt < EXAMPLE_SCORES_CACHE_TTL_MS) {
    applyRemoteExampleScores(cached.rows);
    return;
  }

  const config = getExampleScoresConfig();
  if (!config) {
    if (cached) applyRemoteExampleScores(cached.rows);
    return;
  }

  try {
    const rows = await fetchRemoteExampleScores(config);
    if (rows.length === 0) {
      // 后台没有启用的示例时回退内置曲谱，并清除旧缓存。
      clearCache();
      return;
    }
    applyRemoteExampleScores(rows);
    writeCache(rows);
  } catch {
    if (cached) applyRemoteExampleScores(cached.rows);
  }
}
