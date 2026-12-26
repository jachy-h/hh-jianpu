import { Button } from '../ui/shadcn';
import { memo, useEffect, useRef } from 'react';
import { formatFollowPitch } from '../../utils/instrumentFollow';

const notes = Array.from({length:49}, (_,i) => i+36);
const isBlack = (midi:number) => [1,3,6,8,10].includes(midi%12);
const whites = notes.filter(n=>!isBlack(n));
const blacks = notes.filter(isBlack).map(midi => ({
  midi, position: whites.filter(n=>n<midi).length / whites.length * 100,
}));

export const MonitorKeyboard = memo(function MonitorKeyboard({detected,target,onTarget}:{
  detected: number | null;
  target: number | undefined;
  onTarget: (value:number|undefined)=>void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = viewport.current;
    const active = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !active) return;
    const center = active.offsetLeft + (isBlack(detected!) ? 0 : active.offsetWidth/2);
    if (center < box.scrollLeft+12 || center > box.scrollLeft+box.clientWidth-12)
      box.scrollLeft = center-box.clientWidth/2;
  }, [detected]);
  function key(midi:number, position?:number) {
    const label = formatFollowPitch(midi);
    const selected = midi===target;
    const heard = midi===detected;
    return <Button variant="unstyled" type="button" key={midi} aria-label={label} title={label}
      aria-pressed={selected} aria-current={heard ? 'true' : undefined}
      className={position===undefined?'monitor-white':'monitor-black'}
      style={position===undefined?undefined:{left:position+'%'}}
      onClick={()=>onTarget(selected?undefined:midi)}>
      {(midi%12===0 || selected || heard) && <span>{label}</span>}
    </Button>;
  }
  return <section className="monitor-keys" aria-label="测音键盘">
    <div className="monitor-key-header">
      <strong>测音键盘</strong>
      <span className="monitor-key-status">
        <span>{target===undefined?'点击琴键设置目标音':'目标 '+formatFollowPitch(target)+' · 再点取消'}</span>
        {detected!==null && <span>检测 {formatFollowPitch(detected)}</span>}
      </span>
      {detected!==null && (detected<36 || detected>84) && <span>{formatFollowPitch(detected)} 在键盘范围外</span>}
      <span className="monitor-range">C2–C6</span>
    </div>
    <div className="monitor-scroll" ref={viewport}>
      <div className="monitor-manual">
        {whites.map(midi=>key(midi))}
        {blacks.map(({midi,position})=>key(midi,position))}
      </div>
    </div>
  </section>;
});
