import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import {
  enableCloudScoreSync,
  getCloudScoreSyncState,
  previewCloudScoreEnable,
  type CloudScoreEnablePreview,
} from '../../services/cloudScoreSync';
import {
  buildCloudPreviewView,
  getCloudEnableFeedback,
  resolveCloudScoreExcludeIds,
  toggleCloudPreviewSelection,
} from '../../services/cloudScoreSyncPresentation';
import { M_CLOUD_SCORE_COPY } from '../cloudScoreConfig';
import { useMStore } from '../store';
import { Button, Sheet, Spinner } from '../ui';

export interface CloudScoreEnablePreviewBodyProps {
  readonly preview: CloudScoreEnablePreview;
  readonly selectedIds: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
  readonly disabled?: boolean;
}

/** 开启云同步前的合并预览与上传选择列表（独立导出便于测试）。 */
export const CloudScoreEnablePreviewBody: React.FC<CloudScoreEnablePreviewBodyProps> = ({
  preview, selectedIds, onToggle, disabled = false,
}) => {
  const view = buildCloudPreviewView(preview, selectedIds);
  return (
    <div className="m-cloud-preview">
      <p className="m-cloud-counts">
        {copy.confirmCounts(preview.localCount, preview.cloudCount, preview.limit)}
      </p>
      <div data-cloud-preview-summary="" className="m-cloud-metrics">
        {view.metrics.map(metric => (
          <div key={metric.key} className="m-cloud-metric" data-cloud-preview-metric={metric.key}>
            <span className="m-cloud-metric-label">{metric.label}</span>
            <strong className={`m-cloud-metric-value${metric.attention ? ' is-attention' : ''}`}>
              {metric.count}
            </strong>
          </div>
        ))}
      </div>
      {preview.overLimit && (
        <p role="status" className="m-cloud-banner m-cloud-banner--warning">
          {copy.confirmOverLimit(preview.used, preview.limit)}
        </p>
      )}
      {preview.conflictCount > 0 && (
        <p role="status" className="m-cloud-banner m-cloud-banner--warning">
          {copy.confirmConflictHint(preview.conflictCount)}
        </p>
      )}
      {preview.cloudDeleteCount > 0 && (
        <p role="status" className="m-cloud-banner m-cloud-banner--warning">
          {copy.confirmCloudDeleteHint(preview.cloudDeleteCount)}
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
            <span>{copy.confirmSelectedCount(view.selectedCount, preview.candidates.length)}</span>
            {view.unselectedCount > 0 && (
              <span>{copy.confirmRemainingLocal(view.unselectedCount)}</span>
            )}
          </div>
          <ul
            className="m-cloud-candidate-list"
            aria-label={preview.availableSlots > 0
              ? copy.confirmCandidatesTitle(preview.candidates.length, preview.availableSlots)
              : copy.confirmNoSlots}
          >
            {preview.candidates.map((candidate) => {
              const checked = selectedIds.has(candidate.id);
              const atCap = !checked && view.selectedCount >= preview.availableSlots;
              const rowDisabled = disabled || atCap || (preview.availableSlots <= 0 && !checked);
              return (
                <li key={candidate.id}>
                  <label className={`m-cloud-check-row${rowDisabled ? ' is-disabled' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggle(candidate.id)}
                      disabled={rowDisabled}
                    />
                    <span className="m-cloud-check-title">{candidate.title || '未命名曲谱'}</span>
                    {preview.availableSlots <= 0 && (
                      <span className="m-cloud-candidate-local">{copy.confirmCandidateLocalOnly}</span>
                    )}
                  </label>
                </li>
              );
            })}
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

  const slots = preview?.availableSlots ?? 0;

  const handleToggle = useCallback((id: string) => {
    if (enabling) return;
    setSelectedIds(current => toggleCloudPreviewSelection(current, id, slots));
  }, [enabling, slots]);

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
      notify(getCloudEnableFeedback(getCloudScoreSyncState()));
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
        <p className="m-cloud-sheet-desc">{copy.manageDescription}</p>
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
            disabled={enabling}
          />
        )}
      </div>
    </Sheet>
  );
};

export default CloudScoreSyncConfirmSheet;
