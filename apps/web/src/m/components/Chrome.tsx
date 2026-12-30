import React from 'react';
import { NavLink } from 'react-router-dom';
import { useMStore } from '../store';
import { Button, Icon } from '../ui';

export const CatMark: React.FC<{ readonly size?: number }> = ({ size = 30 }) => (
  <span className="m-cat-avatar" style={{ width: size, height: size }} aria-hidden="true">
    <svg width={size * 0.74} height={size * 0.74} viewBox="0 0 32 32" fill="none">
      <path d="M6 12L9 5L14 9.5C15.3 9.2 16.7 9.2 18 9.5L23 5L26 12C27.2 14 27.6 16.5 27 19C26.2 23 22.3 26 16 26C9.7 26 5.8 23 5 19C4.4 16.5 4.8 14 6 12Z" fill="#151513" stroke="#2d2d2a" strokeWidth="1" />
      <ellipse cx="12.2" cy="17.2" rx="2.7" ry="3.1" fill="#FFDA5B" />
      <ellipse cx="19.8" cy="17.2" rx="2.7" ry="3.1" fill="#FFDA5B" />
      <ellipse cx="12.5" cy="17.3" rx="1.05" ry="2.2" fill="#0B0B0A" />
      <ellipse cx="20.1" cy="17.3" rx="1.05" ry="2.2" fill="#0B0B0A" />
      <circle cx="13.2" cy="16.1" r="0.7" fill="#FFF8DB" />
      <circle cx="20.8" cy="16.1" r="0.7" fill="#FFF8DB" />
    </svg>
  </span>
);

export const BrandLockup: React.FC<{ readonly compact?: boolean }> = ({ compact = false }) => (
  <span className="m-brand-lockup">
    <CatMark size={compact ? 28 : 30} />
    <span className="m-brand-name">哈哈简谱</span>
    {!compact && <span className="m-brand-tag">M站</span>}
  </span>
);

export const TopBar: React.FC<{ readonly children: React.ReactNode; readonly className?: string }> = ({ children, className }) => (
  <header className={`m-topbar ${className ?? ''}`.trim()}>{children}</header>
);

const NAV_ITEMS: readonly {
  readonly to: string;
  readonly label: string;
  readonly icon: string;
  readonly end?: boolean;
}[] = [
  { to: '/', label: '曲谱', icon: 'queue_music', end: true },
  { to: '/practice', label: '练习', icon: 'school' },
  { to: '/library', label: '谱夹', icon: 'folder' },
  { to: '/profile', label: '我的', icon: 'person' },
];

export const TabBar: React.FC = () => {
  const openCreate = useMStore(state => state.setGlobalSheet);
  return (
    <nav className="m-tabbar" aria-label="底部主导航">
      {NAV_ITEMS.slice(0, 2).map(item => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) => `m-tab-item ${isActive ? 'is-active' : ''}`}
        >
          {({ isActive }) => (
            <>
              <Icon name={item.icon} filled={isActive} />
              <span>{item.label}</span>
            </>
          )}
        </NavLink>
      ))}
      <Button
        variant="primary"
        className="m-create-fab"
        aria-label="创建或导入曲谱"
        onClick={() => openCreate('create')}
      >
        <Icon name="add" />
      </Button>
      {NAV_ITEMS.slice(2).map(item => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) => `m-tab-item ${isActive ? 'is-active' : ''}`}
        >
          {({ isActive }) => (
            <>
              <Icon name={item.icon} filled={isActive} />
              <span>{item.label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
};

export const SectionHeader: React.FC<{
  readonly title: string;
  readonly subtitle?: string;
  readonly icon?: string;
}> = ({ title, subtitle, icon }) => (
  <div className="m-section-header">
    <h2 className="m-section-title">
      {icon && <Icon name={icon} />}
      <span>{title}</span>
    </h2>
    {subtitle && <span className="m-section-sub">{subtitle}</span>}
  </div>
);

export const TonePill: React.FC<{ readonly children: React.ReactNode; readonly tone?: 'default' | 'warm' | 'mint' | 'blue' | 'error' }> = ({
  children, tone = 'default',
}) => <span className={`m-tone-pill m-tone-pill--${tone}`}>{children}</span>;
