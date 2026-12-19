import type { ArtworkInstrument } from '../../components/Player/result-templates/artwork';
import { ARTWORK_STUDIO_API_BASE, ARTWORK_STUDIO_COPY, type ArtworkStyleInput } from './config';

export interface StudioGatewayStatus {
  readonly available: boolean;
  readonly credits?: number;
  readonly planName?: string;
  readonly error?: string;
}

export interface StudioPiStatus {
  readonly available: boolean;
  readonly version?: string;
  readonly error?: string;
}

export interface StudioStatus {
  readonly gateway: StudioGatewayStatus;
  readonly pi: StudioPiStatus;
  readonly latestBatchId: string | null;
  readonly nextArtworkNumber: number;
  readonly nextArtworkNumbers?: Readonly<Partial<Record<ArtworkInstrument, number>>>;
  readonly batchRoot: string;
}

export interface StudioIdea {
  readonly slug: string;
  readonly name: string;
  readonly prompt: string;
  readonly rationale: string;
}

export interface StudioPreviewAsset {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly generatedAt: string;
}

export interface StudioImportInfo {
  readonly artworkId: string;
  readonly label: string;
  readonly edgeColors: readonly [string, string];
  readonly file: string;
  readonly importedAt: string;
}

export interface StudioUploadInput {
  readonly filename: string;
  readonly dataUrl: string;
  readonly artworkId: string;
  readonly label: string;
  readonly prompt: string;
  readonly edgeColors: readonly [string, string];
  readonly instrument?: ArtworkInstrument;
}

export interface StudioUploadResponse {
  readonly ok: true;
  readonly instrument?: ArtworkInstrument;
  readonly imported: StudioImportInfo & { readonly prompt: string };
  readonly nextArtworkNumber: number;
}

export interface StudioItem {
  readonly slug: string;
  readonly name: string;
  readonly prompt: string;
  readonly confirmed: boolean;
  readonly preview: StudioPreviewAsset | null;
  readonly previewError?: string | null;
  readonly master: StudioPreviewAsset | null;
  readonly masterError?: string | null;
  readonly imported: StudioImportInfo | null;
}

export interface StudioBatch {
  readonly batchId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly basePrompt: string;
  readonly instrument?: ArtworkInstrument;
  readonly items: readonly StudioItem[];
}

export interface StudioResult {
  readonly slug: string;
  readonly ok: boolean;
  readonly error?: string;
  readonly preview?: StudioPreviewAsset;
  readonly master?: StudioPreviewAsset;
  readonly imported?: StudioImportInfo;
}

export interface StudioBatchResponse {
  readonly ok: true;
  readonly batch: StudioBatch;
  readonly results?: readonly StudioResult[];
}

export type StudioFileKind = 'preview' | 'masters';

function parseJsonResponse<T>(text: string, response: Response): T {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(ARTWORK_STUDIO_COPY.serviceUnavailable);
  }
  if (!response.ok) {
    const message = typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
      ? (data as { error: string }).error
      : ARTWORK_STUDIO_COPY.fallbackError;
    throw new Error(message);
  }
  return data as T;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${ARTWORK_STUDIO_API_BASE}${path}`, init);
  } catch {
    throw new Error(ARTWORK_STUDIO_COPY.serviceUnavailable);
  }
  const text = await response.text();
  return parseJsonResponse<T>(text, response);
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function fetchStudioStatus(): Promise<StudioStatus> {
  return requestJson<StudioStatus>('/status');
}

export function fetchLatestStudioBatch(): Promise<{ readonly batchId: string | null; readonly batch: StudioBatch | null }> {
  return requestJson('/batches/latest');
}

export function fetchStudioBatch(batchId: string): Promise<{ readonly batchId: string; readonly batch: StudioBatch | null }> {
  return requestJson(`/batch?batchId=${encodeURIComponent(batchId)}`);
}

export function fetchStudioHistory(): Promise<{ readonly batches: readonly StudioBatch[] }> {
  return requestJson('/history');
}

export function ideateStudioStyles(input: {
  readonly brief?: string;
  readonly count?: number;
  readonly instrument?: ArtworkInstrument;
}): Promise<{
  readonly ideas: readonly StudioIdea[];
  readonly historyCount: number;
}> {
  return postJson('/ideate', input);
}

export function generateStudioPreviews(input: {
  readonly batchId: string;
  readonly basePrompt: string;
  readonly styles: readonly ArtworkStyleInput[];
  readonly instrument?: ArtworkInstrument;
}): Promise<StudioBatchResponse> {
  return postJson('/preview', input);
}

export function confirmStudioSelection(batchId: string, confirmedSlugs: readonly string[]): Promise<StudioBatchResponse> {
  return postJson('/confirm', { batchId, confirmedSlugs });
}

export function enhanceStudioArtworks(batchId: string, slugs: readonly string[]): Promise<StudioBatchResponse> {
  return postJson('/enhance', { batchId, slugs });
}

export interface StudioImportInput {
  readonly slug: string;
  readonly artworkId: string;
  readonly label: string;
  readonly edgeColors: readonly [string, string];
}

export function importStudioArtworks(batchId: string, items: readonly StudioImportInput[]): Promise<StudioBatchResponse> {
  return postJson('/import', { batchId, items });
}

export function uploadStudioArtwork(input: StudioUploadInput): Promise<StudioUploadResponse> {
  return postJson('/upload', input);
}

export function studioFileUrl(batchId: string, kind: StudioFileKind, slug: string, version?: string): string {
  const suffix = version ? `?v=${encodeURIComponent(version)}` : '';
  return `${ARTWORK_STUDIO_API_BASE}/file/${encodeURIComponent(batchId)}/${kind}/${encodeURIComponent(slug)}.png${suffix}`;
}

function componentToHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
}

function averageBandColor(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  fromRatio: number,
  toRatio: number,
): string {
  const startY = Math.max(0, Math.min(height - 1, Math.floor(height * fromRatio)));
  const endY = Math.max(startY + 1, Math.ceil(height * toRatio));
  const data = context.getImageData(0, startY, width, Math.max(1, endY - startY)).data;
  let red = 0;
  let green = 0;
  let blue = 0;
  let count = 0;
  for (let index = 0; index < data.length; index += 4) {
    red += data[index];
    green += data[index + 1];
    blue += data[index + 2];
    count += 1;
  }
  if (!count) return '#1b2333';
  return `#${componentToHex(red / count)}${componentToHex(green / count)}${componentToHex(blue / count)}`;
}

/** 在浏览器内采样放大图顶部/底部边缘主色，作为明信片延伸默认值。 */
export async function sampleArtworkEdgeColors(source: string): Promise<readonly [string, string]> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const width = 64;
  const height = Math.max(1, Math.round(width * image.naturalHeight / image.naturalWidth));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('无法创建边缘色采样画布');
  context.drawImage(image, 0, 0, width, height);
  return [averageBandColor(context, width, height, 0, 0.04), averageBandColor(context, width, height, 0.96, 1)];
}
