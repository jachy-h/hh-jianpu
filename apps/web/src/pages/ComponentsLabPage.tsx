import { AnimatePresence } from 'motion/react';
import { LabHeader } from '../components/Labs/LabHeader';
import { Button } from '../components/ui/shadcn';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ButtonTip,
  Modal,
  Receipt,
  ReceiptPopover,
  ReceiptRows,
  Select,
  Tag,
  TagInput,
  TextTip,
  Tooltip,
} from '../components/ui';
import LoadingDialog from '../components/ui/LoadingDialog';
import LoadingState from '../components/ui/LoadingState';
import {
  COMPONENTS_LAB_BUTTON_SIZES,
  COMPONENTS_LAB_BUTTON_VARIANTS,
  COMPONENTS_LAB_COPY,
  COMPONENTS_LAB_SELECT_OPTIONS,
  COMPONENTS_LAB_TAG_INITIAL,
  COMPONENTS_LAB_TAG_MATCHES,
  COMPONENTS_LAB_TAG_MAX_LENGTH,
  COMPONENTS_LAB_TAG_MAX_TAGS,
  COMPONENTS_LAB_TAG_SUGGESTIONS,
  COMPONENTS_LAB_TOOLTIP_PLACEMENTS,
  type ComponentsLayoutOption,
} from '../features/components-lab/config';
import './labs.css';
import './components-lab.css';

const copy = COMPONENTS_LAB_COPY;
const sections = copy.sections;

const ComponentsLabPage: React.FC = () => {
  const dialogTitleId = useId();
  const overlayTitleId = useId();
  const loadingTimerRef = useRef<number | null>(null);
  const [selectedLayout, setSelectedLayout] = useState<ComponentsLayoutOption>('natural');
  const [darkLayout, setDarkLayout] = useState<ComponentsLayoutOption>('natural');
  const [tags, setTags] = useState<string[]>([...COMPONENTS_LAB_TAG_INITIAL]);
  const [tagDraft, setTagDraft] = useState('');
  const [demoTags, setDemoTags] = useState<string[]>([copy.sections.tag.removable]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [loadingOverlay, setLoadingOverlay] = useState(false);
  const [loadingDialogOpen, setLoadingDialogOpen] = useState(false);
  const [lastAction, setLastAction] = useState<string>(copy.initialAction);

  useEffect(() => () => {
    if (loadingTimerRef.current !== null) window.clearTimeout(loadingTimerRef.current);
  }, []);

  const recordAction = useCallback((action: string) => {
    setLastAction(action);
  }, []);

  const handleConfirmDialog = useCallback(() => {
    setDialogOpen(false);
    recordAction(`已确认「${sections.modal.dialog.title}」`);
  }, [recordAction]);

  const handleCloseOverlay = useCallback(() => {
    setOverlayOpen(false);
    recordAction(`已关闭「${sections.modal.overlay.title}」`);
  }, [recordAction]);

  const handleRemoveDemoTag = useCallback((tag: string) => {
    setDemoTags(current => current.filter(item => item !== tag));
    recordAction(`已移除标签「${tag}」`);
  }, [recordAction]);

  const handleAddDemoTag = useCallback((tag: string) => {
    setDemoTags(current => (current.includes(tag) ? current : [...current, tag]));
    recordAction(`已添加标签「${tag}」`);
  }, [recordAction]);

  const handlePreviewLoadingOverlay = useCallback(() => {
    setLoadingOverlay(true);
    if (loadingTimerRef.current !== null) window.clearTimeout(loadingTimerRef.current);
    loadingTimerRef.current = window.setTimeout(() => {
      loadingTimerRef.current = null;
      setLoadingOverlay(false);
    }, 1400);
  }, []);

  const handleTagsChange = useCallback((nextTags: string[]) => {
    setTags(nextTags);
    recordAction(nextTags.length ? `当前标签：${nextTags.join('、')}` : '当前无标签');
  }, [recordAction]);

  const trimmedDraft = tagDraft.trim();
  const tagMatches = trimmedDraft
    ? COMPONENTS_LAB_TAG_MATCHES.filter(tag => tag.includes(trimmedDraft))
    : COMPONENTS_LAB_TAG_MATCHES;
  const selectedLayoutLabel = COMPONENTS_LAB_SELECT_OPTIONS.find(option => option.value === selectedLayout)?.label
    ?? '未选择';
  const receiptPreview = (
    <Receipt
      title={sections.receipt.sampleTitle}
      meta={sections.receipt.sampleMeta}
      footer={(
        <>
          <span className="hh-receipt-label">{sections.receipt.sampleFooterLabel}</span>
          <time>{sections.receipt.sampleFooterTime}</time>
          <span>{sections.receipt.sampleFooterSuffix}</span>
        </>
      )}
    >
      <p className="hh-receipt-names">{sections.receipt.sampleNames}</p>
    </Receipt>
  );

  return (
    <main className="lab-shell components-lab">
      <LabHeader title={copy.heading} description={copy.intro} />

      <section className="components-lab-section" id="tooltip">
        <div className="components-lab-heading">
          <h2>{sections.tooltip.title}</h2>
          <span>{sections.tooltip.caption}</span>
        </div>
        <p className="components-lab-description">{sections.tooltip.description}</p>
        <div className="components-lab-card">
          <div className="components-lab-row">
            {COMPONENTS_LAB_TOOLTIP_PLACEMENTS.map(sample => (
              <Tooltip
                key={sample.placement}
                content={`${sample.label}：统一悬浮提示`}
                placement={sample.placement}
              >
                <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control" onClick={() => recordAction(`悬停查看${sample.label}`)}>
                  {sample.label}
                </Button>
              </Tooltip>
            ))}
          </div>
          <div className="components-lab-row">
            <Tooltip trigger="click" content={sections.tooltip.clickContent}>
              <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control">
                {sections.tooltip.clickLabel}
              </Button>
            </Tooltip>
            <Tooltip
              interactive
              content={(
                <span className="components-lab-tooltip-content">
                  <span>{sections.tooltip.interactiveContent}</span>
                  <Button variant="unstyled" size={null} type="button" onClick={() => recordAction('在可移入气泡中点击了操作')}>
                    记录一次操作
                  </Button>
                </span>
              )}
            >
              <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control">
                {sections.tooltip.interactiveLabel}
              </Button>
            </Tooltip>
            <span className="components-lab-dark-chip">
              <Tooltip tone="light" content={sections.tooltip.lightContent}>
                <Button variant="unstyled" size={null} type="button" className="components-lab-dark-button">
                  {sections.tooltip.lightLabel}
                </Button>
              </Tooltip>
            </span>
          </div>
        </div>
      </section>

      <section className="components-lab-section" id="button-tip">
        <div className="components-lab-heading">
          <h2>{sections.buttonTip.title}</h2>
          <span>{sections.buttonTip.caption}</span>
        </div>
        <p className="components-lab-description">{sections.buttonTip.description}</p>
        <div className="components-lab-card">
          <div className="components-lab-row">
            {COMPONENTS_LAB_BUTTON_VARIANTS.map(sample => (
              <ButtonTip
                key={sample.variant}
                tipContent={sample.tip}
                variant={sample.variant}
                onClick={() => recordAction(`点击了「${sample.label}」`)}
              >
                {sample.label}
              </ButtonTip>
            ))}
            <ButtonTip tipContent="禁用时不会显示提示" variant="secondary" disabled>
              禁用
            </ButtonTip>
          </div>
          <div className="components-lab-row">
            {COMPONENTS_LAB_BUTTON_SIZES.map(sample => (
              <ButtonTip
                key={sample.size}
                tipContent={`${sample.label} ButtonTip`}
                variant="secondary"
                size={sample.size}
                onClick={() => recordAction(`点击了${sample.label}`)}
              >
                {sample.label}
              </ButtonTip>
            ))}
            <TextTip tipContent={sections.buttonTip.textTipContent} className="components-lab-text-tip">
              TextTip 悬浮文字
            </TextTip>
          </div>
        </div>
      </section>

      <section className="components-lab-section" id="modal">
        <div className="components-lab-heading">
          <h2>{sections.modal.title}</h2>
          <span>{sections.modal.caption}</span>
        </div>
        <p className="components-lab-description">{sections.modal.description}</p>
        <div className="components-lab-card">
          <div className="components-lab-row">
            <Button variant="default" size={null} type="button" className="components-lab-button primary-action" onClick={() => setDialogOpen(true)}>
              {sections.modal.dialog.openLabel}
            </Button>
            <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control" onClick={() => setOverlayOpen(true)}>
              {sections.modal.overlay.openLabel}
            </Button>
          </div>
        </div>
      </section>

      <section className="components-lab-section" id="select">
        <div className="components-lab-heading">
          <h2>{sections.select.title}</h2>
          <span>{sections.select.caption}</span>
        </div>
        <p className="components-lab-description">{sections.select.description}</p>
        <div className="components-lab-card">
          <div className="components-lab-row">
            <div className="components-lab-field">
              <span>{sections.select.lightLabel}</span>
              <Select<ComponentsLayoutOption>
                ariaLabel={sections.select.lightLabel}
                value={selectedLayout}
                options={COMPONENTS_LAB_SELECT_OPTIONS}
                onChange={value => {
                  setSelectedLayout(value);
                  recordAction(`选择了「${COMPONENTS_LAB_SELECT_OPTIONS.find(option => option.value === value)?.label ?? value}」`);
                }}
              />
            </div>
            <div className="components-lab-dark-chip components-lab-field">
              <span>{sections.select.darkLabel}</span>
              <Select<ComponentsLayoutOption>
                ariaLabel={sections.select.darkLabel}
                tone="dark"
                size="sm"
                value={darkLayout}
                options={COMPONENTS_LAB_SELECT_OPTIONS}
                onChange={value => {
                  setDarkLayout(value);
                  recordAction(`深色下拉选择了「${COMPONENTS_LAB_SELECT_OPTIONS.find(option => option.value === value)?.label ?? value}」`);
                }}
              />
            </div>
            <output className="components-lab-value">
              {sections.select.valuePrefix}：<strong>{selectedLayoutLabel}</strong>
            </output>
          </div>
        </div>
      </section>

      <section className="components-lab-section" id="tag">
        <div className="components-lab-heading">
          <h2>{sections.tag.title}</h2>
          <span>{sections.tag.caption}</span>
        </div>
        <p className="components-lab-description">{sections.tag.description}</p>
        <div className="components-lab-card">
          <div className="components-lab-row">
            {demoTags.map(tag => (
              <Tag
                key={tag}
                tag={tag}
                onRemove={() => handleRemoveDemoTag(tag)}
                removeLabel={sections.tagInput.removeLabel(tag)}
              />
            ))}
            <Tag
              tag={sections.tag.addable}
              tone="add"
              ariaLabel={sections.tagInput.addLabel(sections.tag.addable)}
              onClick={() => handleAddDemoTag(sections.tag.addable)}
            />
            <Tag tag={sections.tag.disabled} tone="add" disabled />
          </div>
        </div>
      </section>

      <section className="components-lab-section" id="tag-input">
        <div className="components-lab-heading">
          <h2>{sections.tagInput.title}</h2>
          <span>{sections.tagInput.caption}</span>
        </div>
        <p className="components-lab-description">{sections.tagInput.description}</p>
        <div className="components-lab-card components-lab-card--form">
          <TagInput
            label={sections.tagInput.label}
            value={tags}
            onChange={handleTagsChange}
            maxTags={COMPONENTS_LAB_TAG_MAX_TAGS}
            maxTagLength={COMPONENTS_LAB_TAG_MAX_LENGTH}
            invalidMessage={sections.tagInput.invalidMessage}
            removeLabel={sections.tagInput.removeLabel}
            addLabel={sections.tagInput.addLabel}
            suggestions={COMPONENTS_LAB_TAG_SUGGESTIONS}
            suggestionsLabel={sections.tagInput.suggestionsLabel}
            matches={tagMatches}
            matchesLabel={sections.tagInput.matchesLabel}
            matchesEmptyMessage={sections.tagInput.matchesEmptyMessage}
            onDraftChange={setTagDraft}
            placeholder={sections.tagInput.placeholder}
            hint={sections.tagInput.hint}
          />
        </div>
      </section>

      <section className="components-lab-section" id="receipt">
        <div className="components-lab-heading">
          <h2>{sections.receipt.title}</h2>
          <span>{sections.receipt.caption}</span>
        </div>
        <p className="components-lab-description">{sections.receipt.description}</p>
        <div className="components-lab-card">
          <div className="components-lab-receipt-grid">
            <div className="components-lab-receipt-preview">
              <span className="components-lab-receipt-label">{sections.receipt.previewLabel}</span>
              {receiptPreview}
            </div>
            <div className="components-lab-field">
              <span>{sections.receipt.popoverLabel}</span>
              <ReceiptPopover
                placement="top"
                trigger="click"
                interactive
                content={(
                  <Receipt title={sections.receipt.popoverTitle}>
                    <ReceiptRows rows={sections.receipt.popoverRows} />
                  </Receipt>
                )}
              >
                <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control">
                  {sections.receipt.popoverLabel}
                </Button>
              </ReceiptPopover>
            </div>
          </div>
        </div>
      </section>

      <section className="components-lab-section" id="loading">
        <div className="components-lab-heading">
          <h2>{sections.loading.title}</h2>
          <span>{sections.loading.caption}</span>
        </div>
        <p className="components-lab-description">{sections.loading.description}</p>
        <div className="components-lab-card">
          <div className="components-lab-loading-grid">
            <div className="components-lab-loading-panel">
              <LoadingState label={sections.loading.panelLabel} />
            </div>
            <div className="components-lab-row">
              <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control" onClick={handlePreviewLoadingOverlay}>
                {sections.loading.overlayAction}
              </Button>
              <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control" onClick={() => setLoadingDialogOpen(true)}>
                {sections.loading.dialogOpenLabel}
              </Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="components-lab-footer">
        <span>{copy.kicker}</span>
        <span aria-live="polite">{copy.lastActionPrefix}：{lastAction}</span>
      </footer>

      {dialogOpen && (
        <Modal
          open
          onClose={() => setDialogOpen(false)}
          onConfirm={handleConfirmDialog}
          labelledBy={dialogTitleId}
          className="max-w-md"
        >
          <div className="components-lab-modal-header">
            <h2 id={dialogTitleId}>{sections.modal.dialog.title}</h2>
            <Button variant="unstyled" size={null} type="button" aria-label={sections.modal.dialog.cancelLabel} onClick={() => setDialogOpen(false)}>✕</Button>
          </div>
          <p className="components-lab-modal-body">{sections.modal.dialog.body}</p>
          <div className="components-lab-modal-footer">
            <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control" onClick={() => setDialogOpen(false)}>
              {sections.modal.dialog.cancelLabel}
            </Button>
            <Button variant="default" size={null}
              type="button"
              className="components-lab-button primary-action"
              data-modal-autofocus
              onClick={handleConfirmDialog}
            >
              {sections.modal.dialog.confirmLabel}
            </Button>
          </div>
        </Modal>
      )}

      {overlayOpen && (
        <Modal
          open
          variant="overlay"
          onClose={handleCloseOverlay}
          onConfirm={handleCloseOverlay}
          labelledBy={overlayTitleId}
          className="bg-scrim/45 backdrop-blur-[2px]"
        >
          <div className="components-lab-overlay-panel">
            <h2 id={overlayTitleId}>{sections.modal.overlay.title}</h2>
            <p>{sections.modal.overlay.body}</p>
            <div className="components-lab-modal-footer">
              <Button variant="outline" size={null} type="button" className="components-lab-button secondary-control" onClick={handleCloseOverlay}>
                {sections.modal.overlay.cancelLabel}
              </Button>
              <Button variant="default" size={null}
                type="button"
                className="components-lab-button primary-action"
                data-modal-autofocus
                onClick={handleCloseOverlay}
              >
                {sections.modal.overlay.confirmLabel}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {loadingOverlay && <LoadingState label={sections.loading.overlayLabel} overlay />}

      <AnimatePresence>{loadingDialogOpen && <LoadingDialog onClose={() => setLoadingDialogOpen(false)} />}</AnimatePresence>
    </main>
  );
};

export default ComponentsLabPage;
