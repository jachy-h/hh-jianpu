import React from 'react';
import { Link } from 'react-router-dom';
import type { MScoreEntry } from '../types';
import { Icon, IconButton } from '../ui';
import { TonePill } from './Chrome';

export interface ScoreRowProps {
  readonly score: MScoreEntry;
  readonly favorite: boolean;
  readonly onToggleFavorite?: (scoreId: string) => void;
  readonly mode?: 'listen' | 'practice';
  readonly compactMeta?: boolean;
}

export const ScoreRow: React.FC<ScoreRowProps> = ({
  score, favorite, onToggleFavorite, mode = 'listen', compactMeta = false,
}) => {
  const metadata = score.score?.metadata;
  const keyLabel = metadata ? `1=${metadata.key}` : '!';
  const timeLabel = metadata ? `${metadata.timeSignature.beats}/${metadata.timeSignature.beatValue}` : '—';
  const bpm = metadata?.tempo ?? 0;
  const warm = score.category === '民乐' || score.category === '古风';
  const mint = score.difficulty === '零基础';
  const target = `/score/${score.id}${mode === 'practice' ? '?mode=practice' : ''}`;
  return (
    <div className="m-score-row">
      <Link to={target} className="m-score-row-main" aria-label={`打开《${score.title}》`}>
        <span className={`m-score-badge ${warm ? 'is-warm' : mint ? 'is-mint' : ''}`}>
          <span>{keyLabel}</span>
          <span className="m-score-badge-time">{timeLabel}</span>
        </span>
        <span className="m-score-info">
          <span className="m-score-title">{score.title}</span>
          <span className="m-score-artist">
            {score.artist}{bpm ? ` · ♩=${bpm}` : ''}
          </span>
          {!compactMeta && (
            <span className="m-score-tags">
              <TonePill tone={score.difficulty === '零基础' || score.difficulty === '入门' ? 'mint' : 'default'}>{score.difficulty}</TonePill>
              {score.instruments.slice(0, 2).map(instrument => <TonePill key={instrument}>{instrument}</TonePill>)}
            </span>
          )}
        </span>
      </Link>
      {onToggleFavorite && (
        <IconButton
          icon={favorite ? 'favorite' : 'favorite_border'}
          label={favorite ? '取消收藏' : '收藏'}
          filled={favorite}
          active={favorite}
          aria-pressed={favorite}
          tone={favorite ? 'danger' : 'muted'}
          onClick={() => onToggleFavorite(score.id)}
        />
      )}
      {mode === 'practice' && (
        <span className="m-row-arrow" aria-hidden="true"><Icon name="chevron_right" /></span>
      )}
    </div>
  );
};
