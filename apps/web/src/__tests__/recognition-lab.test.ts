import { describe, expect, it, vi } from 'vitest';
import { loadReviewConnection, loadReviewModels, saveReviewConnection, validateReviewConnection } from '../features/recognition-lab/review-client';
import { applyImageRepair, checkRowRepair, enforceMeasureScope, errorTargets, measureScope, repairKnownErrors, selectedTargets } from '../features/recognition-lab/repairs';
import { catalogEndpoint, completionEndpoint, reviewCatalog } from '../features/recognition-lab/review-providers';
import { reviewLine } from '../features/recognition-lab/review-prompt.mjs';
import { parse } from '@hh-jianpu/core';
import { additionalDiagnostics, loadLocalRecognitionApi, melodyLines, normalizeLocalRecognitionApi, recognitionEndpoint, replaceLine, saveLocalRecognitionApi, slashWhitespaceFix } from '../features/recognition-lab/recognition';
import { TestStorage } from './test-storage';

describe('recognition lab source edits', () => {
  it('accepts reviewed intro brackets with nested slurs and validates cross-row groups in the full score', () => {
    const source = ['Q [(1 2) 3 4 |', 'Q 5] 6 7 1 |'].map(reviewLine).join('\n');
    expect(parse(source).errors).toEqual([]);
    expect(() => reviewLine('Q [1 2] @ 3 4 |')).toThrow('记号');
  });

  it('repairs a detached duration marker when the whole score validates afterward', () => {
    const source = '---\n拍号：3/4\n---\nQ 1 / 2/ 3 4 |';
    const diagnostic = parse(source).errors.find(item => item.message.startsWith('修饰符 /'));
    expect(diagnostic).toBeDefined();
    const fixed = diagnostic && slashWhitespaceFix(source, diagnostic);
    expect(fixed).toBe('---\n拍号：3/4\n---\nQ 1/ 2/ 3 4 |');
    expect(parse(fixed ?? '').errors).toEqual([]);
  });

  it('does not offer a fix that would create a new timing error', () => {
    const source = 'Q 1 / 2 3 4 |';
    const diagnostic = parse(source).errors.find(item => item.message.startsWith('修饰符 /'));
    expect(diagnostic && slashWhitespaceFix(source, diagnostic)).toBeNull();
  });

  it('replaces only the selected row and finds newly introduced diagnostics', () => {
    const source = '---\n标题：练习\n---\nQ 1 2 3 4 |\nQ 5 6 7 1\' ||\nC 一 二 三 四';
    const [, second] = melodyLines(source);
    const changed = replaceLine(source, second, 'Q (5 6 7 1\' ||');
    expect(changed).toBe(source.replace('Q 5', 'Q (5'));
    expect(additionalDiagnostics(parse(source).errors, parse(changed).errors).map(item => item.message))
      .toContain('圆滑线左括号未闭合');
  });
});

describe('local recognition service settings', () => {
  it('normalizes a container address and keeps an optional proxy path', () => {
    expect(normalizeLocalRecognitionApi(' http://127.0.0.1:4310/ ')).toBe('http://127.0.0.1:4310');
    expect(normalizeLocalRecognitionApi('https://example.com/recognition/')).toBe('https://example.com/recognition');
    expect(() => normalizeLocalRecognitionApi('ftp://127.0.0.1:4310')).toThrow('HTTP 或 HTTPS');
  });

  it('saves and clears the local service address', () => {
    const storage = new TestStorage();
    expect(saveLocalRecognitionApi('http://127.0.0.1:4310', storage)).toBe(true);
    expect(loadLocalRecognitionApi(storage)).toBe('http://127.0.0.1:4310');
    expect(saveLocalRecognitionApi(null, storage)).toBe(true);
    expect(loadLocalRecognitionApi(storage)).toBe('');
  });

  it('uses the same-origin API when no container address is configured', () => {
    expect(recognitionEndpoint('status', '')).toBe('/api/recognition-lab/status');
    expect(recognitionEndpoint('recognize', 'http://127.0.0.1:4310'))
      .toBe('http://127.0.0.1:4310/api/recognition-lab/recognize');
  });
});

describe('custom cloud review settings', () => {
  it('accepts a full HTTPS endpoint and trims fields', () => {
    expect(validateReviewConnection({
      provider: 'custom', protocol: 'chat-completions', endpoint: ' https://vision.example/v1/chat/completions ', model: ' vision-flash ', apiKey: ' secret ',
    })).toEqual({ provider: 'custom', protocol: 'chat-completions', endpoint: 'https://vision.example/v1/chat/completions', model: 'vision-flash', apiKey: 'secret' });
  });

  it('rejects non-HTTP URLs and API base URLs without the completion path', () => {
    expect(() => validateReviewConnection({
      provider: 'custom', protocol: 'chat-completions', endpoint: 'ftp://vision.example/v1/chat/completions', model: 'vision-flash', apiKey: 'secret',
    })).toThrow('HTTP 或 HTTPS');
    expect(() => validateReviewConnection({
      provider: 'custom', protocol: 'chat-completions', endpoint: 'https://vision.example/v1', model: 'vision-flash', apiKey: 'secret',
    })).toThrow('/chat/completions');
  });
});

describe('review scopes', () => {
  it('applies image-backed fixes within the selection and preserves edits on another row', () => {
    const source = 'Q 1 1 2 3 4 |\nC 甲 乙 丙 丁\nQ 5 6 7 1 2 |';
    const localRepair = 'Q 1 2 3 4 |\nC 甲 乙 丙 丁\nQ 5 6 7 1 |';
    const draft = { source, localRepair, rows: [], issues: [] };
    const selection = selectedTargets(source, { from: 2, to: 6 });
    const first = applyImageRepair(source, draft, selection);
    expect(first).toBe(source.replace('1 1', '1'));
    expect(applyImageRepair(first, draft)).toBe(localRepair);
    const manuallyEdited = source.replace('Q 1 1', 'Q 2 1');
    expect(applyImageRepair(manuallyEdited, draft)).toBe(localRepair.replace('Q 1', 'Q 2 1'));
    expect(applyImageRepair(source, { ...draft, localRepair: localRepair.replace(' 乙', '') })).toBe(source);
  });

  it('protects triplet bars, other untargeted bars, and their boundaries from cloud edits', () => {
    const source = 'Q 1 2 3 4 5 | 1 2 3 4 5 | 1 2 3 4 |';
    const imageRow = { top: 0, bottom: 1, issues: [], protectedMeasures: { count: 3, indexes: [1] } };
    const { protectedNumbers } = measureScope(parse(source).score, 1, imageRow);
    expect([...protectedNumbers]).toEqual([2]);
    expect([...measureScope(parse('Q 1 2 3 4 | 1 2 3 4 |').score, 1, imageRow).protectedNumbers]).toEqual([1, 2]);
    const repaired = source.replace('4 5', '4');
    const allowed = new Set([1]);
    expect(() => enforceMeasureScope(source, repaired, 1, allowed)).not.toThrow();
    expect(() => enforceMeasureScope(source, repaired.replace('4 5', '4'), 1, allowed)).toThrow('需要保留');
    expect(() => enforceMeasureScope(source, repaired.replace(/4 \|$/, '5 |'), 1, allowed)).toThrow('需要保留');
    expect(() => enforceMeasureScope(source, repaired.replace(/\|$/, '||'), 1, allowed)).toThrow('小节线');
  });

  it('limits replacements to the exact selection and preserves lyrics', () => {
    const source = 'Q 1 2 3 4 |\nC 甲 乙 丙 丁\nQ 5 6 7 1 ||';
    const [target] = selectedTargets(source, { from: 4, to: 7 });
    expect(checkRowRepair(source, target, "Q 1 2' 3 4 |")).toBe(source.replace('2 3', "2' 3"));
    expect(() => checkRowRepair(source, target, 'Q 7 2 3 4 |')).toThrow('选区');
    expect(() => checkRowRepair(source, target, 'Q 1 2/ 3 4 |')).toThrow('诊断');
  });

  it('runs safe edits before collecting only unresolved error rows', () => {
    const source = '---\n拍号：3/4\n---\nQ 1 / 2/ 3 4 |\nC 甲 乙 丙 丁\nQ 5 6 |';
    const repaired = repairKnownErrors(source);
    expect(repaired).toBe(source.replace('1 /', '1/'));
    expect(errorTargets(repaired)).toEqual([{ index: 1 }]);
  });
});

describe('provider model catalogs', () => {
  it('filters text-only entries and respects the OpenCode and DeepSeek capability shapes', () => {
    const models = reviewCatalog({ data: [
      { id: 'text-only', modalities: { input: ['text'] } },
      { id: 'unknown' },
      { id: 'qwen', modalities: { input: ['text', 'image/png'] }, recommended_api: 'messages' },
      { id: 'deepseek-flash', input_modalities: ['text', 'image'] },
    ] });
    expect(models.map(model => [model.id, model.protocol, model.vision])).toEqual([
      ['qwen', 'messages', true], ['deepseek-flash', 'chat-completions', true], ['unknown', 'chat-completions', null],
    ]);
    expect(catalogEndpoint('opencode-go', '')).toBe('https://opencode.ai/inference/go/v1/models');
    expect(catalogEndpoint('deepseek', '')).toBe('https://api.deepseek.com/models');
    expect(completionEndpoint('opencode-go', '', 'qwen', 'messages')).toBe('https://opencode.ai/inference/go/anthropic/v1/messages');
  });
});

it('loads a provider catalog through the same-origin recognition backend', async () => {
  const fetchMock = vi.fn().mockImplementation(async () => new Response(
    JSON.stringify({ data: [{ id: 'vision', input_modalities: ['text', 'image'] }] }),
    { headers: { 'Content-Type': 'application/json' } },
  ));
  vi.stubGlobal('fetch', fetchMock);
  try {
    const signal = new AbortController().signal;
    const catalog = await loadReviewModels('opencode-go', '', 'fixture-key', signal);
    expect(catalog.map(model => model.id)).toEqual(['vision']);
    await loadReviewModels('opencode-go', '', 'fixture-key', signal);
    const session = fetchMock.mock.calls[0][1].headers['X-Opencode-Session'];
    expect(session).toMatch(/^[a-f0-9]{32}$/);
    expect(fetchMock.mock.calls[1][1].headers['X-Opencode-Session']).toBe(session);
    expect(fetchMock).toHaveBeenCalledWith('/api/recognition-lab/models', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ provider: 'opencode-go', endpoint: '', apiKey: 'fixture-key' }),
      signal,
    }));
  } finally {
    vi.unstubAllGlobals();
  }
});

describe('saved review settings', () => {
  it('restores credentials and mode after reload, then removes them on clear', () => {
    const entries = new Map<string, string>();
    const storage = {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { entries.set(key, value); },
      removeItem: (key: string) => { entries.delete(key); },
    };
    const connection = validateReviewConnection({
      endpoint: '', provider: 'opencode', protocol: 'chat-completions',
      model: 'deepseek-v4.1-flash', apiKey: 'fixture-api-key',
    });
    expect(saveReviewConnection(connection, storage)).toBe(true);
    expect(loadReviewConnection(storage)).toEqual(connection);
    expect(saveReviewConnection(null, storage)).toBe(true);
    expect(loadReviewConnection(storage)).toBeNull();
  });

  it('returns no connection if saved JSON is incomplete', () => {
    expect(loadReviewConnection({ getItem: () => '{"protocol":"chat-completions"}' })).toBeNull();
  });
});

it('does not offer OpenCode app-only DeepSeek Free to API users', () => {
  const data = { data: [
    { id: 'deepseek-v4.1-flash-free', input_modalities: ['image'] },
    { id: 'deepseek-v4.1-flash', input_modalities: ['image'] },
  ] };
  expect(reviewCatalog(data, 'opencode').map(model => model.id)).toEqual(['deepseek-v4.1-flash']);
});
