import React from 'react';

interface PracticeHistoryAudioProps {
  readonly audioRef: React.RefObject<HTMLAudioElement>;
  readonly onPlay: () => void;
  readonly onTimeUpdate: (currentSec: number) => void;
  readonly onEnded: () => void;
}

/** 练习记录试听共用的隐藏音频元素。 */
export const PracticeHistoryAudio: React.FC<PracticeHistoryAudioProps> = ({
  audioRef, onPlay, onTimeUpdate, onEnded,
}) => (
  <audio
    ref={audioRef}
    preload="metadata"
    onPlay={onPlay}
    onTimeUpdate={event => onTimeUpdate(event.currentTarget.currentTime)}
    onEnded={onEnded}
    className="hidden"
  />
);

export default PracticeHistoryAudio;
