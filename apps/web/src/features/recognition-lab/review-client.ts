import { completionEndpoint, reviewCatalog, REVIEW_PROVIDERS, type ReviewProtocol, type ReviewProvider } from './review-providers';

export interface ReviewConnection {
  readonly endpoint: string;
  readonly provider: ReviewProvider;
  readonly protocol: ReviewProtocol;
  readonly model: string;
  readonly apiKey: string;
}

export function validateReviewConnection(fields: ReviewConnection): ReviewConnection {
  const endpoint = fields.endpoint.trim();
  const model = fields.model.trim();
  const apiKey = fields.apiKey.trim();
  if (!model || !apiKey) throw new Error('请填写模型和密钥。');
  const { provider } = fields;
  if (!Object.prototype.hasOwnProperty.call(REVIEW_PROVIDERS, provider)) throw new Error('请选择支持的云端服务商。');
  const protocol = provider === 'custom' || provider === 'deepseek' ? 'chat-completions' : fields.protocol;
  const custom = provider === 'custom' ? validateCustomEndpoint(endpoint) : '';
  return { endpoint: completionEndpoint(provider, custom, model, protocol), provider, protocol, model, apiKey };
}

const REVIEW_STORAGE_KEY = 'hh-jianpu:recognition-review-connection';

export function loadReviewConnection(storage?: Pick<Storage, 'getItem'>): ReviewConnection | null {
  try {
    const value = (storage ?? window.localStorage).getItem(REVIEW_STORAGE_KEY);
    if (value === null) return null;
    const fields = JSON.parse(value) as ReviewConnection;
    if (!['chat-completions', 'messages', 'responses', 'generate-content'].includes(fields?.protocol)) return null;
    return validateReviewConnection(fields);
  } catch {
    return null;
  }
}

export function saveReviewConnection(connection: ReviewConnection | null, storage?: Pick<Storage, 'setItem' | 'removeItem'>): boolean {
  try {
    const target = storage ?? window.localStorage;
    if (connection) target.setItem(REVIEW_STORAGE_KEY, JSON.stringify(connection));
    else target.removeItem(REVIEW_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

function validateCustomEndpoint(endpoint: string): string {
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error('请输入完整的 API 地址。'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error('请填写有效的 HTTP 或 HTTPS API 地址。');
  }
  if (!url.pathname.replace(/\/$/, '').endsWith('/chat/completions')) {
    throw new Error('请输入以 /chat/completions 结尾的完整调用地址。');
  }
  return url.href;
}

export async function loadReviewModels(provider: ReviewProvider, endpoint: string, apiKey: string, signal: AbortSignal) {
  const custom = provider === 'custom' ? validateCustomEndpoint(endpoint.trim()) : '';
  const models = reviewCatalog(await requestCloud('models', { provider, endpoint: custom, apiKey: apiKey.trim() }, signal), provider);
  if (!models.length) throw new Error('该账户的目录里暂无可用于识谱的图片输入模型。');
  return models;
}

const OPEN_CODE_SESSION_KEY = 'hh-jianpu:opencode-go-session';
let openCodeSession: string | undefined;

function openCodeSessionId(): string {
  if (openCodeSession) return openCodeSession;
  const created = Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  openCodeSession = created;
  try {
    const stored = window.sessionStorage.getItem(OPEN_CODE_SESSION_KEY);
    if (stored && /^[a-f0-9]{32}$/.test(stored)) openCodeSession = stored;
    else window.sessionStorage.setItem(OPEN_CODE_SESSION_KEY, created);
  } catch {
    // Keep the same routing ID in memory if browser storage is unavailable.
  }
  return openCodeSession;
}

async function requestCloud(action: 'models' | 'test' | 'review', payload: { provider: ReviewProvider; [key: string]: unknown }, signal: AbortSignal) {
  const response = await fetch(`/api/recognition-lab/${action}`, {
    method: 'POST', signal,
    headers: {
      'Content-Type': 'application/json',
      ...(payload.provider === 'opencode-go' ? { 'X-Opencode-Session': openCodeSessionId() } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('识谱服务未连接，请检查本机服务或部署配置。');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? '云端复核失败。');
  return data;
}

export async function testReviewConnection(config: ReviewConnection, signal: AbortSignal): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = 180;
  canvas.height = 100;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器无法生成测试图片。');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111';
  ctx.font = '38px sans-serif';
  ctx.fillText('1 2 3', 28, 62);
  await requestCloud('test', { ...config, image: canvas.toDataURL('image/png').split(',', 2)[1] }, signal);
}

export async function requestRowReview(
  config: ReviewConnection, crop: Blob, draft: string, messages: readonly string[], signal: AbortSignal
): Promise<string> {
  const image = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.onerror = () => reject(new Error('无法读取谱行图片。'));
    reader.readAsDataURL(crop);
  });
  const result: { line: string } = await requestCloud('review', { ...config, image, draft, messages }, signal);
  return result.line;
}
