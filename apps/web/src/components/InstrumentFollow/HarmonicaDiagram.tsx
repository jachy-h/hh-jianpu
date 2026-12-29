import type React from 'react';
import { getHarmonicaFingering, HOLE_TUNING, NATURAL_HOLES, naturalHole } from '../../utils/harmonicaFingering';
import type { FollowPitch } from '../../utils/instrumentFollow';
import { JianpuNote } from './JianpuNote';

const JIANPU_BY_SEMITONE = ['1', '#1', '2', '#2', '3', '4', '#4', '5', '#5', '6', '#6', '7'];
const ROWS = [
  { label: '吹', breath: 'blow' },
  { label: '吸', breath: 'draw' },
] as const;

interface HarmonicaDiagramProps {
  readonly chromatic?: boolean;
  readonly offset?: number;
  readonly note: FollowPitch | null;
  readonly playing: boolean;
  /** 覆盖图表标题；定调时不显示任何预设调。 */
  readonly caption?: string;
}

export const HarmonicaDiagram: React.FC<HarmonicaDiagramProps> = ({ note, playing, offset = 1, chromatic = false, caption }) => {
  const holes = chromatic ? HOLE_TUNING : NATURAL_HOLES;
  const fingering = note ? (chromatic ? getHarmonicaFingering : naturalHole)(note.midi) : null;
  const slide = fingering?.slide ?? false;
  return (
    <figure className="harmonica-instrument" data-natural={!chromatic} data-action={fingering?.breath}>
      <div className="harmonica-body">
        <table className="harmonica-chart">
          <caption>{caption ?? (chromatic ? 'C 调 · 十二孔半音阶口琴' : 'C 调 · 十二孔口琴')}</caption>
          <thead>
            <tr>
              <th scope="col">孔位</th>
              {holes.map((_, index) => <th key={index} scope="col" data-playing={!chromatic && fingering?.hole === index+1 ? true : undefined}>{index + 1}
                {!chromatic && <i className="natural-hole" data-active={fingering?.hole === index+1} aria-hidden="true"/>}
              </th>)}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(({ label, breath }, mode) => (
              <tr key={label} data-breath={breath}>
                <th scope="row">{label}</th>
                {holes.map((tuning, index) => {
                  const naturalMidi = tuning[mode];
                  const midi = tuning[mode + (slide ? 2 : 0)];
                  const raised = midi === naturalMidi + 1;
                  // 升号跟随原音的级数和八度，例如 B 升半音写作 #7。
                  const writtenMidi = raised ? naturalMidi : midi;
                  const digit = `${raised ? '#' : ''}${JIANPU_BY_SEMITONE[writtenMidi % 12]}`;
                  const octave = Math.floor((writtenMidi - 60 - offset * 12) / 12);
                  const active = fingering?.hole === index + 1 && fingering.breath === breath;
                  const pitchLabel = octave ? `${digit}，${octave < 0 ? '低' : '高'} ${Math.abs(octave)} 个八度` : digit;
                  return (
                    <td key={index}>
                      <span className="harmonica-note" data-slide={slide}
                        aria-current={active ? 'true' : undefined} aria-label={slide ? `按推键，${pitchLabel}` : pitchLabel}>
                        {octave !== 0 && (
                          <span className="harmonica-octave" data-position={octave < 0 ? 'below' : 'above'} aria-hidden="true">
                            {Array.from({ length: Math.abs(octave) }, (_, dot) => <i key={dot} />)}
                          </span>
                        )}
                        {digit}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {chromatic && <div className="harmonica-footer">
          <div className="harmonica-slide" data-pressed={slide}>
            推键 · {slide ? '按下' : '松开'}
          </div>
        </div>}
      </div>
      <figcaption className="harmonica-cue">
        {note && fingering ? <><strong>{fingering.hole} 孔 {fingering.breath === 'blow' ? '吹' : '吸'}</strong>
          {' · '}<JianpuNote note={note.notation} />{chromatic && (fingering.slide ? ' · 按推键' : ' · 不按推键')}</>
          : note ? <><JianpuNote note={note.notation} /> 没有对应的吹吸孔位</> : playing ? '休止或无发声音符' : '播放后，跟着亮起的孔位练习。'}
      </figcaption>
    </figure>
  );
};
