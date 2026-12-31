import { Button } from '../ui/shadcn';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Tooltip from '../ui/Tooltip';
import React, { useState, useRef, useEffect, useCallback } from 'react';

const PANEL_STATE_STORAGE_KEY = 'hh-jianpu:editor-panel-state';

type PanelState = 'collapsed' | 'expanded';

const getInitialPanelState = (initial: PanelState): PanelState => {
  if (typeof window === 'undefined') return initial;

  try {
    const saved = window.sessionStorage.getItem(PANEL_STATE_STORAGE_KEY);
    return saved === 'expanded' || saved === 'collapsed' ? saved : initial;
  } catch {
    return initial;
  }
};

const savePanelState = (state: PanelState) => {
  try {
    window.sessionStorage.setItem(PANEL_STATE_STORAGE_KEY, state);
  } catch {
    // 布局偏好不可用时仍允许正常切换面板。
  }
};

interface ResizablePanelsProps {
  left: React.ReactNode;
  right: React.ReactNode;
  minLeftWidth?: number;
  minRightWidth?: number;
  defaultLeftWidth?: number;
  defaultExpanded?: boolean;
  expandRequest?: object | null;
  focusedPanel?: 'editor' | 'preview' | null;
  /** 编辑区折叠状态变化时通知父组件，供进入页面时决定默认焦点。 */
  onCollapsedChange?: (collapsed: boolean) => void;
  animateSwitch?: boolean;
  collapseAt?: number;
  /** 暖纸主题：主编辑页的双栏分隔使用暖灰。 */
  warm?: boolean;
}

const PanelFocusLight: React.FC<{ active: boolean; className: string }> = ({
  active, className,
}) => (
  <span
    aria-hidden="true"
    className={`pointer-events-none h-2 w-2 rounded-full transition-colors ${active
      ? 'bg-highlight shadow-[0_0_7px_currentColor] text-highlight'
      : 'border border-control-border bg-divider'} ${className}`}
  />
);

export const ResizablePanels: React.FC<ResizablePanelsProps> = ({
  left,
  right,
  minLeftWidth = 300,
  minRightWidth = 300,
  defaultLeftWidth = 50, // 默认 50%
  defaultExpanded = false,
  focusedPanel,
  expandRequest,
  onCollapsedChange,
  animateSwitch = false,
  collapseAt,
  warm = false,
}) => {
  const [panelState, setPanelState] = useState<PanelState>(() => defaultExpanded ? 'expanded' : getInitialPanelState(warm ? 'expanded' : 'collapsed'));
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const isCollapsed = dragWidth === null && panelState === 'collapsed';
  const [hasOpenedEditor, setHasOpenedEditor] = useState(!isCollapsed);
  const [leftWidth, setLeftWidth] = useState(defaultLeftWidth);
  const isDragging = dragWidth !== null;
  const [mobilePanel, setMobilePanel] = useState<'editor' | 'preview'>(() =>
    isCollapsed ? 'preview' : 'editor'
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const edgeBorder = warm ? 'border-divider' : 'border-barline';
  const dragTone = warm ? 'bg-divider hover:bg-selection-hover' : 'bg-barline hover:bg-selection-hover';

  useEffect(() => {
    onCollapsedChange?.(isCollapsed);
  }, [isCollapsed, onCollapsedChange]);

  const handleToggleEditor = useCallback(() => {
    setDragWidth(null);
    const nextState = panelState === 'collapsed' ? 'expanded' : 'collapsed';
    if (nextState === 'expanded') setHasOpenedEditor(true);
    setPanelState(nextState);
    setMobilePanel(nextState === 'collapsed' ? 'preview' : 'editor');
    savePanelState(nextState);
  }, [panelState]);

  const handleMobilePanelChange = useCallback((panel: 'editor' | 'preview') => {
    setMobilePanel(panel);
    const nextState = panel === 'preview' ? 'collapsed' : 'expanded';
    if (nextState === 'expanded') setHasOpenedEditor(true);
    setPanelState(nextState);
    savePanelState(nextState);
  }, []);

  useEffect(() => {
    if (expandRequest) handleMobilePanelChange('editor');
  }, [expandRequest, handleMobilePanelChange]);

  const drag = useRef<{ id: number; offset: number; closed: boolean } | null>(null);

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      offset: event.clientX - event.currentTarget.getBoundingClientRect().left,
      closed: isCollapsed,
    };
  };

  const resize = (event: React.PointerEvent<HTMLDivElement>, released: boolean) => {
    const start = drag.current;
    if (!start || event.pointerId !== start.id || !containerRef.current) return;
    const { left, width } = containerRef.current.getBoundingClientRect();
    if (!width) return;
    const x = event.clientX - left - start.offset;
    const threshold = start.closed ? 40 : collapseAt;
    // 拖动中允许低于最小编辑宽度，松手时才收起或吸附到可用宽度。
    const min = released || threshold === undefined ? minLeftWidth : 0;
    const px = Math.max(0, Math.min(width - minRightWidth - 4, Math.max(min, x)));
    if (!released) {
      if (start.closed && x <= 0 && !isDragging) return;
      setHasOpenedEditor(true);
      setDragWidth(px * 100 / width);
      return;
    }
    drag.current = null;
    setDragWidth(null);
    const closed = threshold !== undefined && x <= threshold;
    if (!closed) setLeftWidth(px * 100 / width);
    if (closed !== start.closed) handleMobilePanelChange(closed ? 'preview' : 'editor');
  };

  return (
    <div ref={containerRef} className="editor-panels relative flex h-full min-h-0 min-w-0 flex-col overflow-hidden md:flex-row">
      {focusedPanel !== undefined && (
        <span className="sr-only" role="status">
          {focusedPanel === 'editor' ? '焦点在编辑区' : focusedPanel === 'preview' ? '焦点在播放区' : '焦点在两区之外'}
        </span>
      )}
      <div className="flex shrink-0 gap-1 border-b border-barline bg-paper p-2 md:hidden" role="tablist" aria-label="编辑与预览">
        {(['editor', 'preview'] as const).map((panel) => (
          <Button variant="unstyled" size={null}
            key={panel}
            type="button"
            role="tab"
            id={`panel-tab-${panel}`}
            aria-selected={mobilePanel === panel}
            aria-controls={`panel-${panel}`}
            onClick={() => handleMobilePanelChange(panel)}
            className={`min-w-0 flex-1 truncate rounded-md px-4 py-2.5 text-sm transition-colors ${mobilePanel === panel ? 'bg-selection text-link font-medium' : 'text-secondary hover:bg-canvas'}`}
          >
            {panel === 'editor' ? '编辑简谱' : '曲谱预览'}
          </Button>
        ))}
      </div>
      <div className="editor-collapse-toggle absolute left-2 top-2 z-20 hidden md:block">
        <Tooltip content={isCollapsed ? '展开编辑区' : '折叠编辑区'}>
          <Button type="button" variant="ghost" size="icon" className="panel-toolbar-icon"
            aria-label={isCollapsed ? '展开编辑区' : '折叠编辑区'}
            aria-expanded={!isCollapsed} aria-controls="panel-editor"
            onClick={handleToggleEditor}>
            {isCollapsed ? <PanelLeftOpen size={16} aria-hidden /> : <PanelLeftClose size={16} aria-hidden />}
          </Button>
        </Tooltip>
        {isCollapsed && focusedPanel !== undefined && (
          <PanelFocusLight active={focusedPanel === 'preview'} className="absolute left-full top-1/2 ml-2 -translate-y-1/2" />
        )}
      </div>
      {/* 首次打开后保持编辑器挂载，折叠时保留编辑状态与滚动位置。 */}
      <div
        id="panel-editor"
        data-slide={animateSwitch && !isDragging}
        data-collapsed={isCollapsed}
        aria-labelledby="panel-tab-editor"
        className={`${mobilePanel === 'editor' ? 'block' : 'hidden'} w-full min-w-0 flex-1 md:flex-none ${isCollapsed ? 'md:hidden' : 'md:block'} md:w-[var(--panel-width)] border-r ${edgeBorder} min-h-0 md:pt-11${isDragging ? ' overflow-hidden' : ''}`}
        style={{ '--panel-width': `${dragWidth ?? leftWidth}%` } as React.CSSProperties}
      >
        {hasOpenedEditor && (
          <div className="h-full" style={isDragging || animateSwitch ? { minWidth: minLeftWidth } : undefined}>{left}</div>
        )}
      </div>

      {/* 分隔线（可拖动） */}
      <div
        className={`
          hidden ${isCollapsed ? (warm ? 'md:flex absolute inset-y-0 left-0 z-30 w-2 bg-transparent hover:bg-selection' : '') : `md:flex relative w-1 ${dragTone}`} shrink-0 cursor-col-resize
          transition-colors duration-150 group touch-none select-none z-30
          ${isDragging ? 'bg-brand' : ''}
        `}
        title={isCollapsed ? '向右拖动展开编辑区' : '拖动调整编辑区宽度'}
        onPointerDown={startDrag}
        onPointerMove={event => resize(event, false)}
        onPointerUp={event => resize(event, true)}
        onLostPointerCapture={event => {
          if (drag.current?.id !== event.pointerId) return;
          drag.current = null;
          setDragWidth(null);
        }}
      >
        {!isCollapsed && focusedPanel !== undefined && (
          <>
            <PanelFocusLight active={focusedPanel === 'editor'} className="absolute right-full top-3 z-10 mr-2" />
            <PanelFocusLight active={focusedPanel === 'preview'} className="absolute left-full top-3 z-10 ml-2" />
          </>
        )}
        {/* 拖动提示（悬停时显示） */}
        <div className="absolute -inset-x-1 inset-y-0 flex items-center justify-center">
          <div className="w-1 h-12 bg-brand rounded opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </div>

      {/* 右侧面板 */}
      <div
        id="panel-preview"
        aria-labelledby="panel-tab-preview"
        className={`${mobilePanel === 'preview' ? 'block' : 'hidden'} w-full min-w-0 flex-1 overflow-hidden p-2 sm:p-4 min-h-0 md:block md:w-auto ${isCollapsed ? 'md:pt-12' : ''}`}

      >
        {right}
      </div>
    </div>
  );
};
