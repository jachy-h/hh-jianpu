import { LabHeader } from '../components/Labs/LabHeader';
import { Button, Input, Textarea } from '../components/ui/shadcn';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createLayout, LAYOUT_TUNING, parse } from '@hh-jianpu/core';
import type { LayoutTuning } from '@hh-jianpu/core';
import ScoreView from '../components/ScoreView/ScoreView';
import Select from '../components/ui/Select';
import type { SelectOption } from '../components/ui/Select';
import Tooltip from '../components/ui/Tooltip';
import LayeredLayoutLab from '../features/layered-layout-lab/LayeredLayoutLab';
import './layout-lab.css';

const SAMPLE = `标题：排版练习
拍号：4/4
Q 1 2 3 4 | 5/ 6/ 7 1' - | #4 3 2 1 |
C 春 天 来 了 我 们 一 起 唱 歌`;

const DUET_SAMPLE = `标题：双声部排版
拍号：4/4
Q[upper] 1 2 3 4 | 5/ 6/ 7 1' - |
Q[lower] 1, 2, 3, 4 | 5, 6, 7, 1 |
C[upper] 春 天 来 了 我 们 一 起 唱`;

const MODES = [
  { id: 'natural', name: '自然排版', hint: '按内容与时值分配间距' },
  { id: 'aligned', name: '小节对齐', hint: '小节列与拍点上下对齐' },
  { id: 'time', name: '时值排版', hint: '全谱统一每拍宽度' },
  { id: 'layered', name: '分层排版', hint: '非线性全局谱面 + 当前小节线性 Zoom Strip' },
] as const;

type Mode = (typeof MODES)[number]['id'];
type TunableMode = Exclude<Mode, 'layered'>;

const FONT_SIZES = [18, 24, 30] as const;

const MEASURE_OPTIONS: readonly SelectOption<string>[] = [
  { value: 'auto', label: '自动' },
  { value: '1', label: '每行 1 小节' },
  { value: '2', label: '每行 2 小节' },
  { value: '3', label: '每行 3 小节' },
  { value: '4', label: '每行 4 小节' },
];

interface ControlDef {
  readonly path: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
  readonly hint?: string;
}

interface ControlGroup {
  readonly id: string;
  readonly title: string;
  readonly hint?: string;
  readonly controls: readonly ControlDef[];
}

const SHARED_GROUP: ControlGroup = {
  id: 'shared',
  title: '页面与歌词',
  hint: '所有排版模式共用；修改后预览立即重排。',
  controls: [
    { path: 'shared.marginLeft', label: '左右边距', min: 0, max: 120, step: 1, unit: 'px' },
    { path: 'shared.marginTop', label: '顶部边距', min: 24, max: 180, step: 1, unit: 'px' },
    { path: 'shared.lyricOffsetRatio', label: '歌词偏移', min: 0.4, max: 1.6, step: 0.01, unit: '×字号', hint: '歌词相对行底的偏移。' },
    { path: 'shared.lyricsFontSizeRatio', label: '歌词字号', min: 0.6, max: 1.1, step: 0.01, unit: '×音符' },
  ],
};

const NATURAL_GROUP: ControlGroup = {
  id: 'natural',
  title: '自然排版行距',
  hint: '行高与行距同时受最小值和字号比例约束。',
  controls: [
    { path: 'natural.lineHeightRatio', label: '行高', min: 2.4, max: 5, step: 0.05, unit: '×字号' },
    { path: 'natural.minLineHeight', label: '行高下限', min: 0, max: 120, step: 1, unit: 'px' },
    { path: 'natural.lineGapRatio', label: '行间距', min: 0.2, max: 3, step: 0.05, unit: '×字号' },
    { path: 'natural.minLineGap', label: '行间距下限', min: 0, max: 100, step: 1, unit: 'px' },
    { path: 'natural.lyricClearanceRatio', label: '歌词额外留白', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'natural.lyricRowGapRatio', label: '多行歌词行距', min: 0.8, max: 3, step: 0.05, unit: '×歌词字号' },
    { path: 'natural.measurePaddingRatio', label: '小节内边距', min: 0, max: 2, step: 0.05, unit: '×18' },
    { path: 'natural.beatSpacingRatio', label: '时值间距系数', min: 0.8, max: 3, step: 0.05, unit: '×18' },
    { path: 'natural.repeatPaddingRatio', label: '反复记号留白', min: 0, max: 3, step: 0.05, unit: '×字号' },
  ],
};

const ALIGNED_GROUP: ControlGroup = {
  id: 'aligned',
  title: '小节对齐列参数',
  hint: '在自然排版基础上，把相同序号的小节排成同宽列。',
  controls: [
    { path: 'aligned.minAvailableWidthRatio', label: '最小可用宽度', min: 0.5, max: 4, step: 0.05, unit: '×字号' },
    { path: 'aligned.columnGapRatio', label: '拍点最小间隙', min: 0, max: 2, step: 0.05, unit: '×18' },
    { path: 'aligned.beatSpacingRatio', label: '拍点时值系数', min: 0.5, max: 3, step: 0.05, unit: '×18' },
    { path: 'aligned.columnPaddingRatio', label: '列首尾内边距', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'aligned.minNoteMarginRatio', label: '音符最小边距', min: 0, max: 1.5, step: 0.05, unit: '×字号' },
    { path: 'aligned.minColumnWidthRatio', label: '最小列宽', min: 0.5, max: 4, step: 0.05, unit: '×字号' },
    { path: 'aligned.graceStepRatio', label: '同拍附件偏移', min: 0.5, max: 3, step: 0.05, unit: '×字号' },
    { path: 'aligned.narrowLyricWidth', label: '窄字符宽度', min: 0.3, max: 1, step: 0.01, unit: '×字号' },
    { path: 'aligned.repeatPaddingRatio', label: '反复留白', min: 0, max: 5, step: 0.05, unit: '×字号' },
    { path: 'aligned.repeatShiftRatio', label: '反复点位移', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'aligned.duetMarginRatio', label: '双声部左右边距', min: 0, max: 5, step: 0.05, unit: '×字号' },
    { path: 'aligned.duetLineGapRatio', label: '双声部行距下限', min: 0, max: 4, step: 0.05, unit: '×字号' },
  ],
};

const DUET_GROUP: ControlGroup = {
  id: 'duet',
  title: '双声部联谱',
  hint: '仅在自然 / 小节对齐模式、且曲谱包含上下声部时生效。',
  controls: [
    { path: 'duet.minMarginRatio', label: '最小左右边距', min: 0, max: 5, step: 0.05, unit: '×18' },
    { path: 'duet.minAvailableWidthRatio', label: '最小可用宽度', min: 0.5, max: 4, step: 0.05, unit: '×字号' },
    { path: 'duet.noteGapRatio', label: '相邻符号间隙', min: 0, max: 2, step: 0.05, unit: '×18' },
    { path: 'duet.measurePadding', label: '小节内边距', min: 0, max: 60, step: 1, unit: 'px' },
    { path: 'duet.graceStepRatio', label: '同拍附件偏移', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'duet.accidentalLeftRatio', label: '升降号预留', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'duet.narrowLyricWidth', label: '窄字符宽度', min: 0.3, max: 1, step: 0.01, unit: '×字号' },
    { path: 'duet.minNoteMarginRatio', label: '音符最小边距', min: 0, max: 1.5, step: 0.05, unit: '×字号' },
    { path: 'duet.beatSpacingRatio', label: '拍点时值系数', min: 0.5, max: 4, step: 0.05, unit: '×18' },
    { path: 'duet.repeatPaddingRatio', label: '反复留白', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'duet.topPaddingRatio', label: '行顶留白', min: 0, max: 4, step: 0.05, unit: '×字号' },
    { path: 'duet.bottomPaddingRatio', label: '行底留白', min: 0, max: 4, step: 0.05, unit: '×字号' },
    { path: 'duet.notePaddingRatio', label: '符号内边距', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'duet.slurHeadroomRatio', label: '圆滑线预留', min: 0, max: 4, step: 0.05, unit: '×字号' },
    { path: 'duet.lyricClearanceRatio', label: '歌词额外留白', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'duet.lyricRowGapRatio', label: '多行歌词行距', min: 0.8, max: 3, step: 0.05, unit: '×歌词字号' },
    { path: 'duet.rowGapRatio', label: '上下声部行距', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'duet.minLineGap', label: '联谱行距下限', min: 0, max: 120, step: 1, unit: 'px' },
  ],
};

const TIME_VERTICAL_GROUP: ControlGroup = {
  id: 'time-vertical',
  title: '时值排版纵向',
  hint: '行间距同时决定播放跑动猫的空间；低于约 44px 时，播放中的猫会压到下一行。',
  controls: [
    { path: 'time.lineGap', label: '行间距', min: 0, max: 120, step: 1, unit: 'px' },
    { path: 'time.minLineGap', label: '行间距下限', min: 0, max: 100, step: 1, unit: 'px' },
    { path: 'time.minTopPaddingRatio', label: '行顶最小留白', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'time.minBottomPaddingRatio', label: '行底最小留白', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'time.notePaddingRatio', label: '符号内边距', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'time.slurHeadroomRatio', label: '圆滑线预留', min: 0, max: 4, step: 0.05, unit: '×字号' },
    { path: 'time.duetRowGapRatio', label: '上下声部行距', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'time.lyricClearanceRatio', label: '歌词额外留白', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'time.lyricRowGapRatio', label: '多行歌词行距', min: 0.8, max: 3, step: 0.05, unit: '×歌词字号' },
  ],
};

const TIME_HORIZONTAL_GROUP: ControlGroup = {
  id: 'time-horizontal',
  title: '时值排版横向',
  hint: '每拍最终宽度取所有避碰约束的最大值，调小单项不一定改变结果。',
  controls: [
    { path: 'time.spacing.minMargin', label: '谱行最小边距', min: 0, max: 5, step: 0.05, unit: '×18' },
    { path: 'time.spacing.minAvailableWidth', label: '分行最小宽度', min: 0.5, max: 5, step: 0.05, unit: '×字号' },
    { path: 'time.spacing.noteGap', label: '相邻符号间隙', min: 0, max: 2, step: 0.05, unit: '×18' },
    { path: 'time.spacing.graceStep', label: '同拍附件偏移', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'time.spacing.accidentalLeft', label: '升降号预留', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'time.spacing.minInset', label: '小节线最小内缩', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'time.spacing.insetPadding', label: '宽内容额外留白', min: 0, max: 1.5, step: 0.05, unit: '×字号' },
    { path: 'time.spacing.minPixelsPerBeat', label: '每拍最小宽度', min: 0.5, max: 3, step: 0.05, unit: '×字号' },
    { path: 'time.spacing.measureEndPadding', label: '小节末尾留白', min: 0, max: 2, step: 0.05, unit: '×字号' },
    { path: 'time.spacing.repeatPadding', label: '反复记号留白', min: 0, max: 3, step: 0.05, unit: '×字号' },
    { path: 'time.spacing.narrowLyricWidth', label: '窄字符宽度', min: 0.3, max: 1, step: 0.01, unit: '×字号' },
  ],
};

const GROUPS_BY_MODE: Record<TunableMode, readonly ControlGroup[]> = {
  natural: [SHARED_GROUP, NATURAL_GROUP, DUET_GROUP],
  aligned: [SHARED_GROUP, NATURAL_GROUP, ALIGNED_GROUP, DUET_GROUP],
  time: [SHARED_GROUP, TIME_VERTICAL_GROUP, TIME_HORIZONTAL_GROUP],
};

const cloneTuning = (value: LayoutTuning): LayoutTuning => JSON.parse(JSON.stringify(value)) as LayoutTuning;

const readNumber = (tuning: LayoutTuning, path: string): number => {
  let current: unknown = tuning;
  for (const part of path.split('.')) {
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'number' ? current : 0;
};

const writeNumber = (tuning: LayoutTuning, path: string, value: number): LayoutTuning => {
  const next = cloneTuning(tuning);
  const parts = path.split('.');
  let current = next as unknown as Record<string, unknown>;
  for (const part of parts.slice(0, -1)) {
    current = current[part] as Record<string, unknown>;
  }
  current[parts[parts.length - 1]] = value;
  return next;
};

const formatValue = (value: number): string => Number.isInteger(value)
  ? String(value)
  : String(Number(value.toFixed(3)));

interface TuningFieldProps {
  readonly def: ControlDef;
  readonly value: number;
  readonly defaultValue: number;
  readonly onChange: (value: number) => void;
  readonly onReset: () => void;
}

const TuningField: React.FC<TuningFieldProps> = ({ def, value, defaultValue, onChange, onReset }) => {
  const [draft, setDraft] = useState(() => formatValue(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(formatValue(value));
  }, [value, editing]);

  const clamp = (next: number) => Math.min(def.max, Math.max(def.min, next));
  const commit = (raw: string) => {
    const next = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(next)) onChange(clamp(next));
  };
  return (
    <div className="layout-lab-field">
      <div className="layout-lab-field-head">
        <span>{def.label}</span>
        <output>{formatValue(value)}{def.unit ? ` ${def.unit}` : ''}</output>
        {value !== defaultValue && (
          <Tooltip content={`恢复默认 ${formatValue(defaultValue)}`} placement="top">
            <Button variant="unstyled" size={null} type="button" onClick={onReset}>默认</Button>
          </Tooltip>
        )}
      </div>
      <div className="layout-lab-field-inputs">
        <input
          type="range"
          min={def.min}
          max={def.max}
          step={def.step}
          value={value}
          aria-label={`${def.label}滑杆`}
          onChange={(event) => onChange(clamp(Number(event.target.value)))}
        />
        <Input
          type="number"
          min={def.min}
          max={def.max}
          step="any"
          value={editing ? draft : formatValue(value)}
          aria-label={def.label}
          onFocus={() => {
            setDraft(formatValue(value));
            setEditing(true);
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            commit(event.target.value);
          }}
          onBlur={() => {
            setEditing(false);
            commit(draft);
          }}
        />
      </div>
      {def.hint && <small>{def.hint}</small>}
    </div>
  );
};

const LayoutLabPage: React.FC = () => {
  const [source, setSource] = useState(SAMPLE);
  const [width, setWidth] = useState(760);
  const [fontSize, setFontSize] = useState<number>(24);
  const [sourceBreaks, setSourceBreaks] = useState(true);
  const [measuresPerLine, setMeasuresPerLine] = useState<string>('auto');
  const [mode, setMode] = useState<Mode>('natural');
  const [tuning, setTuning] = useState<LayoutTuning>(() => cloneTuning(LAYOUT_TUNING));
  const [copyState, setCopyState] = useState<'idle' | 'mode' | 'all' | 'error'>('idle');
  const copyTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const result = useMemo(() => parse(source), [source]);
  const measures = measuresPerLine === 'auto' ? undefined : Number(measuresPerLine);
  const activeTunableMode: TunableMode = mode === 'layered' ? 'natural' : mode;
  const layout = useMemo(() => result.score && mode !== 'layered' ? createLayout(result.score, {
    width,
    noteFontSize: fontSize,
    layoutMode: mode,
    respectSourceLineBreaks: sourceBreaks,
    measuresPerLine: measures,
    tuning,
  }) : null, [result.score, width, fontSize, mode, sourceBreaks, measures, tuning]);
  const layoutConfig = useMemo(() => ({ tuning }), [tuning]);

  const metrics = useMemo(() => {
    if (!layout) return null;
    const firstLineNotes = layout.lines[0]?.measures.flatMap(measure =>
      measure.notes.filter(note => !(note.note.type === 'breath' && note.note.barlineSide))) ?? [];
    const spacing = firstLineNotes.length > 1 ? firstLineNotes[1].x - firstLineNotes[0].x : null;
    const gaps = layout.lines.slice(1).map((line, index) => line.y - (layout.lines[index].y + layout.lines[index].height));
    return {
      lines: layout.lines.length,
      width: layout.width,
      height: layout.height,
      spacing,
      minGap: gaps.length ? Math.min(...gaps) : null,
      hasSecondary: Boolean(result.score?.secondaryVoice),
    };
  }, [layout, result.score]);

  const setTuningValue = useCallback((path: string, value: number) => {
    setTuning(current => writeNumber(current, path, value));
  }, []);

  const resetField = useCallback((path: string) => {
    setTuning(current => writeNumber(current, path, readNumber(LAYOUT_TUNING, path)));
  }, []);

  const resetGroups = useCallback((groups: readonly ControlGroup[]) => {
    const paths = groups.flatMap(group => group.controls.map(control => control.path));
    setTuning(current => paths.reduce((next, path) => writeNumber(next, path, readNumber(LAYOUT_TUNING, path)), current));
  }, []);

  const resetMode = useCallback(() => {
    if (mode === 'layered') return;
    resetGroups(GROUPS_BY_MODE[mode]);
  }, [mode, resetGroups]);

  const resetAll = useCallback(() => {
    setTuning(cloneTuning(LAYOUT_TUNING));
  }, []);

  const copyConfig = useCallback(async (scope: 'mode' | 'all') => {
    if (mode === 'layered') return;
    const json = scope === 'all'
      ? JSON.stringify({ version: 1, ...tuning }, null, 2)
      : JSON.stringify({
          version: 1,
          mode,
          shared: tuning.shared,
          ...(mode === 'time' ? { time: tuning.time } : { natural: tuning.natural, ...(mode === 'aligned' ? { aligned: tuning.aligned } : {}), duet: tuning.duet }),
        }, null, 2);
    clearTimeout(copyTimer.current);
    setCopyState(scope);
    try {
      await navigator.clipboard.writeText(json);
    } catch {
      setCopyState('error');
    }
    copyTimer.current = setTimeout(() => setCopyState('idle'), 2600);
  }, [mode, tuning]);

  const copyLabel = (scope: 'mode' | 'all') => {
    if (copyState === 'error') return '复制失败';
    if (copyState === scope) return scope === 'all' ? '全部配置已复制' : '当前配置已复制';
    return scope === 'all' ? '复制全部配置' : '复制当前模式配置';
  };

  const modeInfo = MODES.find(item => item.id === activeTunableMode)!;

  return <main className="lab-shell layout-lab">
    <LabHeader title="曲谱排版" description="调整自然、对齐与时值排版参数，体验分层排版与动态跟练，实时预览并复制排版配置。" />

    <section className="layout-lab-modebar" aria-label="排版模式">
      <div className="layout-lab-tabs" role="tablist" aria-label="排版模式">
        {MODES.map(item => (
          <Button variant={mode === item.id ? 'default' : 'outline'}
            key={item.id}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            onClick={() => setMode(item.id)}
          >
            {item.name}
          </Button>
        ))}
      </div>
      {mode !== 'layered' && (
        <div className="layout-lab-actions">
          <Button variant="outline" type="button" onClick={resetMode}>恢复当前模式默认</Button>
          <Button variant="outline" type="button" onClick={() => void copyConfig('mode')}>{copyLabel('mode')}</Button>
          <Button variant="outline" type="button" onClick={() => void copyConfig('all')}>{copyLabel('all')}</Button>
          <Button variant="outline" type="button" onClick={resetAll}>全部恢复</Button>
        </div>
      )}
    </section>
    {copyState === 'error' && mode !== 'layered' && <p className="layout-lab-copy-error" role="status">复制失败，请检查浏览器剪贴板权限后重试。</p>}

    {mode === 'layered' ? <LayeredLayoutLab /> : <>
    <section className="layout-lab-controls" aria-label="实验设置">
      <label className="layout-lab-source">
        曲谱源码
        <Textarea value={source} onChange={event => setSource(event.target.value)} spellCheck={false} rows={6} />
      </label>
      <div className="layout-lab-options">
        <label>预览宽度 <strong>{width} px</strong>
          <input type="range" min="320" max="1000" step="10" value={width} onChange={event => setWidth(Number(event.target.value))} />
        </label>
        <div className="layout-lab-fonts" role="group" aria-label="预览字号">
          {FONT_SIZES.map(size => (
            <Button variant={fontSize === size ? 'default' : 'outline'} key={size} type="button" aria-pressed={fontSize === size} onClick={() => setFontSize(size)}>{size}px</Button>
          ))}
        </div>
        <div className="layout-lab-inline">
          <label className="layout-lab-check"><input type="checkbox" checked={sourceBreaks} onChange={event => setSourceBreaks(event.target.checked)} />遵循源码换行</label>
          <Select ariaLabel="每行小节数" value={measuresPerLine} options={MEASURE_OPTIONS} onChange={setMeasuresPerLine} size="sm" />
        </div>
        <div className="layout-lab-inline">
          <Button variant="outline" type="button" onClick={() => setSource(SAMPLE)}>恢复单声部示例</Button>
          <Button variant="outline" type="button" onClick={() => setSource(DUET_SAMPLE)}>载入双声部示例</Button>
        </div>
        <p>宽度只影响当前预览；字号与模式会被所有调节面板共用。</p>
      </div>
    </section>

    {result.errors.length > 0 && <p className="layout-lab-error" role="status">{result.errors.map(error => error.message).join('；')}</p>}

    <section className="layout-lab-tuner" aria-label="排版参数调节">
      <div className="layout-lab-tuner-body">
        <div className="layout-lab-panel">
          <p className="layout-lab-mode-hint">{modeInfo.hint}。{activeTunableMode === 'time' ? '双声部时值排版使用纵向参数中的上下声部行距。' : metrics?.hasSecondary ? '当前示例包含双声部，联谱参数已生效。' : '载入双声部示例后可预览联谱参数。'}</p>
          {GROUPS_BY_MODE[activeTunableMode].map(group => (
            <section className="layout-lab-group" key={group.id}>
              <div className="layout-lab-group-head">
                <span>{group.title}</span>
                <Button variant="unstyled" size={null}
                  type="button"
                  onClick={() => resetGroups([group])}
                >恢复本组</Button>
              </div>
              {group.hint && <p className="layout-lab-group-hint">{group.hint}</p>}
              {group.controls.map(control => (
                <TuningField
                  key={control.path}
                  def={control}
                  value={readNumber(tuning, control.path)}
                  defaultValue={readNumber(LAYOUT_TUNING, control.path)}
                  onChange={value => setTuningValue(control.path, value)}
                  onReset={() => resetField(control.path)}
                />
              ))}
            </section>
          ))}
        </div>

        <div className="layout-lab-preview">
          <div className="layout-lab-metrics">
            <span>{modeInfo.name} · {fontSize}px</span>
            <span>{metrics ? `${metrics.lines} 行` : '—'}</span>
            <span>{metrics ? `${Math.round(metrics.width)} × ${Math.round(metrics.height)} px` : '—'}</span>
            <span>首两音中心距 {metrics?.spacing != null ? `${metrics.spacing.toFixed(1)} px` : '—'}</span>
            <span>最小行间空白 {metrics?.minGap != null ? `${metrics.minGap.toFixed(1)} px` : '—'}</span>
            {metrics?.hasSecondary && <span>双声部</span>}
          </div>
          {layout && result.score ? (
            <div className="layout-lab-preview-scroll">
              <div className="layout-lab-score" style={{ width, height: Math.max(260, layout.height + 40) }}>
                <ScoreView
                  score={result.score}
                  currentNoteIndex={-1}
                  width={width}
                  noteFontSize={fontSize}
                  layoutMode={activeTunableMode}
                  respectSourceLineBreaks={sourceBreaks}
                  measuresPerLine={measures}
                  layoutConfig={layoutConfig}
                />
              </div>
            </div>
          ) : (
            <p className="layout-lab-preview-empty">先修正源码错误，再查看排版。</p>
          )}
          <p className="layout-lab-preview-note">预览使用与编辑页相同的 ScoreView；复制配置后发回即可同步到生产配置文件。</p>
        </div>
      </div>
    </section>
    </>}
  </main>;
};

export default LayoutLabPage;
