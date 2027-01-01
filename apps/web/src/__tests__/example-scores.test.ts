import { describe, expect, it } from 'vitest';
import { applyRemoteExampleScores, parseExampleScoreRows } from '../services/exampleScores';
import { SCORE_CATEGORIES, getLibraryScore, replaceLibraryCategoryScores } from '../services/scoreLibrary';

describe('示例曲谱远端配置', () => {
  it('解析公开 RPC 返回值并忽略空署名', () => {
    expect(parseExampleScoreRows([
      { score_id: 'l_abcdefghij12', name: ' 新示例 ', attribution: '  ', source: 'Q 1 2 3 4 |' },
    ])).toEqual([
      { id: 'l_abcdefghij12', name: '新示例', source: 'Q 1 2 3 4 |' },
    ]);
  });

  it('拒绝非法 ID、重复 ID 或空谱文', () => {
    expect(() => parseExampleScoreRows([{ score_id: 'bad', name: '坏', source: 'Q 1 2 3 4 |' }])).toThrow(/ID/);
    expect(() => parseExampleScoreRows([
      { score_id: 'l_abcdefghij12', name: '甲', source: 'Q 1 2 3 4 |' },
      { score_id: 'l_abcdefghij12', name: '乙', source: 'Q 1 2 3 4 |' },
    ])).toThrow(/重复/);
    expect(() => parseExampleScoreRows([{ score_id: 'l_abcdefghij12', name: '空谱', source: '   ' }])).toThrow(/谱文/);
  });

  it('替换示例分类后可按 ID 读取，空列表保持内置资源', () => {
    const original = [...(SCORE_CATEGORIES.find(category => category.id === 'examples')?.scores ?? [])];
    expect(applyRemoteExampleScores([])).toBe(false);
    expect(applyRemoteExampleScores([
      { id: 'l_abcdefghij12', name: '新示例', source: 'Q 1 2 3 4 |' },
    ])).toBe(true);
    expect(getLibraryScore('examples', 'l_abcdefghij12')?.name).toBe('新示例');
    expect(getLibraryScore('examples', original[0]!.id)).toBeUndefined();
    expect(replaceLibraryCategoryScores('examples', original)).toBe(true);
  });
});
