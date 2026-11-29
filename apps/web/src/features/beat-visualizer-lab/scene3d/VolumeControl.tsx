import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

export interface VolumeControlProps {
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly disabled?: boolean;
}

const VolumeIcon: React.FC<{ muted: boolean }> = ({ muted }) => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M4 10v4h3l4 3.5v-11L7 10H4Z" strokeLinejoin="round" />
    {muted ? (
      <path d="m16 9 5 6M21 9l-5 6" strokeLinecap="round" />
    ) : (
      <>
        <path d="M15.5 9.2a4 4 0 0 1 0 5.6" strokeLinecap="round" />
        <path d="M18 6.8a7.5 7.5 0 0 1 0 10.4" strokeLinecap="round" />
      </>
    )}
  </svg>
);

/**
 * 音量按钮：点击后在按钮上方展开竖直滑杆。
 *
 * 滑杆用旋转的水平 range 实现，避免不同浏览器对
 * `writing-mode` / `appearance: slider-vertical` 的支持差异。
 */
export const VolumeControl: React.FC<VolumeControlProps> = ({ value, onChange, disabled = false }) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const panelID = useId();
  const percent = Math.round(value * 100);

  const close = useCallback((focusButton = true): void => {
    setOpen(false);
    if (focusButton) window.requestAnimationFrame(() => buttonRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent): void => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, close]);

  useEffect(() => {
    if (open) sliderRef.current?.focus();
  }, [open]);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={`音量 ${percent}%`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelID : undefined}
        title={`音量 ${percent}%`}
        disabled={disabled}
        onClick={() => (open ? close(false) : setOpen(true))}
        className="flex h-9 items-center gap-1 rounded-full border border-stone-300/80 bg-white/70 px-2.5 text-stone-500 shadow-sm outline-none transition hover:bg-white hover:text-stone-700 focus-visible:border-stone-400 focus-visible:ring-2 focus-visible:ring-[#e2785c]/40 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <VolumeIcon muted={value <= 0.01} />
        <span className="min-w-[1.9rem] text-left font-mono text-[10px] font-semibold text-stone-500">
          {percent}%
        </span>
      </button>

      {open && (
        <div
          id={panelID}
          role="dialog"
          aria-label="调整音量"
          className="absolute bottom-full left-1/2 z-50 mb-2 -translate-x-1/2 rounded-2xl border border-white/80 bg-[#f8f4e9]/95 px-3 py-2.5 shadow-[0_18px_45px_-18px_rgba(55,62,48,0.55)] backdrop-blur-xl"
        >
          <div className="flex flex-col items-center gap-1.5">
            <span className="font-mono text-[10px] font-semibold text-stone-500">{percent}%</span>
            <div className="relative h-28 w-7">
              <input
                ref={sliderRef}
                aria-label="音量"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={value}
                onChange={(event) => onChange(Number(event.target.value))}
                className="absolute left-1/2 top-1/2 h-7 w-28 -translate-x-1/2 -translate-y-1/2 -rotate-90 cursor-pointer accent-[#e2785c]"
              />
            </div>
            <span className="text-stone-400">
              <VolumeIcon muted={value <= 0.01} />
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export default VolumeControl;
