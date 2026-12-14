import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

let storage: TestStorage;

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
});

describe('曲谱合并别名', () => {
  it('沿别名链解析到 canonical，并收集所有归到它的旧 ID', async () => {
    const aliases = await import('../services/scoreAliases');
    aliases.saveScoreAliases({ 'score-a': 'score-b', 'score-b': 'score-c' });

    expect(aliases.resolveScoreAlias('score-a')).toBe('score-c');
    expect(aliases.resolveScoreAlias('score-c')).toBe('score-c');
    expect(aliases.collectScoreIds('score-a').sort()).toEqual(['score-a', 'score-b', 'score-c']);
    expect(aliases.collectScoreIds('score-c').sort()).toEqual(['score-a', 'score-b', 'score-c']);
  });

  it('遇到环时停在最后一个 ID，不会死循环', async () => {
    const aliases = await import('../services/scoreAliases');
    aliases.saveScoreAliases({ 'score-a': 'score-b', 'score-b': 'score-a' });
    expect(aliases.resolveScoreAlias('score-a')).toBe('score-b');
  });

  it('写入时过滤非法 ID 和自指别名', async () => {
    const aliases = await import('../services/scoreAliases');
    aliases.saveScoreAliases({ '../bad': 'score-a', 'score-a': 'score-a', 'score-b': 'score-c' });
    expect(aliases.loadScoreAliases()).toEqual({ 'score-b': 'score-c' });
  });

  it('重新导入同一 ID 时解除它作为旧 ID 或 canonical 的别名', async () => {
    const aliases = await import('../services/scoreAliases');
    aliases.saveScoreAliases({ 'score-a': 'score-c', 'score-b': 'score-c' });
    aliases.removeScoreAlias('score-a');
    expect(aliases.loadScoreAliases()).toEqual({ 'score-b': 'score-c' });
    aliases.removeScoreAlias('score-c');
    expect(aliases.loadScoreAliases()).toEqual({});
  });
});
