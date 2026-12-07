import { parse, type ParseError } from '@hh-jianpu/core';
import { validateImage } from '../../services/ocr/preprocessor';

export interface ImageRow {
  readonly top: number;
  readonly bottom: number;
  readonly protectedMeasures?: { readonly count: number; readonly indexes: readonly number[] };
  readonly issues: readonly string[];
}

export interface RecognitionDraft {
  readonly source: string;
  readonly localRepair?: string;
  readonly rows: readonly ImageRow[];
  readonly issues: readonly string[];
  readonly engine?: {
    readonly rules: string;
    readonly omr: string;
    readonly geometry: boolean;
    readonly model: string | null;
  };
}

export interface ServiceStatus {
  readonly local: boolean;
  readonly geometry: boolean;
  readonly sampleStorage: boolean;
}

export const DEFAULT_LOCAL_RECOGNITION_API = 'http://127.0.0.1:4310';
const LOCAL_RECOGNITION_API_KEY = 'hh-jianpu:local-recognition-api';

/** 校验并规范化用户填写的本地识谱服务地址，允许带反向代理路径。 */
export function normalizeLocalRecognitionApi(value: string): string {
  const text = value.trim();
  if (!text) return '';
  let url: URL;
  try { url = new URL(text); } catch { throw new Error('请输入有效的本地识谱服务地址。'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('本地识谱服务地址只能是 HTTP 或 HTTPS 地址。');
  }
  return url.href.replace(/\/+$/, '');
}

export function loadLocalRecognitionApi(storage?: Pick<Storage, 'getItem'>): string {
  try {
    const value = (storage ?? window.localStorage).getItem(LOCAL_RECOGNITION_API_KEY);
    return value ? normalizeLocalRecognitionApi(value) : '';
  } catch {
    return '';
  }
}

export function saveLocalRecognitionApi(value: string | null, storage?: Pick<Storage, 'setItem' | 'removeItem'>): boolean {
  try {
    const target = storage ?? window.localStorage;
    if (value?.trim()) target.setItem(LOCAL_RECOGNITION_API_KEY, normalizeLocalRecognitionApi(value));
    else target.removeItem(LOCAL_RECOGNITION_API_KEY);
    return true;
  } catch {
    return false;
  }
}

/** 本地服务配置为空时沿用同源接口，方便 Vite 开发服务器内置的识谱中间件。 */
export function recognitionEndpoint(action: 'status' | 'recognize', localApi = loadLocalRecognitionApi()): string {
  const base = localApi ? normalizeLocalRecognitionApi(localApi) : '';
  return `${base}/api/recognition-lab/${action}`;
}

export interface SourceLine {
  readonly text: string;
  readonly from: number;
  readonly to: number;
  readonly number: number;
}

export interface LabImage {
  readonly name: string;
  readonly original: File;
  readonly preview: Blob;
  readonly canvas: HTMLCanvasElement;
}

export function melodyLines(source: string): SourceLine[] {
  const results: SourceLine[] = [];
  let from = 0;
  const lines = source.split('\n');
  const frontmatterEnd = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  lines.forEach((text, index) => {
    if (index > frontmatterEnd && /^Q\s+\S/.test(text)) {
      results.push({ text, from, to: from + text.length, number: index + 1 });
    }
    from += text.length + 1;
  });
  return results;
}

export function replaceLine(source: string, line: SourceLine, insert: string): string {
  return source.slice(0, line.from) + insert + source.slice(line.to);
}

/** 只应用明确由空白造成的减时线语法问题，并复查整份源码。 */
export function slashWhitespaceFix(source: string, error: ParseError): string | null {
  const offset = error.position.offset;
  if (offset === undefined || !/^修饰符 \/ 必须紧邻/.test(error.message)) return null;
  const line = melodyLines(source).find(item => offset >= item.from && offset < item.to);
  if (!line || source[offset] !== '/') return null;
  const leading = /([0-7][',]*)([ \t]+)$/.exec(source.slice(line.from, offset));
  if (!leading) return null;
  const candidate = source.slice(0, offset - leading[2].length) + source.slice(offset);
  const before = parse(source).errors;
  const after = parse(candidate).errors;
  const other = (errors: ParseError[]) => errors.filter(item => item.message !== error.message);
  return after.length < before.length && additionalDiagnostics(other(before), other(after)).length === 0
    ? candidate : null;
}

export function additionalDiagnostics(before: ParseError[], after: ParseError[]): ParseError[] {
  const counts = new Map<string, number>();
  for (const item of before) counts.set(item.message, (counts.get(item.message) ?? 0) + 1);
  return after.filter(item => {
    const count = counts.get(item.message) ?? 0;
    if (!count) return true;
    counts.set(item.message, count - 1);
    return false;
  });
}

function canvasImage(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法生成识谱图片。')), 'image/png');
  });
}

export async function loadLabImage(file: File): Promise<LabImage> {
  const invalid = validateImage(file);
  if (invalid) throw new Error(invalid.message);
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 2200 / bitmap.width, 3600 / bitmap.height,
      Math.sqrt(6000000 / (bitmap.width * bitmap.height)));
    canvas.width = Math.max(1, Math.floor(bitmap.width * scale));
    canvas.height = Math.max(1, Math.floor(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法读取图片。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { name: file.name, original: file, preview: await canvasImage(canvas), canvas };
  } finally {
    bitmap.close();
  }
}

export async function cropLabRow(image: LabImage, row: ImageRow): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const top = Math.floor(row.top * image.canvas.height);
  const bottom = Math.min(image.canvas.height, Math.ceil(row.bottom * image.canvas.height));
  canvas.width = image.canvas.width;
  canvas.height = Math.max(1, bottom - top);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器无法裁切原图。');
  context.drawImage(image.canvas, 0, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvasImage(canvas);
}

export function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.onerror = () => reject(new Error('无法读取图片。'));
    reader.readAsDataURL(blob);
  });
}

export async function requestRecognition<T>(
  action: 'status' | 'recognize', signal: AbortSignal, image?: Blob, localApi?: string
): Promise<T> {
  const configured = localApi === undefined ? loadLocalRecognitionApi() : localApi;
  const endpoint = recognitionEndpoint(action, configured);
  const local = Boolean(configured);
  const body = image ? JSON.stringify({ image: await base64(image) }) : undefined;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      signal,
      ...(body ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      } : {}),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(local
      ? `无法连接本地识谱服务 ${endpoint}。请确认容器已启动，或改用云识谱。`
      : '识谱服务未连接。可先手动编辑，或连接本地识谱服务后重试。');
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(local
      ? `本地识谱服务 ${endpoint} 没有返回 JSON。请确认地址指向识谱容器。`
      : '识谱服务未连接。可先手动编辑，或连接本地识谱服务后重试。');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result as T;
}
