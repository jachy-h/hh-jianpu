import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface ModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  /** 回车（overlay 变体也含空格）确认：焦点不在输入控件或按钮上时执行主操作。 */
  readonly onConfirm?: () => void;
  readonly labelledBy?: string;
  readonly describedBy?: string;
  /** 追加到弹窗根节点的类名，用于控制宽度、层级等。 */
  readonly className?: string;
  /** 点击遮罩是否关闭，默认 true；需要避免误触时设为 false。 */
  readonly closeOnBackdrop?: boolean;
  /**
   * dialog：原生 <dialog>（默认，自带焦点约束）；
   * overlay：自绘遮罩，用于需要与页面层叠配合的动效弹窗（如彩带）。
   */
  readonly variant?: 'dialog' | 'overlay';
  readonly children: React.ReactNode;
}

const INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, [contenteditable="true"], [data-modal-enter-ignore]';

const DIALOG_BASE_CLASS = 'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-2xl border border-barline bg-paper p-0 text-ink shadow-2xl backdrop:bg-black/40 open:flex';

const isInteractiveTarget = (target: EventTarget | null): boolean => (
  target instanceof HTMLElement && Boolean(target.closest(INTERACTIVE_SELECTOR))
);

/**
 * 统一弹窗：原生 <dialog> 自带焦点约束、Escape 关闭与顶层显示。
 * 确认型弹窗传入 onConfirm 后，回车等同于主操作；
 * overlay 变体因焦点落在弹窗根节点上，空格也可确认。
 * 主按钮可加 data-modal-autofocus，打开时自动聚焦，回车即触发。
 */
const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  onConfirm,
  labelledBy,
  describedBy,
  className = '',
  closeOnBackdrop = true,
  variant = 'dialog',
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const onConfirmRef = useRef(onConfirm);

  useEffect(() => {
    onCloseRef.current = onClose;
    onConfirmRef.current = onConfirm;
  });

  useEffect(() => {
    if (variant !== 'dialog') return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!open) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) dialog.showModal();
    const active = document.activeElement;
    const isEditing = active instanceof HTMLElement
      && dialog.contains(active)
      && active !== dialog
      && active.matches('input, textarea, select, [contenteditable="true"]');
    const autofocus = dialog.querySelector<HTMLElement>('[data-modal-autofocus]');
    if (autofocus) autofocus.focus();
    // 输入框已获得焦点时保留（如需要输入确认词），否则聚焦弹窗本身，让回车触发 onConfirm。
    else if (!isEditing) dialog.focus();
  }, [open, variant]);

  useEffect(() => {
    if (variant !== 'overlay' || !open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (!onConfirmRef.current || event.isComposing || event.repeat) return;
      if (isInteractiveTarget(event.target)) return;
      event.preventDefault();
      // 空格在编辑页是播放/暂停快捷键，确认关闭后不再让页面响应。
      event.stopPropagation();
      onConfirmRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    const autofocus = overlayRef.current?.querySelector<HTMLElement>('[data-modal-autofocus]');
    if (autofocus) autofocus.focus();
    else overlayRef.current?.focus();
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, variant]);

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (!closeOnBackdrop || event.target !== event.currentTarget) return;
      onCloseRef.current();
    },
    [closeOnBackdrop],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Enter' || !onConfirm || event.nativeEvent.isComposing || event.repeat) return;
      // 输入控件和按钮保留原生回车行为，避免抢走输入或次级按钮的操作。
      if (isInteractiveTarget(event.target)) return;
      event.preventDefault();
      onConfirm();
    },
    [onConfirm],
  );

  if (variant === 'overlay') {
    if (!open) return null;
    return createPortal(
      <div
        ref={overlayRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        onClick={handleBackdropClick}
        className={`fixed inset-0 grid place-items-center overflow-y-auto p-4 ${className}`}
      >
        {children}
      </div>,
      document.body,
    );
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={event => {
        event.preventDefault();
        onCloseRef.current();
      }}
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
      className={`${DIALOG_BASE_CLASS} ${className}`}
    >
      {children}
    </dialog>,
    document.body,
  );
};

export default Modal;
export type { ModalProps };
