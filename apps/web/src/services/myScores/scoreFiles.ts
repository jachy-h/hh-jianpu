import { parse as parseJsonc, printParseErrorCode } from 'jsonc-parser';
import type { ParseError } from 'jsonc-parser';
import { normalizeScoreCommunityLink, type ScoreCommunityLink } from '../communityScoreLink';

export interface MyScore {
  readonly id: string;
  title: string;
  source: string;
  createdAt: number;
  updatedAt: number;
  /** 最近一次打开曲谱的时间；不改变 updatedAt。 */
  lastOpenedAt?: number;
  /** 最近一次练习时间；与 updatedAt 分开，练习不改变“更新于”。 */
  lastPracticedAt?: number;
  /** 累计练习遍数（播放或录音，一次播放会话计一遍）。 */
  practiceCount?: number;
  /** 与社区曲谱的持久关联（发布者、订阅副本或本地衍生谱）；旧记录可缺省。 */
  community?: ScoreCommunityLink;
}

/** 列表排序和“最新时间”展示都取编辑与练习中较晚的那个。 */
export function scoreActivityAt(score: MyScore): number {
  const practicedAt = typeof score.lastPracticedAt === 'number' && Number.isFinite(score.lastPracticedAt)
    ? score.lastPracticedAt : 0;
  return Math.max(score.updatedAt, practicedAt);
}

export function normalizeStoredScore(score: MyScore): MyScore {
  const lastOpenedAt = typeof score.lastOpenedAt === 'number'
    && Number.isFinite(score.lastOpenedAt) && score.lastOpenedAt > 0 ? score.lastOpenedAt : undefined;
  const lastPracticedAt = typeof score.lastPracticedAt === 'number'
    && Number.isFinite(score.lastPracticedAt) && score.lastPracticedAt > 0 ? score.lastPracticedAt : undefined;
  const practiceCount = typeof score.practiceCount === 'number'
    && Number.isFinite(score.practiceCount) && score.practiceCount > 0 ? Math.floor(score.practiceCount) : undefined;
  const community = normalizeScoreCommunityLink(score.community);
  return {
    id: score.id,
    title: score.title,
    source: score.source,
    createdAt: score.createdAt,
    updatedAt: score.updatedAt,
    ...(lastOpenedAt !== undefined ? { lastOpenedAt } : {}),
    ...(lastPracticedAt !== undefined ? { lastPracticedAt } : {}),
    ...(practiceCount !== undefined ? { practiceCount } : {}),
    ...(community ? { community } : {}),
  };
}

/** 下载单首曲谱，字段与公共曲谱库保持一致，时间戳用于往返恢复。 */
export function serializeScoreFile(score: MyScore): string {
  return '// 哈哈简谱曲谱，每个 source 字符串对应一行谱文。\n' + JSON.stringify({
    id: score.id,
    name: score.title,
    source: score.source.split('\n'),
    createdAt: score.createdAt,
    updatedAt: score.updatedAt,
    ...(score.lastOpenedAt !== undefined ? { lastOpenedAt: score.lastOpenedAt } : {}),
    ...(score.lastPracticedAt !== undefined ? { lastPracticedAt: score.lastPracticedAt } : {}),
    ...(score.practiceCount !== undefined ? { practiceCount: score.practiceCount } : {}),
    ...(score.community ? { community: score.community } : {}),
  }, null, 2) + '\n';
}

export function parseScoreJsonc(text: string): unknown {
  const errors: ParseError[] = [];
  const value: unknown = parseJsonc(text, errors, { allowTrailingComma: true });
  if (errors.length) throw new Error(`曲谱 JSON/JSONC 格式错误：${printParseErrorCode(errors[0].error)}（位置 ${errors[0].offset}）`);
  return value;
}

export function normalizeScoreFile(value: Record<string, unknown>, generateId: () => string): MyScore {
  const source = typeof value.source === 'string' ? value.source
    : Array.isArray(value.source) && value.source.every((line): line is string => typeof line === 'string')
      ? value.source.join('\n') : undefined;
  const title = value.name ?? value.title;
  if (source === undefined || typeof title !== 'string' || !title.trim()) {
    throw new Error('曲谱文件需要非空的 name（或 title），以及 source（谱文字符串或逐行数组）');
  }
  const lastOpenedAt = typeof value.lastOpenedAt === 'number' && Number.isFinite(value.lastOpenedAt) && value.lastOpenedAt > 0
    ? value.lastOpenedAt : undefined;
  const lastPracticedAt = typeof value.lastPracticedAt === 'number' && Number.isFinite(value.lastPracticedAt) && value.lastPracticedAt > 0
    ? value.lastPracticedAt : undefined;
  const practiceCount = typeof value.practiceCount === 'number' && Number.isFinite(value.practiceCount) && value.practiceCount > 0
    ? Math.floor(value.practiceCount) : undefined;
  const community = normalizeScoreCommunityLink(value.community);
  const score = {
    id: value.id ?? generateId(), title, source,
    createdAt: value.createdAt ?? Date.now(), updatedAt: value.updatedAt ?? Date.now(),
    ...(lastOpenedAt !== undefined ? { lastOpenedAt } : {}),
    ...(lastPracticedAt !== undefined ? { lastPracticedAt } : {}),
    ...(practiceCount !== undefined ? { practiceCount } : {}),
    ...(community ? { community } : {}),
  };
  if (!isBackupScore(score)) throw new Error('曲谱 ID 或时间戳格式不正确');
  return score;
}

export function isBackupScore(value: unknown): value is MyScore {
  if (typeof value !== 'object' || value === null) return false;
  const score = value as Partial<MyScore>;
  return typeof score.id === 'string' && /^[A-Za-z0-9_-]+$/.test(score.id) &&
    typeof score.title === 'string' && typeof score.source === 'string' &&
    typeof score.createdAt === 'number' && Number.isFinite(score.createdAt) &&
    typeof score.updatedAt === 'number' && Number.isFinite(score.updatedAt);
}

