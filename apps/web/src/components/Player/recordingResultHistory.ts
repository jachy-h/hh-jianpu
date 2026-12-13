import { scoreRecording } from '../../services/recordingScore';
import type { RecordingClip, RecordingResultState } from './useRecording';

export interface RecordingResultPoint {
  readonly id: string;
  readonly total: number;
  readonly partial: boolean;
}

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
    const score = scoreRecording(result.scoreSnapshot, clip.pitchTrack);
    if (!score) continue;
    points.push({ id: clip.id, total: score.total, partial: score.practicedNoteCount < score.totalNoteCount });
    if (points.length === 9) break;
  }

  return [...points.reverse(), {
    id: result.clipId,
    total: result.score.total,
    partial: result.score.practicedNoteCount < result.score.totalNoteCount,
  }];
}
