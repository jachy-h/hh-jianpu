import { IN_TUNE_CENTS } from '../../utils/instrumentFollowConfig';
import { useCallback, useRef } from 'react';
import { formatFollowPitch } from '../../utils/instrumentFollow';

type Point = { time: number; value: number | null };
export function usePitchTrace(seconds: number) {
  const samples = useRef<Point[]>([]);
  const add = useCallback((value: number | null) => {
    const time = performance.now();
    const buffer = samples.current;
    while (buffer.length && time - buffer[0].time > seconds * 1000) buffer.shift();
    buffer.push({ time, value });
  }, [seconds]);
  const clear = useCallback(() => { samples.current = []; }, []);
  return { samples, add, clear };
}

export function tracePath(points: Point[], seconds: number, center: number, step: number) {
  const end = points[points.length - 1]?.time ?? 0;
  let previous: { x: number; y: number; time: number } | undefined;
  const path: string[] = [];
  for (const {time, value} of points) {
    if (value === null) { previous = undefined; continue; }
    const x = 600 - (end-time)*0.6/seconds;
    const y = 100 - (value-center)*30/step;
    const point = x.toFixed(1) + ',' + y.toFixed(1);
    if (!previous || time-previous.time > 180) path.push('M' + point);
    else {
      // Horizontal tangents round each turn without inventing peaks between samples.
      const mid = ((x + previous.x) / 2).toFixed(1);
      path.push('C' + mid + ',' + previous.y.toFixed(1) + ' ' + mid + ',' + y.toFixed(1) + ' ' + point);
    }
    previous = {x,y,time};
  }
  return path.join(' ');
}

// Practice plots absolute MIDI. Follow plots the deviation from each note at capture time.
export function PitchTrace({ points, target, reference, seconds }: {reference?: number; points: Point[]; target?: number; seconds: number}) {
  const follow = target !== undefined;

  const current = points[points.length-1]?.value ?? null;
  const values = points.flatMap(p => p.value === null ? [] : [p.value]);
  if (reference !== undefined) values.push(reference);
  const min = values.length ? Math.min(...values) : follow ? 0 : 60;
  const max = values.length ? Math.max(...values) : follow ? 0 : 60;
  const mid = follow ? 0 : reference ?? Math.round((min+max)/2);
  const step = follow ? Math.max(0.5, Math.ceil(Math.max(Math.abs(min),Math.abs(max))/3*2)/2)
    : Math.max(1, Math.ceil(Math.max(max-mid,mid-min)/3));
  const guided = follow || reference !== undefined;
  const contact = guided && current !== null && Math.abs((current-mid) * 100) <= IN_TUNE_CENTS;
  const path = tracePath(points,seconds,mid,step);
  return <figure className="pitch-trace hh-panel-enter" data-compact={follow} data-contact={contact} aria-label={follow ? '目标音与输入音曲线' : '实时音高曲线'}>
    <figcaption><strong>{follow ? '目标音 ' + formatFollowPitch(target) : '实时音高'}</strong>
      <span>{contact && <b>对准 · </b>}{follow && current !== null ? (current>0?'+':'')+Math.round(current*100)+' 音分 · ' : ''}最近 {seconds} 秒</span></figcaption>
    <div className="pitch-plot">
      {[-3,-2,-1,0,1,2,3].map(k=><div key={k} className="pitch-grid-row" style={{top:(50-k*15)+'%'}} data-target={guided && !k}>
        <span>{follow ? (!k ? formatFollowPitch(target) : k%3 ? '' : (k>0?'+':'')+Math.round(k*step*100)) : formatFollowPitch(mid+k*step)}</span>
      </div>)}
      <svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
        {guided && <line className="pitch-target" x1="0" x2="600" y1="100" y2="100" stroke="currentColor" strokeDasharray="6 4" vectorEffect="non-scaling-stroke"/>}
        <path d={path} fill="none" stroke="var(--hh-focus)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
      </svg>
      {guided && current !== null && <>
        <i className="pitch-tip" aria-hidden="true" style={{top:(50-(current-mid)*15/step)+'%'}}/>
        {contact && <i className="pitch-contact" aria-hidden="true"/>}
      </>}
      {!points.some(p=>p.value!==null) && <span className="pitch-idle">等待输入音</span>}
    </div>
    <div className="pitch-axis">{[4,3,2,1,0].map(i=><span key={i}>{i ? '−'+i*seconds/4+'s' : '现在'}</span>)}</div>
  </figure>;
}
