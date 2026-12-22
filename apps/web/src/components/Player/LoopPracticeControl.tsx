import { useState } from 'react';
import { useStore } from '../../store/useStore';
import { Button } from '../ui/shadcn';
import Modal from '../ui/Modal';
import { getPlaybackArea } from '../../services/playbackFocus';

interface Props {
  active: boolean;
  onToggle: () => void;
}

export function LoopPracticeControl({ active, onToggle }: Props) {
  const player = useStore(state => state.player);
  const hasMeasures = useStore(state => Boolean(state.score?.measures.length));
  const loopWholeScore = useStore(state => state.loopWholeScore);
  const stop = useStore(state => state.stop);
  const [open, setOpen] = useState(false);
  const [gap, setGap] = useState(0);

  return <>
    <Button type="button" variant="outline" aria-label="循环练习" aria-pressed={active} onClick={() => {
      setGap(player.getLoopGapBeats());
      setOpen(true);
    }}>循环</Button>
    <Modal open={open} onClose={() => setOpen(false)} labelledBy="loop-practice-title"
      className="max-w-md" returnFocus={getPlaybackArea}>
      <div className="space-y-4 p-5">
        <h2 id="loop-practice-title" className="text-lg font-semibold">循环练习</h2>
        <p className="text-sm text-played">选择全曲循环，或在谱面依次点选起始和结束小节。点两次同一小节可单独练习。设置后点播放。</p>
        <fieldset className="space-y-2">
          <legend className="font-medium">每遍之间的间歇</legend>
          <div className="flex flex-wrap gap-2">
            {[0, 2, 4, 8].map(beats =>
              <Button key={beats} type="button" variant={gap === beats ? 'default' : 'outline'}
                aria-pressed={gap === beats} onClick={() => setGap(beats)}>{beats ? beats + ' 拍' : '无间歇'}</Button>)}
          </div>
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>取消</Button>
          {active && <Button type="button" variant="outline" onClick={() => {
            onToggle();
            setOpen(false);
          }}>退出循环</Button>}
          <Button type="button" variant="outline" disabled={!hasMeasures} onClick={() => {
            loopWholeScore(gap);
            setOpen(false);
          }}>全曲循环</Button>
          <Button type="button" onClick={() => {
            if (player.getLoopGapBeats() !== gap) {
              stop();
              player.setLoopGapBeats(gap);
            }
            if (!active) onToggle();
            setOpen(false);
          }}>{active ? '应用设置' : '选择小节'}</Button>
        </div>
      </div>
    </Modal>
  </>;
}
