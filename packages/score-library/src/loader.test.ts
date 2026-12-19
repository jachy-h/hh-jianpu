import { describe, expect, it } from 'vitest';
import { loadScoreLibrary } from './loader.js';

const category = { 'demo/category.jsonc': '{ "id": "demo", "name": "示例", "order": 1, "enabled": true }' };

describe('内置曲谱资源加载', () => {
  it('按自然文件顺序加载，保留注释旁的旧式逐行谱文', () => {
    const [result] = loadScoreLibrary({
      ...category,
      'demo/10.jsonc': '{ "id": "later", "name": "后", "source": "Q | 5 6 7 1 |" }',
      'demo/2.jsonc': '// 注释\n{ "id": "earlier", "name": "先", "source": ["Q | 1 2 3 4 |", "C 春 夏 秋 冬"], }',
    });
    expect(result.scores.map(item => item.id)).toEqual(['earlier', 'later']);
    expect(result.scores[0].source).toBe('Q | 1 2 3 4 |\nC 春 夏 秋 冬');
  });

  it('重复 ID 或坏字段给出包含文件名的诊断', () => {
    const valid = '{ "id": "same", "name": "示例", "source": "Q | 1 2 3 4 |" }';
    expect(() => loadScoreLibrary({ ...category, 'demo/1.jsonc': valid, 'demo/2.jsonc': valid }))
      .toThrow(/demo\/2\.jsonc.*重复/);
    expect(() => loadScoreLibrary({ ...category, 'demo/bad.jsonc': '{ "id": "bad", "name": "示例", "source": [1] }' }))
      .toThrow(/demo\/bad\.jsonc.*source/);
  });
});
