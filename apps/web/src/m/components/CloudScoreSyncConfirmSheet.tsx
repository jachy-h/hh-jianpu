import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import {
  enableCloudScoreSync,
  getCloudScoreSyncState,
  previewCloudScoreEnable,
  type CloudScoreEnablePreview,
} from '../../services/cloudScoreSync';
import {
  M_CLOUD_SCORE_COPY,
  getMCloudEnableToast,
  isMCloudSyncSettled,
  resolveCloudScoreExcludeIds,
} from '../cloudScoreConfig';
import { useMStore } from '../store';
import { Button, Sheet, Spinner } from '../ui';

export interface CloudScoreEnablePreviewBodyProps {
  readonly preview: CloudScoreEnablePreview;
  readonly selectedIds: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
}

/** 开启云同步前的合并预览与上传选择列表（独立导出便于测试）。 */
export const CloudScoreEnablePreviewBody: React.FC<CloudScoreEnablePreviewBodyProps> = ({
  preview, selectedIds, onToggle,
}) => {
  const selectedCount = preview.candidates.filter(candidate => selectedIds.has(candidate.id)).length;
  return (
    <div className="m-cloud-preview">
      <p className="m-cloud-counts">
        {copy.confirmCounts(preview.localCount, preview.cloudCount, preview.limit)}
      </p>
      <p data-cloud-preview-summary="" className="m-cloud-summary-box">
        {copy.confirmSummary(
          preview.uploadCount,
          preview.downloadCount,
          preview.updateCount,
          preview.conflictCount,
          preview.cloudDeleteCount,
        )}
      </p>
      {preview.overLimit && (
        <p role="status" className="m-cloud-banner m-cloud-banner--warning">
          {copy.confirmOverLimit(preview.used, preview.limit)}
        </p>
      )}
      {preview.invalidCount > 0 && (
        <p role="status" className="m-cloud-banner m-cloud-banner--warning">
          {copy.confirmInvalidHint(preview.invalidCount)}
        </p>
      )}
      {preview.candidates.length === 0 ? (
        <p className="m-cloud-empty">{copy.confirmCandidatesEmpty}</p>
      ) : (
        <div className="m-cloud-candidates">
          <div className="m-cloud-candidates-head">
            <p>
              {preview.availableSlots > 0
                ? copy.confirmCandidatesTitle(preview.candidates.length, preview.availableSlots)
                : copy.confirmNoSlots}
            </p>
            <span>{copy.confirmSelectedCount(selectedCount, preview.candidates.length)}</span>
          </div>
          <ul className="m-cloud-candidate-list" aria-label={copy.confirmCandidatesTitle(preview.candidates.length, preview.availableSlots)}>
            {preview.candidates.map(candidate => (
              <li key={candidate.id}>
                <label className="m-cloud-check-row">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(candidate.id)}
                    onChange={() => onToggle(candidate.id)}
                  />
                  <span className="m-cloud-check-title">{candidate.title || '未命名曲谱'}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

interface CloudScoreSyncConfirmSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** 首次开启 / 重新开启云同步前的合并预览与上传选择抽屉。 */
export const CloudScoreSyncConfirmSheet: React.FC<CloudScoreSyncConfirmSheetProps> = ({ open, onClose }) => {
  const notify = useMStore(state => state.notify);
  const [preview, setPreview] = useState<CloudScoreEnablePreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadPreview = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await previewCloudScoreEnable();
      if (request !== requestRef.current) return;
      setPreview(result);
      setSelectedIds(new Set(result.defaultSelectedIds));
    } catch {
      if (request !== requestRef.current) return;
      setPreview(null);
      setError(copy.loadingPreviewError);
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      requestRef.current += 1;
      setPreview(null);
      setSelectedIds(new Set());
      setLoading(false);
      setEnabling(false);
      setError(null);
      return;
    }
    void loadPreview();
  }, [open, loadPreview]);

  const handleToggle = useCallback((id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleClose = useCallback(() => {
    if (enabling) return;
    onClose();
  }, [enabling, onClose]);

  const handleConfirm = useCallback(async () => {
    if (!preview || enabling) return;
    setEnabling(true);
    setError(null);
    try {
      await enableCloudScoreSync({
        excludeIds: resolveCloudScoreExcludeIds(preview.candidates, selectedIds),
      });
      const settled = isMCloudSyncSettled(getCloudScoreSyncState());
      notify(getMCloudEnableToast(settled));
      onClose();
    } catch {
      setError(copy.enableError);
    } finally {
      setEnabling(false);
    }
  }, [enabling, notify, onClose, preview, selectedIds]);

  const busy = loading || enabling;

  return (
    <Sheet
      open={open}
      onOpenChange={next => { if (!next && !enabling) onClose(); }}
      title={copy.confirmTitle}
      footer={(
        <div className="m-sheet-actions m-cloud-sheet-actions">
          <Button variant="secondary" block disabled={enabling} onClick={handleClose}>
            {copy.cancel}
          </Button>
          <Button
            variant="primary"
            block
            disabled={!preview || busy}
            aria-busy={enabling}
            onClick={() => { void handleConfirm(); }}
          >
            {enabling ? copy.confirmEnabling : copy.confirmEnable}
          </Button>
        </div>
      )}
    >
      <div className="m-cloud-sheet" aria-busy={busy}>
        <p className="m-cloud-sheet-desc">{M_CLOUD_SCORE_COPY.confirmDescription}</p>
        {loading && <Spinner label={copy.loading} />}
        {error && (
          <div role="alert" className="m-cloud-banner m-cloud-banner--error">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={() => { void loadPreview(); }}>
              {copy.retry}
            </Button>
          </div>
        )}
        {preview && !loading && (
          <CloudScoreEnablePreviewBody
            preview={preview}
            selectedIds={selectedIds}
            onToggle={handleToggle}
          />
        )}
      </div>
    </Sheet>
  );
};

export default CloudScoreSyncConfirmSheet;
