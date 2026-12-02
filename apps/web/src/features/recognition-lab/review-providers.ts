import { isOpenCodeClientOnly } from './review-endpoints.mjs';

export { REVIEW_PROVIDERS, catalogEndpoint, completionEndpoint } from './review-endpoints.mjs';

export type ReviewProvider = 'opencode' | 'opencode-go' | 'deepseek' | 'custom';
export type ReviewProtocol = 'chat-completions' | 'messages' | 'responses' | 'generate-content';

export interface ReviewModel {
  readonly id: string;
  readonly name: string;
  readonly protocol: ReviewProtocol;
  readonly vision: boolean | null;
}

interface CatalogEntry {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly type?: unknown;
  readonly input_modalities?: unknown;
  readonly output_modalities?: unknown;
  readonly modalities?: { input?: unknown; output?: unknown };
  readonly recommended_api?: unknown;
  readonly api?: Record<string, unknown>;
}

export function reviewCatalog(data: { data?: CatalogEntry[] }, provider?: ReviewProvider): ReviewModel[] {
  const results: ReviewModel[] = [];
  if (!Array.isArray(data.data)) throw new Error('服务商没有返回标准的模型目录。');
  for (const model of data.data) {
    if (!model || typeof model.id !== 'string' || (model.type && model.type !== 'chat')) continue;
    if (provider === 'opencode' && isOpenCodeClientOnly(model.id)) continue;
    const input = model.input_modalities ?? model.modalities?.input;
    const output = model.output_modalities ?? model.modalities?.output;
    const vision = Array.isArray(input) ? input.some(value => value === 'image' ||
      typeof value === 'string' && value.startsWith('image/')) : null;
    if (vision === false || (Array.isArray(output) && !output.includes('text'))) continue;
    const protocols: ReviewProtocol[] = ['chat-completions', 'messages', 'responses', 'generate-content'];
    const protocol = protocols.find(value => value === model.recommended_api) ??
      protocols.find(value => model.api?.[value]) ?? 'chat-completions';
    results.push({ id: model.id, name: typeof model.name === 'string' ? model.name : model.id, protocol, vision });
  }
  return results.sort((a, b) => Number(Boolean(b.vision)) - Number(Boolean(a.vision)));
}
