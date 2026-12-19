import { isPartialRecording, scoreRecording } from '../../services/recordingScore';
import type { RecordingClip, RecordingResultState } from './useRecording';

const MAX_POINTS = 10;
const MAX_AVERAGES = 5;
const EXTRAS_PER_AVERAGE = 5;

export interface RecordingResultPoint {
  readonly id: string;
  readonly total: number;
  /** 音准分（0–100）；样例或旧数据可能缺少。 */
  readonly pitchScore?: number;
  /** 录音完成度（0–1）；旧录音可能缺少。 */
  readonly completeness?: number;
  readonly partial: boolean;
  readonly average?: {
    readonly count: number;
    readonly partialCount: number;
  };
}

/** 仅当组内每条记录都有该指标时才计算平均值，避免旧录音缺项造成误导。 */
function averageAll(values: readonly (number | undefined)[]): number | undefined {
  if (values.length === 0 || values.some(value => typeof value !== 'number' || !Number.isFinite(value))) return undefined;
  const numbers = values as readonly number[];
  return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
}

/** 按时间分组早期成绩，末尾至少保留五次原始成绩。 */
function groupHistory(points: RecordingResultPoint[]): RecordingResultPoint[] {
  if (points.length <= MAX_POINTS) return points;

  const extra = points.length - MAX_POINTS;
  const groups = Math.min(MAX_AVERAGES, Math.ceil(extra / EXTRAS_PER_AVERAGE));
  const historySize = extra + groups;
  const groupSize = Math.floor(historySize / groups);
  const remainder = historySize % groups;
  const averages: RecordingResultPoint[] = [];
  let start = 0;
  for (let index = 0; index < groups; index++) {
    const count = groupSize + (index < remainder ? 1 : 0);
    const group = points.slice(start, start + count);
    const partialCount = group.filter(point => point.partial).length;
    const pitchScore = averageAll(group.map(point => point.pitchScore));
    const completeness = averageAll(group.map(point => point.completeness));
    averages.push({
      id: group[0].id,
      total: Math.round(group.reduce((sum, point) => sum + point.total, 0) / count),
      ...(pitchScore !== undefined ? { pitchScore: Math.round(pitchScore) } : {}),
      ...(completeness !== undefined ? { completeness } : {}),
      partial: partialCount > 0,
      average: { count, partialCount },
    });
    start += count;
  }
  return [...averages, ...points.slice(start)];
}

function pointFromScore(id: string, score: NonNullable<ReturnType<typeof scoreRecording>>): RecordingResultPoint {
  return {
    id,
    total: score.total,
    pitchScore: score.pitchScore,
    partial: isPartialRecording(score),
    ...(score.completeness !== undefined ? { completeness: score.completeness } : {}),
  };
}

/** 按本次曲谱重新评分，返回包含本次录音的结算折线节点。 */
export function getRecordingResultHistory(
  result: RecordingResultState,
  clips: readonly RecordingClip[],
): RecordingResultPoint[] {
  const points: RecordingResultPoint[] = [];
  const seen = new Set([result.clipId]);
  const previous = clips
    .filter(clip => clip.scoreId === result.scoreId && clip.createdAt <= result.createdAt)
    .sort((first, second) => second.createdAt - first.createdAt);

  for (const clip of previous) {
    if (seen.has(clip.id)) continue;
    seen.add(clip.id);
    const score = scoreRecording(result.scoreSnapshot, clip.pitchTrack, clip.completeness, clip.performanceCoverage);
    if (!score) continue;
    points.push(pointFromScore(clip.id, score));
  }

  points.reverse();
  points.push(pointFromScore(result.clipId, result.score));
  return groupHistory(points);
}
