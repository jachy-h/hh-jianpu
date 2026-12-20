import type { Note } from './types/index.js';

export const folkGroups = {
  二胡: ['推弓', '拉弓', '揉弦', '空弦'],
  竹笛: ['吐', '叠', '打', '花舌'],
  琵琶: ['弹', '挑', '轮', '扫', '拂'],
  古筝: ['托', '劈', '抹', '勾', '摇'],
  指法: ['一指', '二指', '三指', '四指'],
  力度: ['轻奏', '重音'],
};
export interface FolkMark { name: string; x: number; y: number; size: number; angle: number }
export const folkLimits = { x: [-100, 100], y: [-100, 100], size: [50, 200], angle: [-180, 180] };

export function readFolk(value: string): FolkMark | undefined {
  const [name, ...args] = value.slice(1, -1).split(',');
  if (!value.endsWith('}') || !Object.values(folkGroups).flat().includes(name)) return;
  if (args.length && (args.length !== 4 || args.some((arg, i) => {
    const [min, max] = Object.values(folkLimits)[i];
    return !/^-?[0-9]+$/.test(arg) || Number(arg) < min || Number(arg) > max;
  }))) return;
  const [x = 0, y = 0, size = 100, angle = 0] = args.map(Number);
  return { name, x, y, size, angle };
}

export function writeFolk({ name, x, y, size, angle }: FolkMark): string {
  return '{' + (x || y || size !== 100 || angle ? [name, x, y, size, angle].join(',') : name) + '}';
}

export function folkVelocity(note: Note): number | undefined {
  const mark = note.folk?.find(item => folkGroups.力度.includes(item.name));
  return mark ? (mark.name === '轻奏' ? 0.58 : 1.18) : undefined;
}

/** 坐标为字号百分比，正方向向右、向下。 */
export function folkLayout(note: Note, font: number) {
  let height = (note.trillType || note.articulation ? 1.22 : 0.65) + Math.max(0, note.octave) * 0.32;
  return note.folk?.map(mark => {
    const size = mark.size * 0.0058;
    const y = mark.y / 100 - height - size / 2;
    height += size + 0.1;
    return { ...mark, x: font * mark.x / 100, y: font * y, size: font * size };
  }) ?? [];
}
