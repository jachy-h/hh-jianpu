import React, { useCallback, useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import ButtonTip from '../ui/ButtonTip';
import {
  communityConfigured,
  getCommunityPracticeSharing,
} from '../../services/communityScores';
import {
  cachePracticeSharingEnabled,
  isPracticeSharingCachedEnabled,
  updateCommunityPracticeSharing,
} from '../../services/practiceSharing';
import {
  confirmPersonalPracticeMerge,
  dismissPersonalPracticeMerge,
  type PersonalPracticeMergePreview,
} from '../../services/practicePersonal';
import {
  communityText as copy,
  formatPersonalPracticeMergeSummary,
  formatPersonalPracticeMergeTarget,
} from '../../communityScoresConfig';

interface PracticeMergeDialogProps {
  readonly accountId: string;
  readonly preview: PersonalPracticeMergePreview;
  readonly nickname?: string;
  readonly onSharingChanged?: () => void;
  readonly onClose: () => void;
}

/** 未归属本机练习历史的合并确认弹窗：说明目标账号、公开影响与旧版限制。 */
const PracticeMergeDialog: React.FC<PracticeMergeDialogProps> = ({
  accountId, preview, nickname = '', onSharingChanged, onClose,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sharingEnabled, setSharingEnabled] = useState<boolean | null>(() => (
    communityConfigured ? isPracticeSharingCachedEnabled() : null
  ));
  const [sharingBusy, setSharingBusy] = useState(false);
  const [sharingError, setSharingError] = useState('');
  const [sharingMessage, setSharingMessage] = useState('');

  useEffect(() => {
    if (!communityConfigured) return;
    let active = true;
    void getCommunityPracticeSharing().then((value) => {
      if (!active) return;
      setSharingEnabled(value.enabled);
      cachePracticeSharingEnabled(value.enabled);
    }).catch(() => {
      // 读取开关失败时保留缓存值；用户仍可只合并为个人记录。
    });
    return () => { active = false; };
  }, [accountId]);

  const handleDisableSharing = useCallback(() => {
    if (sharingBusy || busy) return;
    setSharingBusy(true);
    setSharingError('');
    setSharingMessage('');
    void updateCommunityPracticeSharing(false).then((value) => {
      setSharingEnabled(value.enabled);
      setSharingMessage(copy.mergeDialogSharingDisabledDone);
      onSharingChanged?.();
    }).catch(() => {
      setSharingError(copy.mergeDialogDisableSharingError);
    }).finally(() => {
      setSharingBusy(false);
    });
  }, [busy, onSharingChanged, sharingBusy]);

  const handleConfirm = useCallback(() => {
    if (busy || sharingBusy) return;
    setBusy(true);
    setError('');
    void confirmPersonalPracticeMerge(accountId, preview).then(() => {
      onClose();
    }).catch((failure: unknown) => {
      setError(failure instanceof Error && failure.message ? failure.message : copy.personalPracticeMergeError);
    }).finally(() => {
      setBusy(false);
    });
  }, [accountId, busy, onClose, preview, sharingBusy]);

  const handleSkip = useCallback(() => {
    if (busy || sharingBusy) return;
    void dismissPersonalPracticeMerge(accountId).catch(() => undefined).finally(onClose);
  }, [accountId, busy, onClose, sharingBusy]);

  const interactionBusy = busy || sharingBusy;

  return (
    <Modal
      open
      onClose={handleSkip}
      labelledBy="practice-merge-title"
      describedBy="practice-merge-description"
      className="max-w-md"
      closeOnBackdrop={!interactionBusy}
    >
      <div className="space-y-4 overflow-y-auto p-5" aria-busy={interactionBusy}>
        <div>
          <h2 id="practice-merge-title" className="text-lg font-semibold">{copy.mergeDialogTitle}</h2>
          <p id="practice-merge-description" className="mt-1 text-sm leading-6 text-secondary">
            {formatPersonalPracticeMergeTarget(nickname)}
          </p>
        </div>
        <div className="space-y-1 rounded-lg border border-divider bg-canvas px-3 py-2 text-sm">
          <p className="font-medium text-ink">
            {formatPersonalPracticeMergeSummary(
              preview.startDate,
              preview.endDate,
              preview.activeDays,
              preview.totalCount,
            )}
          </p>
          <p className="text-xs text-secondary">
            {preview.sessionCount} 条新会话{preview.legacyCount > 0 ? `，旧版每日记录 ${preview.legacyCount} 遍` : ''}
          </p>
        </div>
        <p className="text-xs leading-5 text-secondary">{copy.mergeDialogScopeNotice}</p>
        {preview.legacyCount > 0 && (
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
            {copy.mergeDialogLegacyNotice}
          </p>
        )}
        <div className="space-y-2 rounded-lg border border-divider bg-score-paper px-3 py-3 text-xs leading-5">
          <p className="text-secondary">
            {sharingEnabled === null
              ? copy.mergeDialogSharingUnknown
              : sharingEnabled
                ? copy.mergeDialogSharingEnabled
                : copy.mergeDialogSharingDisabled}
          </p>
          {sharingEnabled && (
            <ButtonTip
              type="button"
              size="sm"
              variant="secondary"
              disabled={interactionBusy}
              tipContent={copy.mergeDialogDisableSharing}
              onClick={handleDisableSharing}
            >
              {sharingBusy ? copy.mergeDialogDisablingSharing : copy.mergeDialogDisableSharing}
            </ButtonTip>
          )}
          {sharingMessage && <p role="status" className="text-secondary">{sharingMessage}</p>}
          {sharingError && <p role="alert" className="text-error">{sharingError}</p>}
        </div>
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <ButtonTip
            type="button"
            disabled={interactionBusy}
            tipContent={copy.mergeDialogSkip}
            onClick={handleSkip}
          >
            {copy.mergeDialogSkip}
          </ButtonTip>
          <ButtonTip
            type="button"
            variant="primary"
            disabled={interactionBusy}
            tipContent={copy.mergeDialogConfirm}
            onClick={handleConfirm}
          >
            {busy ? copy.mergeDialogConfirming : copy.mergeDialogConfirm}
          </ButtonTip>
        </div>
      </div>
    </Modal>
  );
};

export default PracticeMergeDialog;
