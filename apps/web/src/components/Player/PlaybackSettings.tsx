import { useState, type ReactNode } from 'react';
import { Music2, PanelsTopLeft, X } from 'lucide-react';
import { InstrumentPicker } from './InstrumentPicker';
import { Button, Input } from '../ui/shadcn';
import { PLAYBACK_START_COPY } from './playbackStartConfig';

interface Props {
  titleId: string;
  summary?: string;
  onClose: () => void;
  tempo: number;
  practiceSpeed: number;
  onTempoChange?: (value: number) => void;
  onPracticeSpeedChange?: (value: number) => void;
  instrumentId: string;
  onInstrumentChange?: (id: string) => void;
  playDelay: number;
  onPlayDelayChange: (beats: number) => void;
  metronomeEnabled: boolean;
  onMetronomeEnabledChange?: (enabled: boolean) => void;
  setKeyContainer: (element: HTMLDivElement | null) => void;
  annotations: ReactNode;
  voices: ReactNode;
  children: ReactNode;
}

function Choices<T extends number | string>({ label, values, selected, change, format }: {
  label: string;
  values: readonly T[];
  selected: T;
  change?: (value: T) => void;
  format: (value: T) => string;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="grid grid-flow-col auto-cols-fr gap-1 rounded-lg bg-canvas p-1">
        {values.map(value => (
          <Button key={value} variant="unstyled" size={null} type="button"
            aria-pressed={selected === value} onClick={() => change?.(value)}
            className="min-h-9 rounded-md text-sm tabular-nums text-secondary hover:text-link aria-pressed:bg-paper aria-pressed:font-semibold aria-pressed:text-link aria-pressed:shadow-sm">
            {format(value)}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

export function StartPlaybackButton({ onStart }: { onStart: () => void }) {
  return (
    <Button type="button" onClick={onStart} aria-keyshortcuts={PLAYBACK_START_COPY.shortcutAria}>
      {PLAYBACK_START_COPY.label}
      <kbd aria-hidden="true" className="rounded border border-white/35 bg-white/15 px-1.5 py-0.5 text-[10px] font-medium leading-none">
        {PLAYBACK_START_COPY.shortcutLabel}
      </kbd>
    </Button>
  );
}

export function PlaybackSettings(props: Props) {
  const [draftBpm, setDraftBpm] = useState<string | null>(null);
  const [layout, setLayout] = useState(false);
  const { tempo, practiceSpeed } = props;
  const bpm = Math.round(tempo * practiceSpeed);
  return (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-divider px-4 sm:px-6">
        <h2 id={props.titleId} className="sr-only">播放与排版设置</h2>
        <div className="flex gap-6" role="group" aria-label="设置分类">
          {[{ label: '播放设置', Icon: Music2 }, { label: '谱面排版', Icon: PanelsTopLeft }].map(({ label, Icon }, index) => (
            <Button key={label} variant="unstyled" size={null} type="button" aria-pressed={layout === Boolean(index)}
              onClick={() => setLayout(Boolean(index))}
              className="relative flex items-center gap-2 py-4 pr-3 text-sm font-semibold text-secondary aria-pressed:text-link">
              <Icon size={16} />{label}
              {layout === Boolean(index) && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-link" />
              )}
            </Button>
          ))}
        </div>
        <Button variant="unstyled" size={null} type="button" aria-label="关闭设置" onClick={props.onClose}
          className="rounded-lg p-2 text-secondary hover:bg-canvas"><X size={18} /></Button>
      </div>
      <div key={String(layout)} className="hh-panel-enter sm:h-[min(60dvh,26rem)] min-h-0 overflow-y-auto [scrollbar-gutter:stable] p-4 sm:p-6">
        {props.summary && <p className="mb-3 truncate text-xs text-played">{props.summary}</p>}
        {layout ? props.children : (
          <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-4">
            <div className="flex flex-col justify-between gap-2 text-sm font-medium">
              <label className="flex items-center justify-between">播放速度
                <span className="flex items-center gap-2 text-link">
                  <Input type="number" inputMode="numeric" min={40} max={240}
                    className="h-9 w-20 rounded-md border border-divider bg-paper px-2 text-center tabular-nums"
                    value={draftBpm ?? bpm}
                    onFocus={event => event.currentTarget.select()}
                    onChange={event => setDraftBpm(event.target.value)}
                    onBlur={() => {
                      if (draftBpm) {
                        const next = Math.max(40, Math.min(240, Math.round(Number(draftBpm))));
                        props.onTempoChange?.(next / practiceSpeed);
                      }
                      setDraftBpm(null);
                    }}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        event.stopPropagation();
                        event.currentTarget.blur();
                      }
                    }} />
                  BPM
                </span>
              </label>
              <input className="h-11 w-full cursor-pointer accent-link" type="range" aria-label="播放速度滑杆" min={40} max={240}
                value={bpm} onChange={event => props.onTempoChange?.(Number(event.target.value) / practiceSpeed)} />
            </div>
            <Choices label="练习倍速" values={[0.5, 0.75, 1, 1.25, 1.5]} selected={practiceSpeed}
              change={props.onPracticeSpeedChange} format={speed => speed + '×'} />
            <InstrumentPicker value={props.instrumentId} change={props.onInstrumentChange} />
            <Choices label="预备拍" values={[0, 4, 8, 16]} selected={props.playDelay}
              change={props.onPlayDelayChange} format={beats => beats ? beats + ' 拍' : '无'} />
            <div className="grid grid-cols-2 items-center gap-3 border-t border-divider pt-3 text-sm sm:col-span-2 sm:gap-6">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-link" checked={!props.metronomeEnabled}
                  onChange={event => props.onMetronomeEnabledChange?.(!event.target.checked)} />
                节拍器静音
              </label>
              <div className="flex items-center justify-between gap-1">录音调号<div ref={props.setKeyContainer} /></div>
            </div>
            {props.voices}
            {props.annotations && <div className="sm:col-span-2">{props.annotations}</div>}
          </div>
        )}
      </div>
    </>
  );
}
