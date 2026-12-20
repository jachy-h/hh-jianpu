import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import './folk-panel.css';
import { folkGroups, folkLimits, getScoreVoices, parse, readFolk, writeFolk, type FolkMark } from '@hh-jianpu/core';
import { Button } from '../ui/shadcn';

const fields = { x: '左右', y: '上下', size: '大小', angle: '旋转' };
const chip = 'rounded px-2 py-1 hover:bg-selection aria-pressed:bg-selection aria-pressed:font-semibold';

interface Props {
  value: string;
  cursor: number;
  showLabLink?: boolean;
  apply: (from: number, to: number, insert: string, anchor: number) => void;
}

export function FolkPanel(props: Props) {
  const content = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const reduced = useReducedMotion();

  // 只测量自然内容高度，避免动画中的外层高度反复触发测量。
  useEffect(() => {
    const node = content.current;
    if (!node || reduced || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setHeight(Math.ceil(entry.contentRect.height));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [reduced]);

  return (
    <motion.div initial={false} animate={{ height: reduced ? 'auto' : height ?? 'auto' }}
      transition={{ duration: reduced ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden">
      <div ref={content} className="flow-root">
        <FolkContent {...props} />
      </div>
    </motion.div>
  );
}

function FolkContent({ value, cursor, apply, showLabLink }: Props) {
  const demo = showLabLink && <a className="ml-2 underline" href="#/labs/folk" target="_blank" rel="noopener noreferrer">民乐示例 ↗</a>;
  const [group, setGroup] = useState<keyof typeof folkGroups>('二胡');
  const [selected, setSelected] = useState('');
  const notes = useMemo(() => {
    const score = parse(value).score;
    return score ? getScoreVoices(score).flatMap(v => v.measures.flatMap(m => m.notes))
      .filter(n => n.type === 'note' && n.sourceRange) : [];
  }, [value]);
  const target = notes.find(n => n.sourceRange!.from === cursor) ??
    notes.find(n => n.sourceRange!.from < cursor && cursor <= n.sourceRange!.to);
  if (target?.type !== 'note' || !target.sourceRange) {
    return <p className="folk-enter border-b border-divider px-3 py-2 text-xs text-secondary">请在源码中点击要标记的音符（1–7）。{demo}</p>;
  }
  const { from, to } = target.sourceRange;
  const marks = target.folk ?? [];
  const active = marks.find(m => m.name === selected) ?? marks[0];
  const start = from + value.slice(from, to).replace(/([{][^{}]*[}])+$/, '').length;
  function save(next: FolkMark[]) {
    apply(start, to, next.map(writeFolk).join(''), from);
  }
  return <section key={from} aria-label="民乐符号" className="folk-enter folk-panel border-b border-divider px-3 py-2 text-xs">
    <div className="folk-tabs flex flex-wrap items-center gap-1">
      <strong className="mr-2">音符 {target.pitch} · {marks.length}/4</strong>
      {(Object.keys(folkGroups) as (keyof typeof folkGroups)[]).map(key =>
        <Button key={key} variant="unstyled" size={null} className={chip} aria-pressed={key === group}
          onClick={() => setGroup(key)}>{key}</Button>)}
    </div>
    <div key={group} className="folk-enter folk-choices my-2 flex flex-wrap gap-1">
      {folkGroups[group].map(name => {
        const exists = marks.some(m => m.name === name);
        const keep = marks.filter(m => group !== '力度' || !folkGroups.力度.includes(m.name));
        return <Button key={name} variant="unstyled" size={null} className={chip + ' border border-divider'}
          disabled={!exists && keep.length >= 4} aria-pressed={exists} onClick={() => {
            setSelected(name);
            if (!exists) save([...keep, readFolk('{' + name + '}')!]);
          }}>{name}</Button>;
      })}
    </div>
    {active && <>
      <div className="flex flex-wrap items-center gap-1 folk-enter folk-current border-t border-divider pt-1">
        {marks.map(m => <Button key={m.name} variant="unstyled" size={null} className={chip}
          aria-pressed={m === active} onClick={() => setSelected(m.name)}>{m.name}</Button>)}
        <Button variant="unstyled" size={null} className="ml-auto text-error"
          onClick={() => save(marks.filter(m => m !== active))}>移除{active.name}</Button>
      </div>
      <div key={active.name} className="folk-enter folk-sliders grid grid-cols-2 gap-x-4 gap-y-1 py-1">
        {(Object.keys(fields) as (keyof typeof fields)[]).map(key =>
          <label key={key} className="flex items-center gap-1 tabular-nums">{fields[key]}
            <input type="range" className="min-w-0 flex-1" min={folkLimits[key][0]} max={folkLimits[key][1]}
              value={active[key]} onChange={event => save(marks.map(m => m === active
                ? { ...m, [key]: Number(event.target.value) } : m))} />
            <span>{active[key]}{key === 'angle' ? '°' : '%'}</span>
          </label>)}
      </div>
    </>}
    <p className="text-secondary">轻奏、重音改变 JPW 播放力度，其余符号仅用于标谱。{demo}</p>
  </section>;
}
