import React from 'react';
import { dashboardText as copy } from './dashboardConfig.js';

export const LoadingTag: React.FC = () => (
  <span className="comic-loading-tag">
    <i className="comic-spinner" aria-hidden="true">♪</i>
    {copy.sectionLoading}
  </span>
);

/** 站点使用面板首屏加载骨架（尺寸对齐实际面板、统计卡与图表高度）。 */
export const SiteUsageSkeleton: React.FC = () => (
  <section
    aria-labelledby="developer-site-heading"
    aria-busy="true"
    className="comic-panel"
    data-dashboard-loading-section="site"
  >
    <div className="comic-panel-head comic-panel-head--skeleton">
      <h2 id="developer-site-heading" className="comic-panel-title">{copy.siteHeading}</h2>
      <LoadingTag />
    </div>
    <div className="comic-skeleton" data-dashboard-skeleton="site" aria-hidden="true">
      <div className="comic-skeleton-stats">
        {[0, 1, 2, 3].map(index => (
          <div key={index} className="comic-skeleton-stat">
            <span className="comic-skeleton-line comic-skeleton-line--stat-label" />
            <span className="comic-skeleton-line comic-skeleton-line--stat-value" />
          </div>
        ))}
      </div>
      <div className="comic-skeleton-charts">
        {[0, 1].map(index => (
          <div key={index} className="comic-skeleton-chart">
            <span className="comic-skeleton-line comic-skeleton-line--subhead" />
            {index === 0 ? (
              <span className="comic-skeleton-plot">
                <span className="comic-skeleton-chart-fill" />
              </span>
            ) : (
              <span className="comic-skeleton-block comic-skeleton-block--bars" />
            )}
            <span className="comic-skeleton-line comic-skeleton-line--caption" />
          </div>
        ))}
      </div>
    </div>
  </section>
);

/** 社区练习面板首屏加载骨架（对齐工具栏、当前周期报表、趋势图与里程碑高度）。 */
export const CommunityPracticeSkeleton: React.FC = () => (
  <section
    aria-labelledby="developer-community-heading"
    aria-busy="true"
    className="comic-panel"
    data-dashboard-loading-section="community"
  >
    <div className="comic-panel-head comic-panel-head--skeleton">
      <h2 id="developer-community-heading" className="comic-panel-title">{copy.communityHeading}</h2>
      <LoadingTag />
    </div>
    <div className="comic-skeleton" data-dashboard-skeleton="community" aria-hidden="true">
      <div className="comic-skeleton-toolbar">
        <span className="comic-skeleton-pill" />
        <span className="comic-skeleton-pill" />
        <span className="comic-skeleton-pill comic-skeleton-pill--small" />
        <span className="comic-skeleton-pill comic-skeleton-pill--small" />
      </div>
      <div className="comic-skeleton-report">
        <span className="comic-skeleton-line comic-skeleton-line--summary" />
        <span className="comic-skeleton-line comic-skeleton-line--subline" />
        <div className="comic-skeleton-chart comic-skeleton-chart--inline">
          <span className="comic-skeleton-line comic-skeleton-line--subhead" />
          <span className="comic-skeleton-block comic-skeleton-block--inline-chart" />
        </div>
      </div>
      <div className="comic-skeleton-charts comic-skeleton-charts--trends">
        {[0, 1].map(index => (
          <div key={index} className="comic-skeleton-chart">
            <span className="comic-skeleton-line comic-skeleton-line--subhead" />
            <span className="comic-skeleton-block comic-skeleton-block--trend" />
            <span className="comic-skeleton-line comic-skeleton-line--caption" />
          </div>
        ))}
      </div>
      <div className="comic-skeleton-milestones">
        <span className="comic-skeleton-line comic-skeleton-line--subhead" />
        <span className="comic-skeleton-line comic-skeleton-line--milestone" />
      </div>
    </div>
  </section>
);
