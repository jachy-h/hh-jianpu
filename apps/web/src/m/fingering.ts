import { KEY_SEMITONE_OFFSET, noteToAbsoluteMidi } from '@hh-jianpu/core';
import type { NoteElement, Score } from '@hh-jianpu/core';
import { getDiziFingering } from '../utils/diziFingering';
import { getHarmonicaFingering } from '../utils/harmonicaFingering';
import { getXiaoFingering } from '../utils/xiaoFingering';
import type { MInstrumentId } from './types';
import { solfegeForNote } from './scoreUtils';

export type FingerHoleState = 'open' | 'closed' | 'half';

export interface MFingeringDisplay {
  readonly kind: 'pipe' | 'harmonica' | 'vocal' | 'general' | 'rest';
  readonly hint: string;
  readonly holes: readonly FingerHoleState[];
  readonly tag?: string;
  readonly tagKind?: 'blow' | 'draw' | 'slide';
  readonly detail?: string;
}

const EMPTY_HOLES: readonly FingerHoleState[] = [];

export function getFingeringDisplay(
  instrumentId: MInstrumentId,
  note: NoteElement | null | undefined,
  score: Score,
): MFingeringDisplay {
  if (!note) return { kind: 'rest', hint: '已到曲末', holes: EMPTY_HOLES };
  if (note.type !== 'note') {
    if (instrumentId === 'vocal' || instrumentId === 'general') return { kind: instrumentId, hint: '休止换气', holes: EMPTY_HOLES };
    return { kind: 'rest', hint: '休止换气', holes: EMPTY_HOLES };
  }
  if (instrumentId === 'vocal') {
    return { kind: 'vocal', hint: `首调唱名 · ${solfegeForNote(note)}`, holes: EMPTY_HOLES };
  }
  if (instrumentId === 'general') {
    return { kind: 'general', hint: '按谱面节奏演奏', holes: EMPTY_HOLES };
  }

  const midi = noteToAbsoluteMidi(note, KEY_SEMITONE_OFFSET[score.metadata.key]);
  if (instrumentId === 'xiao8') {
    const fingering = getXiaoFingering(midi);
    if (!fingering) return { kind: 'pipe', hint: '该音超出本指法表范围', holes: EMPTY_HOLES };
    // 显示顺序：背孔 8，再按 1→7 展示正面出音孔。
    const holes = [8, 1, 2, 3, 4, 5, 6, 7].map(hole => fingering.openHoles.includes(hole) ? 'open' as const : 'closed' as const);
    return {
      kind: 'pipe',
      hint: fingering.openHoles.length === 0 ? '全按 · 缓吹' : `${fingering.overblow ? '超吹' : '缓吹'} · 打开 ${[...fingering.openHoles].sort((a, b) => a - b).join('、')} 孔`,
      holes,
      ...(fingering.reference ? { detail: '高音孔位可能随箫型变化' } : {}),
    };
  }
  if (instrumentId === 'dizi6') {
    const fingering = getDiziFingering(midi);
    if (!fingering) return { kind: 'pipe', hint: '该音超出本指法表范围', holes: EMPTY_HOLES };
    const holes = [1, 2, 3, 4, 5, 6].map(hole => fingering.openHoles.includes(hole)
      ? 'open' as const : fingering.halfHoles.includes(hole) ? 'half' as const : 'closed' as const);
    const opened = fingering.openHoles.length ? `打开 ${fingering.openHoles.join('、')} 孔` : '全按';
    const half = fingering.halfHoles.length ? ` · 半开 ${fingering.halfHoles.join('、')} 孔` : '';
    return {
      kind: 'pipe',
      hint: `${fingering.overblow ? '超吹' : '缓吹'} · ${opened}${half}`,
      holes,
    };
  }
  const fingering = getHarmonicaFingering(midi);
  if (!fingering) return { kind: 'harmonica', hint: '该音超出本指法表范围', holes: EMPTY_HOLES };
  const kind = fingering.slide ? 'slide' : fingering.breath;
  return {
    kind: 'harmonica',
    hint: `第 ${fingering.hole} 孔${fingering.slide ? ' · 按推键' : ''}${fingering.breath === 'blow' ? '吹气' : '吸气'}`,
    holes: EMPTY_HOLES,
    tag: `${fingering.hole}${fingering.slide ? '·键' : ''}${fingering.breath === 'blow' ? '吹' : '吸'}`,
    tagKind: kind,
    ...(instrumentId === 'harmonica10' ? { detail: '十孔练习可参考半音阶孔位' } : {}),
  };
}
