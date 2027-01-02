import { parse } from '@hh-jianpu/core';
import type { ParseError, Score } from '@hh-jianpu/core';
import { SCORE_CATEGORIES } from '@hh-jianpu/score-library';
import type { ScoreTemplate } from '@hh-jianpu/score-library';
import { formatCommunitySharerName } from '../communityScoresConfig';
import { communityTitleKey, type CommunityScoreSummary } from '../services/communityScores';
import { scoreSourceHash } from '../services/scoreHash';
import { M_COMMUNITY_TEXT } from './config';
import type { MCommunityScoreEntry, MScoreEntry } from './types';

interface CuratedScoreConfig {
  readonly name: string;
  readonly title?: string;
  readonly artist: string;
  readonly category: string;
  readonly difficulty: string;
  readonly instruments: readonly string[];
  readonly hot: number;
  readonly folder: string;
}

const CURATED_SCORE_CONFIG: readonly CuratedScoreConfig[] = [
  {
    name: '茉莉花', artist: '江苏民歌', category: '民乐', difficulty: '入门',
    instruments: ['八孔洞箫', '竹笛', '口琴'], hot: 9840, folder: '洞箫常练',
  },
  {
    name: '小星星', artist: '法国民歌 · Jane Taylor', category: '儿歌', difficulty: '零基础',
    instruments: ['口琴', '竹笛', '声乐'], hot: 12450, folder: '入门曲单',
  },
  {
    name: '沧海一声笑', artist: '黄霑 · 经典武侠', category: '古风', difficulty: '入门',
    instruments: ['竹笛', '八孔洞箫', '口琴'], hot: 11200, folder: '洞箫常练',
  },
  {
    name: '圣诞快乐劳伦斯先生', artist: '坂本龙一', category: '流行', difficulty: '进阶',
    instruments: ['口琴', '声乐'], hot: 8760, folder: '演出曲单',
  },
  {
    name: '欢乐颂', artist: '贝多芬 · 经典交响', category: '经典', difficulty: '零基础',
    instruments: ['口琴', '声乐', '竹笛'], hot: 9120, folder: '入门曲单',
  },
  {
    name: '爱尔兰画眉', artist: '凯尔特民谣', category: '动漫', difficulty: '进阶',
    instruments: ['竹笛', '八孔洞箫', '口琴'], hot: 7850, folder: '演出曲单',
  },
];

function parseTemplate(template: ScoreTemplate, config: CuratedScoreConfig): MScoreEntry {
  const result = parse(template.source);
  return {
    id: template.id,
    title: config.title ?? template.name,
    artist: config.artist,
    source: template.source,
    score: result.score,
    errors: result.errors,
    builtIn: true,
    category: config.category,
    difficulty: config.difficulty,
    instruments: config.instruments,
    hot: config.hot,
    folder: config.folder,
  };
}

const templatesByName = new Map(
  SCORE_CATEGORIES.flatMap(category => category.scores).map(template => [template.name, template]),
);

export const BUILTIN_SCORES: readonly MScoreEntry[] = CURATED_SCORE_CONFIG.flatMap(config => {
  const template = templatesByName.get(config.name);
  return template ? [parseTemplate(template, config)] : [];
});

const FEATURED_TITLE_KEYS = new Set(BUILTIN_SCORES.map(score => communityTitleKey(score.title)));
const FEATURED_SOURCE_HASHES = new Set(BUILTIN_SCORES.map(score => scoreSourceHash(score.source)));

/** 社区曲谱是否对应 M 站上方「精选曲谱」中的一首。 */
export function isFeaturedCommunityScore(
  entry: Pick<CommunityScoreSummary, 'title' | 'source' | 'source_hash'>,
): boolean {
  if (FEATURED_TITLE_KEYS.has(communityTitleKey(entry.title))) return true;
  const hash = typeof entry.source_hash === 'string' && /^[0-9a-f]{64}$/.test(entry.source_hash)
    ? entry.source_hash
    : typeof entry.source === 'string' ? scoreSourceHash(entry.source) : '';
  return hash.length > 0 && FEATURED_SOURCE_HASHES.has(hash);
}

/** 把社区列表摘要转换为 M 站曲谱行；非精选社区曲谱带「社区」小标记。 */
export function toCommunityScoreEntry(entry: CommunityScoreSummary): MCommunityScoreEntry {
  const source = typeof entry.source === 'string' ? entry.source : '';
  const parsed = source ? parse(source) : { score: null, errors: [] };
  const title = entry.title.trim() || parsed.score?.metadata.title || '未命名曲谱';
  const updatedAt = Date.parse(entry.updated_at);
  return {
    id: `community:${entry.id}`,
    communityShortId: entry.short_id,
    title,
    artist: formatCommunitySharerName(entry.nickname),
    source,
    score: parsed.score,
    errors: parsed.errors,
    builtIn: false,
    category: '社区分享',
    difficulty: '',
    instruments: [],
    hot: 0,
    folder: '社区分享',
    updatedAt: Number.isFinite(updatedAt) ? updatedAt : undefined,
    badge: isFeaturedCommunityScore(entry) ? undefined : M_COMMUNITY_TEXT.nonFeaturedBadge,
  };
}

export function toLocalScoreEntry(myScore: {
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly updatedAt: number;
}): MScoreEntry {
  const result = parse(myScore.source);
  return {
    id: myScore.id,
    title: myScore.title || result.score?.metadata.title || '未命名曲谱',
    artist: '我的创作',
    source: myScore.source,
    score: result.score,
    errors: result.errors,
    builtIn: false,
    category: '我的创作',
    difficulty: '我的创作',
    instruments: ['通用看谱'],
    hot: 0,
    folder: '我的创作',
    updatedAt: myScore.updatedAt,
  };
}

export function getAllMScores(
  myScores: readonly { readonly id: string; readonly title: string; readonly source: string; readonly updatedAt: number }[],
): readonly MScoreEntry[] {
  return [...BUILTIN_SCORES, ...myScores.map(toLocalScoreEntry)];
}

export function findMScore(
  id: string,
  myScores: readonly { readonly id: string; readonly title: string; readonly source: string; readonly updatedAt: number }[],
): MScoreEntry | undefined {
  const builtIn = BUILTIN_SCORES.find(score => score.id === id);
  if (builtIn) return builtIn;
  const local = myScores.find(score => score.id === id);
  return local ? toLocalScoreEntry(local) : undefined;
}

export function scoreMetadataSummary(result: { readonly score: Score | null; readonly errors: readonly ParseError[] }): string {
  if (!result.score) return result.errors[0]?.message ?? '暂时无法解析曲谱';
  return `1=${result.score.metadata.key} · ${result.score.metadata.timeSignature.beats}/${result.score.metadata.timeSignature.beatValue}`;
}
