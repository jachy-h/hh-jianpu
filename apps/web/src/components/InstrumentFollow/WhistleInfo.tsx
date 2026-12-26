import type { FC } from 'react';
import { WHISTLE_TEXT } from '../../utils/instrumentFollowConfig';

interface WhistleInfoProps {
  /** 跟练时当前目标音高名。 */
  readonly targetPitch?: string | null;
  readonly hint?: string;
}

/** 口哨没有孔位/按键指法，用同一套说明替代指法图。 */
export const WhistleInfo: FC<WhistleInfoProps> = ({ targetPitch = null, hint = WHISTLE_TEXT.fingeringHint }) => (
  <div className="whistle-info">
    <strong>{WHISTLE_TEXT.noFingering}</strong>
    <p>{hint}</p>
    {targetPitch && (
      <p className="whistle-info-target">
        <span>{WHISTLE_TEXT.targetLabel}</span>
        <strong>{targetPitch}</strong>
      </p>
    )}
    <p className="whistle-info-note">{WHISTLE_TEXT.cardNote}</p>
  </div>
);
