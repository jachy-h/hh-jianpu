import { afterEach, describe, expect, it } from 'vitest';
import { createRecognitionMiddleware, isAllowedRecognitionOrigin } from './api.mjs';

const original = process.env.JIANPU_RECOGNITION_ALLOWED_ORIGINS;

afterEach(() => {
  if (original === undefined) delete process.env.JIANPU_RECOGNITION_ALLOWED_ORIGINS;
  else process.env.JIANPU_RECOGNITION_ALLOWED_ORIGINS = original;
});

function mockResponse() {
  const headers = new Map();
  return {
    status: 0, body: '', headers,
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    writeHead(status, extra = {}) {
      this.status = status;
      for (const [name, value] of Object.entries(extra)) headers.set(name.toLowerCase(), value);
      return this;
    },
    end(body = '') { this.body = String(body); },
  };
}

describe('本地识谱服务的跨域来源', () => {
  it('允许本机开发页面和默认线上地址', () => {
    expect(isAllowedRecognitionOrigin('http://127.0.0.1:4000')).toBe(true);
    expect(isAllowedRecognitionOrigin('http://localhost:4000')).toBe(true);
    expect(isAllowedRecognitionOrigin('https://jachy-h.github.io')).toBe(true);
  });

  it('默认拒绝其他线上来源', () => {
    expect(isAllowedRecognitionOrigin('https://example.com')).toBe(false);
    expect(isAllowedRecognitionOrigin('not-a-url')).toBe(false);
  });

  it('允许部署者通过环境变量追加来源', () => {
    process.env.JIANPU_RECOGNITION_ALLOWED_ORIGINS = 'https://hh.example, https://preview.example';
    expect(isAllowedRecognitionOrigin('https://hh.example')).toBe(true);
    expect(isAllowedRecognitionOrigin('https://preview.example')).toBe(true);
    expect(isAllowedRecognitionOrigin('https://jachy-h.github.io')).toBe(false);
  });

  it('回应线上页面的本地网络预检请求', async () => {
    const middleware = createRecognitionMiddleware();
    const response = mockResponse();
    await middleware({
      url: '/api/recognition-lab/recognize',
      method: 'OPTIONS',
      headers: {
        host: '127.0.0.1:4310',
        origin: 'https://jachy-h.github.io',
        'access-control-request-private-network': 'true',
      },
      socket: { remoteAddress: '127.0.0.1' },
    }, response, () => {});
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('https://jachy-h.github.io');
    expect(response.headers.get('access-control-allow-private-network')).toBe('true');
  });

  it('拒绝未列入白名单的预检请求', async () => {
    const middleware = createRecognitionMiddleware();
    const response = mockResponse();
    await middleware({
      url: '/api/recognition-lab/recognize',
      method: 'OPTIONS',
      headers: { host: '127.0.0.1:4310', origin: 'https://example.com' },
      socket: { remoteAddress: '127.0.0.1' },
    }, response, () => {});
    expect(response.status).toBe(403);
    expect(response.headers.get('access-control-allow-origin')).toBeUndefined();
  });
});

