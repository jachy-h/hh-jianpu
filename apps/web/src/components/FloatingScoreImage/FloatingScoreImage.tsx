import { Button } from '../ui/shadcn';
import React, { useEffect, useRef, useState } from 'react';
import Tooltip from '../ui/Tooltip';
import './FloatingScoreImage.css';

/** 需要高亮的原图行范围，坐标按图片高度归一化。 */
export interface FloatingImageRow {
  readonly top: number;
  readonly bottom: number;
}

interface FloatingScoreImageProps {
  readonly url: string;
  readonly name: string;
  readonly row?: FloatingImageRow;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  /** 传入后显示关闭按钮；不传则只能折叠，和识谱实验页保持一致。 */
  readonly onClose?: () => void;
}

/**
 * 可拖动、可缩放、可折叠的原图浮窗。
 * 桌面端默认浮在右上角，手机端贴近底部，避开播放条。
 */
export const FloatingScoreImage: React.FC<FloatingScoreImageProps> = ({
  url, name, row, collapsed, onToggle, onClose,
}) => {
  const panel = useRef<HTMLElement>(null);
  const stripe = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number } | null>(null);
  const moved = useRef(false);

  const clamp = (x: number, y: number) => ({
    x: Math.max(8, Math.min(x, window.innerWidth - (panel.current?.offsetWidth ?? 0) - 8)),
    y: Math.max(8, Math.min(y, window.innerHeight - (panel.current?.offsetHeight ?? 0) - 8)),
  });

  useEffect(() => {
    const fit = () => setPosition(value => value ? clamp(value.x, value.y) : null);
    window.addEventListener('resize', fit);
    const observer = new ResizeObserver(fit);
    if (panel.current) observer.observe(panel.current);
    return () => { window.removeEventListener('resize', fit); observer.disconnect(); };
  }, []);

  useEffect(() => {
    if (row && !collapsed) stripe.current?.scrollIntoView({ block: 'nearest' });
  }, [row, collapsed]);

  return (
    <aside ref={panel} className={`floating-image${collapsed ? ' is-collapsed' : ''}`} aria-label="原图"
      style={position ? { top: position.y, left: position.x, right: 'auto', bottom: 'auto' } : undefined}>
      <div className="floating-image-bar"
        onPointerDown={event => {
          if (event.button !== 0 || !event.isPrimary) return;
          const rect = panel.current?.getBoundingClientRect();
          if (!rect) return;
          moved.current = false;
          (event.target as Element).setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
        }}
        onPointerMove={event => {
          const start = drag.current;
          if (!start || event.pointerId !== start.id) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (!moved.current && Math.hypot(dx, dy) < 4) return;
          moved.current = true;
          setPosition(clamp(start.left + dx, start.top + dy));
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
        onLostPointerCapture={event => {
          if (event.pointerId === drag.current?.id) drag.current = null;
        }}
        onClickCapture={event => {
          if (moved.current && event.detail > 0) {
            event.preventDefault();
            event.stopPropagation();
          }
          moved.current = false;
        }}>
        <Tooltip content="拖动原图，可用方向键移动" placement="bottom">
          <Button variant="unstyled" size={null} type="button" className="floating-image-grip"
            aria-label="移动原图"
            onKeyDown={event => {
              const steps: Record<string, [number, number]> = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };
              const step = steps[event.key];
              const rect = panel.current?.getBoundingClientRect();
              if (!step || !rect) return;
              event.preventDefault();
              setPosition(clamp(rect.left + step[0], rect.top + step[1]));
            }}><span aria-hidden="true">⠿</span> 原图</Button>
        </Tooltip>
        <Tooltip content={name} placement="bottom">
          <span className="floating-image-filename">{name}</span>
        </Tooltip>
        <Button variant="unstyled" size={null} type="button" className="floating-image-action" aria-expanded={!collapsed} onClick={onToggle}>
          {collapsed ? '展开' : '折叠'}
        </Button>
        {onClose && (
          <Button variant="unstyled" size={null} type="button" className="floating-image-action" aria-label="关闭原图" onClick={onClose}>×</Button>
        )}
      </div>
      {!collapsed && <div className="floating-image-scroll">
        <div className="floating-image-canvas">
          <img src={url} alt="待识别的简谱原图" draggable={false} />
          {row && <div ref={stripe} className="floating-image-stripe"
            style={{ top: `${row.top * 100}%`, height: `${(row.bottom - row.top) * 100}%` }}
            aria-hidden="true" />}
        </div>
      </div>}
    </aside>
  );
};
