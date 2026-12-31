import { Button } from '../ui/shadcn';
import React, { useState, useMemo } from 'react';
import {
  parse,
  getScoreVoices,
  transposeScore,
  scoreToSource,
  type Score,
  type KeyName,
  type FluteFingering,
  FLUTE_FINGERING_LOWEST_NOTE,
  KEY_SEMITONE_OFFSET,
} from '@hh-jianpu/core';
import Modal from '../ui/Modal';
import { trackProductFeature } from '../../services/productAnalytics';

interface TransposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  source: string;
  onApply: (newSource: string, titleSuffix?: string) => void;
}

const KEY_OPTIONS: KeyName[] = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];

const FINGERING_OPTIONS: { value: FluteFingering; label: string }[] = [
  { value: '5', label: '筒音作5' },
  { value: '2', label: '筒音作2' },
  { value: '1', label: '筒音作1' },
  { value: '6', label: '筒音作6' },
];

function noteToMidi(pitch: number, octave: number, key: KeyName = 'C', accidental?: 'sharp' | 'flat' | 'natural'): number {
  const pitchOffset: Record<number, number> = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };
  const octaveOffset = octave * 12;
  const accidentalOffset = accidental === 'sharp' ? 1 : accidental === 'flat' ? -1 : 0;
  return 60 + KEY_SEMITONE_OFFSET[key] + (pitchOffset[pitch] ?? 0) + octaveOffset + accidentalOffset;
}

function findLowestNote(score: Score): { pitch: number; octave: number; midi: number } | null {
  let lowest: { pitch: number; octave: number; midi: number } | null = null;

  for (const measure of getScoreVoices(score).flatMap(voice => voice.measures)) {
    for (const note of measure.notes) {
      if (note.type === 'note') {
        const midi = noteToMidi(note.pitch, note.octave, score.metadata.key, note.accidental);
        if (!lowest || midi < lowest.midi) {
          lowest = { pitch: note.pitch, octave: note.octave, midi };
        }
      }
    }
  }

  return lowest;
}

function formatPitch(pitch: number, octave: number): string {
  const octaveStr = octave > 0 ? "'".repeat(octave) : octave < 0 ? ','.repeat(-octave) : '';
  return `${pitch}${octaveStr}`;
}

const TransposeModal: React.FC<TransposeModalProps> = ({ isOpen, onClose, source, onApply }) => {
  const [selectedKey, setSelectedKey] = useState<KeyName>('C');
  const [selectedFingering, setSelectedFingering] = useState<FluteFingering>('5');
  const [mode, setMode] = useState<'key' | 'fingering'>('fingering');

  const parsed = useMemo(() => parse(source), [source]);
  const currentScore = parsed.score;
  const hasInvalidDuet = Boolean(currentScore?.secondaryVoice && parsed.errors.length);
  const currentKey = currentScore?.metadata.key ?? 'C';
  const lowestNote = useMemo(() => (currentScore ? findLowestNote(currentScore) : null), [currentScore]);

  const fingeringSemitones = useMemo(() => {
    if (!lowestNote) return 0;
    const currentMidi = lowestNote.midi;
    const target = FLUTE_FINGERING_LOWEST_NOTE[selectedFingering];
    const targetMidi = noteToMidi(target.pitch, target.octave);
    return currentMidi >= targetMidi ? 0 : targetMidi - currentMidi;
  }, [lowestNote, selectedFingering]);

  const keySemitones = useMemo(() => {
    const from = KEY_SEMITONE_OFFSET[currentKey];
    const to = KEY_SEMITONE_OFFSET[selectedKey];
    return to - from;
  }, [currentKey, selectedKey]);

  const currentSemitones = mode === 'key' ? keySemitones : fingeringSemitones;

  const handleApply = () => {
    if (!currentScore || hasInvalidDuet) return;
    const transposedScore = transposeScore(currentScore, currentSemitones);
    const newSource = scoreToSource(transposedScore);
    trackProductFeature('transpose');
    onApply(newSource, '移调版');
    onClose();
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      onConfirm={handleApply}
      labelledBy="transpose-title"
      className="max-w-[560px]"
    >
        <div className="flex shrink-0 items-center justify-between border-b px-4 py-4 sm:px-6">
          <h2 id="transpose-title" className="text-lg font-semibold">移调设置</h2>
          <Button variant="unstyled" size={null} onClick={onClose} className="text-secondary hover:text-secondary">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:p-6">
          <div className="bg-canvas rounded-lg p-4">
            <div className="text-sm font-medium text-ink mb-2">📝 当前谱面信息</div>
              {hasInvalidDuet && <p role="alert" className="text-sm text-error">请先修正双声部语法或小节时值错误，再移调。</p>}
            <div className="text-sm text-secondary">
              <div>调号：{currentKey}</div>
              <div>最低音：{lowestNote ? formatPitch(lowestNote.pitch, lowestNote.octave) : '未知'}</div>
            </div>
          </div>

          <div>
            <div className="text-sm font-medium text-ink mb-3">🎯 目标设置</div>

            <div className="mb-4">
              <div className="text-xs text-secondary mb-2">目标调号（手动选择）</div>
              <div className="flex flex-wrap gap-2">
                {KEY_OPTIONS.map((key) => (
                  <Button variant="unstyled" size={null}
                    key={key}
                    onClick={() => {
                      setSelectedKey(key);
                      setMode('key');
                    }}
                    className={`px-3 py-1.5 rounded text-sm ${
                      mode === 'key' && selectedKey === key
                        ? 'bg-brand text-on-brand'
                        : 'bg-canvas text-ink hover:bg-divider'
                    }`}
                  >
                    {key}
                  </Button>
                ))}
              </div>
              {mode === 'key' && keySemitones !== 0 && (
                <div className="mt-2 text-sm text-link">
                  {keySemitones > 0 ? `升高 ${keySemitones} 半音` : `降低 ${-keySemitones} 半音`}
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 my-4">
              <div className="flex-1 h-px bg-divider"></div>
              <span className="text-sm text-secondary">或者</span>
              <div className="flex-1 h-px bg-divider"></div>
            </div>

            <div>
              <div className="text-xs text-secondary mb-2">适配笛子指法</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {FINGERING_OPTIONS.map((opt) => (
                  <Button variant="unstyled" size={null}
                    key={opt.value}
                    onClick={() => {
                      setSelectedFingering(opt.value);
                      setMode('fingering');
                    }}
                    className={`px-4 py-2 rounded text-left flex items-center justify-between ${
                      mode === 'fingering' && selectedFingering === opt.value
                        ? 'bg-selection border border-divider'
                        : 'bg-canvas hover:bg-canvas border border-transparent'
                    }`}
                  >
                    <span>🪈 {opt.label}</span>
                    {mode === 'fingering' && selectedFingering === opt.value && fingeringSemitones > 0 && (
                      <span className="text-sm text-link">需上升 {fingeringSemitones} 半音</span>
                    )}
                    {mode === 'fingering' && selectedFingering === opt.value && fingeringSemitones === 0 && lowestNote && (
                      <span className="text-sm text-success">✓ 无需移调</span>
                    )}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-warning-soft border border-divider rounded-lg p-3">
            <div className="text-sm text-warning">
              ⚠️ 此操作将生成新的简谱源码，不会修改原谱。
            </div>
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-3 border-t bg-canvas px-4 py-4 sm:px-6">
          <Button variant="unstyled" size={null} onClick={onClose} className="px-4 py-2 text-sm text-secondary hover:text-ink">
            取消
          </Button>
          <Button variant="default" size={null}
            onClick={handleApply}
            className="px-4 py-2 text-sm primary-action rounded-md"
            disabled={currentSemitones === 0}
          >
            确认移调
          </Button>
        </div>
    </Modal>
  );
};

export default TransposeModal;
