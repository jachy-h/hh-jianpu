import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';

const NURSERY_NAMES = ['小星星', '两只老虎', '生日快乐', '茉莉花', '玛丽有只小羊羔', '铃儿响叮当', '欢乐颂'];
const MOVED_NAMES = ['两只老虎', '茉莉花', '玛丽有只小羊羔', '铃儿响叮当'];

describe('示例曲谱中的儿歌简谱', () => {
  it('儿歌并入示例曲谱，不再保留单独的儿歌分类', () => {
    expect(SCORE_CATEGORIES.map(category => category.id)).toEqual(['examples', 'bamboo']);
    const examples = SCORE_CATEGORIES.find(category => category.id === 'examples');
    expect(examples?.name).toBe('示例曲谱');
    expect(examples?.scores.map(score => score.name)).toEqual(expect.arrayContaining(NURSERY_NAMES));
  });

  it('示例曲谱里的儿歌均可解析，移入曲目带版权来源', () => {
    const examples = SCORE_CATEGORIES.find(category => category.id === 'examples');
    const songs = (examples?.scores ?? []).filter(score => NURSERY_NAMES.includes(score.name));
    expect(songs.length).toBeGreaterThanOrEqual(NURSERY_NAMES.length);
    for (const score of songs) {
      const result = parse(score.source);
      expect(result.errors, score.name).toEqual([]);
      expect(result.score, score.name).not.toBeNull();
      expect(score.source).toContain('标题：');
      if (MOVED_NAMES.includes(score.name)) expect(score.attribution, score.name).toBeTruthy();
    }
  });
});
