import { useId, useRef, useState, type ReactNode } from 'react';
import { PanelsTopLeft, X } from 'lucide-react';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import { Button } from '../ui/shadcn';

export function ScoreSettingsControl({ mobile, children }: { mobile?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const handleClose = () => setOpen(false);

  return (
    <>
      <Tooltip content="谱面设置" placement="top">
        <Button ref={trigger} type="button" variant="outline" size={null} aria-label="谱面设置"
          aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg secondary-control">
          <PanelsTopLeft size={18} aria-hidden />
        </Button>
      </Tooltip>
      <Modal open={open} onClose={handleClose} labelledBy={titleId} borderless
        returnFocus={() => trigger.current}
        className={mobile
          ? '!top-auto !bottom-0 !translate-y-0 max-w-none !max-h-[88dvh] !w-full !rounded-b-none !rounded-t-2xl'
          : 'max-w-2xl'}>
        <div className="flex shrink-0 items-center justify-between border-b border-divider px-4 sm:px-6">
          <h2 id={titleId} className="flex items-center gap-2 py-4 text-sm font-semibold">
            <PanelsTopLeft size={16} aria-hidden />谱面设置
          </h2>
          <Button type="button" variant="ghost" size="icon" aria-label="关闭设置" onClick={handleClose}>
            <X size={18} aria-hidden />
          </Button>
        </div>
        <div className="hh-panel-enter min-h-0 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
          {children}
        </div>
      </Modal>
    </>
  );
}
