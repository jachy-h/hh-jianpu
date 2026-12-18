import {
  calculateDifficulty,
  parse,
  type DifficultyDimension,
  type DifficultyFlag,
  type DifficultyInstrument,
  type Score,
  type ScoreDifficulty,
} from '@hh-jianpu/core';
import type { ScoreCategory } from '../../services/scoreLibrary';
import {
  DIFFICULTY_FEATURE_DISPLAYS,
  DIFFICULTY_LAB_UNITS,
} from './config';

export interface DifficultySummary {
  readonly title: string | null;
  readonly key: string;
  readonly timeSignature: string;
  readonly tempo: number;
  readonly measureCount: number;
  readonly durationSeconds: number;
  readonly flags: readonly DifficultyFlag[];
  readonly version: string;
}

export interface DifficultyEvaluationOk {
  readonly status: 'ok';
  readonly results: Readonly<Record<DifficultyInstrument, ScoreDifficulty>>;
  readonly summary: DifficultySummary;
}

export interface DifficultyEvaluationInvalid {
  readonly status: 'invalid';
  readonly reason: 'parse-error' | 'no-notes';
  readonly message: string | null;
}

export type DifficultyEvaluation = DifficultyEvaluationOk | DifficultyEvaluationInvalid;

export interface DifficultyLabEntry {
  readonly id: string;
  readonly title: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly source: string;
  readonly results: Readonly<Record<DifficultyInstrument, ScoreDifficulty>>;
  readonly summary: DifficultySummary;
}

export interface DifficultyLibrary {
  readonly entries: readonly DifficultyLabEntry[];
  readonly skippedCount: number;
}

export type DifficultySortKey = 'title' | DifficultyInstrument;
export type SortDirection = 'asc' | 'desc';

export interface DifficultySort {
  readonly key: DifficultySortKey;
  readonly direction: SortDirection;
}

function featureValue(scoreDifficulty: ScoreDifficulty, dimension: DifficultyDimension, key: string): number {
  const item = scoreDifficulty.breakdown.find(entry => entry.dimension === dimension);
  return item?.features[key] ?? 0;
}

function buildSummary(score: Score, difficulty: ScoreDifficulty): DifficultySummary {
  const timeSignature = `${score.metadata.timeSignature.beats}/${score.metadata.timeSignature.beatValue}`;
  return {
    title: score.metadata.title?.trim() || null,
    key: score.metadata.key,
    timeSignature,
    tempo: score.metadata.tempo,
    measureCount: featureValue(difficulty, 'structure', 'measureCount'),
    durationSeconds: featureValue(difficulty, 'structure', 'durationSeconds'),
    flags: difficulty.flags,
    version: difficulty.version,
  };
}

/** 解析并计算一份简谱在洞箫、口琴画像下的难度。 */
export function evaluateDifficultySource(source: string): DifficultyEvaluation {
  try {
    const parsed = parse(source);
    if (!parsed.score || parsed.errors.length > 0) {
      return {
        status: 'invalid',
        reason: 'parse-error',
        message: parsed.errors[0]?.message ?? null,
      };
    }
    const xiao = calculateDifficulty(parsed.score, 'xiao');
    const harmonica = calculateDifficulty(parsed.score, 'harmonica');
    if (!xiao || !harmonica) {
      return { status: 'invalid', reason: 'no-notes', message: null };
    }
    const results: Readonly<Record<DifficultyInstrument, ScoreDifficulty>> = { xiao, harmonica };
    return { status: 'ok', results, summary: buildSummary(parsed.score, xiao) };
  } catch (error) {
    return {
      status: 'invalid',
      reason: 'parse-error',
      message: error instanceof Error ? error.message : null,
    };
  }
}

/** 读取曲谱库分类，跳过无法计分的曲谱。 */
export function buildDifficultyLibrary(categories: readonly ScoreCategory[]): DifficultyLibrary {
  const entries: DifficultyLabEntry[] = [];
  let skippedCount = 0;

  for (const category of categories) {
    for (const template of category.scores) {
      const evaluation = evaluateDifficultySource(template.source);
      if (evaluation.status !== 'ok') {
        skippedCount++;
        continue;
      }
      entries.push({
        id: `library:${category.id}:${template.id}`,
        title: template.name,
        categoryId: category.id,
        categoryName: category.name,
        source: template.source,
        results: evaluation.results,
        summary: evaluation.summary,
      });
    }
  }

  return { entries, skippedCount };
}

/** 把自定义简谱结果包装成与曲谱库条目一致的展示结构。 */
export function createCustomEntry(evaluation: DifficultyEvaluationOk, source: string, fallbackTitle: string): DifficultyLabEntry {
  return {
    id: 'custom',
    title: evaluation.summary.title ?? fallbackTitle,
    categoryId: 'custom',
    categoryName: '',
    source,
    results: evaluation.results,
    summary: evaluation.summary,
  };
}

/** 按曲名或乐器总分排序；总分相同时按曲名稳定排序。 */
export function sortDifficultyEntries(entries: readonly DifficultyLabEntry[], sort: DifficultySort): DifficultyLabEntry[] {
  const direction = sort.direction === 'asc' ? 1 : -1;
  return [...entries].sort((left, right) => {
    if (sort.key === 'title') {
      return left.title.localeCompare(right.title, 'zh-Hans-CN') * direction;
    }
    const diff = left.results[sort.key].total - right.results[sort.key].total;
    if (diff !== 0) return diff * direction;
    return left.title.localeCompare(right.title, 'zh-Hans-CN');
  });
}

/** 将原始特征格式化为可读数值。 */
export function formatFeatureValue(key: string, value: number): string {
  const display = DIFFICULTY_FEATURE_DISPLAYS[key];
  switch (display?.format ?? 'number') {
    case 'percent':
      return `${(value * 100).toFixed(1)}%`;
    case 'seconds':
      return `${value.toFixed(1)} ${DIFFICULTY_LAB_UNITS.seconds}`;
    case 'bpm':
      return `${Math.round(value)} ${DIFFICULTY_LAB_UNITS.bpm}`;
    case 'rate':
      return `${value.toFixed(2)} ${DIFFICULTY_LAB_UNITS.rate}`;
    case 'per100':
      return `${value.toFixed(2)} ${DIFFICULTY_LAB_UNITS.per100}`;
    case 'semitones':
      return `${value.toFixed(value % 1 === 0 ? 0 : 1)} ${DIFFICULTY_LAB_UNITS.semitones}`;
    case 'boolean':
      return value > 0 ? DIFFICULTY_LAB_UNITS.has : DIFFICULTY_LAB_UNITS.none;
    case 'integer':
      return String(Math.round(value));
    default:
      return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
}
