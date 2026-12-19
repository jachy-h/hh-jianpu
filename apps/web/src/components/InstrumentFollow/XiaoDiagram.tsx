import { Button } from '../ui/shadcn';
import { useState, type FC } from 'react';
import { followNotation, followOctaveLabel, type FollowPitch } from '../../utils/instrumentFollow';
import { getXiaoFingering, XIAO_PREVIEW_NOTES } from '../../utils/xiaoFingering';
import { JianpuNote } from './JianpuNote';

const FRONT_HOLES = [7, 6, 5, 4, 3, 2, 1];
const XIAO_LOOKUP_KEY = 'G';
const PREVIEW_GROUPS = [...new Set(XIAO_PREVIEW_NOTES.map(midi => followNotation(midi, XIAO_LOOKUP_KEY).octave))]
  .map(octave => ({
    label: followOctaveLabel(octave),
    notes: XIAO_PREVIEW_NOTES.flatMap(midi => {
      const notation = followNotation(midi, XIAO_LOOKUP_KEY);
      if (notation.octave !== octave) return [];
      return [{ midi, notation: (midi - 70) % 12 === 0 ? { ...notation, pitch: 3, accidental: 'flat' as const } : notation }];
    }),
  }));
const PREVIEW_NOTATION = new Map(PREVIEW_GROUPS.flatMap(group => group.notes.map(({ midi, notation }) => [midi, notation])));

interface XiaoDiagramProps {
  readonly note: FollowPitch | null;
  readonly playing: boolean;
  readonly busy: boolean;
  readonly practicing?: boolean;
}

export const XiaoDiagram: FC<XiaoDiagramProps> = ({ note, playing, busy, practicing = false }) => {
  const [previewMidi, setPreviewMidi] = useState(62);
  const midi = busy ? note?.midi : previewMidi;
  const fingering = midi === undefined ? null : getXiaoFingering(midi);
  const notation = busy ? note?.notation : PREVIEW_NOTATION.get(previewMidi);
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
        <p>筒音作 5。8 孔在背面。</p>
        <div className="xiao-legend" aria-label="指法图例">
          <span><i aria-hidden="true" data-hole-state="closed" />按住</span>
          <span><i aria-hidden="true" data-hole-state="open" />打开</span>
        </div>
        <p className="xiao-cue">
          {notation && fingering ? <>
            <strong><JianpuNote note={notation} /> · {fingering.reference ? '高音参考指法' : fingering.overblow ? '超吹音区' : '基础音区'}</strong>
            <br />{fingering.openHoles.length ? `打开 ${fingering.openHoles.join('、')} 孔，其余按住` : '八孔全按'}
          </> : notation ? <><JianpuNote note={notation} /> 暂无指法</> : playing ? '休止或无发声音符' : '正在准备试听…'}
        </p>
        {fingering?.reference && <p className="xiao-footnote">高音孔位可能随箫型变化。</p>}
        {!practicing && <p className="xiao-footnote">试听为合成音。</p>}
      </figcaption>
      {!busy && <div className="xiao-preview" role="group" aria-label="单独查看指法">
        <p>单独查看指法 · 1=G</p>
        {PREVIEW_GROUPS.map(group => (
          <div className="xiao-preview-row" key={group.label} role="group" aria-label={group.label}>
            <span>{group.label}</span>
            <div className="xiao-preview-buttons">
              {group.notes.map(({ midi, notation: fingeringNote }) => (
                <Button variant="unstyled" size={null} type="button" key={midi} aria-pressed={midi === previewMidi} onClick={() => setPreviewMidi(midi)}>
                  <JianpuNote note={fingeringNote} />
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>}
    </figure>
  );
};
