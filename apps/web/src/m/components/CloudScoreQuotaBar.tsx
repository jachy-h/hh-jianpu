import React from 'react';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import { cloudScoreQuotaPercent } from '../cloudScoreConfig';

interface CloudScoreQuotaBarProps {
  readonly used: number;
  readonly limit: number;
  readonly overLimit: boolean;
}

/** M 站云同步额度进度条。 */
export const CloudScoreQuotaBar: React.FC<CloudScoreQuotaBarProps> = ({ used, limit, overLimit }) => {
  const percent = cloudScoreQuotaPercent(used, limit);
  return (
    <div
      className={`m-progress-track m-cloud-quota-track${overLimit ? ' is-warning' : ''}`}
      role="progressbar"
      aria-label={copy.quotaAriaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      aria-valuetext={copy.quota(used, limit)}
    >
      <span style={{ width: `${percent}%` }} />
    </div>
  );
};
