import type { RecordingScore } from '../../../services/recordingScore';
import type { RecordingResultPoint } from '../recordingResultHistory';
import type { ResultHiddenParts } from '../recordingResultPreference';

export interface RecordingResultTemplateProps {
  readonly title: string;
  readonly createdAt: number;
  readonly score: RecordingScore;
  readonly points: readonly RecordingResultPoint[];
  readonly quote: readonly [string, string];
  readonly hidden?: ResultHiddenParts;
}
