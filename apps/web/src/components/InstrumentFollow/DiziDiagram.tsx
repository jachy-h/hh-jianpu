import { Button } from '../ui/shadcn';
import { useMemo, useState, type FC } from 'react';
import type { FollowTuning } from '../../utils/followInstruments';
import { createPreviewGroups } from '../../utils/instrumentPractice';
import type { FollowPitch } from '../../utils/instrumentFollow';
import { getDiziFingering, DIZI_PREVIEW_NOTES, type DiziFingering } from '../../utils/diziFingering';
import { JianpuNote } from './JianpuNote';

const FINGER_HOLES = [6, 5, 4, 3, 2, 1];

function describeHoles({ openHoles, halfHoles }: DiziFingering): string {
  const parts = [
    openHoles.length ? `打开 ${openHoles.join('、')} 孔` : '',
    halfHoles.length ? `半开 ${halfHoles.join('、')} 孔` : '',
  ].filter(Boolean);
  return parts.length ? `${parts.join('，')}，其余按住` : '六孔全按';
}

interface DiziDiagramProps {
  readonly offset?: number;
  readonly note: FollowPitch | null;
  readonly playing: boolean;
  readonly busy: boolean;
  readonly practicing?: boolean;
  readonly tuning: FollowTuning;
}

export const DiziDiagram: FC<DiziDiagramProps> = ({ note, playing, busy, practicing = false, offset = 0, tuning }) => {
  const [previewMidi, setPreviewMidi] = useState(62);
  const previewGroups = useMemo(() => createPreviewGroups(tuning.key, DIZI_PREVIEW_NOTES, offset), [tuning.key, offset]);
  const previewNotation = useMemo(
    () => new Map(previewGroups.flatMap(group => group.notes.map(({ midi, notation }) => [midi, notation]))),
    [previewGroups],
  );
  const midi = busy ? note?.midi : previewMidi;
  const fingering = midi === undefined ? null : getDiziFingering(midi);
  const notation = busy ? note?.notation : previewNotation.get(previewMidi);
  const holeState = (hole: number) => !fingering ? 'idle'
    : fingering.openHoles.includes(hole) ? 'open'
    : fingering.halfHoles.includes(hole) ? 'half' : 'closed';
  return (
    <figure className="dizi-instrument">
      <div className="dizi-chart">
        <svg className="dizi-graphic" viewBox="0 0 320 120" aria-hidden="true">
          <rect className="dizi-body" x="8" y="38" width="304" height="44" rx="16" />
          <path className="dizi-bands" d="M18 38v44 M302 38v44 M86 38v44" />
          <ellipse className="dizi-blow" cx="36" cy="60" rx="7" ry="6" />
          <ellipse className="dizi-membrane" cx="64" cy="60" rx="6" ry="5" />
          <text x="36" y="27" textAnchor="middle">吹</text>
          <text x="64" y="27" textAnchor="middle">膜</text>
          {FINGER_HOLES.map((hole, index) => {
            const x = 112 + index * 34;
            const state = holeState(hole);
            return (
              <g key={hole} data-dizi-hole={hole} data-hole-state={state}>
                <circle cx={x} cy="60" r="8" />
                {state === 'half' && <path className="dizi-half-fill" d={`M ${x - 8} 60a8 8 0 0 1 16 0z`} />}
                <text x={x} y="99" textAnchor="middle">{hole}</text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="dizi-details">
        <strong>{tuning.diagramName ?? '六孔笛子'}</strong>
        <p>{tuning.detail}。孔号 1–6 从笛尾到膜孔。</p>
        <div className="dizi-legend" aria-label="指法图例">
          <span><i aria-hidden="true" data-hole-state="closed" />按住</span>
          <span><i aria-hidden="true" data-hole-state="half" />半开</span>
          <span><i aria-hidden="true" data-hole-state="open" />打开</span>
        </div>
        <p className="dizi-cue">
          {notation && fingering ? <>
            <strong><JianpuNote note={notation} /> · {fingering.overblow ? '超吹音区' : '基础音区'}</strong>
            <br />{describeHoles(fingering)}
          </> : notation ? <><JianpuNote note={notation} /> 暂无指法</> : playing ? '休止或无发声音符' : '正在准备试听…'}
        </p>
        {(!practicing || tuning.note) && <p className="dizi-footnote">
          {[!practicing && '试听为合成音。', tuning.note && `${tuning.note}。`].filter(Boolean).join(' ')}
        </p>}
      </figcaption>
      {!busy && <div className="dizi-preview" role="group" aria-label="单独查看指法">
        <p>单独查看指法 · 1={tuning.key}</p>
        {previewGroups.map(group => (
          <div className="dizi-preview-row" key={group.label} role="group" aria-label={group.label}>
            <span>{group.label}</span>
            <div className="dizi-preview-buttons">
              {group.notes.map(({ midi: fingeringMidi, notation: fingeringNote }) => (
                <Button variant="unstyled" type="button" key={fingeringMidi} aria-pressed={fingeringMidi === previewMidi}
                  onClick={() => setPreviewMidi(fingeringMidi)}>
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
