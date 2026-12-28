import { Maximize } from 'lucide-react';
import { Button } from '../ui/shadcn';
import Tooltip from '../ui/Tooltip';

export default function ZenButton({ mobile, onClick }: { mobile?: boolean; onClick: () => void }) {
  return (
    <Tooltip placement="top" content={mobile ? 'Zen 模式，轻触谱面空白处退出' : 'Zen 模式，按 Esc 退出'}>
      <Button type="button" variant="outline" size={null} aria-label="Zen 模式" onClick={onClick}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-lg secondary-control">
        <Maximize size={18} aria-hidden />
      </Button>
    </Tooltip>
  );
}
