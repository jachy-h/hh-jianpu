import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useDialogFade } from './useDialogFade';
import React, { useCallback, useEffect, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { cn } from './classNames';
import { createPortal } from 'react-dom';
import { shouldTriggerDialogConfirm } from './modalConfirmKey';

interface ModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  /** 回车（overlay 变体也含空格）确认：焦点不在输入控件或按钮上时执行主操作。 */
  readonly onConfirm?: () => void;
  /** dialog 变体是否也允许空格确认，默认关闭；开启后焦点不在交互控件上时按空格执行主操作。 */
  readonly spaceConfirm?: boolean;
  readonly labelledBy?: string;
  readonly describedBy?: string;
  /** 追加到弹窗根节点的类名，用于控制宽度、层级等。 */
  readonly className?: string;
  /** 是否移除弹窗外边框。 */
  readonly borderless?: boolean;
  /** 点击遮罩是否关闭，默认 true；需要避免误触时设为 false。 */
  readonly closeOnBackdrop?: boolean;
  /**
   * dialog：Radix Dialog（默认，自带焦点约束）；
   * overlay：自绘遮罩，用于需要与页面层叠配合的动效弹窗（如彩带）。
   */
  readonly variant?: 'dialog' | 'overlay';
  /**
   * 关闭后优先把焦点交给该函数返回的元素；返回空时回到打开前的焦点。
   * 用于从播放条打开的设置弹窗回到播放区等“操作入口不在编辑区”的场景。
   */
  readonly returnFocus?: () => HTMLElement | null;
  readonly children: React.ReactNode;
}

const INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, [contenteditable="true"], [data-modal-enter-ignore]';

const DIALOG_BASE_CLASS = 'fixed left-1/2 top-1/2 z-[1000] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg bg-paper p-0 text-ink shadow-[var(--ui-shadow-overlay)] outline-none';

const isInteractiveTarget = (target: EventTarget | null): boolean => (
  target instanceof HTMLElement && Boolean(target.closest(INTERACTIVE_SELECTOR))
);

/**
 * 统一弹窗：Radix 管理焦点约束与 Escape 关闭。
 * 确认型弹窗传入 onConfirm 后，回车等同于主操作；
 * dialog 变体开启 spaceConfirm 后空格也可确认；
 * overlay 变体因焦点落在弹窗根节点上，空格也可确认。
 * 主按钮可加 data-modal-autofocus，打开时自动聚焦，回车即触发。
 */
const Modal: React.FC<ModalProps> = ({ open, ...props }) => (
  <AnimatePresence propagate>
    {open && <ModalSurface {...props} />}
  </AnimatePresence>
);

// 退出期间保留最后一帧内容，停止响应快捷键和重复提交。
const ModalSurface: React.FC<Omit<ModalProps, 'open'>> = ({
  onClose,
  onConfirm,
  spaceConfirm = false,
  labelledBy,
  describedBy,
  className = '',
  borderless = false,
  closeOnBackdrop = true,
  variant = 'dialog',
  returnFocus,
  children,
}) => {
  const open = useIsPresent();
  const fade = useDialogFade();
  const dialogRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const onConfirmRef = useRef(onConfirm);
  const returnFocusRef = useRef(returnFocus);
  const focusBeforeOpenRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
    onConfirmRef.current = onConfirm;
    returnFocusRef.current = returnFocus;
  });

  // 记录打开前的焦点，关闭后恢复；二级弹窗打开时由二级弹窗接管恢复。
  useEffect(() => {
    if (variant !== 'overlay') return;
    const active = document.activeElement;
    focusBeforeOpenRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    return () => {
      const previous = focusBeforeOpenRef.current;
      focusBeforeOpenRef.current = null;
      window.requestAnimationFrame(() => {
        const preferred = returnFocusRef.current?.();
        if (preferred?.isConnected) {
          // 已经有新的弹层拿到焦点时不抢回，避免关闭时连带打开的下一个弹窗失焦。
          const activeElement = document.activeElement;
          if (activeElement instanceof HTMLElement
            && activeElement !== preferred
            && activeElement.closest('dialog[open], [role="dialog"][aria-modal="true"]')) return;
          preferred.focus({ preventScroll: true });
          return;
        }
        if (!previous?.isConnected) return;
        const activeElement = document.activeElement;
        // 原生 <dialog> 已把焦点还给入口，或用户已点选其他控件时保持现状；
        // 同时关闭多层弹窗时，上一层留下的隐藏节点不算有效焦点。
        const activeInClosedDialog = activeElement instanceof HTMLElement
          && Boolean(activeElement.closest('dialog:not([open])'));
        if (activeElement instanceof HTMLElement
          && activeElement !== previous
          && activeElement !== document.body
          && !activeInClosedDialog) return;
        previous.focus({ preventScroll: true });
      });
    };
  }, [variant]);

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
      if (!open || !shouldTriggerDialogConfirm({
        key: event.key,
        spaceConfirm,
        hasConfirm: Boolean(onConfirm),
        isComposing: event.nativeEvent.isComposing,
        repeat: event.repeat,
        interactiveTarget: isInteractiveTarget(event.target),
      })) return;
      event.preventDefault();
      event.stopPropagation();
      onConfirm?.();
    },
    [open, onConfirm, spaceConfirm],
  );

  if (variant === 'overlay') {
    return createPortal(
      <motion.div {...fade} {...(!open ? { inert: '' } : {})}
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
      </motion.div>,
      document.body,
    );
  }

  return (
    <Dialog.Root open onOpenChange={next => { if (open && !next) onCloseRef.current(); }}>
      <Dialog.Portal>
        <Dialog.Overlay asChild>
          <motion.div {...fade} className="fixed inset-0 z-[1000] bg-scrim/45" />
        </Dialog.Overlay>
        <Dialog.Content asChild
          ref={dialogRef}
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          aria-modal="true"
          onPointerDownOutside={event => { if (!closeOnBackdrop) event.preventDefault(); }}
          onOpenAutoFocus={event => {
            const active = document.activeElement;
            focusBeforeOpenRef.current = active instanceof HTMLElement ? active : null;
            const dialog = dialogRef.current;
            if (!dialog) return;
            const autofocus = dialog.querySelector<HTMLElement>('[data-modal-autofocus]');
            if (autofocus || onConfirmRef.current) {
              event.preventDefault();
              (autofocus ?? dialog).focus();
            }
          }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            const previous = focusBeforeOpenRef.current;
            focusBeforeOpenRef.current = null;
            const target = returnFocusRef.current?.() ?? previous;
            const active = document.activeElement;
            if (target?.isConnected && !(active instanceof HTMLElement && active !== target && active.closest('[aria-modal="true"]'))) {
              target.focus({ preventScroll: true });
            }
          }}
          onKeyDown={handleKeyDown}
          className={cn(DIALOG_BASE_CLASS, !borderless && 'border border-divider', className)}
        >
          <motion.div {...fade} {...(!open ? { inert: '' } : {})}>{children}</motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export default Modal;
export type { ModalProps };
