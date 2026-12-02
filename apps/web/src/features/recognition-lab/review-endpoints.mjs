export const REVIEW_PROVIDERS = {
  opencode: { label: 'OpenCode', base: 'https://opencode.ai/inference' },
  'opencode-go': { label: 'OpenCode Go', base: 'https://opencode.ai/inference/go' },
  deepseek: { label: 'DeepSeek', base: 'https://api.deepseek.com' },
  custom: { label: '自定义', base: '' },
};

export function catalogEndpoint(provider, endpoint) {
  if (provider !== 'custom') {
    const { base } = REVIEW_PROVIDERS[provider];
    return base + (provider === 'deepseek' ? '/models' : '/v1/models');
  }
  const url = new globalThis.URL(endpoint);
  url.pathname = url.pathname.replace(/\/chat\/completions\/?$/, '/models');
  return url.href;
}

export function completionEndpoint(provider, endpoint, model, protocol) {
  if (provider === 'custom') return endpoint;
  const { base } = REVIEW_PROVIDERS[provider];
  if (provider === 'deepseek') return base + '/chat/completions';
  if (protocol === 'messages') return base + '/anthropic/v1/messages';
  if (protocol === 'responses') return base + '/openai/v1/responses';
  if (protocol === 'generate-content') return base + '/google/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  return base + '/openai/v1/chat/completions';
}

export function isOpenCodeClientOnly(model) {
  return model.endsWith('-free') || model === 'big-pickle';
}
