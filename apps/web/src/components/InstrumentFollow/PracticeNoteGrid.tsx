import { Button } from '../ui/shadcn';
import type { FC } from 'react';
import { followAccidental, followOctaveLabel } from '../../utils/instrumentFollow';
import { getPracticeTileDeviation, PRACTICE_GRADE_LABELS, type PracticeGrade, type PracticeResults, type PracticeGroup } from '../../utils/instrumentPractice';
import { JianpuNote } from './JianpuNote';

const GRADE_MARKS: Record<PracticeGrade, string> = { accurate: '✓', detuned: '~', wrong: '×' };
const GRADES = ['accurate', 'detuned', 'wrong'] as const;

interface PracticeNoteGridProps {
  readonly groups: readonly PracticeGroup[];
  readonly activeMidi: number;
  readonly results: PracticeResults;
  readonly onSelect: (midi: number) => void;
}

export const PracticeNoteGrid: FC<PracticeNoteGridProps> = ({ groups, activeMidi, results, onSelect }) => (
  <section className="instrument-stage follow-note-grid" aria-labelledby="follow-note-grid-title">
    <div className="follow-note-grid-header">
      <div>
        <h2 id="follow-note-grid-title">选择练习音</h2>
        <p className="follow-note-scale-key">左低 · 右高 · 音分</p>
      </div>
      <ul className="follow-note-legend" aria-label="成绩图例">
        {GRADES.map(grade => (
          <li key={grade} data-grade={grade}><span aria-hidden="true">{GRADE_MARKS[grade]}</span> {PRACTICE_GRADE_LABELS[grade]}</li>
        ))}
      </ul>
    </div>
    {groups.map(group => (
      <div className="follow-note-register" role="group" aria-label={group.label} key={group.label}>
        <div>
          <h3>{group.label}</h3>
          {group.extended && <p>可达高音随箫型和吹奏条件变化。</p>}
        </div>
        <div className="follow-note-buttons">
          {group.notes.map(({ midi, notation }) => {
            const result = results[midi];
            const grade = result?.grade;
            const deviation = result ? getPracticeTileDeviation(result.cents) : null;
            const status = grade && deviation ? `${PRACTICE_GRADE_LABELS[grade]}，${deviation.label}` : '未判定';
            const name = `${followOctaveLabel(notation.octave)} ${followAccidental(notation.accidental)}${notation.pitch}`;
            return (
              <Button variant="unstyled" size={null} type="button" key={midi} aria-pressed={midi === activeMidi} data-grade={grade}
                aria-label={`${name} · ${status}`}
                onClick={() => onSelect(midi)}>
                <JianpuNote note={notation} />
                {deviation && <span className="follow-note-deviation" aria-hidden="true">
                  <span className="follow-note-scale">
                    <span className="follow-note-indicator" data-overflow={deviation.overflow}
                      style={{ left: `${deviation.position}%` }} />
                  </span>
                  <span className="follow-note-cents">{deviation.value}</span>
                </span>}
                {grade && <span className="follow-note-mark" aria-hidden="true">{GRADE_MARKS[grade]}</span>}
              </Button>
            );
          })}
        </div>
      </div>
    ))}
  </section>
);
