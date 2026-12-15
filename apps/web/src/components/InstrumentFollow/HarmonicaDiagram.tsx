import type React from 'react';
import { getHarmonicaFingering } from '../../utils/harmonicaFingering';
import type { FollowPitch } from '../../utils/instrumentFollow';
import { JianpuNote } from './JianpuNote';

const HOLES = Array.from({ length: 12 }, (_, index) => index + 1);

interface HarmonicaDiagramProps {
  readonly note: FollowPitch | null;
  readonly playing: boolean;
}

export const HarmonicaDiagram: React.FC<HarmonicaDiagramProps> = ({ note, playing }) => {
  const fingering = note ? getHarmonicaFingering(note.midi) : null;
  return (
    <figure className="harmonica-instrument">
      <div className="harmonica-legend" aria-label="图例">
        <span data-breath="blow">吹</span><span data-breath="draw">吸</span><span data-slide="pressed">按推键</span>
      </div>
      <svg className="harmonica-graphic" viewBox="0 0 608 100" aria-hidden="true">
        <rect className="harmonica-shell" x="4" y="18" width="554" height="64" rx="32" />
        <path className="harmonica-divider" d="M184 19v62 M360 19v62" />
        {HOLES.map(hole => (
          <g key={hole} data-hole={hole} data-breath={fingering?.hole === hole ? fingering.breath : undefined}>
            <circle cx={30 + (hole - 1) * 44} cy="50" r="19" />
            <text x={30 + (hole - 1) * 44} y="50" dominantBaseline="central" textAnchor="middle">{hole}</text>
          </g>
        ))}
        <g className="harmonica-slide" data-slide={fingering?.slide ? 'pressed' : undefined}>
          <path d="M558 42h29v16h-29z" />
          <rect x="586" y="29" width="15" height="42" rx="7.5" />
        </g>
      </svg>
      <figcaption className="harmonica-cue">
        {note && fingering ? <><strong>{fingering.hole} 孔 {fingering.breath === 'blow' ? '吹' : '吸'}</strong>
          {' · '}<JianpuNote note={note.notation} />{fingering.slide ? ' · 按推键' : ' · 不按推键'}</>
          : note ? <><JianpuNote note={note.notation} /> 超出这把口琴的音域</> : playing ? '休止或无发声音符' : '播放后，跟着亮起的孔位练习。'}
      </figcaption>
    </figure>
  );
};
