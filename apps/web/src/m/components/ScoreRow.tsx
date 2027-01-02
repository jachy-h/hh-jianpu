import React from 'react';
import { Link } from 'react-router-dom';
import { cloudScoresText as cloudCopy, type CloudScoreItemStatus } from '../../cloudScoresConfig';
import type { MScoreEntry } from '../types';
import { M_CLOUD_SCORE_STATUS_TONE } from '../cloudScoreConfig';
import { Icon } from '../ui';
import { TonePill } from './Chrome';

export interface ScoreRowProps {
  readonly score: MScoreEntry;
  readonly mode?: 'listen' | 'practice';
  readonly compactMeta?: boolean;
  readonly to?: string;
  readonly cloudStatus?: CloudScoreItemStatus;
  readonly cloudStatusTitle?: string;
}

export const ScoreRow: React.FC<ScoreRowProps> = ({
  score, mode = 'listen', compactMeta = false, to, cloudStatus, cloudStatusTitle,
}) => {
  const metadata = score.score?.metadata;
  const keyLabel = metadata ? `1=${metadata.key}` : '!';
  const timeLabel = metadata ? `${metadata.timeSignature.beats}/${metadata.timeSignature.beatValue}` : '—';
  const bpm = metadata?.tempo ?? 0;
  const target = to ?? `/score/${score.id}${mode === 'practice' ? '?mode=practice' : ''}`;
  const metaParts = [
    score.artist,
    bpm ? `♩=${bpm}` : '',
  ].filter(Boolean);
  return (
    <div className="m-score-row">
      <Link to={target} className="m-score-row-main" aria-label={`打开《${score.title}》`}>
        <span className="m-score-badge" aria-hidden="true">
          <span>{keyLabel}</span>
          <span className="m-score-badge-time">{timeLabel}</span>
        </span>
        <span className="m-score-info">
          <span className="m-score-head">
            <span className="m-score-title">{score.title}</span>
            {!compactMeta && score.badge && <TonePill tone="blue">{score.badge}</TonePill>}
            {!compactMeta && !score.badge && score.difficulty && (
              <TonePill tone={score.difficulty === '零基础' || score.difficulty === '入门' ? 'mint' : 'default'}>
                {score.difficulty}
              </TonePill>
            )}
          </span>
          <span className="m-score-meta">
            <span className="m-score-meta-text">{metaParts.join(' · ')}</span>
            {cloudStatus && (
              <span className="m-score-cloud-status" title={cloudStatusTitle}>
                <TonePill tone={M_CLOUD_SCORE_STATUS_TONE[cloudStatus]}>
                  {cloudCopy.itemStatusShort[cloudStatus]}
                </TonePill>
              </span>
            )}
          </span>
        </span>
      </Link>
      {mode === 'practice' && (
        <span className="m-row-arrow" aria-hidden="true"><Icon name="chevron_right" /></span>
      )}
    </div>
  );
};
