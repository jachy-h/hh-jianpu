import { useRef, useState } from 'react';
import { GripVertical, X } from 'lucide-react';
import { recordingCatalog } from '../../services/recordingInstruments';
import { presets } from '../../services/labTimbres';
import { PLAYBACK_INSTRUMENTS, SILENT_INSTRUMENT } from '../../services/timbres';
import { Reorder } from 'motion/react';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import { Button, Input } from '../ui/shadcn';

const playbackCatalog = [
  ...PLAYBACK_INSTRUMENTS.map(({ id, label }) => ({ id, label, family: '基础声音' })),
  ...presets.map(({ voice, label, family }) => ({ id: voice.id, label, family })),
];
type Choice = { id: string; label: string; family: string };
const playbackDefaults = PLAYBACK_INSTRUMENTS.map(item => item.id);
const recordingDefaults = recordingCatalog.filter(item => item.family === '常用乐器').map(item => item.id);

function SelectAll({ items, selected, label, onChange }: {
  items: Choice[];
  selected: ReadonlySet<string>;
  label: string;
  onChange: (items: Choice[], checked: boolean) => void;
}) {
  const count = items.filter(item => selected.has(item.id)).length;
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs font-normal text-secondary hover:text-link">
      <input type="checkbox" aria-label={label} className="size-4 accent-link"
        ref={node => { if (node) node.indeterminate = count > 0 && count < items.length; }}
        checked={count === items.length} onChange={event => onChange(items, event.target.checked)} />
      {label.startsWith('全选所有') ? label : '全选'}
    </label>
  );
}

function readVisible(current: string, storageKey: string, defaults: string[], byId: Map<string, Choice>, recording: boolean): string[] {
  let ids = defaults;
  try {
    const saved = localStorage.getItem(storageKey);
    const parsed = JSON.parse(saved ?? (recording ? null : localStorage.getItem('hh-jianpu:favorite-instruments')) ?? '[]');
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(id => byId.has(id));
      ids = saved && valid.length ? valid : [...defaults, ...valid];
    }
  } catch { /* 损坏或不可用的存储回退到基础声音。 */ }
  return [...new Set(byId.has(current) ? [...ids, current] : ids)];
}

/** 下拉列表的顺序和可见范围由用户决定，编辑草稿在保存后生效。 */
export function InstrumentPicker({ value, change, recording = false }: { recording?: boolean; value: string; change?: (id: string) => void }) {
  const noun = recording ? '乐器' : '声音';
  const storageKey = recording ? 'hh-jianpu:recording-instruments' : 'hh-jianpu:visible-instruments';
  const catalog: Choice[] = recording ? recordingCatalog : playbackCatalog;
  const families = [...new Set(catalog.map(item => item.family))];
  const defaults: string[] = recording ? recordingDefaults : playbackDefaults;
  const byId = new Map(catalog.map(item => [item.id, item]));
  const labelOf = (id: string) => byId.get(id)?.label ?? '';
  const hintOf = (id: string) => recording ? byId.get(id)?.family : defaults.includes(id) ? '基础' : '实验室';
  const [visible, setVisible] = useState(() => readVisible(value, storageKey, defaults, byId, recording));
  const [draft, setDraft] = useState(visible);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const dragBounds = useRef<HTMLDivElement>(null);
  const selected = new Set(draft);
  const selectMany = (items: Choice[], checked: boolean) => {
    const ids = new Set(items.map(item => item.id));
    setDraft(previous => checked
      ? [...new Set([...previous, ...ids])]
      : previous.filter(id => !ids.has(id)));
  };
  const close = () => setOpen(false);
  const toggle = (id: string) => {
    if (!draft.includes(id)) setDraft([...draft, id]);
    else setDraft(draft.filter(item => item !== id));
  };
  const move = (index: number, offset: number) => {
    const next = [...draft];
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    setDraft(next);
  };
  const save = () => {
    if (!draft.length) return;
    if (value !== SILENT_INSTRUMENT.id && !draft.includes(value)) change?.(draft[0]);
    setVisible(draft);
    try { localStorage.setItem(storageKey, JSON.stringify(draft)); } catch { /* 仍应用本次设置。 */ }
    close();
  };
  const matches = catalog.filter(item => (item.family + item.label).includes(query.trim()));
  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center justify-between text-sm font-medium">
        {noun}
        <Button type="button" variant="unstyled" size={null} className="text-link hover:underline"
          aria-haspopup="dialog" onClick={() => { setQuery(''); setDraft(visible); setOpen(true); }}>更多{noun}</Button>
      </div>
      <Select ariaLabel={recording ? '录音乐器' : '播放声音'} className={recording ? 'w-full' : 'h-11 w-full'} value={value}
        options={[
          ...(recording ? [] : [{ value: SILENT_INSTRUMENT.id, label: SILENT_INSTRUMENT.label }]),
          ...visible.map(id => ({ value: id, label: labelOf(id), hint: hintOf(id) })),
        ]}
        onChange={id => change?.(id)} />
      <Modal open={open} onClose={close} labelledBy="instrument-library" className="max-w-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-divider px-5 py-4">
          <h3 id="instrument-library" className="font-semibold">更多{noun}</h3>
          <Button type="button" variant="unstyled" size={null} aria-label={'关闭' + noun + '管理'} onClick={close}><X size={18} /></Button>
        </div>
        <div className="grid h-[clamp(24rem,62dvh,48rem)] min-h-0 grid-rows-[2fr_3fr] sm:grid-cols-[17rem_1fr] sm:grid-rows-1">
          <section className="flex min-h-0 min-w-0 flex-col border-b border-divider bg-canvas px-3 pt-3 sm:border-b-0 sm:border-r">
            <h4 className="text-sm font-semibold">下拉显示 · {draft.length}</h4>
            <div className="relative -mx-3 min-h-0 flex-1">
              <div ref={dragBounds} className="pointer-events-none absolute inset-3" />
              {!draft.length && <p className="absolute inset-x-3 top-4 text-xs text-secondary">请从{noun}列表中选择</p>}
              <Reorder.Group axis="y" values={draft} onReorder={setDraft} layoutScroll
                className="h-full space-y-1 overflow-y-auto overscroll-contain p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {draft.map((id, i) => (
                  <Reorder.Item key={id} value={id} dragConstraints={dragBounds} dragElastic={0} dragMomentum={false}
                    className="relative flex items-center rounded-lg bg-paper text-sm"
                    whileDrag={{ boxShadow: '0 0 0 1px var(--hh-link), 0 2px 8px rgb(0 0 0 / 15%)' }}>
                    <Button type="button" variant="unstyled" size={null}
                      className="flex min-w-0 flex-1 cursor-grab touch-none select-none items-center gap-2 rounded p-2 text-left active:cursor-grabbing"
                      aria-label={'拖动排序：' + labelOf(id) + '，可用上下方向键移动'}
                      onKeyDown={event => {
                        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                        event.preventDefault();
                        const offset = event.key === 'ArrowUp' ? -1 : 1;
                        if (draft[i + offset]) move(i, offset);
                      }}>
                      <GripVertical size={16} className="shrink-0 text-secondary" />
                      <span className="truncate">{labelOf(id)}<small className="ml-1 text-secondary">{hintOf(id)}</small></span>
                    </Button>
                    <Button type="button" variant="unstyled" size={null} onPointerDown={event => event.stopPropagation()}
                      aria-label={'隐藏' + labelOf(id)}
                      className="rounded p-2 text-secondary hover:bg-selection disabled:opacity-25"
                      onClick={() => toggle(id)}><X size={16} /></Button>
                  </Reorder.Item>
                ))}
              </Reorder.Group>
            </div>
          </section>
          <section className="flex min-h-0 min-w-0 flex-col gap-3 p-3">
            <Input type="search" className="shrink-0" aria-label={'搜索' + noun} placeholder="搜索名称或类别" value={query} onChange={e => setQuery(e.target.value)} />
            <div className="flex shrink-0 items-center justify-between border-b border-divider px-2 pb-2">
              <SelectAll items={catalog} selected={selected} label={'全选所有' + noun} onChange={selectMany} />
              <span className="text-xs tabular-nums text-secondary">{draft.length} / {catalog.length}</span>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
              {!matches.length && <p role="status">没有匹配的{noun}</p>}
              {families.map(family => {
                const items = matches.filter(item => item.family === family);
                return items.length ? <fieldset key={family}>
                  <legend className="mb-1 w-full px-2">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-secondary">{family}</span>
                      <SelectAll items={items} selected={selected} label={'全选' + family} onChange={selectMany} />
                    </span>
                  </legend>
                  <div className="grid grid-cols-2 gap-1">
                    {items.map(({ id, label }) => (
                      <label key={id} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-canvas has-[:checked]:bg-selection">
                        <input type="checkbox" className="size-4 shrink-0 accent-link" checked={selected.has(id)}
                          onChange={() => toggle(id)} />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset> : null;
              })}
            </div>
          </section>
        </div>
        <div className="flex shrink-0 items-center gap-2 border-t border-divider p-3">
          <p className="mr-auto text-xs text-secondary">{!draft.length || value === SILENT_INSTRUMENT.id || selected.has(value) ? '至少保留一个' + noun : '保存后将使用' + labelOf(draft[0])}</p>
          <Button type="button" variant="outline" onClick={close}>取消</Button>
          <Button type="button" disabled={!draft.length} onClick={save}>保存</Button>
        </div>
      </Modal>
    </div>
  );
}
