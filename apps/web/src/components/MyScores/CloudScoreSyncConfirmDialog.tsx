import React, { useCallback, useEffect, useRef, useState } from 'react';
import Modal from '../ui/Modal';
import { Button } from '../ui/shadcn';
import LoadingState from '../ui/LoadingState';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import {
  enableCloudScoreSync,
  previewCloudScoreEnable,
  type CloudScoreEnablePreview,
} from '../../services/cloudScoreSync';

interface CloudScoreSyncConfirmDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** 首次开启 / 重新开启云同步前的合并预览与上传选择弹窗。 */
const CloudScoreSyncConfirmDialog: React.FC<CloudScoreSyncConfirmDialogProps> = ({ open, onClose }) => {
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

  const handleConfirm = useCallback(async () => {
    if (!preview || enabling) return;
    setEnabling(true);
    setError(null);
    try {
      const excludeIds = preview.candidates
        .filter(candidate => !selectedIds.has(candidate.id))
        .map(candidate => candidate.id);
      await enableCloudScoreSync({ excludeIds });
      onClose();
    } catch {
      setError(copy.enableError);
    } finally {
      setEnabling(false);
    }
  }, [enabling, onClose, preview, selectedIds]);

  const busy = loading || enabling;
  const selectedCount = preview
    ? preview.candidates.filter(candidate => selectedIds.has(candidate.id)).length
    : 0;

  return (
    <Modal
      open={open}
      onClose={() => { if (!enabling) onClose(); }}
      labelledBy="cloud-score-confirm-title"
      describedBy="cloud-score-confirm-desc"
      className="max-w-lg"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col" aria-busy={busy}>
        <div className="overflow-y-auto p-5 sm:p-6">
          <h3 id="cloud-score-confirm-title" className="text-lg font-semibold text-ink">{copy.confirmTitle}</h3>
          <p id="cloud-score-confirm-desc" className="mt-2 text-sm leading-6 text-secondary">
            {copy.confirmDescription}
          </p>

          {loading && <LoadingState label={copy.loading} compact />}
          {error && (
            <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-error-soft px-3 py-2 text-sm text-error">
              <span>{error}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => { void loadPreview(); }}>
                {copy.retry}
              </Button>
            </div>
          )}

          {preview && !loading && (
            <div className="mt-4 space-y-3">
              <p className="text-xs leading-5 text-secondary">
                {copy.confirmCounts(preview.localCount, preview.cloudCount, preview.limit)}
              </p>
              <p data-cloud-preview-summary="" className="rounded-lg bg-canvas px-3 py-2 text-sm text-ink">
                {copy.confirmSummary(
                  preview.uploadCount,
                  preview.downloadCount,
                  preview.updateCount,
                  preview.conflictCount,
                  preview.cloudDeleteCount,
                )}
              </p>
              {preview.overLimit && (
                <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
                  {copy.confirmOverLimit(preview.used, preview.limit)}
                </p>
              )}
              {preview.invalidCount > 0 && (
                <p role="status" className="text-xs leading-5 text-warning">
                  {copy.confirmInvalidHint(preview.invalidCount)}
                </p>
              )}
              {preview.candidates.length === 0 ? (
                <p className="text-xs leading-5 text-secondary">{copy.confirmCandidatesEmpty}</p>
              ) : (
                <div className="rounded-lg border border-divider">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-3 py-2">
                    <p id="cloud-score-confirm-candidates" className="text-xs font-medium leading-5 text-secondary">
                      {preview.availableSlots > 0
                        ? copy.confirmCandidatesTitle(preview.candidates.length, preview.availableSlots)
                        : copy.confirmNoSlots}
                    </p>
                    <span className="text-xs tabular-nums text-secondary">
                      {copy.confirmSelectedCount(selectedCount, preview.candidates.length)}
                    </span>
                  </div>
                  <ul className="max-h-56 space-y-0 overflow-y-auto p-1" aria-labelledby="cloud-score-confirm-candidates">
                    {preview.candidates.map((candidate) => {
                      const checked = selectedIds.has(candidate.id);
                      return (
                        <li key={candidate.id}>
                          <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-control">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggle(candidate.id)}
                              disabled={enabling}
                            />
                            <span className="min-w-0 flex-1 truncate text-ink">{candidate.title}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-divider px-5 py-4 sm:px-6">
          <Button type="button" variant="outline" disabled={enabling} onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button
            type="button"
            variant="default"
            data-modal-autofocus={preview ? '' : undefined}
            disabled={!preview || loading || enabling}
            aria-busy={enabling}
            onClick={() => { void handleConfirm(); }}
          >
            {enabling ? copy.confirmEnabling : copy.confirmEnable}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default CloudScoreSyncConfirmDialog;
