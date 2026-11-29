/**
 * 小红书小工具容器能力的薄封装。
 *
 * 只调用能力清单中公开的 window.xhs.miniTool 方法；普通浏览器里这些
 * 接口不存在，调用方据此隐藏排行榜并放弃本地存档，不回退到浏览器存储。
 */
import { clampLeaderboardScore } from './practice';
import type { LeaderboardPeriod, PracticeStorageStatus } from './practice';

/** 本地缓存最低客户端版本（9.46.0）。 */
const STORAGE_MIN_CLIENT_VERSION = 9460;
/** 排行榜最低客户端版本（9.51.0）。 */
const RANKING_MIN_CLIENT_VERSION = 9510;
/** 云存储最低客户端版本（9.51.0）。 */
const CLOUD_STORAGE_MIN_CLIENT_VERSION = 9510;
/** 屏幕常亮最低客户端版本（9.55.0）。 */
const KEEP_SCREEN_ON_MIN_CLIENT_VERSION = 9550;
/** 榜单缓存时长，避免频繁读取触发 150 QPS 限频。 */
const RANK_CACHE_TTL_MS = 45_000;
/** 榜单缓存未就绪（2002）时的退避间隔。 */
const READINESS_RETRY_DELAYS = [500, 1000, 2000, 4000];

export const PRACTICE_STORAGE_KEY = 'lab3d-practice-total-v1';

interface MiniToolEnv {
  readonly buildVersion?: number | string | null;
}

interface LaunchOptions {
  readonly miniToolEnv?: MiniToolEnv;
}

/**
 * 容器注入的 SDK 只声明本页实际使用的方法。
 * 方法存在与否必须逐项探测，不能假设旧客户端已支持。
 */
interface MiniToolApi {
  getLaunchOptions?: () => Promise<LaunchOptions | undefined>;
  setStorage?: (options: { key: string; data: string }) => Promise<{ errMsg?: string } | undefined>;
  getStorage?: (options: { key: string }) => Promise<{ data?: string | null } | undefined>;
  submitScore?: (options: { board: number; score: number }) => Promise<{ score?: number } | undefined>;
  getRankList?: (options: {
    board: number;
    period: LeaderboardPeriod;
  }) => Promise<{ data?: readonly unknown[] } | undefined>;
  getMyRank?: (options: { board: number; period: LeaderboardPeriod }) => Promise<unknown>;
  setKeepScreenOn?: (options: { keepScreenOn: boolean }) => Promise<unknown>;
  addCloudStorage?: (options: {
    collection: string;
    items: { content: Record<string, unknown> }[];
  }) => Promise<{ data?: readonly CloudStorageMutationResult[] } | undefined>;
  updateCloudStorage?: (options: {
    collection: string;
    items: { id: string; content: Record<string, unknown> }[];
  }) => Promise<{ data?: readonly CloudStorageMutationResult[] } | undefined>;
  queryCloudStorage?: (options: {
    collection?: string;
    ids?: string[];
    limit?: number;
    cursor?: string;
  }) => Promise<CloudStorageQueryResult | undefined>;
  removeCloudStorage?: (options: {
    collection: string;
    ids: string[];
  }) => Promise<{ data?: readonly CloudStorageMutationResult[] } | undefined>;
}

interface CloudStorageMutationResult {
  readonly id?: string;
  readonly status?: string;
}

interface CloudStorageItem {
  readonly id?: string;
  readonly collection?: string;
  readonly content?: unknown;
}

interface CloudStorageQueryResult {
  readonly items?: readonly CloudStorageItem[];
  readonly nextCursor?: string;
  readonly hasMore?: boolean;
}

interface XhsNamespace {
  readonly miniTool?: MiniToolApi;
  readonly launchOptions?: LaunchOptions;
}

export type RankStatus = 'EXACT' | 'OVER_LIMIT' | 'NO_SCORE' | 'NOT_PARTICIPATING' | 'UNKNOWN';

export interface RankEntry {
  readonly rank: number;
  readonly score: number;
  readonly nickname: string | null;
}

export interface MyRank {
  readonly status: RankStatus;
  readonly rank: number | null;
  readonly score: number | null;
}

export interface RankBoardPage {
  readonly list: readonly RankEntry[];
  readonly mine: MyRank | null;
}

export type SubmitScoreResult =
  | { readonly ok: true; readonly best: number | null }
  | { readonly ok: false; readonly reason: 'unavailable' | 'unauthorized' | 'failed' };

interface RankCacheEntry {
  readonly at: number;
  readonly page: RankBoardPage;
}

const rankCache = new Map<string, RankCacheEntry>();
let buildVersionCache: number | null = null;

const getXhs = (): XhsNamespace | null => {
  if (typeof window === 'undefined') return null;
  const namespace = (window as unknown as { xhs?: unknown }).xhs;
  if (!namespace || typeof namespace !== 'object') return null;
  return namespace as XhsNamespace;
};

export const getMiniTool = (): MiniToolApi | null => {
  const xhs = getXhs();
  return xhs && xhs.miniTool ? xhs.miniTool : null;
};

const readBuildVersion = (launchOptions?: LaunchOptions | null): number | null => {
  const miniToolEnv = launchOptions && launchOptions.miniToolEnv;
  if (!miniToolEnv) return null;
  const value = miniToolEnv.buildVersion;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  // 末三位是编译序号，版本号本身至少 7 位。
  if (!/^[1-9]\d{6,}$/.test(String(value))) return null;
  const version = Number(value);
  return Number.isSafeInteger(version) ? version : null;
};

/** 同步优先、异步回退地读取客户端 buildVersion；版本未知时返回 null。 */
export async function getBuildVersion(): Promise<number | null> {
  if (buildVersionCache !== null) return buildVersionCache;
  const xhs = getXhs();
  const syncVersion = readBuildVersion(xhs ? xhs.launchOptions : null);
  if (syncVersion !== null) {
    buildVersionCache = syncVersion;
    return syncVersion;
  }
  const miniTool = getMiniTool();
  if (!miniTool || typeof miniTool.getLaunchOptions !== 'function') return null;
  try {
    const version = readBuildVersion(await miniTool.getLaunchOptions());
    if (version !== null) buildVersionCache = version;
    return version;
  } catch {
    return null;
  }
}

const getClientVersion = (buildVersion: number | null): number | null => {
  if (buildVersion === null || !Number.isSafeInteger(buildVersion) || buildVersion <= 0) return null;
  return Math.floor(buildVersion / 1000);
};

const isClientVersionAtLeast = (buildVersion: number | null, minimum: number): boolean => {
  const clientVersion = getClientVersion(buildVersion);
  return clientVersion !== null && clientVersion >= minimum;
};

const hasMethods = (miniTool: MiniToolApi, names: readonly (keyof MiniToolApi)[]): boolean =>
  names.every((name) => typeof miniTool[name] === 'function');

/** 云存储是否可用：客户端 9.51+ 且查询/新增/更新方法都存在。 */
export async function getCloudStorageApi(): Promise<MiniToolApi | null> {
  if (!isClientVersionAtLeast(await getBuildVersion(), CLOUD_STORAGE_MIN_CLIENT_VERSION)) return null;
  const miniTool = getMiniTool();
  if (!miniTool) return null;
  return hasMethods(miniTool, ['addCloudStorage', 'updateCloudStorage', 'queryCloudStorage'])
    ? miniTool
    : null;
}

/** 排行榜是否可用：客户端 9.51+ 且三个方法都存在。 */
export async function getRankingApi(): Promise<MiniToolApi | null> {
  if (!isClientVersionAtLeast(await getBuildVersion(), RANKING_MIN_CLIENT_VERSION)) return null;
  const miniTool = getMiniTool();
  if (!miniTool) return null;
  return hasMethods(miniTool, ['submitScore', 'getRankList', 'getMyRank']) ? miniTool : null;
}

const getStorageApi = async (): Promise<MiniToolApi | null> => {
  if (!isClientVersionAtLeast(await getBuildVersion(), STORAGE_MIN_CLIENT_VERSION)) return null;
  const miniTool = getMiniTool();
  if (!miniTool) return null;
  return hasMethods(miniTool, ['getStorage', 'setStorage']) ? miniTool : null;
};

/**
 * 设置当前小工具的屏幕常亮。
 *
 * 播放时传 true，暂停 / 切后台 / 退出时传 false。
 * 低于客户端 9.55 或调用失败时静默跳过，不影响节拍播放。
 */
export async function updateKeepScreenOn(keepScreenOn: boolean): Promise<boolean> {
  if (!isClientVersionAtLeast(await getBuildVersion(), KEEP_SCREEN_ON_MIN_CLIENT_VERSION)) return false;
  const miniTool = getMiniTool();
  if (!miniTool || typeof miniTool.setKeepScreenOn !== 'function') return false;
  try {
    await miniTool.setKeepScreenOn({ keepScreenOn });
    return true;
  } catch {
    return false;
  }
}

/** 读取本地累计拍数；没有存档时 total 为 null。 */
export async function loadStoredTotalBeats(): Promise<{
  readonly total: number | null;
  readonly status: PracticeStorageStatus;
}> {
  const miniTool = await getStorageApi();
  if (!miniTool || typeof miniTool.getStorage !== 'function') {
    return { total: null, status: 'unavailable' };
  }
  try {
    const result = await miniTool.getStorage({ key: PRACTICE_STORAGE_KEY });
    // iOS 在 key 不存在时也会成功返回 ""，不能直接 JSON.parse。
    const raw = result && typeof result.data === 'string' ? result.data : '';
    if (raw === '') return { total: null, status: 'saved' };
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const value = (parsed as { totalBeats?: unknown }).totalBeats;
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        return { total: Math.floor(value), status: 'saved' };
      }
    }
    return { total: null, status: 'failed' };
  } catch {
    return { total: null, status: 'failed' };
  }
}

/** 写入本地累计拍数；返回 false 时页面仍保留内存计数但提示未保存。 */
export async function saveStoredTotalBeats(totalBeats: number): Promise<PracticeStorageStatus> {
  const miniTool = await getStorageApi();
  if (!miniTool || typeof miniTool.setStorage !== 'function') return 'unavailable';
  try {
    const result = await miniTool.setStorage({
      key: PRACTICE_STORAGE_KEY,
      data: JSON.stringify({ totalBeats: Math.max(0, Math.floor(totalBeats)) }),
    });
    return result && result.errMsg === 'setStorage:ok' ? 'saved' : 'failed';
  } catch {
    return 'failed';
  }
}

export const getErrorCode = (error: unknown): number | null => {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { errCode?: unknown }).errCode;
  return typeof code === 'number' && Number.isFinite(code) ? code : null;
};

/** 榜单读取失败的展示文案。 */
export const describeRankError = (error: unknown): string => {
  const code = getErrorCode(error);
  if (code === 1005) return '排行榜未授权：请在创服平台勾选「用户头像昵称授权」后重新上传';
  if (code === 2002) return '榜单还在准备中，请稍后再试';
  if (code === 2009) return '操作太频繁，请稍后再试';
  return '榜单读取失败，请稍后重试';
};

/** 提交一次成绩；只有 1005 会明确标记为未授权。 */
export async function submitBoardScore(board: number, score: number): Promise<SubmitScoreResult> {
  const miniTool = await getRankingApi();
  if (!miniTool || typeof miniTool.submitScore !== 'function') {
    return { ok: false, reason: 'unavailable' };
  }
  try {
    const result = await miniTool.submitScore({ board, score: clampLeaderboardScore(score) });
    const best = result && typeof result.score === 'number' && Number.isFinite(result.score)
      ? result.score
      : null;
    invalidateRankCache();
    return { ok: true, best };
  } catch (error) {
    const code = getErrorCode(error);
    if (code === 1005 || code === 1006) return { ok: false, reason: 'unauthorized' };
    return { ok: false, reason: 'failed' };
  }
}

const parseRankEntry = (value: unknown): RankEntry | null => {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const rank = typeof record.rank === 'number' && Number.isFinite(record.rank)
    ? Math.floor(record.rank)
    : null;
  const score = typeof record.score === 'number' && Number.isFinite(record.score) ? record.score : null;
  if (rank === null || score === null) return null;
  const nickname = typeof record.nickname === 'string' && record.nickname !== '' ? record.nickname : null;
  return { rank, score, nickname };
};

const normalizeRankStatus = (value: unknown): RankStatus => {
  if (
    value === 'EXACT'
    || value === 'OVER_LIMIT'
    || value === 'NO_SCORE'
    || value === 'NOT_PARTICIPATING'
  ) {
    return value;
  }
  return 'UNKNOWN';
};

const readNullableNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const parseMyRank = (value: unknown): MyRank | null => {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  return {
    status: normalizeRankStatus(record.status),
    rank: readNullableNumber(record.rank),
    score: readNullableNumber(record.score),
  };
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

const withReadinessRetry = async <T>(task: () => Promise<T>): Promise<T> => {
  let attempt = 0;
  for (;;) {
    try {
      return await task();
    } catch (error) {
      if (getErrorCode(error) !== 2002 || attempt >= READINESS_RETRY_DELAYS.length) throw error;
      await wait(READINESS_RETRY_DELAYS[attempt]);
      attempt += 1;
    }
  }
};

const fetchRankList = async (
  miniTool: MiniToolApi,
  board: number,
  period: LeaderboardPeriod,
): Promise<readonly RankEntry[]> => {
  if (typeof miniTool.getRankList !== 'function') return [];
  const result = await miniTool.getRankList({ board, period });
  const data = result && Array.isArray(result.data) ? result.data : [];
  const entries: RankEntry[] = [];
  for (const item of data) {
    const entry = parseRankEntry(item);
    if (entry) entries.push(entry);
  }
  return entries;
};

const fetchMyRank = async (
  miniTool: MiniToolApi,
  board: number,
  period: LeaderboardPeriod,
): Promise<MyRank | null> => {
  if (typeof miniTool.getMyRank !== 'function') return null;
  return parseMyRank(await miniTool.getMyRank({ board, period }));
};

/** 读取一个榜位、一个周期的榜单与本人排名，结果缓存 45 秒。 */
export async function loadRankBoard(
  board: number,
  period: LeaderboardPeriod,
  force = false,
): Promise<RankBoardPage> {
  const key = `${board}:${period}`;
  const cached = rankCache.get(key);
  if (!force && cached && Date.now() - cached.at < RANK_CACHE_TTL_MS) return cached.page;

  const miniTool = await getRankingApi();
  if (!miniTool) throw new Error('ranking unavailable');

  const list = await withReadinessRetry(() => fetchRankList(miniTool, board, period));
  let mine: MyRank | null = null;
  try {
    mine = await fetchMyRank(miniTool, board, period);
  } catch {
    // 本人排名失败不影响榜单主列表。
    mine = null;
  }
  const page: RankBoardPage = { list, mine };
  rankCache.set(key, { at: Date.now(), page });
  return page;
}

/** 提交成绩后让缓存失效，下一次打开面板能读到新的名次。 */
export const invalidateRankCache = (): void => {
  rankCache.clear();
};
