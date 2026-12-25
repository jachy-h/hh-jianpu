/**
 * 「我的练习」统一练习记录时间线。
 *
 * 一次起播是一条练习会话；录音只是附加在会话上的音频与评分。
 * 这里把练习会话与本地录音一一配对后归组，供弹窗同时展示「播放跟练模式」与「录音」记录。
 */

import type { RecordingScore } from '../../services/recordingScore';
import { resolveScoreAlias } from '../../services/scoreAliases';
import { buildRecordingOrdinals } from './recordingPresentation';

/** 与练习会话补写分数的窗口一致：超过则视为对不上这次练习。 */
export const PRACTICE_RECORDING_MATCH_WINDOW_MS = 60 * 60 * 1000;

export interface PracticeTimelineSessionSource {
  readonly id: string;
  readonly scoreId: string;
  readonly at: number;
  readonly clipId?: string;
  readonly total?: number;
  readonly durationSec?: number;
}

export interface PracticeTimelineRecordingSource {
  readonly id: string;
  readonly scoreId: string;
  readonly createdAt: number;
  readonly durationSec: number;
}

export type PracticeTimelineRating = Pick<RecordingScore, 'total' | 'grade'>;

export interface PracticeTimelineRecordingItem<
  TRecording extends PracticeTimelineRecordingSource = PracticeTimelineRecordingSource,
  TRating extends PracticeTimelineRating = PracticeTimelineRating,
> {
  readonly kind: 'recording';
  readonly key: string;
  readonly scoreId: string;
  readonly at: number;
  readonly durationSec: number;
  readonly recording: TRecording;
  readonly rating: TRating | null;
  /** 仅本地可试听录音编号；从早到晚连续编号。 */
  readonly orderNo: number;
  readonly sessionId?: string;
}

export interface PracticeTimelinePlaybackItem {
  readonly kind: 'playback';
  readonly key: string;
  readonly scoreId: string;
  readonly at: number;
  readonly durationSec?: number;
  readonly sessionId: string;
}

export interface PracticeTimelineMissingRecordingItem {
  readonly kind: 'recording-missing';
  readonly key: string;
  readonly scoreId: string;
  readonly at: number;
  readonly durationSec?: number;
  readonly total?: number;
  readonly sessionId: string;
}

export type PracticeTimelineItem<
  TRecording extends PracticeTimelineRecordingSource = PracticeTimelineRecordingSource,
  TRating extends PracticeTimelineRating = PracticeTimelineRating,
> =
  | PracticeTimelineRecordingItem<TRecording, TRating>
  | PracticeTimelinePlaybackItem
  | PracticeTimelineMissingRecordingItem;

export interface PracticeTimelineGroup<
  TRecording extends PracticeTimelineRecordingSource = PracticeTimelineRecordingSource,
  TRating extends PracticeTimelineRating = PracticeTimelineRating,
> {
  readonly scoreId: string;
  readonly scoreTitle: string | undefined;
  readonly items: readonly PracticeTimelineItem<TRecording, TRating>[];
  readonly latestAt: number;
}

export interface PracticeTimelineSummary {
  readonly totalCount: number;
  readonly playbackCount: number;
  readonly recordingCount: number;
  readonly missingRecordingCount: number;
  readonly durationSec: number;
}

function positiveDuration(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.round(value);
}

/**
 * 把练习会话与录音配对：
 * 1. 优先按录音 ID（session.clipId）精确匹配；
 * 2. 旧数据没有 clipId 时，在同曲谱、录音创建前 60 分钟内找最近且未占用的会话。
 *
 * 匹配成功的会话不再生成「播放跟练模式」行，避免同一遍练习出现两行。
 */
function matchRecordingsToSessions<
  TRecording extends PracticeTimelineRecordingSource,
  TRating extends PracticeTimelineRating,
>(
  sessions: readonly PracticeTimelineSessionSource[],
  recordings: readonly TRecording[],
  ratings: ReadonlyMap<string, TRating>,
): ReadonlyMap<string, string> {
  const matchedSessionIds = new Set<string>();
  const recordingToSession = new Map<string, string>();
  const recordingById = new Map(recordings.map(recording => [recording.id, recording]));

  for (const session of sessions) {
    if (session.clipId === undefined) continue;
    const recording = recordingById.get(session.clipId);
    if (!recording) continue;
    if (resolveScoreAlias(session.scoreId) !== resolveScoreAlias(recording.scoreId)) continue;
    matchedSessionIds.add(session.id);
    recordingToSession.set(recording.id, session.id);
  }

  const remainingRecordings = recordings
    .filter(recording => !recordingToSession.has(recording.id))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  for (const recording of remainingRecordings) {
    const scoreId = resolveScoreAlias(recording.scoreId);
    const hasRating = ratings.get(recording.id) !== undefined;
    let candidate: PracticeTimelineSessionSource | null = null;
    for (const session of sessions) {
      if (matchedSessionIds.has(session.id) || session.clipId !== undefined) continue;
      if (resolveScoreAlias(session.scoreId) !== scoreId) continue;
      if (session.at > recording.createdAt) continue;
      if (recording.createdAt - session.at > PRACTICE_RECORDING_MATCH_WINDOW_MS) continue;
      // 有评分的录音不会来自纯播放会话；只匹配曾补写过分数的旧会话。
      if (hasRating && session.total === undefined) continue;
      if (!candidate || session.at > candidate.at || (session.at === candidate.at && session.id < candidate.id)) {
        candidate = session;
      }
    }
    if (!candidate) continue;
    matchedSessionIds.add(candidate.id);
    recordingToSession.set(recording.id, candidate.id);
  }

  return recordingToSession;
}

/**
 * 生成按曲谱分组的统一练习时间线。
 * 录音序号只统计本地可试听录音；播放跟练模式与无音频录音行不占录音序号。
 */
export function buildPracticeTimelineGroups<
  TRecording extends PracticeTimelineRecordingSource,
  TRating extends PracticeTimelineRating = PracticeTimelineRating,
>(
  sessions: readonly PracticeTimelineSessionSource[],
  recordings: readonly TRecording[],
  ratings: ReadonlyMap<string, TRating>,
  scoreTitles: ReadonlyMap<string, string>,
): PracticeTimelineGroup<TRecording, TRating>[] {
  const recordingToSession = matchRecordingsToSessions(sessions, recordings, ratings);
  const matchedSessionIds = new Set(recordingToSession.values());

  const ordinals = buildRecordingOrdinals(recordings.map(recording => ({
    id: recording.id,
    scoreId: resolveScoreAlias(recording.scoreId),
    createdAt: recording.createdAt,
  })));

  const itemsByScore = new Map<string, PracticeTimelineItem<TRecording, TRating>[]>();
  const addItem = (scoreId: string, item: PracticeTimelineItem<TRecording, TRating>) => {
    const items = itemsByScore.get(scoreId);
    if (items) items.push(item);
    else itemsByScore.set(scoreId, [item]);
  };

  for (const recording of recordings) {
    const scoreId = resolveScoreAlias(recording.scoreId);
    const sessionId = recordingToSession.get(recording.id);
    addItem(scoreId, {
      kind: 'recording',
      key: `recording:${recording.id}`,
      scoreId,
      at: recording.createdAt,
      durationSec: recording.durationSec,
      recording,
      rating: ratings.get(recording.id) ?? null,
      orderNo: ordinals.get(recording.id) ?? 1,
      ...(sessionId !== undefined ? { sessionId } : {}),
    });
  }

  for (const session of sessions) {
    if (matchedSessionIds.has(session.id)) continue;
    const scoreId = resolveScoreAlias(session.scoreId);
    const durationSec = positiveDuration(session.durationSec);
    // 无 audio 但带录音标识或分数，视为录音练习的残留记录，保留分数并提示音频不可用。
    if (session.clipId !== undefined || session.total !== undefined) {
      addItem(scoreId, {
        kind: 'recording-missing',
        key: `session:${session.id}`,
        scoreId,
        at: session.at,
        ...(durationSec !== undefined ? { durationSec } : {}),
        ...(session.total !== undefined ? { total: session.total } : {}),
        sessionId: session.id,
      });
      continue;
    }
    addItem(scoreId, {
      kind: 'playback',
      key: `session:${session.id}`,
      scoreId,
      at: session.at,
      ...(durationSec !== undefined ? { durationSec } : {}),
      sessionId: session.id,
    });
  }

  return [...itemsByScore.entries()]
    .map(([scoreId, items]) => {
      const sorted = [...items].sort((a, b) => b.at - a.at || a.key.localeCompare(b.key));
      return {
        scoreId,
        scoreTitle: scoreTitles.get(scoreId),
        items: sorted,
        latestAt: sorted[0]?.at ?? 0,
      };
    })
    .sort((a, b) => b.latestAt - a.latestAt || a.scoreId.localeCompare(b.scoreId));
}

/** 汇总一组练习记录：总数、播放跟练模式数量、本地录音数量、无音频录音数量与累计时长。 */
export function summarizePracticeTimeline<
  TRecording extends PracticeTimelineRecordingSource,
  TRating extends PracticeTimelineRating,
>(
  items: readonly PracticeTimelineItem<TRecording, TRating>[],
): PracticeTimelineSummary {
  let playbackCount = 0;
  let recordingCount = 0;
  let missingRecordingCount = 0;
  let durationSec = 0;
  for (const item of items) {
    if (item.kind === 'playback') playbackCount += 1;
    else if (item.kind === 'recording') recordingCount += 1;
    else missingRecordingCount += 1;
    if (typeof item.durationSec === 'number' && Number.isFinite(item.durationSec) && item.durationSec > 0) {
      durationSec += item.durationSec;
    }
  }
  return {
    totalCount: items.length,
    playbackCount,
    recordingCount,
    missingRecordingCount,
    durationSec: Math.round(durationSec),
  };
}

/** 累计练习时长的紧凑文案：秒 / 分 / 小时分。 */
export function formatPracticeTotalDuration(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  if (total < 60) return `${total} 秒`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes} 分`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder > 0 ? `${hours} 小时 ${remainder} 分` : `${hours} 小时`;
}
