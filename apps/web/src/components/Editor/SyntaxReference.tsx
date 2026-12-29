import { BookOpen, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal, Tooltip } from '../ui';
import { Button } from '../ui/shadcn';

const sections = [
  ['音高', [
    ['1 2 3 … 7', '七个基本音级'],
    ['0', '休止符'],
    ["1'   5,", '高八度、低八度'],
    ['#4   b7', '升半音、降半音'],
  ]],
  ['时值', [
    ['1/   1//', '八分、十六分音符'],
    ['1.', '附点，时值增加一半'],
    ['1 -', '延长一个四分音符'],
  ]],
  ['分行与小节', [
    ['|   ||', '小节线、结束线'],
    ['Q 1 2 3 4 |', '旋律行'],
    ['C 春 风 吹 来', '歌词行，放在旋律下方'],
  ]],
] as const;

export default function SyntaxReference() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const toggle = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey ||
          event.isComposing || (event.key !== '/' && event.code !== 'Slash')) return;
      if (!open && document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) setOpen(current => !current);
    };
    window.addEventListener('keydown', toggle, true);
    return () => window.removeEventListener('keydown', toggle, true);
  }, [open]);

  return (
    <>
      <Tooltip content="简谱语法速查（Ctrl / 或 ⌘ /）" placement="bottom">
        <Button type="button" variant="ghost" size="sm" className="panel-toolbar-action text-secondary"
          aria-haspopup="dialog" aria-keyshortcuts="Control+/ Meta+/" onClick={() => setOpen(true)}>
          <BookOpen size={14} aria-hidden />速查
        </Button>
      </Tooltip>
      <Modal open={open} onClose={() => setOpen(false)} labelledBy="syntax-title" className="max-w-md">
        <header className="flex items-center justify-between border-b border-divider px-5 py-3">
          <h2 id="syntax-title" className="font-semibold">简谱语法速查</h2>
          <Button type="button" variant="ghost" size="icon" aria-label="关闭速查" onClick={() => setOpen(false)}>
            <X size={18} aria-hidden />
          </Button>
        </header>
        <div className="space-y-4 overflow-y-auto p-5 text-sm">
          {sections.map(([title, rows]) => (
            <section key={title}>
              <h3 className="mb-1 text-xs font-semibold text-secondary">{title}</h3>
              <dl className="divide-y divide-divider">
                {rows.map(([example, meaning]) => (
                  <div key={example} className="grid grid-cols-[40%_1fr] items-center gap-2 py-2">
                    <dt><code className="whitespace-pre-wrap font-semibold">{example}</code></dt>
                    <dd>{meaning}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <footer className="border-t border-divider px-5 py-3 text-sm">
          <a href="/help" target="_blank" rel="noopener noreferrer"
            className="font-medium text-link transition-colors duration-[var(--hh-action-duration)] hover:underline">
            查看完整文档 ↗
          </a>
        </footer>
      </Modal>
    </>
  );
}
