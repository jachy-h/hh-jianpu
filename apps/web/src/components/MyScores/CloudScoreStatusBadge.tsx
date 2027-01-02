import React from 'react';
import { cloudScoresText as copy, type CloudScoreItemStatus } from '../../cloudScoresConfig';
import { Badge } from '../ui/shadcn';
import { cn } from '../ui/classNames';

const STATUS_CLASS: Record<CloudScoreItemStatus, string> = {
  synced: 'border-transparent bg-selection text-secondary',
  pending: 'border-transparent bg-link-soft text-link',
  local_only: 'border-transparent bg-selection text-secondary',
  quota: 'border-transparent bg-warning-soft text-warning',
  invalid: 'border-transparent bg-error-soft text-error',
};

interface CloudScoreStatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  readonly status: CloudScoreItemStatus;
  readonly short?: boolean;
}

/** 桌面端统一的云同步状态徽标，供列表与管理弹窗共用。 */
export const CloudScoreStatusBadge: React.FC<CloudScoreStatusBadgeProps> = ({
  status, short = false, className, ...props
}) => (
  <Badge
    {...props}
    className={cn(
      'shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-none',
      STATUS_CLASS[status],
      className,
    )}
  >
    {short ? copy.itemStatusShort[status] : copy.itemStatus[status]}
  </Badge>
);

export default CloudScoreStatusBadge;
