import { useState, type FC } from 'react';
import { formatFollowPitch, type FollowNote } from '../../utils/instrumentFollow';
import { getXiaoFingering, XIAO_PREVIEW_NOTES } from '../../utils/xiaoFingering';

const FRONT_HOLES = [7, 6, 5, 4, 3, 2, 1];

interface XiaoDiagramProps {
  readonly note: FollowNote | null;
  readonly playing: boolean;
  readonly busy: boolean;
}

export const XiaoDiagram: FC<XiaoDiagramProps> = ({ note, playing, busy }) => {
  const [previewMidi, setPreviewMidi] = useState(62);
  const midi = busy ? note?.midi : previewMidi;
  const fingering = midi === undefined ? null : getXiaoFingering(midi);
  const pitch = midi === undefined ? null : formatFollowPitch(midi);
  const holeState = (hole: number) => !fingering ? 'idle' : fingering.openHoles.includes(hole) ? 'open' : 'closed';
  return (
    <figure className="xiao-instrument">
      <div className="xiao-chart">
        <svg className="xiao-graphic" viewBox="0 0 180 292" aria-hidden="true">
          <path className="xiao-body" d="M49 13h14l7 6 7-6h14v266H49z" />
          <path className="xiao-bands" d="M49 32h42M49 117h42M49 240h42M49 268h42" />
          {FRONT_HOLES.map((hole, index) => {
            const y = 62 + index * 25 + (index >= 3 ? 10 : 0);
            return (
              <g key={hole} data-xiao-hole={hole} data-hole-state={holeState(hole)}>
                <circle cx="70" cy={y} r="7.5" />
                <text x="36" y={y} dominantBaseline="central" textAnchor="end">{hole}</text>
              </g>
            );
          })}
          <path className="xiao-thumb-line" d="M91 46h21" />
          <g data-xiao-hole="8" data-hole-state={holeState(8)}>
            <circle cx="125" cy="46" r="7.5" />
            <text x="139" y="46" dominantBaseline="central">8（背）</text>
          </g>
        </svg>
      </div>
      <figcaption className="xiao-details">
        <strong>八孔 G 调洞箫</strong>
        <p>筒音作 5（D4）。8 孔在背面。</p>
        <div className="xiao-legend" aria-label="指法图例">
          <span><i aria-hidden="true" data-hole-state="closed" />按住</span>
          <span><i aria-hidden="true" data-hole-state="open" />打开</span>
        </div>
        <label htmlFor="xiao-preview-note">单独查看指法</label>
        <select id="xiao-preview-note" value={previewMidi} disabled={busy} onChange={event => setPreviewMidi(Number(event.target.value))}>
          {XIAO_PREVIEW_NOTES.map(value => <option key={value} value={value}>{formatFollowPitch(value)}</option>)}
        </select>
        <p className="xiao-cue">
          {fingering ? <>
            <strong>{pitch} · {fingering.overblow ? '超吹音区' : '基础音区'}</strong>
            <br />{fingering.openHoles.length ? `打开 ${fingering.openHoles.join('、')} 孔，其余按住` : '八孔全按'}
          </> : pitch ? `${pitch} 暂无指法` : playing ? '休止或无发声音符' : '正在准备试听…'}
        </p>
        <p className="xiao-footnote">仅列常用指法。试听为合成音，非箫实录。</p>
      </figcaption>
    </figure>
  );
};
