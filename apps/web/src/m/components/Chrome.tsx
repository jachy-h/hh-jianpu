import React from 'react';
import { NavLink } from 'react-router-dom';
import { APP_BRAND_MARK, APP_BRAND_WORDMARK } from '../../config';
import { Icon } from '../ui';

export const BrandMark: React.FC<{ readonly size?: number }> = ({ size = 18 }) => (
  <span className="m-brand-mark" style={{ fontSize: size }} aria-hidden="true">{APP_BRAND_MARK}</span>
);

export const BrandLockup: React.FC = () => (
  <span className="m-brand-lockup">
    <BrandMark />
    <span className="m-brand-name">{APP_BRAND_WORDMARK}</span>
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
  { to: '/tools', label: '小工具', icon: 'widgets' },
  { to: '/library', label: '谱夹', icon: 'folder' },
  { to: '/profile', label: '我的', icon: 'person' },
];

export const TabBar: React.FC = () => (
  <nav className="m-tabbar" aria-label="底部主导航">
    {NAV_ITEMS.map(item => (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        className={({ isActive }) => `m-tab-item${isActive ? ' is-active' : ''}`}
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
