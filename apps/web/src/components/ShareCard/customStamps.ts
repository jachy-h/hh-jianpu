import {
  PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR, PRACTICE_CARD_CUSTOM_STAMP_FILE_LIMIT,
  PRACTICE_CARD_CUSTOM_STAMP_MAX, PRACTICE_CARD_CUSTOM_STAMP_SIZE_ERROR,
  PRACTICE_CARD_CUSTOM_STAMP_TYPE_ERROR,
} from './share-card-utils';

/** 用户在本地上传的邮票图片；只以 data URL 保存在浏览器本机，不上传服务器。 */
export interface CustomStamp {
  readonly id: string;
  readonly label: string;
  readonly source: string;
  readonly createdAt: number;
}

export const CUSTOM_STAMP_STORAGE_KEY = 'hh-jianpu-practice-card-stamps';
export const CUSTOM_STAMP_ID_PREFIX = 'custom-stamp-';
/** 与练习卡 3 倍导出时的邮票尺寸一致（65×86 的 3 倍取整）。 */
export const CUSTOM_STAMP_WIDTH = 195;
export const CUSTOM_STAMP_HEIGHT = 260;
const STAMP_LABEL_LIMIT = 12;
const CUSTOM_STAMP_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const DATA_IMAGE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

function parseStamp(value: unknown): CustomStamp | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || !record.id.startsWith(CUSTOM_STAMP_ID_PREFIX)) return null;
  if (typeof record.source !== 'string' || !DATA_IMAGE.test(record.source)) return null;
  if (typeof record.createdAt !== 'number' || !Number.isFinite(record.createdAt)) return null;
  const label = typeof record.label === 'string' && record.label.trim()
    ? Array.from(record.label.trim()).slice(0, STAMP_LABEL_LIMIT).join('')
    : '自定义邮票';
  return { id: record.id, label, source: record.source, createdAt: record.createdAt };
}

/** 校验本地保存的邮票列表：丢弃损坏条目并限制数量上限。 */
export function normalizeCustomStamps(value: unknown): CustomStamp[] {
  if (!Array.isArray(value)) return [];
  const stamps: CustomStamp[] = [];
  for (const item of value) {
    const stamp = parseStamp(item);
    if (!stamp) continue;
    stamps.push(stamp);
    if (stamps.length >= PRACTICE_CARD_CUSTOM_STAMP_MAX) break;
  }
  return stamps;
}

export function loadCustomStamps(): CustomStamp[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_STAMP_STORAGE_KEY);
    return raw ? normalizeCustomStamps(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveCustomStamps(stamps: readonly CustomStamp[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(CUSTOM_STAMP_STORAGE_KEY, JSON.stringify(stamps));
    return true;
  } catch {
    return false;
  }
}

function createStampId(): string {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${CUSTOM_STAMP_ID_PREFIX}${random}`;
}

function stampLabel(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '').trim();
  return Array.from(withoutExtension || '自定义邮票').slice(0, STAMP_LABEL_LIMIT).join('');
}

/** 把本地上传的图片居中裁成 3:4 并压缩，生成只保存在本机的邮票 data URL。 */
export async function createCustomStamp(file: File): Promise<CustomStamp> {
  if (!CUSTOM_STAMP_TYPES.has(file.type)) throw new Error(PRACTICE_CARD_CUSTOM_STAMP_TYPE_ERROR);
  if (file.size > PRACTICE_CARD_CUSTOM_STAMP_FILE_LIMIT) throw new Error(PRACTICE_CARD_CUSTOM_STAMP_SIZE_ERROR);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!(image.naturalWidth > 0) || !(image.naturalHeight > 0)) throw new Error(PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR);
    const canvas = document.createElement('canvas');
    canvas.width = CUSTOM_STAMP_WIDTH;
    canvas.height = CUSTOM_STAMP_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR);
    const scale = Math.max(CUSTOM_STAMP_WIDTH / image.naturalWidth, CUSTOM_STAMP_HEIGHT / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, CUSTOM_STAMP_WIDTH, CUSTOM_STAMP_HEIGHT);
    context.drawImage(image, (CUSTOM_STAMP_WIDTH - width) / 2, (CUSTOM_STAMP_HEIGHT - height) / 2, width, height);
    const source = canvas.toDataURL('image/jpeg', 0.88);
    if (!DATA_IMAGE.test(source)) throw new Error(PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR);
    return { id: createStampId(), label: stampLabel(file.name), source, createdAt: Date.now() };
  } catch (cause) {
    if (cause instanceof Error && (
      cause.message === PRACTICE_CARD_CUSTOM_STAMP_TYPE_ERROR
      || cause.message === PRACTICE_CARD_CUSTOM_STAMP_SIZE_ERROR
      || cause.message === PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR
    )) throw cause;
    throw new Error(PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR);
  } finally {
    URL.revokeObjectURL(url);
  }
}
