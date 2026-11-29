import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BeamedNotes,
  MusicSymbol,
  type BeamedNoteValue,
} from '../../../components/MusicSymbol';
import { ChevronIcon } from './PillSelect';
import { useForcedLandscape } from './ForcedLandscapeContext';
import { BEAT_NOTE_OPTIONS } from './types';
import type { BeatNote } from './types';

export interface BeatNoteSelectProps {
  readonly beats: number;
  readonly beatNotes: readonly BeatNote[];
  readonly onChange: (beatIndex: number, note: BeatNote) => void;
  /** 当前小节内的重拍位置（拍索引从 0 开始）。 */
  readonly accentBeats?: readonly number[];
  /** 点击左侧拍号时切换该拍是否重拍。 */
  readonly onAccentToggle?: (beatIndex: number) => void;
  readonly disabled?: boolean;
  readonly className?: string;
}

const noteAt = (beatNotes: readonly BeatNote[], index: number): BeatNote =>
  beatNotes[index] ?? 1;

/** 每拍只有一个音符时，显示不带符杠的四分音符。 */
const SINGLE_NOTE_SYMBOL = 'quarter' as const;

/** 多音符拍用带符杠的连音符组表示：2 个八分、3 个八分（三连音）、4 个十六分。 */
const BEAT_NOTE_BEAMS: Readonly<Record<Exclude<BeatNote, 1>, readonly BeamedNoteValue[]>> = {
  2: ['eighth', 'eighth'],
  3: ['eighth', 'eighth', 'eighth'],
  4: ['sixteenth', 'sixteenth', 'sixteenth', 'sixteenth'],
};

interface BeatNoteGlyphProps {
  readonly note: BeatNote;
  readonly size: number;
}

const BeatNoteGlyph: React.FC<BeatNoteGlyphProps> = ({ note, size }) =>
  note === 1 ? (
    <MusicSymbol type={SINGLE_NOTE_SYMBOL} size={size} />
  ) : (
    <BeamedNotes notes={BEAT_NOTE_BEAMS[note]} size={size} />
  );

const DESKTOP_PANEL_WIDTH = 22 * 16;

/**
 * 逐拍节拍设置器。
 * 外观沿用 PillSelect：桌面端向上弹出，移动端使用底部面板；
 * 左侧一列是「第 N 拍」，重拍显示为橙色，点击可切换。
 */
export const BeatNoteSelect: React.FC<BeatNoteSelectProps> = ({
  beats,
  beatNotes,
  onChange,
  accentBeats = [],
  onAccentToggle,
  disabled = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [align, setAlign] = useState<'left' | 'right'>('left');
  const [isCompactViewport, setIsCompactViewport] = useState(false);
  const forcedLandscape = useForcedLandscape();
  const isMobile = isCompactViewport && !forcedLandscape;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const panelID = useId();

  const notes = Array.from({ length: beats }, (_, index) => noteAt(beatNotes, index));
  const detail = notes.map((note, index) => `第${index + 1}拍×${note}`).join('，');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 639px)');
    const update = (): void => setIsCompactViewport(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const close = useCallback((focusButton = true): void => {
    setOpen(false);
    if (focusButton) window.requestAnimationFrame(() => buttonRef.current?.focus());
  }, []);

  const openPanel = useCallback((): void => {
    // 使用舞台内的局部坐标判断，避免页面被 CSS 旋转后
    // getBoundingClientRect() 返回轴对齐包围盒导致左右判断错误。
    const wrapper = wrapperRef.current;
    const container = wrapper?.offsetParent as HTMLElement | null;
    if (wrapper && container) {
      const spaceRight = container.clientWidth - wrapper.offsetLeft;
      setAlign(spaceRight < DESKTOP_PANEL_WIDTH + 16 ? 'right' : 'left');
    } else {
      setAlign('left');
    }
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!open || isMobile) return;
    const handlePointerDown = (event: PointerEvent): void => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    if (isMobile) {
      sheetRef.current?.focus();
      return;
    }
    const active = panelRef.current?.querySelector<HTMLButtonElement>('[data-active="true"]');
    const first = panelRef.current?.querySelector<HTMLButtonElement>('[data-beat]');
    (active ?? first)?.focus();
  }, [open, isMobile]);

  const handleButtonKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault();
      openPanel();
    }
  };

  const handleGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    const target = event.target as HTMLElement;
    const beat = Number(target.dataset.beat);
    const note = Number(target.dataset.note);
    if (!Number.isInteger(beat) || !Number.isInteger(note)) return;

    let nextBeat = beat;
    let nextNote = note;
    if (event.key === 'ArrowUp') nextBeat = Math.max(0, beat - 1);
    else if (event.key === 'ArrowDown') nextBeat = Math.min(beats - 1, beat + 1);
    else if (event.key === 'ArrowLeft') nextNote = Math.max(1, note - 1);
    else if (event.key === 'ArrowRight') nextNote = Math.min(4, note + 1);
    else if (event.key === 'Home') {
      nextBeat = 0;
      nextNote = 1;
    } else if (event.key === 'End') {
      nextBeat = beats - 1;
      nextNote = 4;
    } else {
      return;
    }

    event.preventDefault();
    panelRef.current
      ?.querySelector<HTMLButtonElement>(`[data-beat="${nextBeat}"][data-note="${nextNote}"]`)
      ?.focus();
  };

  const grid = (
    <>
      <div
        ref={panelRef}
        id={panelID}
        role="group"
        aria-label="每一拍的重拍与音符时值"
        className="grid gap-1"
        style={{ gridTemplateColumns: '3rem repeat(4, minmax(0, 1fr))' }}
        onKeyDown={handleGridKeyDown}
      >
        {Array.from({ length: beats }, (_, beat) => {
          const accent = accentBeats.includes(beat);
          const accentLabel = `第 ${beat + 1} 拍${accent ? '取消重拍' : '设为重拍'}`;
          return (
            <React.Fragment key={beat}>
              <button
                type="button"
                aria-pressed={accent}
                aria-label={accentLabel}
                title={accentLabel}
                onClick={() => onAccentToggle?.(beat)}
                disabled={!onAccentToggle || disabled}
                className={`flex items-center gap-1 rounded-lg px-1 text-[9px] font-medium transition disabled:cursor-default ${
                  accent
                    ? 'text-[#b2573e]'
                    : 'text-stone-400 hover:bg-white/70 enabled:hover:text-stone-500'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    accent ? 'bg-[#e2785c]' : 'bg-stone-300'
                  }`}
                />
                <span>第{beat + 1}拍</span>
              </button>
              {BEAT_NOTE_OPTIONS.map((option) => {
                const active = noteAt(beatNotes, beat) === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    data-beat={beat}
                    data-note={option.value}
                    data-active={active ? 'true' : undefined}
                    aria-pressed={active}
                    aria-label={`第 ${beat + 1} 拍：${option.label}（${option.hint}）`}
                    onClick={() => onChange(beat, option.value)}
                    className={`relative flex h-9 items-center justify-center rounded-lg transition ${
                      active
                        ? 'bg-[#3f6f62] text-white shadow-sm'
                        : 'bg-white/55 text-stone-500 hover:bg-white/85'
                    }`}
                  >
                    <span aria-hidden="true" className="flex items-center justify-center">
                      <BeatNoteGlyph note={option.value} size={20} />
                    </span>
                    {option.value === 3 && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1 top-0.5 text-[8px] font-semibold leading-none"
                      >
                        3
                      </span>
                    )}
                  </button>
                );
              })}
            </React.Fragment>
          );
        })}
      </div>
      <div className="mt-2 border-t border-stone-200/80 px-1 pt-2">
        <span className="text-[9px] leading-4 text-stone-400">
          点击左侧拍位切换重拍 · 6/8 以八分音符为一拍
        </span>
      </div>
    </>
  );

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={`节拍：${detail}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelID : undefined}
        title={`节拍：${detail}`}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPanel())}
        onKeyDown={handleButtonKeyDown}
        className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-stone-300/80 bg-white/80 px-2.5 text-xs font-medium text-stone-700 shadow-sm outline-none transition hover:bg-white focus-visible:border-stone-400 focus-visible:ring-2 focus-visible:ring-[#e2785c]/40 disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 ${className}`}
      >
        <span>节拍</span>
        <span aria-hidden="true" className="flex items-center gap-0.5">
          {notes.map((note, index) => (
            <BeatNoteGlyph key={index} note={note} size={14} />
          ))}
        </span>
        <ChevronIcon open={open} />
      </button>

      {open && isMobile && typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-stone-900/20 p-3"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) close();
            }}
          >
            <div
              ref={sheetRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label="节拍"
              className="w-full max-w-sm overflow-hidden rounded-3xl border border-white/80 bg-[#f8f4e9]/95 shadow-[0_24px_60px_-20px_rgba(55,62,48,0.65)] outline-none backdrop-blur-xl"
            >
              <div className="flex items-center justify-between px-4 pb-1 pt-3">
                <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-stone-400">
                  节拍
                </span>
                <button
                  type="button"
                  aria-label="关闭"
                  onClick={() => close()}
                  className="grid h-7 w-7 place-items-center rounded-full text-stone-400 transition hover:bg-white/70 hover:text-stone-700"
                >
                  ×
                </button>
              </div>
              <div className="max-h-[min(58vh,26rem)] overflow-y-auto p-1.5 pt-0">{grid}</div>
            </div>
          </div>,
          document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : document.body,
        )}

      {open && !isMobile && (
        <div
          role="dialog"
          aria-label="节拍"
          className={`absolute bottom-full z-50 mb-2 ${
            forcedLandscape ? 'max-h-[min(22rem,75vw)]' : 'max-h-[min(22rem,60vh)]'
          } w-[22rem] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-white/80 bg-[#f8f4e9]/95 p-1.5 shadow-[0_18px_45px_-18px_rgba(55,62,48,0.55)] backdrop-blur-xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-baseline justify-between px-1.5 pb-1 pt-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-stone-400">
              节拍
            </span>
            <span className="text-[9px] text-stone-400">逐拍设置</span>
          </div>
          {grid}
        </div>
      )}
    </div>
  );
};

export default BeatNoteSelect;
