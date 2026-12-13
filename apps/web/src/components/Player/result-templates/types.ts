import type { RecordingScore } from '../../../services/recordingScore';
import type { RecordingResultPoint } from '../recordingResultHistory';

export interface RecordingResultTemplateProps {
  readonly title: string;
  readonly createdAt: number;
  readonly score: RecordingScore;
  readonly points: readonly RecordingResultPoint[];
  readonly quote: readonly [string, string];
}
