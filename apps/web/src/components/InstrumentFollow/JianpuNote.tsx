import type { FC } from 'react';
import { followAccidental, followOctaveLabel, type FollowNotation } from '../../utils/instrumentFollow';

export const JianpuNote: FC<{ readonly note: FollowNotation }> = ({ note }) => {
  const accidental = followAccidental(note.accidental);
  const dots = '•'.repeat(Math.abs(note.octave));
  return (
    <span className="follow-jianpu" role="img" aria-label={`${followOctaveLabel(note.octave)} ${accidental}${note.pitch}`}>
      <span className="follow-jianpu-above" aria-hidden="true">{note.octave > 0 && dots}</span>
      <span className="follow-jianpu-digit" aria-hidden="true">{accidental && <sup>{accidental}</sup>}{note.pitch}</span>
      <span className="follow-jianpu-below" aria-hidden="true">{note.octave < 0 && dots}</span>
    </span>
  );
};
