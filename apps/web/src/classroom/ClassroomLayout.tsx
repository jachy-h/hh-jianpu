import React from 'react';
import { CLASSROOM_DEMOS } from './examples';
import { ClassroomHudMount } from './ClassroomGameStatic';

const NAV_ITEMS = [
  { href: '/classroom/', label: '教室首页', slugs: [''] },
  { href: '/classroom/basics/', label: '零基础入门', slugs: ['basics'] },
  { href: '/classroom/symbols/', label: '符号大全', slugs: ['symbols'] },
  { href: '/classroom/rhythm/', label: '时值与节拍', slugs: ['rhythm'] },
  { href: '/classroom/staff/', label: '五线谱对照', slugs: ['staff'] },
  { href: '/classroom/harmonica/', label: '口琴教室', slugs: ['harmonica'] },
  { href: '/classroom/xiao/', label: '洞箫教室', slugs: ['xiao'] },
] as const;

export interface ClassroomLayoutProps {
  readonly currentSlug: string;
  readonly children: React.ReactNode;
}

export const ClassroomLayout: React.FC<ClassroomLayoutProps> = ({ currentSlug, children }) => (
  <div className="classroom-site">
    <header className="classroom-header">
      <a className="classroom-brand" href="/">
        <span className="classroom-brand-mark" aria-hidden="true">谱</span>
        <span className="classroom-brand-text">哈哈简谱<small>简谱教室</small></span>
      </a>
      <nav className="classroom-nav" aria-label="简谱教室导航">
        {NAV_ITEMS.map(item => (
          <a
            key={item.href}
            href={item.href}
            aria-current={item.slugs.some(slug => slug === currentSlug) ? 'page' : undefined}
          >
            {item.label}
          </a>
        ))}
        <a className="classroom-nav-utility" href="/#/labs">实验室</a>
        <a className="classroom-nav-utility" href="/#/score">打开编辑器</a>
      </nav>
      <ClassroomHudMount />
    </header>

    <main className="classroom-main">{children}</main>

    <footer className="classroom-footer">
      <p>简谱教室目前放在实验室阶段，内容与示例会持续补充。</p>
      <nav aria-label="页脚链接">
        <a href="/classroom/">教室首页</a>
        <a href="/#/labs">返回实验室</a>
        <a href="/#/help">使用帮助</a>
        <a href="/">哈哈简谱首页</a>
      </nav>
    </footer>
  </div>
);

export const ClassroomBreadcrumb: React.FC<{ readonly label?: string }> = ({ label }) => (
  <nav className="classroom-breadcrumb" aria-label="面包屑">
    <a href="/">首页</a>
    <span aria-hidden="true">/</span>
    <a href="/#/labs">实验室</a>
    <span aria-hidden="true">/</span>
    <a href="/classroom/">简谱教室</a>
    {label && (
      <>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{label}</span>
      </>
    )}
  </nav>
);

export const ClassroomDemo: React.FC<{
  readonly demoId: string;
  readonly caption?: string;
}> = ({ demoId, caption }) => {
  const demo = CLASSROOM_DEMOS[demoId];
  if (!demo) return null;
  return (
    <figure className="classroom-example" data-demo={demoId}>
      <figcaption>
        <strong>{demo.title}</strong>
        {caption && <span>{caption}</span>}
      </figcaption>
      <pre><code>{demo.source}</code></pre>
      <div className="classroom-demo-slot" data-demo-id={demoId}>
        <a href="/#/score">在编辑器中打开示例</a>
      </div>
    </figure>
  );
};

export const CopyCodeButton: React.FC<{
  readonly value: string;
  readonly label?: string;
}> = ({ value, label = '复制写法' }) => (
  <button type="button" className="classroom-copy" data-copy-value={value}>{label}</button>
);

export const ClassroomPageHeader: React.FC<{
  readonly eyebrow?: string;
  readonly title: string;
  readonly description: string;
  readonly breadcrumbLabel?: string;
}> = ({ eyebrow, title, description, breadcrumbLabel }) => (
  <header className="classroom-page-header">
    <ClassroomBreadcrumb label={breadcrumbLabel} />
    {eyebrow && <p className="classroom-eyebrow">{eyebrow}</p>}
    <h1>{title}</h1>
    <p className="classroom-lead">{description}</p>
  </header>
);
