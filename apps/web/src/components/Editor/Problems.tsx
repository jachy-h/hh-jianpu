import { ReviewItemButton } from '../../features/melody-lab/ReviewItemButton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/Tabs';
import type { DraftReviewItem } from '../../features/melody-lab/draftReview';
import { Button } from '../ui/shadcn';
import { problemHeight, syncProblems } from './problemHeight';
import { useRef, useState } from 'react';
import { SquareTerminal, CircleX, CircleAlert, TriangleAlert, X } from 'lucide-react';
import type { ParseError } from '@hh-jianpu/core';

interface Props {
  errors: ParseError[];
  onLocate: (error: ParseError) => void;
  reviewItems?: readonly DraftReviewItem[];
  onLocateReview?: (item: DraftReviewItem) => void;
}

export function Problems({ errors, onLocate, reviewItems, onLocateReview }: Props) {
  const warningCount = reviewItems?.length ?? 0;
  const count = errors.length + warningCount;
  const [tab, setTab] = useState<string>();
  const [selectedReview, setSelectedReview] = useState<string>();
  const activeTab = reviewItems ? tab ?? (warningCount || !errors.length ? 'review' : 'problems') : 'problems';
  const [panel, setPanel] = useState(() => syncProblems(
    { seen: false, height: 0 }, count,
  ));
  const current = syncProblems(panel, count);
  if (current !== panel) setPanel(current);
  const setHeight = (height: number) => setPanel(previous => ({ ...previous, height }));
  const drag = useRef<{ y: number; height: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const size = current.height;
  const open = size > 0;

  return (
    <>
      <section id="score-problems" data-dragging={dragging} aria-label="问题" className="relative z-10 flex shrink-0 flex-col bg-paper text-ink"
        style={{ height: open ? size : 0, maxHeight: 'min(65%, max(0px, 100% - 150px))' }}>
        <div role="separator" tabIndex={0} aria-label="调整问题面板高度" aria-orientation="horizontal"
          aria-valuenow={open ? size : 0} aria-valuemax={Math.max(size, 100)}
          title="上下拖动调整问题面板，双击展开或收起"
          className={`absolute inset-x-0 z-20 h-2.5 cursor-row-resize touch-none select-none group ${open ? '-top-1' : 'bottom-0'}`}
          onDoubleClick={() => setHeight(open ? 0 : 174)}
          onKeyDown={e => {
            if (!['ArrowUp','ArrowDown','Enter','Home'].includes(e.key)) return;
            e.preventDefault();
            const available = e.currentTarget.parentElement!.parentElement!.clientHeight;
            const next = e.key === 'Home' ? 0 : e.key === 'Enter' ? (open ? 0 : 174)
              : e.key === 'ArrowUp' ? (open ? size + 32 : 100) : (open && size > 88 ? size - 32 : 0);
            setHeight(problemHeight(next, available));
          }}
          onPointerDown={e => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            drag.current = { y: e.clientY, height: e.currentTarget.parentElement!.offsetHeight };
          }}
          onPointerMove={e => {
            if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            setHeight(problemHeight(drag.current.height + drag.current.y - e.clientY,
              e.currentTarget.parentElement!.parentElement!.clientHeight));
          }}
          onLostPointerCapture={() => { drag.current = null; setDragging(false); }}>
          <div className={`absolute inset-x-0 h-0.5 bg-divider group-hover:bg-brand group-focus-visible:bg-brand ${open ? 'top-1' : 'bottom-0'}`} />
        </div>
        <Tabs value={activeTab} onValueChange={setTab} aria-hidden={!open} className="problem-content flex min-h-0 flex-1 flex-col overflow-hidden">
          <header className="flex h-9 shrink-0 items-center gap-2 border-b border-divider px-4 text-xs">
            {reviewItems ? (
              <TabsList variant="panel" aria-label="问题类型">
                <TabsTrigger variant="panel" value="problems">问题 <span className="tabular-nums">{errors.length}</span></TabsTrigger>
                <TabsTrigger variant="panel" value="review">
                  <span className="inline-flex items-center gap-1 text-warning">
                    <TriangleAlert size={14} aria-hidden /> 待校验 <span className="tabular-nums">{warningCount}</span>
                  </span>
                </TabsTrigger>
              </TabsList>
            ) : (
              <>
                <strong className="flex h-full items-center border-b-2 border-brand">问题</strong>
                <span className="rounded-full bg-brand px-1.5 text-white tabular-nums">{errors.length}</span>
              </>
            )}
            <Button variant="unstyled" size={null} type="button" aria-label="关闭问题面板" onClick={() => setHeight(0)}
              className="ml-auto rounded p-1 hover:bg-selection"><X size={16} /></Button>
          </header>
          <TabsContent value="problems" className="min-h-0 flex-1 overflow-auto py-1 text-sm">
            {!errors.length && <p className="px-4 text-played">未发现问题</p>}
            {errors.map((error, index) => (
              <Button variant="unstyled" size={null} key={index} type="button" onClick={() => onLocate(error)}
                className="flex min-h-7 w-full items-center gap-2 px-4 py-1 text-left hover:bg-selection focus-visible:bg-selection">
                <CircleAlert size={15} className="shrink-0 text-error" />
                <span>{error.message}</span>
                <span className="shrink-0 text-xs text-played tabular-nums">[行 {error.position.line}，列 {error.position.column}]</span>
              </Button>
            ))}
          </TabsContent>
          {reviewItems && (
            <TabsContent value="review" className="min-h-0 flex-1 overflow-auto py-1 text-sm text-warning">
              {warningCount === 0 && <p className="px-4">没有待校验项</p>}
              <div className="grid gap-1 px-2 pb-2">
                {reviewItems.map(item => {
                  const key = item.index + ':' + item.reason;
                  return (
                    <ReviewItemButton
                      key={key}
                      index={item.index}
                      reason={item.reason}
                      selected={selectedReview === key}
                      onClick={() => {
                        setSelectedReview(key);
                        onLocateReview?.(item);
                      }}
                    />
                  );
                })}
              </div>
            </TabsContent>
          )}
        </Tabs>
      </section>
      <footer aria-label="简谱状态栏" className="flex h-7 shrink-0 items-stretch border-t border-divider bg-paper px-2 text-xs text-played">
        <Button variant="unstyled" size={null} type="button"
          aria-controls="score-problems" aria-expanded={open}
          aria-label={open ? '收起问题面板' : '打开问题面板'}
          title={open ? '收起问题面板' : '打开问题面板'}
          onClick={() => setHeight(open ? 0 : 174)}
          className="inline-flex items-center gap-2 rounded-sm px-2 hover:bg-selection hover:text-ink focus-visible:bg-selection">
          <SquareTerminal size={16} aria-hidden className={open ? 'text-brand' : undefined} />
          <span className="h-3 w-px bg-divider" aria-hidden />
          <span role="status" className={`inline-flex items-center gap-1 tabular-nums ${errors.length ? 'text-error' : ''}`}>
            <CircleX size={14} aria-hidden />
            {errors.length}<span className="sr-only"> 个错误</span>
          </span>
          {reviewItems && (
            <span role="status" className="inline-flex items-center gap-1 text-warning tabular-nums">
              <TriangleAlert size={14} aria-hidden />
              {warningCount}<span className="sr-only"> 处待校验</span>
            </span>
          )}
        </Button>
      </footer>
    </>
  );
}
