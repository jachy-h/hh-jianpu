import { getCloudStorageApi, getErrorCode } from './minitool';

export type DiySoundKind = 'accent' | 'weak';

export type DiyStorageStatus = 'loading' | 'saved' | 'unavailable' | 'unauthorized' | 'failed';

export interface DiySoundData {
  readonly accent: string | null;
  readonly weak: string | null;
  readonly accentId: string | null;
  readonly weakId: string | null;
  readonly status: DiyStorageStatus;
}

export interface DiySaveResult {
  readonly ok: boolean;
  readonly id: string | null;
  readonly status: DiyStorageStatus;
  readonly reason?: 'too-large' | 'unauthorized' | 'unavailable' | 'failed';
}

export const DIY_SOUND_COLLECTION = 'lab3d-diy-sounds-v1';

/** 云存储单条 content 的 UTF-8 上限。 */
const CLOUD_CONTENT_LIMIT_BYTES = 64 * 1024;

interface ParsedDiyRecord {
  readonly id: string;
  readonly kind: DiySoundKind;
  readonly wav: string;
  readonly updatedAt: number;
}

const isDiyKind = (value: unknown): value is DiySoundKind =>
  value === 'accent' || value === 'weak';

const parseRecord = (value: unknown): ParsedDiyRecord | null => {
  if (!value || typeof value !== 'object') return null;
  const record = value as {
    id?: unknown;
    content?: unknown;
  };
  if (typeof record.id !== 'string' || record.id === '') return null;
  if (!record.content || typeof record.content !== 'object') return null;
  const content = record.content as {
    kind?: unknown;
    wav?: unknown;
    updatedAt?: unknown;
  };
  if (!isDiyKind(content.kind) || typeof content.wav !== 'string') return null;
  if (!content.wav.startsWith('data:audio/')) return null;
  return {
    id: record.id,
    kind: content.kind,
    wav: content.wav,
    updatedAt: typeof content.updatedAt === 'number' && Number.isFinite(content.updatedAt)
      ? content.updatedAt
      : 0,
  };
};

const latestForKind = (
  records: readonly ParsedDiyRecord[],
  kind: DiySoundKind,
): ParsedDiyRecord | null => records.reduce<ParsedDiyRecord | null>((latest, record) => {
  if (record.kind !== kind) return latest;
  return !latest || record.updatedAt >= latest.updatedAt ? record : latest;
}, null);

const statusForError = (error: unknown): DiyStorageStatus => {
  const code = getErrorCode(error);
  if (code === 1005 || code === 1006) return 'unauthorized';
  return 'failed';
};

/** 从云存储读取最多一条重拍和一条弱拍；云存储不可用时返回 unavailable。 */
export async function loadDiySounds(): Promise<DiySoundData> {
  const api = await getCloudStorageApi();
  if (!api || typeof api.queryCloudStorage !== 'function') {
    return {
      accent: null,
      weak: null,
      accentId: null,
      weakId: null,
      status: 'unavailable',
    };
  }

  try {
    const page = await api.queryCloudStorage({ collection: DIY_SOUND_COLLECTION, limit: 20 });
    const records: ParsedDiyRecord[] = [];
    for (const item of page?.items ?? []) {
      const parsed = parseRecord(item);
      if (parsed) records.push(parsed);
    }
    const accent = latestForKind(records, 'accent');
    const weak = latestForKind(records, 'weak');
    return {
      accent: accent?.wav ?? null,
      weak: weak?.wav ?? null,
      accentId: accent?.id ?? null,
      weakId: weak?.id ?? null,
      status: 'saved',
    };
  } catch (error) {
    return {
      accent: null,
      weak: null,
      accentId: null,
      weakId: null,
      status: statusForError(error),
    };
  }
}

/** 新增或整行覆盖某一侧的 DIY 采样；同一侧最多保留一条记录。 */
export async function saveDiySound(
  kind: DiySoundKind,
  wav: string,
  existingId: string | null,
): Promise<DiySaveResult> {
  const api = await getCloudStorageApi();
  if (!api) {
    return { ok: false, id: existingId, status: 'unavailable', reason: 'unavailable' };
  }

  const content = { kind, wav, updatedAt: Date.now() };
  if (JSON.stringify(content).length > CLOUD_CONTENT_LIMIT_BYTES) {
    return { ok: false, id: existingId, status: 'failed', reason: 'too-large' };
  }

  try {
    let targetId = existingId;
    // 页面刚打开、云存储还没读完时也可能直接录音；先查一次，避免重复新增。
    if (!targetId && typeof api.queryCloudStorage === 'function') {
      const page = await api.queryCloudStorage({ collection: DIY_SOUND_COLLECTION, limit: 20 });
      const records: ParsedDiyRecord[] = [];
      for (const item of page?.items ?? []) {
        const parsed = parseRecord(item);
        if (parsed) records.push(parsed);
      }
      targetId = latestForKind(records, kind)?.id ?? null;
    }
    const result = targetId
      ? await api.updateCloudStorage?.({
        collection: DIY_SOUND_COLLECTION,
        items: [{ id: targetId, content }],
      })
      : await api.addCloudStorage?.({
        collection: DIY_SOUND_COLLECTION,
        items: [{ content }],
      });
    const item = result?.data?.[0];
    const returnedId = typeof item?.id === 'string' && item.id !== '' ? item.id : targetId;
    // SUCCESS 为确认成功；UNKNOWN 已由服务端返回 id 时沿用该 id，避免重复新增。
    if ((item?.status === 'SUCCESS' || item?.status === 'UNKNOWN') && returnedId) {
      return { ok: true, id: returnedId, status: 'saved' };
    }
    return { ok: false, id: targetId, status: 'failed', reason: 'failed' };
  } catch (error) {
    const code = getErrorCode(error);
    if (code === 1003) {
      return { ok: false, id: existingId, status: 'failed', reason: 'too-large' };
    }
    const status = statusForError(error);
    return {
      ok: false,
      id: existingId,
      status,
      reason: status === 'unauthorized' ? 'unauthorized' : 'failed',
    };
  }
}
