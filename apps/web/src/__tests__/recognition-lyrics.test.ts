import { describe, expect, it } from 'vitest';
import { mergeRecognizedLyrics } from '../services/ocr/mergeLyrics';

describe('识谱歌词合并', () => {
  const full = '---\n标题：识别结果\n---\nQ | 1 2 3 4 |\nC 春 夏 秋 冬\nQ | 5 6 7 1 |\nC 风 花 雪 月';
  const draft = '---\n标题：我改过的标题\n---\nQ | 1 2 3 4 |\n// 自己的批注\n\nQ | 5 6 7 1 |';

  it('旋律一致时只插入歌词，保留草稿标题、注释与空行', () => {
    expect(mergeRecognizedLyrics(draft, full)).toBe(
      '---\n标题：我改过的标题\n---\nQ | 1 2 3 4 |\nC 春 夏 秋 冬\n// 自己的批注\n\nQ | 5 6 7 1 |\nC 风 花 雪 月',
    );
  });

  it('旋律改动或已有歌词时交由用户审阅完整结果', () => {
    expect(mergeRecognizedLyrics(draft.replace('1 2 3 4', '2 2 3 4'), full)).toBeNull();
    expect(mergeRecognizedLyrics(draft + '\nC 手写', full)).toBeNull();
  });
});
