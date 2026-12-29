import { Repeat, ScanLine, Music2 } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../../store/useStore';
import { Button } from '../ui/shadcn';
import Tooltip from '../ui/Tooltip';
import Modal from '../ui/Modal';
import { getPlaybackArea } from '../../services/playbackFocus';

interface Props {
  active: boolean;
  onToggle: () => void;
}

export function LoopPracticeControl({ active, onToggle }: Props) {
  const player = useStore(state => state.player);
  const score = useStore(state => state.score);
  const selection = useStore(state => state.loopSelection);
  const measures = score?.measures ?? [];
  const lower = score?.secondaryVoice?.measures ?? [];
  const whole = !!selection && selection.startMeasure === measures[0]?.number
    && selection.endMeasure === Math.max(measures[measures.length - 1]?.number ?? 0, lower[lower.length - 1]?.number ?? 0);
  const [scope, setScope] = useState<'whole' | 'section'>('section');
  const loopWholeScore = useStore(state => state.loopWholeScore);
  const clearLoopSelection = useStore(state => state.clearLoopSelection);
  const stop = useStore(state => state.stop);
  const [open, setOpen] = useState(false);
  const [gap, setGap] = useState(0);

  const keepSection = active && !whole && selection?.endMeasure != null;
  const apply = () => {
    if (scope === 'whole') {
      loopWholeScore(gap);
    } else {
      if (player.getLoopGapBeats() !== gap) {
        stop();
        player.setLoopGapBeats(gap);
      }
      if (whole) clearLoopSelection();
      if (!active || whole) onToggle();
    }
    setOpen(false);
  };

  return <>
    <Tooltip content="循环练习" placement="top">
      <Button type="button" variant="outline" size={null} aria-label="循环练习" aria-pressed={active}
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${active ? 'selected-control' : 'secondary-control'}`}
        onClick={() => {
          setScope(whole ? 'whole' : 'section');
          setGap(player.getLoopGapBeats());
          setOpen(true);
        }}
      >
        <Repeat size={18} aria-hidden />
      </Button>
    </Tooltip>
    <Modal open={open} onClose={() => setOpen(false)} labelledBy="loop-practice-title"
      className="max-w-md" returnFocus={getPlaybackArea}>
      <div className="overflow-y-auto p-4 sm:p-6">
        <h2 id="loop-practice-title" className="flex items-center gap-2 text-lg font-semibold">
          <Repeat size={19} aria-hidden />循环练习
        </h2>
        <fieldset className="mt-5">
          <legend className="text-sm font-medium">循环范围</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {([['whole', '全曲循环', Music2], ['section', '指定小节', ScanLine]] as const).map(([value, label, Icon]) => (
              <Button key={value} type="button" variant="outline" aria-pressed={scope === value}
                className="h-11 gap-2 aria-pressed:border-link aria-pressed:bg-selection aria-pressed:text-link"
                onClick={() => setScope(value)}>
                <Icon size={16} aria-hidden />{label}
              </Button>
            ))}
          </div>
          <p className="mt-2 min-h-10 text-xs leading-5 text-secondary" aria-live="polite">
            {!measures.length ? '请先在谱面中添加小节。'
              : scope === 'whole' ? '点击播放后，从第一小节开始，循环练习整首曲谱。'
              : keepSection ? `当前循环第 ${selection.startMeasure} 至 ${selection.endMeasure} 小节。可在谱面上重新点选起止小节。`
              : '在谱面上依次点选起止小节，再点击播放。只练一小节时，连续点选该小节两次。'}
          </p>
        </fieldset>
        <fieldset className="mt-4">
          <legend className="text-sm font-medium">每遍之间的间歇</legend>
          <div className="mt-2 grid grid-cols-4 gap-1 rounded-lg bg-canvas p-1">
            {[0, 2, 4, 8].map(beats => (
              <Button variant="unstyled" size={null} key={beats} type="button" aria-pressed={gap === beats} onClick={() => setGap(beats)}
                className="min-h-9 rounded-md text-sm text-secondary hover:text-link aria-pressed:bg-paper aria-pressed:font-semibold aria-pressed:text-link aria-pressed:shadow-sm">
                {beats ? beats + ' 拍' : '无间歇'}
              </Button>
            ))}
          </div>
        </fieldset>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-divider pt-4">
          {active && <Button type="button" variant="ghost" className="mr-auto px-1 text-error"
            onClick={() => { onToggle(); setOpen(false); }}>退出循环</Button>}
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>取消</Button>
          <Button type="button" disabled={!measures.length} onClick={apply}>
            {scope === 'section' && !keepSection ? '选择小节' : '应用设置'}
          </Button>
        </div>
      </div>
    </Modal>
  </>;
}
