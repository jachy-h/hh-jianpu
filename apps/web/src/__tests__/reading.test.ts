import { describe, expect, it } from 'vitest';
import { readingNote } from '../features/labs/readingNote';

describe('视谱练习', () => {
  it.each([
    [false, 0, 'G2', 43, 0],
    [false, 6, 'F3', 53, 6],
    [false, 12, 'E4', 64, 12],
    [true, 0, 'C4', 60, -2],
    [true, 4, 'G4', 67, 2],
    [true, 12, 'A5', 81, 10],
  ] as const)('谱表 %s 第 %i 个音的谱位和音高', (high, index, label, midi, position) => {
    expect(readingNote(high, index)).toMatchObject({ label, midi, position });
  });
});
