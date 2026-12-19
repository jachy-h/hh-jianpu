import Select from '../../components/ui/Select';
import { Input, Textarea } from '../../components/ui/shadcn';
import { RESULT_LAYOUT_LIMITS } from '../../components/Player/recordingResultDefaults';
import { ASPECT_LABELS, ARTWORK_LABELS, LAB_COPY, LAYOUT_LABELS, SCORE_SAMPLES, type ArtworkKey, type ResultLabConfig } from './config';

interface ControlsProps {
  readonly config: ResultLabConfig;
  readonly disabled: boolean;
  readonly onChange: (patch: Partial<ResultLabConfig>) => void;
  readonly onFile: (target: 'poster' | 'stamp', file: File) => void;
}

function options<T extends string>(labels: Readonly<Record<T, string>>) {
  return (Object.keys(labels) as T[]).map(value => ({ value, label: labels[value] }));
}

interface SliderProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
  readonly unit?: string;
}

function Slider({ label, value, min, max, onChange, unit = '' }: SliderProps) {
  return (
    <label className="result-lab-slider">
      <span>{label}</span><output>{value}{unit}</output>
      <input type="range" value={value} min={min} max={max} onChange={event => onChange(event.target.valueAsNumber)} />
    </label>
  );
}

export function ResultLabControls({ config, disabled, onChange, onFile }: ControlsProps) {
  const hasPaper = config.layout !== 'poster';
  return (
    <aside className="result-lab-controls" aria-label="明信片设置">
      <h2 className="result-lab-inspector-heading">明信片设置</h2>
      <fieldset disabled={disabled}>
        <legend>构图</legend>
        <div className="result-lab-fields">
          <label>布局<Select ariaLabel="布局" value={config.layout} disabled={disabled} onChange={layout => onChange({ layout })} options={options(LAYOUT_LABELS)} /></label>
          <label>画布比例<Select ariaLabel="画布比例" value={config.aspect} disabled={disabled || !hasPaper} onChange={aspect => onChange({ aspect })} options={options(ASPECT_LABELS)} /></label>
        </div>
        {hasPaper && <>
          <Slider label="成绩图占比" value={config.posterShare} min={25} max={65} unit="%" onChange={posterShare => onChange({ posterShare })} />
          <label className="result-lab-inline">精确占比（%）
            <Input type="number" min="25" max="65" key={config.posterShare} defaultValue={config.posterShare}
              onBlur={event => {
                const next = event.target.valueAsNumber;
                if (Number.isFinite(next)) onChange({ posterShare: Math.min(65, Math.max(25, Math.round(next))) });
                if (!Number.isFinite(next) || Math.min(65, Math.max(25, Math.round(next))) === config.posterShare) event.target.value = String(config.posterShare);
              }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
          </label>
        </>}
        <p className="result-lab-help">{LAB_COPY.ratioHelp}</p>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend>插画</legend>
        <div className="result-lab-fields">
          <label>默认乐器<Select ariaLabel="默认乐器" value={config.instrument} disabled={disabled} onChange={instrument => onChange({ instrument })} options={[{ value: 'xiao', label: '箫' }, { value: 'harmonica', label: '口琴' }]} /></label>
          <label>图片适配<Select ariaLabel="图片适配" value={config.artFit} disabled={disabled} onChange={artFit => onChange({ artFit })} options={[{ value: 'cover', label: '等比铺满' }, { value: 'contain', label: '完整显示' }]} /></label>
          {(['poster', 'stamp'] as const).filter(target => target === 'poster' || hasPaper).map(target => {
            const artwork = target === 'poster' ? config.posterArtwork : config.stampArtwork;
            const file = target === 'poster' ? config.posterFile : config.stampFile;
            return (
              <div className="result-lab-artwork" key={target}>
                <label>{target === 'poster' ? '成绩图插画' : '邮票插画'}
                  <Select<ArtworkKey> ariaLabel={target === 'poster' ? '成绩图插画' : '邮票插画'}
                    value={artwork} disabled={disabled} options={options<ArtworkKey>(ARTWORK_LABELS)}
                    onChange={value => onChange(target === 'poster' ? { posterArtwork: value } : { stampArtwork: value })} />
                </label>
                {artwork === 'custom' && <label className="result-lab-file">{file?.name ?? LAB_COPY.local}
                  <input type="file" accept="image/*" onChange={event => {
                    const selected = event.target.files?.[0];
                    if (selected) onFile(target, selected);
                    event.target.value = '';
                  }} />
                </label>}
              </div>
            );
          })}
        </div>
      </fieldset>

      {hasPaper && <fieldset disabled={disabled}>
        <legend>简谱</legend>
        <div className="result-lab-fields">
          <label>{LAB_COPY.scoreSample}
            <Select<ResultLabConfig['sample']> ariaLabel={LAB_COPY.scoreSample} value={config.sample} disabled={disabled}
              onChange={sample => onChange({ sample, firstMeasure: undefined, source: sample === 'custom' ? config.source : SCORE_SAMPLES[sample].source })}
              options={[...options(Object.fromEntries(Object.entries(SCORE_SAMPLES).map(([key, sample]) => [key, sample.label])) as Record<Exclude<ResultLabConfig['sample'], 'custom'>, string>), { value: 'custom', label: '自定义简谱' }]} />
          </label>
          <label className="result-lab-check"><input type="checkbox" checked={config.showLyrics} onChange={event => onChange({ showLyrics: event.target.checked })} />显示歌词</label>
        </div>
        {config.sample === 'custom' && <label>{LAB_COPY.scoreSource}
          <Textarea rows={6} spellCheck={false} value={config.source} onChange={event => onChange({ source: event.target.value, firstMeasure: undefined })} />
        </label>}
        <Slider label="每行最多小节" value={config.columns} min={RESULT_LAYOUT_LIMITS.columns.min} max={RESULT_LAYOUT_LIMITS.columns.max} onChange={columns => onChange({ columns })} />
        <Slider label="音符字号" value={config.noteSize} min={RESULT_LAYOUT_LIMITS.noteSize.min} max={RESULT_LAYOUT_LIMITS.noteSize.max} onChange={noteSize => onChange({ noteSize })} />
        <Slider label="谱面左右边距" value={config.margin} min={RESULT_LAYOUT_LIMITS.margin.min} max={RESULT_LAYOUT_LIMITS.margin.max} onChange={margin => onChange({ margin })} />
      </fieldset>}
    </aside>
  );
}
