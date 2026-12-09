import React, { useEffect, useRef, useState } from 'react';
import type { PlaybackStatus } from '@hh-jianpu/core';
import { useStore } from '../../store/useStore';
import { MetronomeCat } from '@hh-jianpu/score-view';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import './metronome-cat.css';

interface MetronomeProps {
  tempo: number;
  status: PlaybackStatus;
  onTempoChange: (bpm: number) => void;
  practiceSpeed: number;
  onPracticeSpeedChange: (speed: number) => void;
}

const PRACTICE_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;

const Metronome: React.FC<MetronomeProps> = ({ tempo, status, onTempoChange, practiceSpeed, onPracticeSpeedChange }) => {
  const player = useStore((s) => s.player);
  const scoreTempo = useStore((s) => s.score?.metadata.tempo);
  const stop = useStore((s) => s.stop);
  const countdownValue = useStore((s) => s.countdownValue);
  const isMetronomeActive = useStore((s) => s.isMetronomeActive);

  const isDesktop = useMediaQuery('(min-width: 640px)');
  const [currentBeat, setCurrentBeat] = useState(0);
  const [tick, setTick] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const clampPosition = (x: number, y: number) => {
    const rect = panelRef.current?.getBoundingClientRect();
    return { x: Math.max(0, Math.min(x, window.innerWidth - (rect?.width ?? 0))),
      y: Math.max(40, Math.min(y, Math.max(40, window.innerHeight - (rect?.height ?? 0)))) };
  };

  useEffect(() => {
    const resize = () => setPosition(value => value ? clampPosition(value.x, value.y) : value);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(() => {
    const dismissFocus = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || panelRef.current?.contains(event.target as Node)) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && panelRef.current?.contains(active)) active.blur();
    };
    document.addEventListener('pointerdown', dismissFocus);
    return () => document.removeEventListener('pointerdown', dismissFocus);
  }, []);

  const isPlaying = status === 'playing';

  useEffect(() => {
    player.setMetronomeEnabled(true);
    player.setBeatCallback((beat) => {
      setCurrentBeat(beat);
      setTick(value => value + 1);
    });
    return () => {
      player.setBeatCallback(null);
    };
  }, [player]);

  useEffect(() => {
    if (!isPlaying && !isMetronomeActive) {
      setCurrentBeat(0);
    }
  }, [isPlaying, isMetronomeActive]);

  useEffect(() => {
    if (isMetronomeActive && countdownValue > 0) {
      setCurrentBeat(countdownValue);
    }
  }, [isMetronomeActive, countdownValue]);

  const shouldShowBeat = (isPlaying && currentBeat > 0) || (isMetronomeActive && countdownValue > 0);

  // 移动端默认收成一个轻量按钮，避免浮动节拍器遮挡曲谱或编辑器。
  if (!isDesktop && !mobilePanelOpen) {
    return (
      <button
        type="button"
        onClick={() => setMobilePanelOpen(true)}
        aria-label={`打开节拍器，当前速度 ${tempo} BPM`}
        title="节拍器"
        className="fixed right-3 z-50 flex items-center gap-1.5 rounded-full border border-barline bg-white/95 px-3 py-2 text-xs font-medium text-ink shadow-lg backdrop-blur"
        style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom))' }}
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 3h6l3 18H6L9 3Z" />
          <path d="m12 8 3 6" />
        </svg>
        <span className="font-mono tabular-nums text-highlight">{tempo}</span>
        <span className="text-played">BPM</span>
      </button>
    );
  }

  return (
    <>
      {!isDesktop && (
        <div
          className="fixed inset-0 z-40 bg-stone-950/40 backdrop-blur-sm"
          aria-hidden="true"
          onClick={() => setMobilePanelOpen(false)}
        />
      )}
      <div ref={panelRef} className={`fixed z-50 flex flex-col items-end gap-2 ${position ? '' : isDesktop ? 'bottom-24 right-6' : 'bottom-[calc(4rem+env(safe-area-inset-bottom))] right-3'}`}
        style={position ? { left: position.x, top: position.y } : undefined}
      onPointerDown={event => {
        if (event.button !== 0 || !(event.target as Element).closest('.cat-metronome')) return;
        const rect = event.currentTarget.getBoundingClientRect();
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
      }}
      onPointerMove={event => {
        const current = drag.current;
        if (!current || current.id !== event.pointerId) return;
        const dx = event.clientX - current.x, dy = event.clientY - current.y;
        if (!current.moved && Math.hypot(dx, dy) < 5) return;
        if (!current.moved) { current.moved = true; event.currentTarget.setPointerCapture(event.pointerId); }
        setPosition(clampPosition(current.left + dx, current.top + dy));
      }}
      onPointerUp={event => { if (drag.current?.id === event.pointerId) { suppressClick.current = drag.current.moved; drag.current = null; window.setTimeout(() => { suppressClick.current = false; }, 0); } }}
      onPointerCancel={() => { drag.current = null; suppressClick.current = false; }}
      onKeyDown={event => {
        if (!(event.target as Element).closest('.cat-metronome')) return;
        const offsets: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] };
        const offset = offsets[event.key];
        if (!offset) return;
        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        setPosition(clampPosition(rect.left + offset[0], rect.top + offset[1]));
      }}
      onClickCapture={event => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}>
      {!isDesktop && (
        <div className="flex items-center gap-2 rounded-full border border-barline bg-white/95 px-3 py-1.5 text-xs shadow-md backdrop-blur">
          <span className="font-medium text-ink">节拍器</span>
          <button
            type="button"
            onClick={() => setMobilePanelOpen(false)}
            aria-label="收起节拍器"
            className="rounded-full px-1.5 text-played hover:bg-stone-100 hover:text-ink"
          >
            ✕
          </button>
        </div>
      )}
      {!isDesktop && (
        <div className="flex items-center gap-1 rounded-full border border-barline bg-white/95 px-2 py-1 text-[11px] shadow-md backdrop-blur" role="group" aria-label="练习倍速">
          <span className="px-1 text-played">倍速</span>
          {PRACTICE_SPEEDS.map(speed => (
            <button key={speed} type="button" aria-pressed={scoreTempo != null && tempo === Math.round(scoreTempo * speed)}
              onClick={() => { if (scoreTempo) onTempoChange(scoreTempo * practiceSpeed); onPracticeSpeedChange(speed); }}
              className="rounded-md px-2 py-1 text-played hover:bg-stone-100 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-700">
              {speed}×
            </button>
          ))}
        </div>
      )}
      {isDesktop && (
        <div className="cat-speed-menu" role="group" aria-label="练习倍速">
          <span>练习倍速</span>
          {PRACTICE_SPEEDS.map(speed => (
            <button key={speed} type="button" aria-pressed={scoreTempo != null && tempo === Math.round(scoreTempo * speed)}
              onClick={() => { if (scoreTempo) onTempoChange(scoreTempo * practiceSpeed); onPracticeSpeedChange(speed); }}>
              {speed}×
            </button>
          ))}
        </div>
      )}
      <div
        className={`flex items-center gap-2 px-3 py-2 bg-white/90 backdrop-blur rounded-xl shadow-lg border transition-all ${
          isPlaying || isMetronomeActive ? 'border-highlight shadow-highlight/20' : 'border-barline'
        }`}
      >
        <MetronomeCat enabled={enabled} running={shouldShowBeat && (enabled || isMetronomeActive)} beat={currentBeat} tick={tick} tempo={tempo} disabled={false} onToggle={() => {
          stop();
          player.setMetronomeEnabled(!enabled);
          setEnabled(!enabled);
        }} />

        <div className="flex items-center gap-2">
          <input
            type="range"
            min={40}
            max={240}
            value={tempo}
            onChange={(e) => onTempoChange(parseInt(e.target.value, 10))}
            className="w-20 accent-highlight"
          />
          <span className="text-sm font-mono text-ink w-8 text-right">{tempo}</span>
        </div>
      </div>
      </div>
    </>
  );
};

export default Metronome;
