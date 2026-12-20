import { Button } from '../ui/shadcn';
import React, { useId } from 'react';
import './ArtworkPicker.css';

export interface ArtworkPickerItem {
  readonly id: string;
  readonly label: string;
  readonly source: string;
}

interface ArtworkPickerProps {
  /** 可选择的插画清单，顺序即展示顺序 */
  readonly artworks: readonly ArtworkPickerItem[];
  /** 当前选中插画 id */
  readonly selectedId: string;
  readonly onSelect: (artworkId: string) => void;
  /** 分组标题，同时作为缩略图列表的无障碍名称 */
  readonly title: string;
  /** 标题右侧的简短说明 */
  readonly hint?: string;
  /** 单个选项的无障碍名称前缀，如「选择插画」 */
  readonly ariaLabelPrefix: string;
  /** 适配浅色分享卡或深色结算面板 */
  readonly tone?: 'light' | 'dark';
  /** row：横向滚动一行；grid：按容器宽度自动排成 2–3 列网格 */
  readonly layout?: 'row' | 'grid';
  readonly disabled?: boolean;
  readonly className?: string;
}

/**
 * 通用插画缩略图选择器。
 *
 * 横向滚动展示 3:4 缩略图与名称，使用 `aria-pressed` 标记当前选中项，
 * 支持键盘操作；浅色 / 深色两套样式共用同一结构和交互。
 */
export const ArtworkPicker: React.FC<ArtworkPickerProps> = ({
  artworks, selectedId, onSelect, title, hint, ariaLabelPrefix, tone = 'light', layout = 'row', disabled = false, className,
}) => {
  const titleId = useId();
  if (!artworks.length) return null;

  const rootClassName = [
    'artwork-picker',
    `artwork-picker--${tone}`,
    layout === 'grid' ? 'artwork-picker--grid' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div className={rootClassName}>
      <div className="artwork-picker__header">
        <span id={titleId} className="artwork-picker__title">{title}</span>
        {hint && <span className="artwork-picker__hint">{hint}</span>}
      </div>
      <div
        role="group"
        aria-labelledby={titleId}
        className="artwork-picker__list"
      >
        {artworks.map(artwork => {
          const selected = artwork.id === selectedId;
          return (
            <Button variant="unstyled" size={null}
              key={artwork.id}
              type="button"
              aria-pressed={selected}
              aria-label={`${ariaLabelPrefix}：${artwork.label}`}
              disabled={disabled}
              onClick={() => onSelect(artwork.id)}
              className="artwork-picker__item"
            >
              <img
                src={artwork.source}
                alt=""
                aria-hidden="true"
                draggable={false}
                className="artwork-picker__thumb"
              />
              <span className="artwork-picker__label">{artwork.label}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
};

export default ArtworkPicker;
