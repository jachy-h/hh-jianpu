/**
 * 社区练习记录：读取公开的按日汇总并构建社区热力图数据。
 *
 * 公开范围仅包含参与社区统计的账号按本地练习日期汇总后的
 * 每日去重人数、练习遍数、时长与最多 5 个参与者头像；
 * 不包含账号 ID、设备、曲名或曲谱内容。
 */

import {
  COMMUNITY_PRACTICE_AVATAR_LIMIT,
  COMMUNITY_PRACTICE_MIN_PARTICIPANTS,
  communityPracticeCalendarText as copy,
  communityPracticeLevel,
} from '../communityPracticeCalendarConfig';
import { isCommunityAvatarUrl } from '../communityAvatars';
import { communityConfigured, getCommunityClient } from './communityScores';
import { toPracticeDateKey } from './practiceDate';
import {
  buildPracticeCalendarWeeks,
  type PracticeCalendarDayBase,
  type PracticeCalendarWeek,
} from './practiceCalendar';

export type CommunityPracticeParticipantAvatar = string | null;
export type CommunityPracticeParticipantNickname = string | null;

export interface CommunityPracticeCalendarDayRow {
  readonly date: string;
  readonly participant_count: number;
  readonly practice_count: number;
  readonly duration_seconds: number;
  /** 最多 5 个参与者头像；null 表示该参与者未设置头像，渲染时使用占位头像。 */
  readonly participant_avatars: readonly CommunityPracticeParticipantAvatar[];
  /** 与 participant_avatars 同序的参与者昵称；null 表示资料缺失。 */
  readonly participant_nicknames: readonly CommunityPracticeParticipantNickname[];
}

export interface CommunityPracticeCalendarDay extends PracticeCalendarDayBase {
  readonly participants: number;
  readonly practiceCount: number;
  readonly durationSeconds: number;
  readonly participantAvatars: readonly CommunityPracticeParticipantAvatar[];
  readonly participantNicknames: readonly CommunityPracticeParticipantNickname[];
  readonly level: 0 | 1 | 2 | 3 | 4;
}

export type CommunityPracticeCalendarWeek = PracticeCalendarWeek<CommunityPracticeCalendarDay>;

export interface CommunityPracticeCalendarData {
  readonly weeks: readonly CommunityPracticeCalendarWeek[];
  readonly byDateKey: ReadonlyMap<string, CommunityPracticeCalendarDay>;
  readonly todayKey: string;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidDateKey(value: string): boolean {
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function parseNonNegativeInteger(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

/** 校验参与者头像列表；缺省列兼容旧版 RPC，异常值拒绝，最多保留 5 个。 */
function parseParticipantAvatars(value: unknown): readonly CommunityPracticeParticipantAvatar[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(copy.loadError);
  const avatars: CommunityPracticeParticipantAvatar[] = [];
  for (const item of value) {
    if (item === null || item === undefined) {
      avatars.push(null);
      continue;
    }
    if (!isCommunityAvatarUrl(item)) throw new Error(copy.loadError);
    avatars.push(item);
  }
  return avatars.slice(0, COMMUNITY_PRACTICE_AVATAR_LIMIT);
}

/** 校验参与者昵称列表；缺省列兼容旧版 RPC，空白归一为 null，最多保留 5 个。 */
function parseParticipantNicknames(value: unknown): readonly CommunityPracticeParticipantNickname[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(copy.loadError);
  const nicknames: CommunityPracticeParticipantNickname[] = [];
  for (const item of value) {
    if (item === null || item === undefined) {
      nicknames.push(null);
      continue;
    }
    if (typeof item !== 'string') throw new Error(copy.loadError);
    const nickname = item.trim();
    if (!nickname) {
      nicknames.push(null);
      continue;
    }
    if (Array.from(nickname).length > 32 || /[\p{Cc}\u2028\u2029]/u.test(nickname)) {
      throw new Error(copy.loadError);
    }
    nicknames.push(nickname);
  }
  return nicknames.slice(0, COMMUNITY_PRACTICE_AVATAR_LIMIT);
}

/** 校验公开汇总返回值；不足公开门槛或格式异常的行不会进入展示数据。 */
export function parseCommunityPracticeCalendar(data: unknown): readonly CommunityPracticeCalendarDayRow[] {
  if (!Array.isArray(data)) throw new Error(copy.loadError);
  const seenDates = new Set<string>();
  const rows: CommunityPracticeCalendarDayRow[] = [];

  for (const item of data) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(copy.loadError);
    const record = item as Record<string, unknown>;
    const date = record.practice_date;
    if (typeof date !== 'string' || !isValidDateKey(date) || seenDates.has(date)) {
      throw new Error(copy.loadError);
    }
    const participants = parseNonNegativeInteger(record.participant_count);
    const practiceCount = parseNonNegativeInteger(record.practice_count);
    const durationSeconds = parseNonNegativeInteger(record.duration_seconds);
    if (participants === null || practiceCount === null || durationSeconds === null) {
      throw new Error(copy.loadError);
    }
    if (practiceCount < 1) throw new Error(copy.loadError);
    const participantAvatars = parseParticipantAvatars(record.participant_avatars);
    const participantNicknames = parseParticipantNicknames(record.participant_nicknames);
    seenDates.add(date);
    if (participants < COMMUNITY_PRACTICE_MIN_PARTICIPANTS) continue;
    rows.push({
      date,
      participant_count: participants,
      practice_count: practiceCount,
      duration_seconds: durationSeconds,
      participant_avatars: participantAvatars,
      participant_nicknames: participantNicknames,
    });
  }

  rows.sort((left, right) => left.date.localeCompare(right.date));
  return rows;
}

/** 把公开汇总按本地日历铺进最近 53 周网格；未来日期不展示数据。 */
export function buildCommunityPracticeCalendar(
  rows: readonly CommunityPracticeCalendarDayRow[],
  endDate = new Date(),
): CommunityPracticeCalendarData {
  const weekRows = new Map(rows.map(row => [row.date, row]));
  const byDateKey = new Map<string, CommunityPracticeCalendarDay>();
  const baseWeeks = buildPracticeCalendarWeeks(endDate);

  const weeks: CommunityPracticeCalendarWeek[] = baseWeeks.map(baseWeek => ({
    monthLabel: baseWeek.monthLabel,
    days: baseWeek.days.map((baseDay) => {
      const row = baseDay.isFuture ? undefined : weekRows.get(baseDay.dateKey);
      const participants = row?.participant_count ?? 0;
      const day: CommunityPracticeCalendarDay = {
        ...baseDay,
        participants,
        practiceCount: row?.practice_count ?? 0,
        durationSeconds: row?.duration_seconds ?? 0,
        participantAvatars: row?.participant_avatars ?? [],
        participantNicknames: row?.participant_nicknames ?? [],
        level: communityPracticeLevel(participants),
      };
      byDateKey.set(baseDay.dateKey, day);
      return day;
    }),
  }));

  return {
    weeks,
    byDateKey,
    todayKey: toPracticeDateKey(endDate),
  };
}

/** 可见周范围内是否存在可公开的汇总数据。 */
export function communityPracticeWeeksHaveData(
  weeks: readonly CommunityPracticeCalendarWeek[],
): boolean {
  return weeks.some(week => week.days.some(
    day => !day.isFuture && day.participants >= COMMUNITY_PRACTICE_MIN_PARTICIPANTS,
  ));
}

function combineAbortSignals(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  return signal;
}

/** 请求公开社区练习记录；只读取聚合结果，不依赖账号登录状态。 */
export async function getCommunityPracticeCalendar(
  signal?: AbortSignal,
): Promise<readonly CommunityPracticeCalendarDayRow[]> {
  if (!communityConfigured) throw new Error(copy.loadError);
  const client = await getCommunityClient();
  const { data, error } = await client.rpc('get_community_practice_calendar')
    .abortSignal(combineAbortSignals(signal, 15000));
  if (error) throw error;
  return parseCommunityPracticeCalendar(data ?? []);
}

export interface CommunityPracticeCalendarRequestHandlers {
  readonly onSuccess: (rows: readonly CommunityPracticeCalendarDayRow[]) => void;
  readonly onError: (error: unknown) => void;
}

export interface CommunityPracticeCalendarRequestManager {
  /** 发起新请求并丢弃此前未完成的响应。 */
  readonly load: (handlers: CommunityPracticeCalendarRequestHandlers) => void;
  /** 取消当前请求，使之后返回的响应全部失效。 */
  readonly cancel: () => void;
}

/** 单飞请求管理：新请求会中止旧请求，过期或已取消的响应不会回调。 */
export function createCommunityPracticeCalendarLoader(
  fetcher: (signal: AbortSignal) => Promise<readonly CommunityPracticeCalendarDayRow[]> = getCommunityPracticeCalendar,
): CommunityPracticeCalendarRequestManager {
  let requestId = 0;
  let controller: AbortController | null = null;

  return {
    load(handlers) {
      const id = ++requestId;
      controller?.abort();
      const nextController = new AbortController();
      controller = nextController;
      void fetcher(nextController.signal).then((rows) => {
        if (id !== requestId || nextController.signal.aborted) return;
        handlers.onSuccess(rows);
      }).catch((error: unknown) => {
        if (id !== requestId || nextController.signal.aborted) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        handlers.onError(error);
      });
    },
    cancel() {
      requestId += 1;
      controller?.abort();
      controller = null;
    },
  };
}
