import { Button } from '../components/ui/shadcn';
import React from 'react';
import { ArrowLeft, ArrowUpRight, ArrowUpToLine, ArrowDownToLine, Copy, Check, X } from 'lucide-react';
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
  <div className="classroom-site" id="classroom-top">
    <header className="classroom-header">
      <div className="classroom-top">
        <a className="classroom-back" href="/labs"><ArrowLeft size={15} aria-hidden />返回实验室</a>
        <ClassroomHudMount />
        <a className="classroom-editor" href="/score">打开编辑器<ArrowUpRight size={15} aria-hidden /></a>
      </div>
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
      </nav>
    </header>

    <main className="classroom-main">{children}</main>

    <footer className="classroom-footer" id="classroom-bottom">
      <p>简谱教室目前放在实验室阶段，内容与示例会持续补充。</p>
      <nav aria-label="页脚链接">
        <a href="/classroom/">教室首页</a>
        <a href="/labs">返回实验室</a>
        <a href="/help">使用帮助</a>
        <a href="/">哈哈简谱首页</a>
      </nav>
    </footer>
    <nav className="classroom-jump" aria-label="页面定位">
      <a href="#classroom-top" aria-label="回到顶部" title="回到顶部"><ArrowUpToLine size={18} /></a>
      <a href="#classroom-bottom" aria-label="直达底部" title="直达底部"><ArrowDownToLine size={18} /></a>
    </nav>
  </div>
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
        <a href="/score">在编辑器中打开示例</a>
      </div>
    </figure>
  );
};

export const CopyCodeButton: React.FC<{
  readonly value: string;
  readonly label?: string;
}> = ({ value, label = '复制写法' }) => (
  <Button variant="unstyled" type="button" className="classroom-copy" data-copy-value={value} title={label} aria-label={label}>
    <Copy size={16} /><Check size={16} /><X size={16} />
    <span className="sr-only" role="status" />
  </Button>
);

export const ClassroomPageHeader: React.FC<{
  readonly eyebrow?: string;
  readonly title: string;
  readonly description: string;
}> = ({ eyebrow, title, description }) => (
  <header className="classroom-page-header">
    {eyebrow && <p className="classroom-eyebrow">{eyebrow}</p>}
    <div className="classroom-title-row">
      <h1>{title}</h1>
    </div>
    <p className="classroom-lead">{description}</p>
  </header>
);
