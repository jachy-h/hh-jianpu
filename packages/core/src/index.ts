export { getScoreVoices, durationInBeats, isLyricNote, getMeasureTimeSignatures } from './music.js';
export { parse } from './parser/index.js';
export { createLayout } from './renderer/index.js';
export type { LayoutConfig } from './renderer/index.js';
export { LAYOUT_TUNING } from './renderer/layout-tuning.js';
export type { LayoutTuning } from './renderer/layout-tuning.js';
export {
  createNoteMetrics,
  lineCountForBase,
  lineOffset,
  lowOctaveOffset,
} from './renderer/note-metrics.js';
export type { NoteMetrics, NoteLineMetrics } from './renderer/note-metrics.js';
export { Player } from './player/index.js';
export type { PlayerOptions, InstrumentBank, InstrumentNote, PlaybackInstrument } from './player/index.js';
export {
  transposeScore,
  scoreToSource,
  calculateSemitoneDistance,
  calculateFingeringSemitones,
  noteToMidi,
  midiToNote,
} from './parser/transpose.js';
export {
  FLUTE_FINGERING_LOWEST_NOTE,
  KEY_SEMITONE_OFFSET,
} from './types/index.js';
export type * from './types/index.js';
export type { PlaybackRuntime, BeatTransport, InstrumentInfo, MeasureLoopRange, ScheduledNote } from './player/index.js';
export { scheduleNotes, selectMeasureSegment, activeNoteIndices, sustainingNotes, noteToAbsoluteMidi } from './player/index.js';

export { resolveTimeCursor } from './renderer/time-cursor.js';
export type { TimeCursor } from './renderer/time-cursor.js';
export type { PlaybackPosition } from './player/position.js';

export { calculateNoteBoundingBox } from './renderer/bounding-box.js';
export {
  calculateDifficulty,
  calculateDifficultyWithProfile,
  extractDifficulty,
  DIFFICULTY_DIMENSIONS,
  DIFFICULTY_INSTRUMENTS,
  DIFFICULTY_LEVEL_STARS,
  DIFFICULTY_LEVEL_THRESHOLDS,
  DIFFICULTY_MAX_STARS,
  DIFFICULTY_PROFILES,
  DIFFICULTY_VERSION,
  resolveDifficultyLevel,
  resolveDifficultyStars,
} from './difficulty/index.js';
export type {
  DifficultyBreakdownItem,
  DifficultyDimension,
  DifficultyFeatures,
  DifficultyFlag,
  DifficultyInstrument,
  DifficultyLevel,
  DifficultyProfile,
  DifficultyScoreInput,
  ExtractedDifficulty,
  ExtractedDifficultyDimension,
  ScoreDifficulty,
} from './difficulty/index.js';
