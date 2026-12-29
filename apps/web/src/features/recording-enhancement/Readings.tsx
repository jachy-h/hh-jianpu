import { Info } from 'lucide-react';
import Tooltip from '../../components/ui/Tooltip';
import { Button } from '../../components/ui/shadcn';
import { criteria } from './quality';
import type { Track } from './track';

export function Readings({ track, name, time, done }: {
  track: Track; name: string; time: number; done: boolean;
}) {
  const frame = track.frames[Math.min(track.frames.length - 1, Math.floor(time * 2))];
  const values = done ? track.values : time > 0 ? frame : undefined;
  return <section className="sound-readings">
    <h2>{name} · {done ? '全曲成绩' : '实时评价'}</h2>
    <p>{done ? '全段测量，点指标查看评分规则' : '每 0.5 秒更新一次，点指标查看评分规则'}</p>
    {criteria.map(([label, unit, weight, rule], i) => <div key={label} className="sound-metric">
      <Tooltip trigger="click" placement="top" className="sound-rule" content={rule}>
        <Button variant="unstyled" size={null} type="button" aria-label={label + '评分规则'}>
          {label} <small>{weight}%</small><Info size={14} aria-hidden="true" />
        </Button>
      </Tooltip>
      <strong>{values?.[i]?.toFixed(i === 4 ? 3 : 1) ?? '—'} <small>{unit}</small></strong>
      {done && track.total !== null && <b>{track.scores[i] === null ? '未计分' : track.scores[i]?.toFixed(1) + ' 分'}</b>}
    </div>)}
    <p>{done ? '缺少静段或稳态时，对应项不计分，其余权重按比例分配。' : '— 表示片段不足以估计该项。短时读数仅供参考。'}</p>
  </section>;
}
