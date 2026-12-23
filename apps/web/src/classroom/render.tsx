/* eslint-disable react-refresh/only-export-components */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClassroomHomePage, ClassroomBasicsPage, ClassroomSymbolsPage, ClassroomRhythmPage, ClassroomStaffPage, ClassroomHarmonicaPage, ClassroomXiaoPage } from './ClassroomPages';
import { SITE_NAME, SITE_URL } from '../seoConfig';

export interface ClassroomPageDefinition {
  readonly slug: string;
  readonly path: string;
  readonly title: string;
  readonly description: string;
  readonly keywords: string;
  readonly component: React.FC;
}

export const CLASSROOM_PAGES: readonly ClassroomPageDefinition[] = [
  {
    slug: '',
    path: '/classroom/',
    title: '简谱教室 - 零基础学简谱、简谱符号大全与五线谱对照 | 哈哈简谱',
    description: '简谱教室：零基础学简谱、简谱符号大全、音符时值与节拍、五线谱与简谱对照，以及口琴、洞箫教室；示例可试听，可跳转在线编辑器。',
    keywords: '简谱教室,零基础学简谱,简谱入门,简谱符号大全,简谱怎么看,五线谱转简谱,口琴简谱,洞箫简谱',
    component: ClassroomHomePage,
  },
  {
    slug: 'basics',
    path: '/classroom/basics/',
    title: '零基础学简谱 - 简谱怎么看、音符时值与歌词写法 | 哈哈简谱',
    description: '零基础学简谱：认识数字 1–7、唱名、高低音点、时值、小节、拍号和歌词写法，每个知识点都配有可试听示例。',
    keywords: '零基础学简谱,简谱入门,简谱怎么看,简谱基础知识,简谱入门教程',
    component: ClassroomBasicsPage,
  },
  {
    slug: 'symbols',
    path: '/classroom/symbols/',
    title: '简谱符号大全 - 意思、写法、输入与示例 | 哈哈简谱',
    description: '简谱符号大全：音符、休止符、高低八度、升降号、延长线、减时线、附点、连音线、反复、变拍号、装饰音与歌词记号的含义、写法和键盘输入方式。',
    keywords: '简谱符号大全,简谱符号,简谱符号意思,简谱符号输入,简谱连音线,简谱减时线',
    component: ClassroomSymbolsPage,
  },
  {
    slug: 'rhythm',
    path: '/classroom/rhythm/',
    title: '音符时值与节拍 - 简谱减时线、附点和拍号 | 哈哈简谱',
    description: '看懂简谱的音符时值：延长线、减时线、附点、休止符和拍号，附可播放节奏示例与常见拍数检查方法。',
    keywords: '简谱时值,简谱节拍,简谱减时线,简谱附点,简谱拍号',
    component: ClassroomRhythmPage,
  },
  {
    slug: 'staff',
    path: '/classroom/staff/',
    title: '五线谱与简谱对照 - 音名、唱名和八度对应 | 哈哈简谱',
    description: '五线谱与简谱对照基础：1=C 时音名与唱名、八度与音区在五线谱上的位置，以及如何在工具里查看五线谱和简谱对照。',
    keywords: '五线谱与简谱对照,五线谱简谱对照表,五线谱转简谱,简谱转五线谱,简谱五线谱',
    component: ClassroomStaffPage,
  },
  {
    slug: 'harmonica',
    path: '/classroom/harmonica/',
    title: '口琴教室 - 12 孔半音阶口琴孔位图与简谱跟练 | 哈哈简谱',
    description: '12 孔半音阶口琴教室：认识吹吸、推键与孔位图，学习口琴简谱入门练习，配合跟谱与麦克风音准练习。',
    keywords: '口琴教室,口琴简谱,口琴孔位图,口琴入门,12孔半音阶口琴,怎么吹准孔',
    component: ClassroomHarmonicaPage,
  },
  {
    slug: 'xiao',
    path: '/classroom/xiao/',
    title: '洞箫教室 - 八孔 G 调洞箫指法图与简谱跟练 | 哈哈简谱',
    description: '八孔 G 调洞箫教室：筒音作 5、正面孔与背孔指法、长音与音准练习，配合简谱跟谱与麦克风音准提示。',
    keywords: '洞箫教室,洞箫简谱,八孔洞箫指法,洞箫指法图,洞箫入门,筒音作5',
    component: ClassroomXiaoPage,
  },
];

export const CLASSROOM_PAGES_BY_SLUG = new Map(CLASSROOM_PAGES.map(page => [page.slug, page]));

export interface ClassroomDocumentOptions {
  readonly mode: 'dev' | 'build';
  /** 生产构建由脚本注入，dev 由 Vite 提供模块入口。 */
  readonly scriptSrc?: string;
  readonly styleHrefs?: readonly string[];
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]!));
}

export function renderClassroomDocument(slug: string, options: ClassroomDocumentOptions): string {
  const page = CLASSROOM_PAGES_BY_SLUG.get(slug);
  if (!page) throw new Error(`未知教室页面：${slug}`);
  const markup = renderToStaticMarkup(React.createElement(page.component));
  const canonical = `${SITE_URL}${page.path.replace(/^\//, '')}`;
  const scriptSrc = options.scriptSrc ?? '/src/classroom/client.tsx';
  const styleHrefs = options.styleHrefs ?? [];
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': page.slug === '' ? 'CollectionPage' : 'LearningResource',
    name: page.title,
    description: page.description,
    url: canonical,
    inLanguage: 'zh-CN',
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
    ...(page.slug === '' ? {} : {
      learningResourceType: 'article',
      educationalLevel: 'beginner',
      about: page.keywords.split(','),
    }),
  };

  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeHtml(page.description)}" />
    <meta name="keywords" content="${escapeHtml(page.keywords)}" />
    <meta name="theme-color" content="#ffffff" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
    <meta property="og:locale" content="zh_CN" />
    <meta property="og:title" content="${escapeHtml(page.title)}" />
    <meta property="og:description" content="${escapeHtml(page.description)}" />
    <meta property="og:url" content="${escapeHtml(canonical)}" />
    <meta property="og:image" content="${escapeHtml(SITE_URL)}logo.png" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${escapeHtml(page.title)}" />
    <meta name="twitter:description" content="${escapeHtml(page.description)}" />
    <link rel="icon" type="image/x-icon" href="/favicon.ico" />
    <link rel="manifest" href="/site.webmanifest" />
    ${styleHrefs.map(href => `<link rel="stylesheet" href="${escapeHtml(href)}" />`).join('\n    ')}
    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  </head>
  <body class="classroom-body">
    <div id="classroom-root">${markup}</div>
    <script type="module" src="${escapeHtml(scriptSrc)}"></script>
  </body>
</html>
`;
}

export const classroomSitemapEntries = CLASSROOM_PAGES.map(page => `${SITE_URL}${page.path.replace(/^\//, '')}`);

