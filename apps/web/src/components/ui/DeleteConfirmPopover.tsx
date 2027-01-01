import React from 'react';
import { Button } from './shadcn';
import Tooltip, { type TooltipPlacement } from './Tooltip';

export interface DeleteConfirmPopoverContentProps {
  readonly prompt: React.ReactNode;
  readonly detail?: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly extra?: React.ReactNode;
  readonly error?: React.ReactNode;
  readonly confirmLabel: string;
  readonly deletingLabel?: string;
  readonly cancelLabel?: string;
  readonly busy?: boolean;
  readonly confirmDisabled?: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

/** 删除确认 popover 的内容：提示、可选附加选项与取消 / 确认按钮。 */
export const DeleteConfirmPopoverContent: React.FC<DeleteConfirmPopoverContentProps> = ({
  prompt, detail, description, extra, error, confirmLabel, deletingLabel, cancelLabel = '取消',
  busy = false, confirmDisabled = false, onCancel, onConfirm,
}) => (
  <div className="p-4 text-left">
    <p className="text-sm font-medium text-ink">{prompt}</p>
    {detail && <div className="mt-1 text-xs leading-5 text-secondary">{detail}</div>}
    {description && <p className="mt-1 text-xs leading-5 text-secondary">{description}</p>}
    {extra && <div className="mt-3 text-sm">{extra}</div>}
    {error && <p role="alert" className="mt-2 text-xs leading-5 text-error">{error}</p>}
    <div className="mt-3 flex justify-end gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={onCancel}
      >
        {cancelLabel}
      </Button>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={busy || confirmDisabled}
        aria-busy={busy || undefined}
        onClick={onConfirm}
      >
        {busy && deletingLabel ? deletingLabel : confirmLabel}
      </Button>
    </div>
  </div>
);

export interface DeleteConfirmPopoverProps extends Omit<DeleteConfirmPopoverContentProps, 'onCancel'> {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger: React.ReactElement;
  readonly onCancel: () => void;
  readonly placement?: TooltipPlacement;
  readonly className?: string;
}

/** 全局删除确认 popover：由触发按钮 + 受控 popover 组成，与站点其他删除交互一致。 */
const DeleteConfirmPopover: React.FC<DeleteConfirmPopoverProps> = ({
  open, onOpenChange, trigger, placement = 'bottom', className = '', ...contentProps
}) => (
  <Tooltip
    content={<DeleteConfirmPopoverContent {...contentProps} />}
    placement={placement}
    trigger="click"
    interactive
    tone="light"
    className={`delete-confirm-popover ${className}`.trim()}
    open={open}
    onOpenChange={onOpenChange}
  >
    {trigger}
  </Tooltip>
);

export default DeleteConfirmPopover;
