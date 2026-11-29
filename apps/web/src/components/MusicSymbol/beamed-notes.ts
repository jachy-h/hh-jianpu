import type { BeamedNoteValue } from './types';

/** 默认音符间距（谱间） */
export const BEAMED_NOTES_DEFAULT_SPACING = 3.2;
/** 最小音符间距，避免符头明显重叠 */
export const BEAMED_NOTES_MIN_SPACING = 2;
/** 黑色符头 noteheadBlack 的 SMuFL 码位 */
export const BEAMED_NOTES_NOTEHEAD_CODEPOINT = 0xE0A4;

/** 符头宽度（SMuFL 单位，1 = 一个谱间） */
export const NOTEHEAD_WIDTH = 1.18;
/** 符干左边缘相对符头原点的偏移 */
export const STEM_LEFT_OFFSET = 1.06;
/** 符干宽度 */
export const STEM_WIDTH = 0.12;
/** 符干下端（与符头重叠的位置） */
export const STEM_BOTTOM = -0.168;
/** 主符杠中心线 */
export const PRIMARY_BEAM_CENTER = -3.5;
/** 符杠厚度，参考 Bravura engravingDefaults.beamThickness */
export const BEAM_THICKNESS = 0.5;
/** 相邻符杠的中心距 = 厚度 + 间隙 */
export const BEAM_STEP = 0.75;

const STEM_TOP = PRIMARY_BEAM_CENTER + BEAM_THICKNESS / 2;
const BEAM_STUB_LENGTH = 1.1;
const VIEW_PADDING_X = 0.05;
const VIEW_PADDING_TOP = 0.15;
const VIEW_PADDING_BOTTOM = 0.1;
const NOTEHEAD_TOP = 0.5;

/** 每个时值需要的符杠数量 */
const BEAM_LEVELS: Readonly<Record<BeamedNoteValue, number>> = {
  eighth: 1,
  sixteenth: 2,
  thirtySecond: 3,
};

const NOTE_VALUE_LABELS: Readonly<Record<BeamedNoteValue, string>> = {
  eighth: '八分音符',
  sixteenth: '十六分音符',
  thirtySecond: '三十二分音符',
};

export interface BeamRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface StemRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface BeamedNotesLayout {
  /** SVG viewBox，单位为谱间 */
  readonly viewBox: string;
  readonly width: number;
  readonly height: number;
  /** 每个符头的原点 x 坐标 */
  readonly noteOrigins: readonly number[];
  readonly stems: readonly StemRect[];
  readonly beams: readonly BeamRect[];
}

interface BeamSegment {
  readonly level: number;
  readonly startIndex: number;
  readonly endIndex: number;
}

function normalizeSpacing(spacing?: number): number {
  if (typeof spacing === 'number' && Number.isFinite(spacing) && spacing >= BEAMED_NOTES_MIN_SPACING) {
    return spacing;
  }
  return BEAMED_NOTES_DEFAULT_SPACING;
}

/**
 * 根据每个音符的符杠数量，找出每一层符杠需要覆盖的连续音符区间。
 *
 * 例如 `[1, 2, 1]`：
 * - 第一层覆盖全部三个音符
 * - 第二层只覆盖中间那个十六分音符（生成短符杠）
 */
function createBeamSegments(levels: readonly number[]): BeamSegment[] {
  const segments: BeamSegment[] = [];
  const maxLevel = Math.max(...levels);

  for (let level = 1; level <= maxLevel; level++) {
    let startIndex = -1;
    for (let index = 0; index <= levels.length; index++) {
      const active = index < levels.length && levels[index] >= level;
      if (active && startIndex === -1) {
        startIndex = index;
      } else if (!active && startIndex !== -1) {
        segments.push({ level, startIndex, endIndex: index - 1 });
        startIndex = -1;
      }
    }
  }

  return segments;
}

/**
 * 计算一段符杠的矩形。
 *
 * 单音符区间的次级符杠会画成朝向组内的短符杠，而不是错误地延伸到
 * 相邻音符的符干上。
 */
function createBeamRect(
  segment: BeamSegment,
  levels: readonly number[],
  noteOrigins: readonly number[],
): BeamRect {
  const startX = noteOrigins[segment.startIndex] + STEM_LEFT_OFFSET;
  const stemRightX = noteOrigins[segment.endIndex] + STEM_LEFT_OFFSET + STEM_WIDTH;
  let x = startX;
  let width = stemRightX - startX;

  if (segment.startIndex === segment.endIndex && levels.length > 1) {
    // 单音符区间：短符杠朝向下一个/上一个仍有该层符杠的音符，
    // 也就是朝连音符组内部，而不是向组外延伸。
    const pointsRight = segment.endIndex < levels.length - 1 && levels[segment.endIndex + 1] < segment.level;
    const pointsLeft = segment.startIndex > 0 && levels[segment.startIndex - 1] < segment.level;

    if (pointsRight) {
      width = STEM_WIDTH + BEAM_STUB_LENGTH;
    } else if (pointsLeft) {
      x = startX - BEAM_STUB_LENGTH;
      width = STEM_WIDTH + BEAM_STUB_LENGTH;
    }
  }

  const centerY = PRIMARY_BEAM_CENTER + (segment.level - 1) * BEAM_STEP;

  return {
    x,
    y: centerY - BEAM_THICKNESS / 2,
    width,
    height: BEAM_THICKNESS,
  };
}

/**
 * 计算连音符组的纯布局数据。
 *
 * 采用同音高、符干向上、水平符杠的简化排版，不处理不同音高、
 * 符杠斜率和断桁。返回的坐标单位为谱间，可直接用于 SVG。
 */
export function createBeamedNotesLayout(
  notes: readonly BeamedNoteValue[],
  spacing?: number,
): BeamedNotesLayout {
  const gap = normalizeSpacing(spacing);
  const count = Math.max(notes.length, 1);
  const noteOrigins = Array.from({ length: count }, (_, index) => index * gap);
  const levels = notes.map(note => BEAM_LEVELS[note]);
  const segments = createBeamSegments(levels);
  const beams = segments.map(segment => createBeamRect(segment, levels, noteOrigins));

  const stems = noteOrigins.map(origin => ({
    x: origin + STEM_LEFT_OFFSET,
    y: STEM_TOP,
    width: STEM_WIDTH,
    height: STEM_BOTTOM - STEM_TOP,
  }));

  const width = (count - 1) * gap + NOTEHEAD_WIDTH + VIEW_PADDING_X * 2;
  const top = PRIMARY_BEAM_CENTER - BEAM_THICKNESS / 2 - VIEW_PADDING_TOP;
  const bottom = NOTEHEAD_TOP + VIEW_PADDING_BOTTOM;
  const height = bottom - top;

  return {
    viewBox: `${-VIEW_PADDING_X} ${top} ${width} ${height}`,
    width,
    height,
    noteOrigins,
    stems,
    beams,
  };
}

/** 生成用于无障碍标签的中文描述 */
export function getBeamedNotesLabel(notes: readonly BeamedNoteValue[]): string {
  const counts = new Map<BeamedNoteValue, number>();
  notes.forEach((note) => {
    counts.set(note, (counts.get(note) ?? 0) + 1);
  });

  const parts = Array.from(counts, ([note, count]) => {
    const label = NOTE_VALUE_LABELS[note];
    return count > 1 ? `${label} × ${count}` : label;
  });

  return parts.length > 0 ? `连音符：${parts.join(' + ')}` : '连音符';
}
