import React, { useId } from 'react';
import { Check, Clock, Sparkles, Zap } from 'lucide-react';
import { AccordionPanel } from '../../components/ui/Accordion';
import Select from '../../components/ui/Select';
import { Badge, Button, Input } from '../../components/ui/shadcn';
import { METERS, MODES } from './settings';
import type { BeatGrid, Mode } from './transcription';

export interface RecognitionOptions {
  mode: Mode;
  fast: boolean;
  separator?: File;
  isolate: boolean;
  bpm: string;
  meter: NonNullable<BeatGrid['meter']>;
}

interface RecognitionSettingsFieldsProps {
  readonly value: RecognitionOptions;
  readonly onChange: (value: RecognitionOptions) => void;
  readonly midi: boolean;
}

const MODEL_OPTIONS = [
  {
    key: 'basic',
    title: 'Basic Pitch',
    description: '本地神经网络模型，旋律、哼唱和多音更稳定',
    badge: '推荐',
    estimate: '约 10–30 秒 / 分钟音频',
    icon: Sparkles,
  },
  {
    key: 'fast',
    title: '快速单音',
    description: '轻量自相关跟踪，适合清晰无伴奏单音',
    badge: '更快',
    estimate: '约 3 秒 / 分钟音频',
    icon: Zap,
  },
] as const;

/** 听音识谱共用识别设置：模型单选卡片 + 音源/节奏字段。 */
export const RecognitionSettingsFields: React.FC<RecognitionSettingsFieldsProps> = ({ value, onChange, midi }) => {
  const radioName = useId();
  const { mode, fast, isolate, separator, bpm, meter } = value;
  const validTempo = !bpm || (Number.isInteger(Number(bpm)) && Number(bpm) >= 20 && Number(bpm) <= 480);
  const update = (changes: Partial<RecognitionOptions>) => onChange({ ...value, ...changes });

  if (midi) {
    return (
      <div className="rounded-lg border border-divider bg-canvas px-4 py-3 text-sm leading-6 text-secondary">
        直接读取 MIDI，无需音频模型。识别后可在结果中调整旋律轨、拍号和速度。
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {mode !== 'mix' && (
        <fieldset className="min-w-0 space-y-2 border-0 p-0">
          <legend className="flex w-full flex-wrap items-baseline justify-between gap-1 text-xs font-medium text-secondary">
            <span>识别模型</span>
            <span className="font-normal">默认使用识别更稳的 Basic Pitch</span>
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {MODEL_OPTIONS.map((option) => {
              const ModelIcon = option.icon;
              const selected = option.key === 'fast' ? fast : !fast;
              return (
                <label
                  key={option.key}
                  className={`relative flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                    selected
                      ? 'border-link bg-selection text-ink'
                      : 'border-divider bg-paper text-ink hover:border-control-border hover:bg-canvas'
                  }`}
                >
                  <input
                    type="radio"
                    name={radioName}
                    value={option.key}
                    checked={selected}
                    onChange={() => update({ fast: option.key === 'fast' })}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`grid size-9 shrink-0 place-items-center rounded-md ${
                      selected ? 'bg-paper text-link' : 'bg-canvas text-secondary'
                    }`}
                  >
                    <ModelIcon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                      {option.title}
                      <Badge className={`px-1.5 py-0 text-[11px] ${selected ? 'border-link/25 bg-paper text-link' : ''}`}>
                        {option.badge}
                      </Badge>
                    </span>
                    <span className="mt-1 block text-xs font-normal leading-5 text-secondary">{option.description}</span>
                    <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-canvas px-2 py-0.5 text-[11px] font-normal leading-5 text-secondary">
                      <Clock size={12} aria-hidden="true" />
                      预计识别时间：{option.estimate}
                    </span>
                  </span>
                  {selected && <Check size={16} className="mt-1 shrink-0 text-link" aria-hidden="true" />}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {mode === 'mix' && (
        <div className="rounded-lg border border-divider bg-paper px-3 py-2 text-xs leading-5 text-secondary">
          完整歌曲使用 Basic Pitch 识别，最长 5 分钟，可能混入伴奏。
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-xs font-medium text-secondary">
          音源类型
          <Select
            ariaLabel="识别模式"
            value={mode}
            options={MODES.map((item) => ({ value: item.value, label: item.label }))}
            onChange={(nextMode) => update({ mode: nextMode, separator: nextMode === 'mix' ? separator : undefined })}
          />
        </label>
        <label className="grid gap-1.5 text-xs font-medium text-secondary">
          拍号
          <Select
            ariaLabel="拍号"
            value={meter}
            options={METERS.map((item) => ({ value: item, label: item }))}
            onChange={(nextMeter) => update({ meter: nextMeter })}
          />
        </label>
        <label className="grid gap-1.5 text-xs font-medium text-secondary">
          速度（BPM）
          <Input
            type="number"
            min={20}
            max={480}
            placeholder="自动估计"
            value={bpm}
            onChange={(event) => update({ bpm: event.target.value })}
          />
        </label>
        <p className="self-end rounded-lg bg-canvas px-3 py-2 text-xs font-normal leading-5 text-secondary">
          速度留空时自动估计；识别后仍可在结果里继续校准速度与首拍。
        </p>
      </div>

      {mode === 'mix' && (
        <div className="space-y-3 rounded-lg border border-divider bg-paper p-3">
          <p className="text-xs leading-5 text-secondary">完整歌曲可能混入伴奏；可先提取双声道中置人声。</p>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={isolate}
              onChange={(event) => update({ isolate: event.target.checked })}
              className="size-4 accent-[var(--hh-primary)]"
            />
            提取双声道中置人声
          </label>
          <AccordionPanel
            className="border-t border-divider pt-3"
            title={<span className="text-sm font-medium text-ink">本地人声分离 · 可选</span>}
          >
            <div className="space-y-2 pb-1 pt-2">
              <p className="text-xs leading-5 text-secondary">
                需自备单声道 22050 Hz ONNX 模型，输入输出均为 float32 [1,1,44100]。
              </p>
              <input
                type="file"
                accept=".onnx"
                aria-label="人声分离 ONNX"
                onChange={(event) => {
                  update({ separator: event.target.files?.[0] });
                  event.target.value = '';
                }}
                className="block w-full text-xs"
              />
              {separator && (
                <div className="flex items-center gap-2 rounded-md bg-canvas px-2.5 py-2 text-xs">
                  <span className="min-w-0 flex-1 truncate text-ink">{separator.name}</span>
                  <Button variant="ghost" size="sm" type="button" onClick={() => update({ separator: undefined })}>
                    取消人声分离
                  </Button>
                </div>
              )}
            </div>
          </AccordionPanel>
        </div>
      )}

      {!validTempo && <p role="alert" className="text-sm text-error">请输入 20 至 480 的整数速度。</p>}
    </div>
  );
};
