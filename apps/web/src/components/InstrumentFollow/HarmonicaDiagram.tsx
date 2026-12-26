import type React from 'react';
import { getHarmonicaFingering, HOLE_TUNING } from '../../utils/harmonicaFingering';
import type { FollowPitch } from '../../utils/instrumentFollow';
import { JianpuNote } from './JianpuNote';

const JIANPU_BY_SEMITONE = ['1', '#1', '2', '#2', '3', '4', '#4', '5', '#5', '6', '#6', '7'];
const MIDDLE_REGISTER_C = 72;
const ROWS = [
  { label: '吹', breath: 'blow' },
  { label: '吸', breath: 'draw' },
] as const;

interface HarmonicaDiagramProps {
  readonly note: FollowPitch | null;
  readonly playing: boolean;
  /** 覆盖图表标题；定调时不显示任何预设调。 */
  readonly caption?: string;
}

export const HarmonicaDiagram: React.FC<HarmonicaDiagramProps> = ({ note, playing, caption = 'C 调 · 十二孔半音阶口琴' }) => {
  const fingering = note ? getHarmonicaFingering(note.midi) : null;
  const slide = fingering?.slide ?? false;
  return (
    <figure className="harmonica-instrument">
      <div className="harmonica-body">
        <table className="harmonica-chart">
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">孔位</th>
              {HOLE_TUNING.map((_, index) => <th key={index} scope="col">{index + 1}</th>)}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(({ label, breath }, mode) => (
              <tr key={label} data-breath={breath}>
                <th scope="row">{label}</th>
                {HOLE_TUNING.map((tuning, index) => {
                  const naturalMidi = tuning[mode];
                  const midi = tuning[mode + (slide ? 2 : 0)];
                  const raised = midi === naturalMidi + 1;
                  // 升号跟随原音的级数和八度，例如 B 升半音写作 #7。
                  const writtenMidi = raised ? naturalMidi : midi;
                  const digit = `${raised ? '#' : ''}${JIANPU_BY_SEMITONE[writtenMidi % 12]}`;
                  const octave = Math.floor((writtenMidi - MIDDLE_REGISTER_C) / 12);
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
        <div className="harmonica-footer">
          <div className="harmonica-slide" data-pressed={slide}>
            推键 · {slide ? '按下' : '松开'}
          </div>
        </div>
      </div>
      <figcaption className="harmonica-cue">
        {note && fingering ? <><strong>{fingering.hole} 孔 {fingering.breath === 'blow' ? '吹' : '吸'}</strong>
          {' · '}<JianpuNote note={note.notation} />{fingering.slide ? ' · 按推键' : ' · 不按推键'}</>
          : note ? <><JianpuNote note={note.notation} /> 超出这把口琴的音域</> : playing ? '休止或无发声音符' : '播放后，跟着亮起的孔位练习。'}
      </figcaption>
    </figure>
  );
};
