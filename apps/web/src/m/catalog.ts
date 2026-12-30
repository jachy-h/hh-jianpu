import { parse } from '@hh-jianpu/core';
import type { ParseError, Score } from '@hh-jianpu/core';
import { SCORE_CATEGORIES } from '@hh-jianpu/score-library';
import type { ScoreTemplate } from '@hh-jianpu/score-library';
import type { MScoreEntry } from './types';

interface CuratedScoreConfig {
  readonly name: string;
  readonly title?: string;
  readonly artist: string;
  readonly category: string;
  readonly difficulty: string;
  readonly instruments: readonly string[];
  readonly hot: number;
  readonly folder: string;
  readonly initiallyLiked?: boolean;
}

const CURATED_SCORE_CONFIG: readonly CuratedScoreConfig[] = [
  {
    name: '茉莉花', artist: '江苏民歌', category: '民乐', difficulty: '入门',
    instruments: ['八孔洞箫', '竹笛', '口琴'], hot: 9840, folder: '洞箫常练', initiallyLiked: true,
  },
  {
    name: '小星星', artist: '法国民歌 · Jane Taylor', category: '儿歌', difficulty: '零基础',
    instruments: ['口琴', '竹笛', '声乐'], hot: 12450, folder: '入门曲单', initiallyLiked: true,
  },
  {
    name: '沧海一声笑', artist: '黄霑 · 经典武侠', category: '古风', difficulty: '入门',
    instruments: ['竹笛', '八孔洞箫', '口琴'], hot: 11200, folder: '洞箫常练', initiallyLiked: true,
  },
  {
    name: '圣诞快乐劳伦斯先生', artist: '坂本龙一', category: '流行', difficulty: '进阶',
    instruments: ['口琴', '声乐'], hot: 8760, folder: '演出曲单',
  },
  {
    name: '练习(1)', title: '竹笛入门 · 练习(1)', artist: '哈哈简谱官方教程', category: '民乐', difficulty: '零基础',
    instruments: ['竹笛', '八孔洞箫'], hot: 6420, folder: '入门曲单',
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
    ...(config.initiallyLiked ? { initiallyLiked: true } : {}),
  };
}

const templatesByName = new Map(
  SCORE_CATEGORIES.flatMap(category => category.scores).map(template => [template.name, template]),
);

export const BUILTIN_SCORES: readonly MScoreEntry[] = CURATED_SCORE_CONFIG.flatMap(config => {
  const template = templatesByName.get(config.name);
  return template ? [parseTemplate(template, config)] : [];
});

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
