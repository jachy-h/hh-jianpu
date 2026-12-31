import { reviewDecorations, setReviewItems } from './reviewDecorations';
import type { DraftReviewItem } from '../../features/melody-lab/draftReview';
import SyntaxReference from "./SyntaxReference";
// ============================================================
// Editor.tsx — 基于 CodeMirror 6 的简谱编辑器
// ============================================================

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { FolkPanel } from './FolkPanel';
import { Button } from '../ui/shadcn';
import React, { useEffect, useRef, useState } from 'react';
import type { ParseError } from '@hh-jianpu/core';
import { AUTO_SAVE_DELAY_MS } from '../../config';
import TextTip from '../ui/TextTip';
import Tooltip from '../ui/Tooltip';
import { TransposeModal } from '../Transpose';

import { EditorView, lineNumbers, highlightActiveLine, keymap, hoverTooltip } from '@codemirror/view';
import { Compartment, EditorState, StateEffect, StateField, RangeSetBuilder } from '@codemirror/state';
import type { ChangeDesc, Extension } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { Decoration } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';

import { jianpu } from './jianpu-language';
import { completion } from './completion-extension';
import { jianpuTheme } from './jianpu-theme';

// ============================================================
// 解析错误 Decoration Extension
// ============================================================

// 保留失焦后的选区背景，让预览点击的对应关系始终可见。
const linkedSelection = EditorView.decorations.compute(['selection', 'doc'], state => {
  const { from, to } = state.selection.main;
  return from < to ? Decoration.set([Decoration.mark({ class: 'cm-linked-selection' }).range(from, to)]) : Decoration.none;
});

const setErrorsEffect = StateEffect.define<ParseError[]>();

/** 存储原始 ParseError 数组，供 hover tooltip 读取 */
const errorsState = StateField.define<ParseError[]>({
  create: () => [],
  update(errors, tr) {
    for (const e of tr.effects) {
      if (e.is(setErrorsEffect)) return e.value;
    }
    return errors;
  },
});

/** 将 ParseError 转换为文档内字节范围 */
function errorRange(
  doc: EditorState['doc'],
  err: ParseError
): { from: number; to: number } | null {
  let from: number;
  if (err.position.offset !== undefined) {
    from = Math.min(err.position.offset, doc.length);
  } else {
    const lineNo = err.position.line;
    if (lineNo < 1 || lineNo > doc.lines) return null;
    const col = err.position.column ?? 0;
    from = Math.min(doc.line(lineNo).from + col, doc.length);
  }
  const to = Math.min(from + (err.length ?? 1), doc.length);
  return { from, to };
}

const errorDecorations = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setErrorsEffect)) {
        deco = buildErrorDecorations(tr.state, effect.value);
      }
    }
    return deco;
  },
  provide(field) {
    return EditorView.decorations.from(field);
  },
});

function buildErrorDecorations(state: EditorState, errors: ParseError[]): DecorationSet {
  if (errors.length === 0) return Decoration.none;

  const errorMark = Decoration.mark({ class: 'cm-jianpu-error' });
  const errorLineMark = Decoration.line({ class: 'cm-jianpu-error-line' });
  const builder = new RangeSetBuilder<Decoration>();
  const doc = state.doc;

  // 收集所有 decoration range，统一排序后再写入
  // RangeSetBuilder 要求 from 严格升序，混合 line/mark 时必须先排好
  type DecoRange = { from: number; to: number; deco: typeof errorMark | typeof errorLineMark };
  const decoRanges: DecoRange[] = [];

  for (const err of errors) {
    const range = errorRange(doc, err);
    if (!range) continue;
    const { from, to } = range;

    // 整行淡红背景（line decoration: from === to === line.from）
    const line = doc.lineAt(from);
    decoRanges.push({ from: line.from, to: line.from, deco: errorLineMark });

    // 精确错误区间波浪线
    if (from < to) {
      decoRanges.push({ from, to, deco: errorMark });
    }
  }

  // 按 from 升序排序；from 相同时 line decoration（to===from）排在 mark 前面
  decoRanges.sort((a, b) => a.from - b.from || a.to - b.to);

  // 去重：相同 (from, to, class) 只保留一条（多个错误在同一行时 line deco 重复）
  let prevFrom = -1, prevTo = -1, prevDeco: DecoRange['deco'] | null = null;
  for (const { from, to, deco } of decoRanges) {
    if (from === prevFrom && to === prevTo && deco === prevDeco) continue;
    builder.add(from, to, deco);
    prevFrom = from; prevTo = to; prevDeco = deco;
  }

  return builder.finish();
}

// ============================================================
// Hover Tooltip Extension
// ============================================================
const errorHoverTooltip = hoverTooltip((view, pos) => {
  const errors = view.state.field(errorsState);
  const doc = view.state.doc;
  for (const err of errors) {
    const range = errorRange(doc, err);
    if (range && pos >= range.from && pos <= range.to) {
      return {
        pos: range.from,
        end: range.to,
        above: true,
        create() {
          const dom = document.createElement('div');
          dom.className = 'cm-jianpu-tooltip';
          dom.textContent = err.message;
          return { dom };
        },
      };
    }
  }
  return null;
});

// ============================================================
// Extensions
// ============================================================
function buildExtensions(
  onChange: EditorProps['onChange'],
  onSelectionChange: EditorProps['onSelectionChange'],
  editableCompartment: Compartment,
  readOnly: boolean,
): Extension[] {
  return [
    editableCompartment.of([
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
    ]),
    jianpu(),
    completion,
    linkedSelection,
    jianpuTheme(),
    errorsState,
    errorDecorations,
    reviewDecorations,
    errorHoverTooltip,
    lineNumbers(),
    highlightActiveLine(),
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    keymap.of([{
      key: 'Tab',
      run(view) {
        view.dispatch(view.state.replaceSelection('  '));
        return true;
      },
    }]),
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        onChange(update.state.doc.toString(), update.changes);
      }
      if (update.selectionSet || update.docChanged) {
        const { from, to } = update.state.selection.main;
        onSelectionChange?.({ from, to });
      }
    }),
  ];
}

// ============================================================
// Props & Component
// ============================================================
interface EditorProps {
  value: string;
  onChange: (value: string, changes?: ChangeDesc) => void;
  parseErrors?: ParseError[];
  reviewItems?: readonly DraftReviewItem[];
  isAutoSaving?: boolean;
  lastSavedAt?: Date | null;
  /** 自动保存因与另一首曲谱完全相同而未写入曲谱库。 */
  saveBlocked?: boolean;
  /** 重复提示中展示的另一首曲谱标题。 */
  duplicateTitle?: string;
  /** 点击重复提示中的「保存」，跳过重复检查强制写入。 */
  onForceSave?: () => void;
  /** 社区订阅副本在确认修改前只读。 */
  readOnly?: boolean;
  showSyntaxReference?: boolean;
  /** 移调确认后的回调，用于将移调结果保存为新曲谱 */
  onTransposeApply?: (newSource: string, titleSuffix?: string) => void;
  /** 编辑器获得焦点时的回调 */
  onFocus?: () => void;
  /** 编辑器失去焦点时的回调 */
  onBlur?: () => void;
  /** 编辑器滚动时的回调，参数为当前可见的第一行行号（从 1 开始） */
  onScroll?: (firstVisibleLine: number) => void;
  /** 从预览点击小节时定位到的文档范围 */
  scrollToLine?: { line: number } | null;
  problemRequest?: { error: ParseError } | { range: { from: number; to: number } } | null;
  sourceRangeToLocate?: { from: number; to: number } | null;
  /** 每次递增时把编辑器选区折叠到光标处，用于点击预览空白处取消选中。 */
  clearSelectionToken?: number;
  /** 进入 /score 时请求聚焦编辑器，等 CodeMirror 初始化后生效。 */
  focusRequest?: number;
  onSelectionChange?: (range: { from: number; to: number } | null) => void;
}

/** 将自动保存间隔为可读字符串，如 "1秒" 或 "1000ms" */
function formatDelay(ms: number): string {
  return ms >= 1000 ? `${ms / 1000}秒` : `${ms}ms`;
}

/**
 * 简谱文本编辑器（CodeMirror 6）
 */
const Editor: React.FC<EditorProps> = ({ value, onChange, showSyntaxReference, parseErrors = [], reviewItems, isAutoSaving = false, lastSavedAt = null, saveBlocked = false, duplicateTitle, onForceSave, readOnly = false, onTransposeApply, onFocus, onBlur, onScroll, problemRequest, sourceRangeToLocate, clearSelectionToken, focusRequest, scrollToLine, onSelectionChange }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const editableCompartmentRef = useRef<Compartment | null>(null);
  if (editableCompartmentRef.current === null) editableCompartmentRef.current = new Compartment();
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const reduceMotion = useReducedMotion();
  const [folkOpen, setFolkOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isTransposeOpen, setIsTransposeOpen] = useState(false);
  // 记录上一次由内部变更产生的值，避免 value prop 变化时重复写回 EditorView
  const internalValueRef = useRef<string>(value);
  const focusRequestRef = useRef(focusRequest);
  focusRequestRef.current = focusRequest;
  const lastFocusRequestRef = useRef(focusRequest);
  // 记录上一次滚动的行号，避免重复调用 onScroll
  const callbacksRef = useRef({ onChange, onSelectionChange });
  callbacksRef.current = { onChange, onSelectionChange };
  const userScrollRef = useRef(false);
  const lastScrollLineRef = useRef<number>(1);

  // ── 初始化 EditorView（仅 mount 时创建一次）────────────────
  useEffect(() => {
    if (!containerRef.current) return;

    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: buildExtensions((newVal, changes) => {
          // 外部 value 已由调用方应用，CodeMirror 同步时无需再次触发保存。
          if (internalValueRef.current === newVal) return;
          internalValueRef.current = newVal;
          callbacksRef.current.onChange(newVal, changes);
        }, range => {
          setCursor(range?.from ?? 0);
          callbacksRef.current.onSelectionChange?.(range);
        }, editableCompartmentRef.current!, readOnlyRef.current),
      }),
      parent: containerRef.current,
    });

    viewRef.current = view;
    if (focusRequestRef.current) view.focus();

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    const compartment = editableCompartmentRef.current;
    if (!view || !compartment) return;
    view.dispatch({
      effects: compartment.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
  }, [readOnly]);

  // 已挂载时收到新的聚焦请求（例如切换到另一首曲谱），同样不滚动页面。
  useEffect(() => {
    if (!focusRequest || focusRequest === lastFocusRequestRef.current) return;
    lastFocusRequestRef.current = focusRequest;
    viewRef.current?.focus();
  }, [focusRequest]);

  // ── 滚动事件监听（独立的 effect，避免重新创建 EditorView）────────────────
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !onScroll) return;

    const handleScroll = () => {
      if (!userScrollRef.current) return;
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
      const firstVisibleLine = view.state.doc.lineAt(block.from).number;

      // 只有当行号变化时才调用 onScroll
      if (firstVisibleLine !== lastScrollLineRef.current) {
        lastScrollLineRef.current = firstVisibleLine;
        onScroll(firstVisibleLine);
      }
    };
    
    const handleUserScroll = () => { userScrollRef.current = true; };
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    events.forEach(name => view.scrollDOM.addEventListener(name, handleUserScroll, { passive: true }));
    view.scrollDOM.addEventListener('scroll', handleScroll);
    
    return () => {
      events.forEach(name => view.scrollDOM.removeEventListener(name, handleUserScroll));
      view.scrollDOM.removeEventListener('scroll', handleScroll);
    };
  }, [onScroll]);

  // ── 外部 value 变化时同步（加载示例等场景）────────────────
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (internalValueRef.current === value) return;

    internalValueRef.current = value;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
    });
  }, [value]);

  // ── ParseError → Decoration ────────────────────────────────
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({ effects: setErrorsEffect.of(parseErrors) });
  }, [parseErrors]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: setReviewItems.of(reviewItems ?? []) });
  }, [reviewItems]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !sourceRangeToLocate) return;
    userScrollRef.current = false;
    lastScrollLineRef.current = -1;
    const from = Math.max(0, Math.min(sourceRangeToLocate.from, view.state.doc.length));
    const to = Math.min(Math.max(from, sourceRangeToLocate.to), view.state.doc.length);
    view.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    });
  }, [sourceRangeToLocate]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !problemRequest) return;
    const range = 'range' in problemRequest ? problemRequest.range : errorRange(view.state.doc, problemRequest.error);
    if (!range) return;
    view.dispatch({
      selection: { anchor: range.from, head: range.to },
      effects: EditorView.scrollIntoView(range.from, { y: 'center' }),
    });
    view.focus();
  }, [problemRequest]);

  const lastClearSelectionToken = useRef(0);
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !clearSelectionToken || clearSelectionToken === lastClearSelectionToken.current) return;
    lastClearSelectionToken.current = clearSelectionToken;
    // 折叠选区会触发 onSelectionChange，预览据此一并清除高亮。
    view.dispatch({ selection: { anchor: view.state.selection.main.head } });
  }, [clearSelectionToken]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !scrollToLine) return;
    userScrollRef.current = false;
    lastScrollLineRef.current = -1;
    const line = view.state.doc.line(Math.max(1, Math.min(scrollToLine.line, view.state.doc.lines)));
    view.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: 'start' }) });
  }, [scrollToLine]);

  return (
    <div className="h-full flex flex-col">
      {/* 标题栏 */}
      <div className="editor-toolbar flex-wrap text-xs text-played px-3 py-2 border-b border-barline select-none flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-2">
          <Tooltip content="选中源码可高亮对应音符；点击谱面可定位源码，两侧滚动同步" placement="bottom">
            <span>简谱源码</span>
          </Tooltip>
          {/* 复制按钮 */}
          <TextTip
            onClick={async () => {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className={
              "panel-toolbar-icon text-secondary hover:bg-selection" + (copied ? " text-success" : "")
            }
            aria-label="复制简谱源码"
            tipContent={copied ? "已复制" : "复制简谱源码"}
          >
            {copied ? (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            )}
          </TextTip>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {showSyntaxReference && <SyntaxReference />}
          <Button variant="ghost" size="sm" className="panel-toolbar-action text-secondary"
            disabled={readOnly}
            aria-expanded={folkOpen} onClick={() => setFolkOpen(open => !open)}>民乐符号</Button>
          {/* 移调按钮 */}
          <Button variant="ghost" size="sm"
            disabled={readOnly}
            onClick={() => setIsTransposeOpen(true)}
            className="panel-toolbar-action text-secondary"
            aria-label="移调"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
            </svg>
            移调
          </Button>
          {/* 自动保存状态 */}
          {isAutoSaving ? (
            <TextTip
              tipContent={`每${formatDelay(AUTO_SAVE_DELAY_MS)}自动保存`}
              color="var(--hh-text-secondary)"
              position="top"
            >
              保存中…
            </TextTip>
          ) : saveBlocked ? (
            <TextTip
              tipContent="本次修改未写入我的曲谱，可点击提示中的「保存」手动保存"
              color="var(--hh-warning-text)"
              position="top"
            >
              未保存（重复曲谱）
            </TextTip>
          ) : lastSavedAt ? (
            <TextTip
              tipContent={`每${formatDelay(AUTO_SAVE_DELAY_MS)}自动保存`}
              color="var(--hh-success-text)"
              position="top"
              className="opacity-70"
            >
              已自动保存
            </TextTip>
          ) : null}
        </div>
      </div>

      {/* 重复曲谱提示：移动端编辑模式没有顶栏保存状态，这里必须单独显示。 */}
      {saveBlocked && (
        <div
          role="status"
          className="flex flex-shrink-0 items-start gap-2 border-b border-divider bg-warning-soft px-3 py-2 text-xs leading-5 text-warning"
        >
          <span className="min-w-0 flex-1">
            检测到与「{duplicateTitle ?? '另一首曲谱'}」完全相同的谱，本次修改没有保存。
            内容仍保留在当前编辑器中，可点击「保存」强制保存。
          </span>
          {onForceSave && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={onForceSave}
              className="shrink-0 font-medium underline underline-offset-2 hover:text-warning"
            >
              保存
            </Button>
          )}
        </div>
      )}

      <AnimatePresence initial={false}>
        {folkOpen && (
          <motion.div
            key="folk-panel"
            className="max-h-[45%] shrink-0 overflow-x-hidden overflow-y-auto"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <FolkPanel showLabLink value={value} cursor={cursor} apply={(from, to, insert, anchor) => {
              const view = viewRef.current;
              if (readOnly || !view || view.state.doc.toString() !== value) return;
              view.dispatch({ changes: { from, to, insert }, selection: { anchor } });
            }} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* CodeMirror 容器：fill 剩余空间 */}
      <div
        ref={containerRef}
        className="flex-1 overflow-hidden"
        style={{ minHeight: 0 }}
        onFocus={onFocus}
        onBlur={onBlur}
      />

      {/* 移调弹框 */}
      <TransposeModal
        isOpen={isTransposeOpen}
        onClose={() => setIsTransposeOpen(false)}
        source={value}
        onApply={onTransposeApply ?? (value => onChange(value))}
      />
    </div>
  );
};

export default React.memo(Editor);

