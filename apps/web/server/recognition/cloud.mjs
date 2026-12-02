import { createHmac, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { REVIEW_PROVIDERS, catalogEndpoint, completionEndpoint, isOpenCodeClientOnly } from '../../src/features/recognition-lab/review-endpoints.mjs';
import { reviewLine, reviewPrompt } from '../../src/features/recognition-lab/review-prompt.mjs';

const SESSION_SECRET = randomBytes(32);
const MAX_RESPONSE = 4 * 1024 * 1024;
const PROTOCOLS = new Set(['chat-completions', 'messages', 'responses', 'generate-content']);
const RESERVED = new BlockList();
for (const [subnet, masks] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) RESERVED.addSubnet(subnet, masks, 'ipv4');
for (const [subnet, masks] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  RESERVED.addSubnet(subnet, masks, 'ipv6');
}
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');

function publicAddress(address, family) {
  if (family === 4) return !RESERVED.check(address, 'ipv4');
  return family === 6 && GLOBAL_V6.check(address, 'ipv6') && !RESERVED.check(address, 'ipv6');
}

export class CloudResponseError extends Error {
  constructor(status, payload, config) {
    const label = REVIEW_PROVIDERS[config.provider].label;
    const raw = payload?.error?.message ?? payload?.message ?? payload?.error;
    const detail = typeof raw === 'string' ? raw
      .replaceAll(config.apiKey, '[密钥已隐藏]')
      .replace(/data:[^\s"'<>]+/gi, '[图片已隐藏]')
      .replace(/Bearer\s+[^\s,"'<>]+/gi, 'Bearer [密钥已隐藏]')
      .replace(/\b(?:sk|oc_sk)[-_][a-zA-Z0-9_-]+/g, '[密钥已隐藏]')
      .replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 420) : '';
    const reason = {
      400: '服务商拒绝了请求参数或当前模型配置。',
      401: '请检查 API 密钥。',
      402: '请检查账户余额。',
      403: '请检查模型权限和工作区设置。',
      429: '服务商已限流，请稍后重试。',
    }[status] ?? '服务商未接受该请求。';
    super(`${status === 400 ? '云端请求被拒绝' : '云端请求失败'}（${label} HTTP ${status}）${detail ? `。服务商返回：${detail}` : `。${reason}`}`);
    this.status = status >= 400 && status <= 599 ? status : 502;
  }
}

function providerConfig(input, action, sessionId) {
  const { provider, apiKey, model, protocol, endpoint } = input ?? {};
  if (!Object.hasOwn(REVIEW_PROVIDERS, provider)) throw new Error('请选择支持的云端服务商。');
  if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 4096 || /[\r\n]/.test(apiKey)) {
    throw new Error('请填写有效的 API 密钥。');
  }
  if (action !== 'models' && (typeof model !== 'string' || !model.trim() || model.length > 256)) {
    throw new Error('请选择模型。');
  }
  if (provider === 'opencode' && action !== 'models' && isOpenCodeClientOnly(model.trim())) {
    throw new Error('该免费模型只开放给 OpenCode 客户端。请选择同名付费模型，或使用 OpenCode Go 的订阅模型。');
  }
  const api = provider === 'custom' || provider === 'deepseek' ? 'chat-completions' : protocol;
  if (action !== 'models' && !PROTOCOLS.has(api)) throw new Error('该模型使用了暂不支持的接口类型。');
  let custom = '';
  if (provider === 'custom') {
    if (typeof endpoint !== 'string' || endpoint.length > 2048) throw new Error('请输入完整的 API 地址。');
    let parsed;
    try { parsed = new URL(endpoint); } catch { throw new Error('请输入完整的 API 地址。'); }
    if (parsed.username || parsed.password || parsed.hash ||
        !['https:', 'http:'].includes(parsed.protocol) ||
        !/\/chat\/completions\/?$/.test(parsed.pathname)) {
      throw new Error('请输入以 /chat/completions 结尾的有效 API 地址。');
    }
    custom = parsed.href;
  }
  const url = new URL(action === 'models' ? catalogEndpoint(provider, custom) : completionEndpoint(provider, custom, model.trim(), api));
  const key = apiKey.trim();
  let session;
  if (provider === 'opencode-go') {
    session = typeof sessionId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(sessionId)
      ? sessionId
      : createHmac('sha256', SESSION_SECRET).update(key).digest('hex');
  }
  return { url, provider, protocol: api, apiKey: key, session, model: typeof model === 'string' ? model.trim() : undefined };
}

async function resolveCustom(url) {
  const trusted = (process.env.JIANPU_REVIEW_TRUSTED_ORIGINS ?? '').split(',').some(value => value.trim() === url.origin);
  if (url.protocol !== 'https:' && !trusted) throw new Error('自定义服务须使用 HTTPS，或由部署者配置为受信任的地址。');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const family = isIP(host);
  let addresses;
  try {
    addresses = family ? [{ address: host, family }] : await lookup(host, { all: true });
  } catch {
    throw new Error('自定义服务域名无法解析。');
  }
  if (!addresses.length || (!trusted && addresses.some(item => !publicAddress(item.address, item.family)))) {
    throw new Error('自定义服务不能访问本机或私有网络地址。');
  }
  return addresses;
}

async function requestJson(config, signal, body, extraHeaders = {}) {
  const timeout = AbortSignal.timeout(body ? 90000 : 15000);
  const deadline = AbortSignal.any([signal, timeout]);
  const { url, apiKey, provider, session } = config;
  const addresses = provider === 'custom' ? await resolveCustom(url) : null;
  // Pin the addresses checked above to the connection while preserving TLS verification against the hostname.
  const pinned = addresses ? (_host, options, done) => {
    const available = options.family ? addresses.filter(item => item.family === options.family) : addresses;
    if (!available.length) return done(new Error('No compatible address'));
    if (options.all) return done(null, available);
    return done(null, available[0].address, available[0].family);
  } : undefined;
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const payload = body === undefined ? undefined : JSON.stringify(body);
  try {
    return await new Promise((resolve, reject) => {
      const upstream = request(url, {
        method: body ? 'POST' : 'GET', signal: deadline, agent: false, lookup: pinned,
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json',
          'User-Agent': 'hh-jianpu', ...extraHeaders,
          ...(session ? { 'x-opencode-session': session } : {}),
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}) },
      }, response => {
        const status = response.statusCode ?? 502;
        const chunks = [];
        let size = 0;
        response.on('data', chunk => {
          size += chunk.length;
          if (size > MAX_RESPONSE) response.destroy(new Error('云端响应过大。'));
          else chunks.push(chunk);
        });
        response.on('error', reject);
        response.on('end', () => {
          let parsed;
          try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
          catch {
            if (status >= 200 && status < 300) return reject(new Error('云端没有返回有效 JSON。'));
          }
          if (status < 200 || status >= 300) reject(new CloudResponseError(status, parsed, config));
          else resolve(parsed);
        });
      });
      upstream.on('error', reject);
      upstream.end(payload);
    });
  } catch (error) {
    if (timeout.aborted && !signal.aborted) throw new Error('云端请求超时，请稍后重试。');
    if (/^[\u4e00-\u9fff]/.test(error?.message)) throw error;
    throw new Error('识谱服务无法连接该服务商，请检查网络及 API 地址。');
  }
}

async function callVision(config, image, text, signal) {
  const model = config.model;
  const [media, data] = image.slice(5).split(';base64,', 2);
  let body;
  let headers = {};
  switch (config.protocol) {
    case 'messages':
      headers = { 'anthropic-version': '2023-06-01' };
      body = { model, max_tokens: 1536, messages: [{ role: 'user', content: [
        { type: 'text', text }, { type: 'image', source: { type: 'base64', media_type: media, data } },
      ] }] };
      break;
    case 'responses':
      body = { model, max_output_tokens: 1536, input: [{ role: 'user', content: [
        { type: 'input_text', text }, { type: 'input_image', image_url: image },
      ] }] };
      break;
    case 'generate-content':
      body = { generationConfig: { maxOutputTokens: 1536 }, contents: [{ role: 'user', parts: [
        { text }, { inlineData: { mimeType: media, data } },
      ] }] };
      break;
    default:
      body = { model, max_tokens: 1536, messages: [{ role: 'user', content: [
        { type: 'text', text }, { type: 'image_url', image_url: { url: image } },
      ] }], ...(config.provider === 'deepseek' ? { thinking: { type: 'disabled' } } : {}) };
  }
  const response = await requestJson(config, signal, body, headers);
  const blocks = response.content?.filter(block => block.type === 'text') ??
    response.output?.flatMap(item => item.content ?? []).filter(block => block.type === 'output_text') ??
    response.candidates?.[0]?.content?.parts ?? [];
  const content = response.choices?.[0]?.message?.content ?? blocks.map(item => item.text ?? '').join('\n');
  if (typeof content !== 'string' || !content.trim()) throw new Error('服务未返回有效文本，请检查模型是否支持图片。');
  return content;
}

export async function runCloudReview(action, body, image, signal, sessionId) {
  const config = providerConfig(body, action, sessionId);
  if (action === 'models') return requestJson(config, signal);
  const encoded = 'data:image/png;base64,' + image.toString('base64');
  if (action === 'test') {
    await callVision(config, encoded, '读取测试图片中的数字。只输出数字。', signal);
    return { ok: true };
  }
  if (typeof body.draft !== 'string' || body.draft.length > 2400 || !/^Q [^\r\n]+$/.test(body.draft)) {
    throw new Error('请选择有效的简谱行。');
  }
  const messages = Array.isArray(body.messages)
    ? body.messages.filter(message => typeof message === 'string').slice(0, 20).map(message => message.slice(0, 320))
    : [];
  const content = await callVision(config, encoded, reviewPrompt(body.draft, messages), signal);
  return { line: reviewLine(content) };
}
