import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { SCORE_CATEGORIES, DEFAULT_SCORE_SOURCE, getLibraryScore, loadScoreLibrary } from '../services/scoreLibrary';

const category = (id: string, order = 10, enabled = true): string => JSON.stringify({ id, name: id, order, enabled });
const loadTemplates = (files: Record<string, string>) => loadScoreLibrary({
  ...Object.fromEntries(Object.entries(files).map(([path, text]) => [`test/${path}`, text])),
  'test/category.jsonc': category('test'),
})[0].scores;
import {
  ALL_SCORE_CATEGORIES as allCategories,
  SCORE_ID_LENGTH,
  TIMED_SCORE_ID_PATTERN,
  createTimedScoreId,
} from '@hh-jianpu/score-library';

const template = (id: string): string => JSON.stringify({ id, name: id, source: '1 2 3 4 ||' });

describe('公共曲谱资源库', () => {
  it('只保留示例曲谱分类，竹笛入门分类已删除', () => {
    expect(SCORE_CATEGORIES.map(item => item.id)).toEqual(['examples']);
    expect(getLibraryScore('bamboo', 'l_mxpsrp0r9hl2')).toBeUndefined();
    expect(getLibraryScore('bamboo', 'l_mxpsrp0rp9fv')).toBeUndefined();
  });

  it('自动加载所有 JSONC 文件，且全部曲谱没有解析诊断', () => {
    expect(allCategories.flatMap(item => item.scores).length).toBeGreaterThan(0);
    for (const lesson of allCategories.flatMap(item => item.scores)) {
      const result = parse(lesson.source);
      expect(result.errors, lesson.id).toEqual([]);
      expect(result.score, lesson.id).not.toBeNull();
    }
  });

  it('支持 JSONC 注释、尾随逗号和逐行谱文，字符串中的注释符号不会被删除', () => {
    const lessons = loadTemplates({ 'lesson.jsonc': `{
      // 曲目说明
      "id": "lesson", "name": "练习", /* 块注释 */
      "attribution": "https://example.com/scores", "source": ["1 2 3 4 ||", "// 注释",],
    }` });
    expect(lessons[0].source).toBe('1 2 3 4 ||\n// 注释');
    expect(lessons[0].attribution).toBe('https://example.com/scores');
  });

  it('按文件名自然排序，不依赖模块导入顺序', () => {
    expect(loadTemplates({ '10.jsonc': template('ten'), '2.jsonc': template('two'), '1.jsonc': template('one') }).map(item => item.id))
      .toEqual(['one', 'two', 'ten']);
  });

  it('无效 JSONC、字段和重复 ID 的错误包含文件名', () => {
    for (const content of ['{', '{}', '{"id":"x","name":"x","source":[1]}', '{"id":"x","name":"x","source":[]}']) {
      expect(() => loadTemplates({ 'broken.jsonc': content })).toThrow('broken.jsonc');
    }
    expect(() => loadTemplates({ '1.jsonc': template('same'), '2.jsonc': template('same') })).toThrow('test/2.jsonc: 重复的曲谱 id');
  });

  it('自动发现新分类，按配置排序，并允许不同分类使用相同曲谱 ID', () => {
    const library = loadScoreLibrary({
      'new/category.jsonc': category('flute', 30), 'new/1.jsonc': template('one'),
      'old/category.jsonc': category('examples', 10), 'old/1.jsonc': template('one'),
      'empty/category.jsonc': category('empty', 20, false),
    });
    expect(library.map(item => item.id)).toEqual(['examples', 'empty', 'flute']);
    expect(library[1]).toMatchObject({ enabled: false, scores: [] });
    expect(library.filter(item => item.enabled).map(item => item.id)).toEqual(['examples', 'flute']);
    expect(library[2].scores[0].id).toBe('one');
    expect(loadScoreLibrary({})).toEqual([]);
  });

  it('分类缺失、重复 ID 或非法配置时指出对应文件', () => {
    expect(() => loadScoreLibrary({ 'missing/1.jsonc': template('one') })).toThrow('missing/category.jsonc');
    expect(() => loadScoreLibrary({ 'a/category.jsonc': category('same'), 'b/category.jsonc': category('same') })).toThrow('重复的分类 id');
    for (const config of ['{', '{}', '{"id":"x","name":"x","order":"10","enabled":true}', '{"id":"x","name":"x","order":10,"enabled":"true"}']) {
      expect(() => loadScoreLibrary({ 'invalid/category.jsonc': config })).toThrow('invalid/category.jsonc');
    }
  });

  it('首页示例曲谱只保留常用语法示例、上下双声部和经典曲目', () => {
    const examples = SCORE_CATEGORIES.find(item => item.id === 'examples')!;
    expect(examples.scores.map(score => score.name)).toEqual([
      '上下双声部', '小星星', '生日快乐', '欢乐颂', '常用语法示例',
      '两只老虎', '茉莉花', '玛丽有只小羊羔', '铃儿响叮当',
      '圣诞快乐劳伦斯先生', '沧海一声笑', '爱尔兰画眉',
    ]);
    for (const id of ['l_mxpsrp0ttoie', 'l_mxpsrp0t0swy', 'l_mxpsrp0tx50l', 'l_mxpsrp0tqtc4', 'l_mxpsrp0t352i', 'l_mxpsrp0tzit2']) {
      expect(getLibraryScore('examples', id)).toBeUndefined();
    }
  });

  it('首页示例曲谱包含可播放的常用语法示例', () => {
    const example = getLibraryScore('examples', 'l_myd0bo6gbz3n')!;
    expect(example.name).toBe('常用语法示例');
    const score = parse(example.source).score!;
    expect(score.metadata.timeSignature).toEqual({ beats: 4, beatValue: 4 });
    expect(score.measures[25].timeSignatureChange).toEqual({ beats: 3, beatValue: 4 });
    expect(score.measures[27].timeSignatureChange).toEqual({ beats: 4, beatValue: 4 });
    expect(score.measures.some(measure => measure.repeatStart)).toBe(true);
  });

  it('首页示例曲谱不再包含已迁入社区的六首曲目和东北民谣移调版', () => {
    const exampleNames = SCORE_CATEGORIES.find(item => item.id === 'examples')!.scores.map(score => score.name);
    for (const name of ['望春风', '千年', '因为爱情', '当你老了', '萱草花', '送别']) {
      expect(exampleNames).not.toContain(name);
    }
    expect(getLibraryScore('examples', 'wangchunfeng')).toBeUndefined();
    expect(getLibraryScore('examples', 'dongbei-original')).toBeUndefined();
  });

  it('默认小星星和资源查找使用稳定 ID，未知 ID 不会命中原型属性', () => {
    expect(DEFAULT_SCORE_SOURCE).toBe(getLibraryScore('examples', 'l_mxpsrp0s4c7f')!.source);
    expect(parse(DEFAULT_SCORE_SOURCE).score!.metadata.title).toBe('小星星');
    expect(getLibraryScore('missing', 'l_mxpsrp0s4c7f')).toBeUndefined();
    expect(getLibraryScore('examples', 'toString')).toBeUndefined();
  });

  it('曲谱库规范 ID 统一为 14 位 l_ 短 ID，旧 ID 不再保留', () => {
    for (const score of allCategories.flatMap(item => item.scores)) {
      expect(score.id, score.name).toMatch(TIMED_SCORE_ID_PATTERN);
      expect(score.id).toHaveLength(SCORE_ID_LENGTH);
      expect(score.id.startsWith('score-')).toBe(false);
    }
    expect(getLibraryScore('examples', 'twinkle')).toBeUndefined();
    expect(getLibraryScore('bamboo', 'bamboo-practice-1')).toBeUndefined();
    expect(getLibraryScore('examples', 'score-1793498501856-2s9x65')).toBeUndefined();
  });

  it('按 36 进制时间戳和随机数生成短 ID', () => {
    const now = 1765000000000;
    const id = createTimedScoreId('m', { now, random: () => 0.5 });
    expect(id).toHaveLength(SCORE_ID_LENGTH);
    expect(id).toMatch(/^m_[0-9a-z]{12}$/);
    expect(id.slice(2, 10)).toBe(now.toString(36).padStart(8, '0'));
    expect(id.slice(10)).toBe(Math.floor(0.5 * 36 ** 4).toString(36).padStart(4, '0'));
    expect(createTimedScoreId('l', { now, random: () => 0.999999 })).toMatch(/^l_[0-9a-z]{12}$/);
    expect(createTimedScoreId('l', { now, random: () => 0.5 }).slice(2)).toBe(id.slice(2));
  });
});
