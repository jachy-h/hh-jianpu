import type { Score } from '../types/index.js';
import { getMeasureTimeSignatures } from '../music.js';
import type { PlaybackMeasure } from './position.js';

/** 节拍器拍点，beat 为播放时间轴上的四分音符拍位置。 */
export interface MetronomeClick {
  readonly beat: number;
  readonly beatInMeasure: number;
  readonly beatsPerMeasure: number;
  readonly downbeat: boolean;
}

/** 按每个小节实际生效的拍号生成节拍器拍点，重音落在小节第一拍。 */
export function createMetronomeClicks(
  score: Score,
  playbackMeasures: readonly PlaybackMeasure[],
): MetronomeClick[] {
  const signatures = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const signatureByNumber = new Map(score.measures.map((measure, index) => [measure.number, signatures[index]]));
  return playbackMeasures.flatMap(measure => {
    const signature = signatureByNumber.get(measure.measureNumber);
    if (!signature) return [];
    const beatUnit = 4 / signature.beatValue;
    const clicks: MetronomeClick[] = [];
    for (let index = 0; index < signature.beats; index++) {
      const beat = measure.startBeat + index * beatUnit;
      if (beat >= measure.endBeat - 0.001) break;
      clicks.push({
        beat,
        beatInMeasure: index + 1,
        beatsPerMeasure: signature.beats,
        downbeat: index === 0,
      });
    }
    return clicks;
  });
}
