import * as Primitive from '@radix-ui/react-accordion';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './classNames';

export const Accordion = Primitive.Root;

interface AccordionItemProps {
  readonly value: string;
  readonly title: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
  readonly triggerClassName?: string;
  readonly action?: ReactNode;
}

/** 标题旁的独立操作与展开按钮并列，避免嵌套交互控件。 */
export const AccordionItem = ({
  value, title, children, className, triggerClassName, action,
}: AccordionItemProps) => (
  <Primitive.Item value={value} className={cn('hh-accordion-item', className)}>
    <div className="relative flex items-center">
      <Primitive.Header asChild>
        <div className="min-w-0 flex-1">
          <Primitive.Trigger className={cn(
            'hh-accordion-trigger flex w-full items-center justify-between gap-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus',
            triggerClassName,
          )}>
            {title}
            <ChevronDown aria-hidden size={16} className="hh-accordion-icon shrink-0" />
          </Primitive.Trigger>
        </div>
      </Primitive.Header>
      {action}
    </div>
    {/* 保留收起后的表单值和静态页面正文。 */}
    <div className="hh-accordion-content">
      <Primitive.Content forceMount className="min-h-0 overflow-clip">
        {children}
      </Primitive.Content>
    </div>
  </Primitive.Item>
);

interface AccordionPanelProps extends Omit<AccordionItemProps, 'value'> {
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

/** 独立折叠面板，可由表单校验等外部状态控制。 */
export const AccordionPanel = ({ open, onOpenChange, ...props }: AccordionPanelProps) => (
  <Accordion
    type="single"
    collapsible
    value={open === undefined ? undefined : open ? 'panel' : ''}
    onValueChange={value => onOpenChange?.(value === 'panel')}
  >
    <AccordionItem value="panel" {...props} />
  </Accordion>
);
