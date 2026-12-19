import { RESULT_LAYOUT_LIMITS } from '../../components/Player/recordingResultDefaults';
import { ASPECT_LABELS, ARTWORK_LABELS, LAB_COPY, LAYOUT_LABELS, SCORE_SAMPLES, type ArtworkKey, type ResultLabConfig } from './config';

interface ControlsProps {
  readonly config: ResultLabConfig;
  readonly disabled: boolean;
  readonly onChange: (patch: Partial<ResultLabConfig>) => void;
  readonly onFile: (target: 'poster' | 'stamp', file: File) => void;
}

function options(labels: Readonly<Record<string, string>>) {
  return Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>);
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
    <div className="result-lab-controls">
      <fieldset disabled={disabled}>
        <legend>构图</legend>
        <div className="result-lab-fields">
          <label>布局<select value={config.layout} onChange={event => onChange({ layout: event.target.value as ResultLabConfig['layout'] })}>{options(LAYOUT_LABELS)}</select></label>
          <label>画布比例<select value={config.aspect} disabled={!hasPaper} onChange={event => onChange({ aspect: event.target.value as ResultLabConfig['aspect'] })}>{options(ASPECT_LABELS)}</select></label>
        </div>
        {hasPaper && <>
          <Slider label="成绩图占比" value={config.posterShare} min={25} max={65} unit="%" onChange={posterShare => onChange({ posterShare })} />
          <label className="result-lab-inline">精确占比（%）
            <input type="number" min="25" max="65" key={config.posterShare} defaultValue={config.posterShare}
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
          <label>默认乐器<select value={config.instrument} onChange={event => onChange({ instrument: event.target.value as ResultLabConfig['instrument'] })}>
            <option value="xiao">箫</option><option value="harmonica">口琴</option>
          </select></label>
          <label>图片适配<select value={config.artFit} onChange={event => onChange({ artFit: event.target.value as ResultLabConfig['artFit'] })}>
            <option value="cover">等比铺满</option><option value="contain">完整显示</option>
          </select></label>
          {(['poster', 'stamp'] as const).filter(target => target === 'poster' || hasPaper).map(target => {
            const artwork = target === 'poster' ? config.posterArtwork : config.stampArtwork;
            const file = target === 'poster' ? config.posterFile : config.stampFile;
            return (
              <div className="result-lab-artwork" key={target}>
                <label>{target === 'poster' ? '成绩图插画' : '邮票插画'}
                  <select value={artwork} onChange={event => onChange(target === 'poster'
                    ? { posterArtwork: event.target.value as ArtworkKey }
                    : { stampArtwork: event.target.value as ArtworkKey })}>{options(ARTWORK_LABELS)}</select>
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
            <select value={config.sample} onChange={event => {
              const sample = event.target.value as ResultLabConfig['sample'];
              onChange({ sample, firstMeasure: undefined, source: sample === 'custom' ? config.source : SCORE_SAMPLES[sample].source });
            }}>
              {Object.entries(SCORE_SAMPLES).map(([value, { label }]) => <option value={value} key={value}>{label}</option>)}
              <option value="custom">自定义简谱</option>
            </select>
          </label>
          <label className="result-lab-check"><input type="checkbox" checked={config.showLyrics} onChange={event => onChange({ showLyrics: event.target.checked })} />显示歌词</label>
        </div>
        {config.sample === 'custom' && <label>{LAB_COPY.scoreSource}
          <textarea rows={6} spellCheck={false} value={config.source} onChange={event => onChange({ source: event.target.value, firstMeasure: undefined })} />
        </label>}
        <Slider label="每行最多小节" value={config.columns} min={RESULT_LAYOUT_LIMITS.columns.min} max={RESULT_LAYOUT_LIMITS.columns.max} onChange={columns => onChange({ columns })} />
        <Slider label="音符字号" value={config.noteSize} min={RESULT_LAYOUT_LIMITS.noteSize.min} max={RESULT_LAYOUT_LIMITS.noteSize.max} onChange={noteSize => onChange({ noteSize })} />
        <Slider label="谱面左右边距" value={config.margin} min={RESULT_LAYOUT_LIMITS.margin.min} max={RESULT_LAYOUT_LIMITS.margin.max} onChange={margin => onChange({ margin })} />
      </fieldset>}
    </div>
  );
}
